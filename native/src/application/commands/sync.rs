//! Native commands for file-based save export/joining and Google Drive sync.
use super::*;
use crate::ai::hosted::ORIGIN;
use crate::storage::device;
use crate::storage::join::{
    self, Joined,
    small::{self, MAX_PACKED_BYTES, Part, SentFrom},
};
use crate::storage::saves::{SaveManifest, now_rfc3339};
use crate::sync::drive::DriveClient;
use crate::sync::engine::{
    self, DriveConnectResult, FileSavePreview, SavedToFile, SyncConfig, SyncStatus,
};
use crate::sync::sign_in;
use base64::{Engine, engine::general_purpose::STANDARD};
use std::path::{Path, PathBuf};
use uuid::Uuid;

fn require_root(state: &Application) -> Result<&Path> {
    state.app_data_dir().ok_or_else(|| {
        AppError::new(
            ErrorCode::Storage,
            "Save sync is unavailable for this workspace.",
        )
    })
}

fn active_save_info(state: &Application) -> Result<(PathBuf, String, String, PathBuf)> {
    let root = require_root(state)?.to_path_buf();
    let manifest = SaveManifest::load_or_init(&root)?;
    let active = manifest.active()?.clone();
    let save_dir = active.directory(&root);
    Ok((root, active.id, active.name, save_dir))
}

fn staging_dir(root: &Path) -> PathBuf {
    root.join("sync-staging")
}

fn unique_download_path(dir: &Path, date_str: &str) -> (PathBuf, String) {
    let base = format!("SkellySpeak {date_str}");
    let first_name = format!("{base}.skelly");
    let first_path = dir.join(&first_name);
    if !first_path.exists() {
        return (first_path, first_name);
    }
    for n in 2..=999 {
        let name = format!("{base} ({n}).skelly");
        let path = dir.join(&name);
        if !path.exists() {
            return (path, name);
        }
    }
    let name = format!("{base}-{}.skelly", Uuid::new_v4().simple());
    (dir.join(&name), name)
}

/// Ensures a pre-join recovery backup copy exists in `migration-backups/` before
/// the first join touches this save.
fn ensure_pre_join_backup(store: &Store, save_dir: &Path) -> Result<()> {
    let backups = save_dir.join("migration-backups");
    let marker = backups.join("before-first-join.sqlite3");
    if marker.exists() {
        return Ok(());
    }
    std::fs::create_dir_all(&backups).map_err(|e| {
        AppError::new(
            ErrorCode::Storage,
            format!("Could not create backup folder: {e}"),
        )
    })?;
    let target = marker.to_string_lossy().into_owned();
    store.connection.execute("VACUUM INTO ?1", [&target])?;
    Ok(())
}

/// Exports a compact `.skelly` file for `save_id` (or the active save if omitted).
#[tauri::command]
pub(in crate::application) async fn save_to_file(
    app: tauri::AppHandle,
    state: tauri::State<'_, Arc<Application>>,
    save_id: Option<String>,
) -> Result<SavedToFile> {
    let state = state.inner().clone();
    let dir = app
        .path()
        .download_dir()
        .or_else(|_| app.path().app_cache_dir())
        .map_err(|e| {
            AppError::new(
                ErrorCode::Storage,
                format!("Could not locate Downloads: {e}"),
            )
        })?;
    tauri::async_runtime::spawn_blocking(move || {
        let root = require_root(&state)?.to_path_buf();
        let manifest = SaveManifest::load_or_init(&root)?;
        let record = match save_id.as_deref() {
            Some(id) => manifest.find(id)?.clone(),
            None => manifest.active()?.clone(),
        };
        let dev = device::load_or_init(&root)?;
        let bytes = if record.id == manifest.active_id {
            let store = state.lock()?;
            small::write(&store, &Part::Everything, &dev, &record.name)?
        } else {
            let temp_store = Store::open(&record.db_path(&root))?;
            small::write(&temp_store, &Part::Everything, &dev, &record.name)?
        };
        let date = &now_rfc3339()[..10];
        let (path, file_name) = unique_download_path(&dir, date);
        std::fs::write(&path, &bytes).map_err(|e| {
            AppError::new(
                ErrorCode::Storage,
                format!("Could not write save file: {e}"),
            )
        })?;
        let display_path = if cfg!(any(target_os = "android", target_os = "ios")) {
            None
        } else {
            Some(path.to_string_lossy().into_owned())
        };
        Ok(SavedToFile {
            path: display_path,
            file_name,
            bytes: bytes.len() as u64,
        })
    })
    .await
    .map_err(|cause| crate::diagnostics::failures::join(&cause, "save_to_file", internal()))?
}

/// Validates and previews a `.skelly` file chosen by the learner (base64-encoded bytes),
/// staging the unpacked SQLite file until `add_save_from_file` completes.
#[tauri::command]
pub(in crate::application) async fn look_into_file(
    state: tauri::State<'_, Arc<Application>>,
    bytes_base64: String,
) -> Result<FileSavePreview> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        if bytes_base64.len() > (MAX_PACKED_BYTES * 4 / 3) + 16 {
            return Err(AppError::new(
                ErrorCode::Validation,
                "The save file is too large.",
            ));
        }
        let raw = STANDARD
            .decode(bytes_base64.trim())
            .map_err(|_| AppError::new(ErrorCode::Validation, "This file is not a valid save."))?;
        let root = require_root(&state)?.to_path_buf();
        let token = Uuid::new_v4().to_string();
        let stage = staging_dir(&root).join(&token);
        let config = {
            let store = state.lock()?;
            store.config.clone()
        };
        let opened = match small::open(&raw, &stage, &config) {
            Ok(opened) => opened,
            Err(err) => {
                let _ = std::fs::remove_dir_all(&stage);
                return Err(err);
            }
        };
        Ok(FileSavePreview {
            token,
            from: opened.from,
        })
    })
    .await
    .map_err(|cause| crate::diagnostics::failures::join(&cause, "look_into_file", internal()))?
}

/// Joins a previously inspected `.skelly` file into the active save (`mode == "join"`)
/// or creates a new save slot and joins the file into it (`mode == "separate"`).
#[tauri::command]
pub(in crate::application) async fn add_save_from_file(
    state: tauri::State<'_, Arc<Application>>,
    token: String,
    mode: String,
) -> Result<Joined> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        if Uuid::parse_str(&token).is_err() {
            return Err(AppError::new(ErrorCode::Validation, "Invalid save preview token."));
        }
        if mode != "join" && mode != "separate" {
            return Err(AppError::new(
                ErrorCode::Validation,
                "Choose join or separate.",
            ));
        }
        let root = require_root(&state)?.to_path_buf();
        let stage = staging_dir(&root).join(&token);
        let received_path = stage.join("received.sqlite3");
        if !received_path.exists() {
            return Err(AppError::new(
                ErrorCode::NotFound,
                "The chosen save file is no longer ready. Pick it again.",
            ));
        }
        // Re-read header from staged DB.
        let from = {
            let conn = rusqlite::Connection::open(&received_path)?;
            let row: (String, String, String, String, String, i64) = conn.query_row(
                "SELECT device, kind, part, save_name, summary, made_ms FROM sent_from WHERE singleton=1",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)),
            )?;
            SentFrom {
                device: row.0,
                kind: row.1,
                part: row.2,
                save_name: row.3,
                summary: serde_json::from_str(&row.4)?,
                made_ms: row.5,
            }
        };
        let small_save = small::Small {
            path: received_path,
            from: from.clone(),
        };

        if mode == "separate" {
            let _ = super::saves::create_save_sync(&state, Some(from.save_name.clone()))?;
        }

        let (_, _, _, save_dir) = active_save_info(&state)?;
        let joined = {
            let mut store = state.lock()?;
            if mode == "join" {
                ensure_pre_join_backup(&store, &save_dir)?;
            }
            join::join(&mut store, &small_save)?
        };
        let _ = std::fs::remove_dir_all(&stage);
        state.announce("save-joined", joined.clone());
        state.conversation_changed.notify_waiters();
        Ok(joined)
    })
    .await
    .map_err(|cause| crate::diagnostics::failures::join(&cause, "add_save_from_file", internal()))?
}

/// Returns Google Drive sync status for the active save.
#[tauri::command]
pub(in crate::application) async fn get_sync_status(
    state: tauri::State<'_, Arc<Application>>,
) -> Result<SyncStatus> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let (_, save_id, _, save_dir) = active_save_info(&state)?;
        let cfg = SyncConfig::load(&save_dir, &save_id)?;
        Ok(cfg.status())
    })
    .await
    .map_err(|cause| crate::diagnostics::failures::join(&cause, "get_sync_status", internal()))?
}

/// Starts Google Drive OAuth in the system browser, stores the refresh token and
/// encryption key in the OS keychain, and lists any saves already in Drive.
#[tauri::command]
pub(in crate::application) async fn connect_google_drive(
    app: tauri::AppHandle,
    state: tauri::State<'_, Arc<Application>>,
) -> Result<DriveConnectResult> {
    let _permit = state
        .signing_in
        .try_lock()
        .map_err(|_| AppError::new(ErrorCode::Conflict, "Sign-in is already in progress."))?;
    let epoch = state.auth_epoch.load(std::sync::atomic::Ordering::SeqCst);
    let authenticate = sign_in::connect_google_drive(&app);
    tokio::pin!(authenticate);
    let tokens = loop {
        tokio::select! {
            result = &mut authenticate => break result?,
            _ = tokio::time::sleep(Duration::from_millis(100)) => {
                if state.auth_epoch.load(std::sync::atomic::Ordering::SeqCst) != epoch {
                    return Err(AppError::new(ErrorCode::Validation, "Sign-in cancelled."));
                }
            }
        }
    };
    let (root, save_id, _, save_dir) = active_save_info(&state)?;
    sign_in::save_credentials(&root, &save_id, &tokens.refresh_token, &tokens.key_b64)?;

    let mut cfg = SyncConfig::load(&save_dir, &save_id)?;
    cfg.account = Some(tokens.account.clone());
    cfg.auto_sync_opted_out = false;
    cfg.write(&save_dir)?;

    let key = crate::sync::lock::decode_key(&tokens.key_b64)?;
    let config = {
        let store = state.lock()?;
        store.config.clone()
    };
    let drive = DriveClient::google()?;
    let remote_saves =
        engine::discover_remote_saves(&drive, &tokens.access_token, &key, &cfg.shared_id, &config)
            .await?;

    Ok(DriveConnectResult {
        account: tokens.account,
        remote_saves,
    })
}

/// Enables Drive sync for the active save (optionally adopting a remote `shared_id`
/// with `mode = "join"` or creating a separate save with `mode = "separate"`), then runs a sync.
#[tauri::command]
pub(in crate::application) async fn enable_drive_sync(
    state: tauri::State<'_, Arc<Application>>,
    shared_id: Option<String>,
    mode: String,
    save_name: Option<String>,
) -> Result<SyncStatus> {
    let state = state.inner().clone();
    let (_, orig_save_id, _, orig_dir) = active_save_info(&state)?;
    let orig_cfg = SyncConfig::load(&orig_dir, &orig_save_id)?;

    if mode == "separate" {
        let root = require_root(&state)?.to_path_buf();
        let (refresh, key) = sign_in::read_credentials(&orig_save_id)?;
        let key_b64 = STANDARD.encode(*key);
        let state_clone = state.clone();
        let new_slot = tauri::async_runtime::spawn_blocking(move || {
            super::saves::create_save_sync(&state_clone, save_name)
        })
        .await
        .map_err(|cause| {
            crate::diagnostics::failures::join(&cause, "enable_drive_sync", internal())
        })??;
        sign_in::save_credentials(&root, &new_slot.id, &refresh, &key_b64)?;
    }

    let (_, save_id, _, save_dir) = active_save_info(&state)?;
    let mut cfg = SyncConfig::load(&save_dir, &save_id)?;
    cfg.account = cfg.account.or(orig_cfg.account);
    if let Some(target_shared) = shared_id
        && !target_shared.trim().is_empty()
    {
        cfg.shared_id = target_shared;
        cfg.sent.clear();
        cfg.seen.clear();
        cfg.known_ids.clear();
    }
    cfg.enabled = true;
    cfg.auto_sync_opted_out = false;
    cfg.last_error = None;
    cfg.write(&save_dir)?;

    run_sync_for_active(&state).await
}

/// Automatically enables Google Drive sync right after unified Google sign-in,
/// joining the newest existing save in Drive (if any) without extra prompts,
/// unless the learner explicitly switched Drive sync off on this save.
pub(in crate::application) async fn auto_connect_drive_from_sign_in(
    state: &Arc<Application>,
    tokens: sign_in::DriveTokens,
) {
    let Ok((root, save_id, _, save_dir)) = active_save_info(state) else {
        return;
    };
    let Ok(mut cfg) = SyncConfig::load(&save_dir, &save_id) else {
        return;
    };
    if cfg.auto_sync_opted_out {
        return;
    }
    if sign_in::save_credentials(&root, &save_id, &tokens.refresh_token, &tokens.key_b64).is_err() {
        return;
    }
    cfg.account = Some(tokens.account.clone());
    if !cfg.enabled {
        let key = match crate::sync::lock::decode_key(&tokens.key_b64) {
            Ok(k) => k,
            Err(_) => return,
        };
        let config = match state.lock() {
            Ok(store) => store.config.clone(),
            Err(_) => return,
        };
        if let Ok(drive) = DriveClient::google()
            && let Ok(remote_saves) = engine::discover_remote_saves(
                &drive,
                &tokens.access_token,
                &key,
                &cfg.shared_id,
                &config,
            )
            .await
            && let Some(latest) = remote_saves.first()
        {
            cfg.shared_id = latest.shared_id.clone();
            cfg.sent.clear();
            cfg.seen.clear();
            cfg.known_ids.clear();
        }
        cfg.enabled = true;
    }
    cfg.last_error = None;
    if cfg.write(&save_dir).is_err() {
        return;
    }
    let _ = run_sync_for_active(state).await;
}

/// Triggers an immediate sync cycle for the active save.
#[tauri::command]
pub(in crate::application) async fn sync_now(
    state: tauri::State<'_, Arc<Application>>,
) -> Result<SyncStatus> {
    run_sync_for_active(state.inner()).await
}

/// Disables Drive sync on this device and optionally removes all remote copies in Drive.
#[tauri::command]
pub(in crate::application) async fn disable_drive_sync(
    state: tauri::State<'_, Arc<Application>>,
    delete_remote: bool,
) -> Result<SyncStatus> {
    let _sync_guard = state.syncing.lock().await;
    let (_, save_id, _, save_dir) = active_save_info(&state)?;
    let mut cfg = SyncConfig::load(&save_dir, &save_id)?;

    if delete_remote
        && let Ok((refresh, _)) = sign_in::read_credentials(&save_id)
        && let Ok((access, _)) = sign_in::refresh_access_token(ORIGIN, &refresh).await
        && let Ok(drive) = DriveClient::google()
    {
        let _ = engine::delete_remote_copies(&drive, &access, &cfg.shared_id).await;
    }

    cfg.enabled = false;
    cfg.auto_sync_opted_out = true;
    cfg.last_error = None;
    cfg.write(&save_dir)?;
    sign_in::remove_credentials(&save_id);
    Ok(cfg.status())
}

pub(in crate::application) fn sync_enabled(state: &Arc<Application>) -> bool {
    state.refusal().is_none()
        && active_save_info(state)
            .ok()
            .and_then(|(_, id, _, dir)| SyncConfig::load(&dir, &id).ok())
            .is_some_and(|c| c.enabled)
}

/// Runs one sync cycle for the currently active save if Drive sync is enabled.
pub(in crate::application) async fn run_sync_for_active(
    state: &Arc<Application>,
) -> Result<SyncStatus> {
    let _sync_guard = state.syncing.lock().await;
    let (root, save_id, save_name, save_dir) = active_save_info(state)?;
    let mut cfg = SyncConfig::load(&save_dir, &save_id)?;
    if !cfg.enabled {
        return Ok(cfg.status());
    }
    let (refresh, key) = match sign_in::read_credentials(&save_id) {
        Ok(creds) => creds,
        Err(_) => {
            cfg.last_error = Some("Connect Google Drive again.".into());
            let _ = cfg.write(&save_dir);
            return Err(AppError::new(
                ErrorCode::Credential,
                "Connect Google Drive again.",
            ));
        }
    };
    let (access, _) = match sign_in::refresh_access_token(ORIGIN, &refresh).await {
        Ok(tok) => tok,
        Err(err) => {
            cfg.last_error = Some(err.message.clone());
            let _ = cfg.write(&save_dir);
            return Err(err);
        }
    };
    let drive = DriveClient::google()?;

    let outcome: Result<engine::SyncOutcome> = async {
        // Phase 1: list & download from Drive with NO Store lock held.
        let pulled = engine::pull_remote(&drive, &access, &root, &mut cfg).await?;

        // Phase 2: join downloaded files & prepare encrypted uploads while holding Store briefly.
        let (joined_any, downloaded_parts, needs_update, my_device, uploads) = {
            let mut guard = state.lock()?;
            let _ = ensure_pre_join_backup(&guard, &save_dir);
            engine::apply_and_prepare(pulled, &key, &save_name, &mut cfg, &mut guard)?
        };

        // Phase 3: upload encrypted parts to Drive with NO Store lock held.
        engine::push_prepared(
            &drive,
            &access,
            &save_dir,
            my_device,
            joined_any,
            downloaded_parts,
            needs_update,
            uploads,
            &mut cfg,
        )
        .await
    }
    .await;

    match outcome {
        Ok(out) => {
            log::info!(
                "sync_done joined={} uploaded={} downloaded={} needs_update={}",
                out.joined_any,
                out.uploaded_parts,
                out.downloaded_parts,
                out.needs_update
            );
            if out.joined_any {
                state.announce("save-joined", serde_json::json!({ "source": "drive" }));
                state.conversation_changed.notify_waiters();
            }
            Ok(cfg.status())
        }
        Err(err) => {
            cfg.last_error = Some(err.message.clone());
            let _ = cfg.write(&save_dir);
            Err(err)
        }
    }
}

/// Periodic and event-driven background sync loop: checks on startup, after local
/// milestones (coalesced over a short quiet window), and every 10 minutes while enabled.
pub(in crate::application) async fn background_sync_loop(state: Arc<Application>) {
    tokio::time::sleep(std::time::Duration::from_secs(5)).await;
    loop {
        if sync_enabled(&state) {
            let _ = run_sync_for_active(&state).await;
        }
        tokio::select! {
            _ = tokio::time::sleep(std::time::Duration::from_secs(600)) => {}
            _ = state.sync_wake.notified() => {
                // Coalesce rapid updates (e.g. multi-turn talk or consecutive upgrades)
                // into a single push after a short quiet period.
                let deadline = tokio::time::Instant::now() + std::time::Duration::from_secs(30);
                loop {
                    let quiet = tokio::time::sleep(std::time::Duration::from_secs(8));
                    tokio::select! {
                        _ = quiet => break,
                        _ = tokio::time::sleep_until(deadline) => break,
                        _ = state.sync_wake.notified() => {}
                    }
                }
            }
        }
    }
}
