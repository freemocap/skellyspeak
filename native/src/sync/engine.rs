//! Sync state (`sync.json`) and push/pull orchestration over Google Drive.
//!
//! File naming in `appDataFolder`: `<shared_id>.<device_id>.<part>` where `<part>`
//! is `now` or a Monday week key `YYYY-MM-DD`. Because Drive has no conditional
//! write, each device writes only its own files and never overwrites another's.
use super::drive::{DriveClient, Listed};
use super::lock;
use crate::model::{AppError, ErrorCode, Result};
use crate::storage::device::{self, platform_kind};
use crate::storage::join::{
    self,
    small::{self, Part, SaveSummary},
};
use crate::storage::store::{SCHEMA_VERSION, Store, prepare_private_directory};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{Instant, SystemTime, UNIX_EPOCH};
use ts_rs::TS;
use uuid::Uuid;

pub(crate) const SYNC_FILE: &str = "sync.json";
const MAX_CLOCK_SKEW_SECS: u64 = 10 * 60;

#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DeviceSyncInfo {
    pub device: String,
    pub kind: String,
    #[ts(type = "number")]
    pub last_seen_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SyncStatus {
    pub enabled: bool,
    pub account: Option<String>,
    pub shared_id: String,
    #[ts(type = "number | null")]
    pub last_sync_ms: Option<i64>,
    pub last_error: Option<String>,
    pub needs_update: bool,
    pub devices: Vec<DeviceSyncInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RemoteSavePreview {
    pub shared_id: String,
    pub save_name: String,
    pub device: String,
    pub kind: String,
    pub summary: SaveSummary,
    #[ts(type = "number")]
    pub made_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SavedToFile {
    pub path: Option<String>,
    pub file_name: String,
    #[ts(type = "number")]
    pub bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FileSavePreview {
    pub token: String,
    pub from: small::SentFrom,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DriveConnectResult {
    pub account: String,
    pub remote_saves: Vec<RemoteSavePreview>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SyncConfig {
    pub version: u32,
    pub enabled: bool,
    pub account: Option<String>,
    pub shared_id: String,
    #[serde(default)]
    pub sent: BTreeMap<String, String>,
    #[serde(default)]
    pub seen: BTreeMap<String, String>,
    #[serde(default)]
    pub known_ids: BTreeMap<String, String>,
    #[serde(default)]
    pub last_sync_ms: Option<i64>,
    #[serde(default)]
    pub last_error: Option<String>,
    #[serde(default)]
    pub needs_update: bool,
    #[serde(default)]
    pub auto_sync_opted_out: bool,
    #[serde(default)]
    pub devices: BTreeMap<String, DeviceSyncInfo>,
}

impl SyncConfig {
    pub(crate) fn path(save_dir: &Path) -> PathBuf {
        save_dir.join(SYNC_FILE)
    }

    pub(crate) fn default_for(save_id: &str) -> Self {
        Self {
            version: 1,
            enabled: false,
            account: None,
            shared_id: save_id.to_owned(),
            sent: BTreeMap::new(),
            seen: BTreeMap::new(),
            known_ids: BTreeMap::new(),
            last_sync_ms: None,
            last_error: None,
            needs_update: false,
            auto_sync_opted_out: false,
            devices: BTreeMap::new(),
        }
    }

    pub(crate) fn load(save_dir: &Path, save_id: &str) -> Result<Self> {
        let p = Self::path(save_dir);
        match std::fs::read_to_string(&p) {
            Ok(raw) => serde_json::from_str(&raw).map_err(|e| {
                AppError::new(
                    ErrorCode::Storage,
                    format!("Could not read sync settings: {e}"),
                )
            }),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Self::default_for(save_id)),
            Err(e) => Err(AppError::new(
                ErrorCode::Storage,
                format!("Could not read sync settings: {e}"),
            )),
        }
    }

    pub(crate) fn write(&self, save_dir: &Path) -> Result<()> {
        prepare_private_directory(save_dir)
            .map_err(|e| AppError::new(ErrorCode::Storage, e.to_string()))?;
        let target = Self::path(save_dir);
        let temp = save_dir.join(format!(".{SYNC_FILE}.{}.tmp", Uuid::new_v4()));
        let bytes = serde_json::to_vec_pretty(self)?;
        let res = (|| -> std::io::Result<()> {
            let mut f = std::fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&temp)?;
            f.write_all(&bytes)?;
            f.sync_all()?;
            std::fs::rename(&temp, &target)
        })();
        if let Err(e) = res {
            let _ = std::fs::remove_file(&temp);
            return Err(AppError::new(
                ErrorCode::Storage,
                format!("Could not write sync settings: {e}"),
            ));
        }
        Ok(())
    }

    pub(crate) fn status(&self) -> SyncStatus {
        let mut devices: Vec<DeviceSyncInfo> = self.devices.values().cloned().collect();
        devices.sort_by_key(|a| std::cmp::Reverse(a.last_seen_ms));
        SyncStatus {
            enabled: self.enabled,
            account: self.account.clone(),
            shared_id: self.shared_id.clone(),
            last_sync_ms: self.last_sync_ms,
            last_error: self.last_error.clone(),
            needs_update: self.needs_update,
            devices,
        }
    }
}

pub(crate) struct SyncOutcome {
    pub joined_any: bool,
    pub uploaded_parts: u32,
    pub downloaded_parts: u32,
    pub needs_update: bool,
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

fn check_clock(server_time: SystemTime) -> Result<()> {
    let local = SystemTime::now();
    let diff = local
        .duration_since(server_time)
        .or_else(|_| server_time.duration_since(local))
        .unwrap_or_default();
    if diff.as_secs() > MAX_CLOCK_SKEW_SECS {
        return Err(AppError::new(
            ErrorCode::Validation,
            "The clock of this device is wrong.",
        ));
    }
    Ok(())
}

/// Discovers other saves already present in the connected Google Drive account.
pub(crate) async fn discover_remote_saves(
    drive: &DriveClient,
    access: &str,
    key: &[u8; 32],
    own_shared_id: &str,
    config: &crate::configuration::Registry,
) -> Result<Vec<RemoteSavePreview>> {
    let (listed, server_time) = drive.list(access).await?;
    check_clock(server_time)?;
    let mut by_shared: BTreeMap<String, Listed> = BTreeMap::new();
    for file in listed {
        let Some(shared) = file.properties.get("save") else {
            continue;
        };
        if shared == own_shared_id {
            continue;
        }
        let part = file.properties.get("part").map(String::as_str);
        if part == Some("now") || !by_shared.contains_key(shared) {
            by_shared.insert(shared.clone(), file);
        }
    }
    let mut previews = Vec::new();
    let tmp = small::ScratchDir::new()?;
    for (shared_id, file) in by_shared {
        if let Ok(raw) = drive.read(access, &file.id).await
            && let Ok(plain) = lock::open(key, &file.name, &raw)
            && let Ok(opened) = small::open(&plain, &tmp.path().join(&shared_id), config)
        {
            previews.push(RemoteSavePreview {
                shared_id,
                save_name: opened.from.save_name,
                device: opened.from.device,
                kind: opened.from.kind,
                summary: opened.from.summary,
                made_ms: opened.from.made_ms,
            });
        }
    }
    previews.sort_by_key(|a| std::cmp::Reverse(a.made_ms));
    Ok(previews)
}

pub(crate) struct PreparedUpload {
    pub part_key: String,
    pub file_name: String,
    pub fp: String,
    pub sealed: Vec<u8>,
    pub props: BTreeMap<String, String>,
    pub known_id: Option<String>,
}

pub(crate) struct PulledBatch {
    pub files: Vec<(Listed, Vec<u8>)>,
    pub my_device: String,
    pub needs_update: bool,
}

/// Phase 1 (async, no Store lock): list Drive, check clock & clone detection, download changed remote files.
pub(crate) async fn pull_remote(
    drive: &DriveClient,
    access: &str,
    root: &Path,
    cfg: &mut SyncConfig,
) -> Result<PulledBatch> {
    let look_start = Instant::now();
    let (listed, server_time) = drive.list(access).await?;
    check_clock(server_time)?;
    log::info!(
        "sync_looked files={} took_ms={}",
        listed.len(),
        look_start.elapsed().as_millis()
    );

    let mut my_device = device::load_or_init(root)?;

    let mut cloned = false;
    for file in &listed {
        let same_save = file.properties.get("save").map(String::as_str) == Some(&cfg.shared_id);
        let same_dev = file.properties.get("device").map(String::as_str) == Some(&my_device);
        if same_save && same_dev {
            let part = file
                .properties
                .get("part")
                .map(String::as_str)
                .unwrap_or("");
            let remote_fp = file
                .properties
                .get("fingerprint")
                .map(String::as_str)
                .unwrap_or("");
            if cfg.sent.get(part).map(String::as_str) != Some(remote_fp) {
                cloned = true;
                break;
            }
        }
    }
    if cloned {
        my_device = device::rotate(root)?;
        cfg.sent.clear();
        cfg.known_ids.clear();
    }

    let mut remote_other: Vec<Listed> = Vec::new();
    let mut needs_update = false;
    for file in listed {
        if file.properties.get("save").map(String::as_str) != Some(&cfg.shared_id) {
            continue;
        }
        let dev = file.properties.get("device").cloned().unwrap_or_default();
        let kind = file
            .properties
            .get("kind")
            .cloned()
            .unwrap_or_else(|| "windows".into());
        let made = file
            .properties
            .get("time")
            .and_then(|s| s.parse::<i64>().ok())
            .unwrap_or_else(now_ms);
        if !dev.is_empty() {
            cfg.devices
                .entry(dev.clone())
                .and_modify(|info| {
                    if made > info.last_seen_ms {
                        info.last_seen_ms = made;
                        info.kind = kind.clone();
                    }
                })
                .or_insert(DeviceSyncInfo {
                    device: dev.clone(),
                    kind,
                    last_seen_ms: made,
                });
        }
        if dev == my_device {
            cfg.known_ids.insert(file.name.clone(), file.id.clone());
            continue;
        }
        let remote_fmt = file
            .properties
            .get("format")
            .and_then(|s| s.parse::<i32>().ok())
            .unwrap_or(SCHEMA_VERSION);
        if remote_fmt > SCHEMA_VERSION {
            needs_update = true;
            continue;
        }
        let fp = file
            .properties
            .get("fingerprint")
            .map(String::as_str)
            .unwrap_or("");
        if cfg.seen.get(&file.name).map(String::as_str) != Some(fp) {
            remote_other.push(file);
        }
    }

    remote_other.sort_by_key(|f| {
        if f.properties.get("part").map(String::as_str) == Some("now") {
            0u8
        } else {
            1u8
        }
    });

    let mut files = Vec::with_capacity(remote_other.len());
    for file in remote_other {
        let sealed = drive.read(access, &file.id).await?;
        files.push((file, sealed));
    }

    Ok(PulledBatch {
        files,
        my_device,
        needs_update,
    })
}

/// Phase 2 (sync, holds Store lock briefly): decrypt & join downloaded files, then export
/// and encrypt only locally changed parts for upload.
pub(crate) fn apply_and_prepare(
    pulled: PulledBatch,
    key: &[u8; 32],
    save_name: &str,
    cfg: &mut SyncConfig,
    store: &mut Store,
) -> Result<(bool, u32, bool, String, Vec<PreparedUpload>)> {
    let had_local_content = has_local_content(store)?;
    let clean_all = cfg.sent.is_empty() && !had_local_content;
    let mut weeks_before = std::collections::BTreeSet::new();
    let mut clean_parts = std::collections::BTreeSet::new();
    if !pulled.files.is_empty() && !clean_all {
        let mut pre_parts = vec![Part::Now];
        for w in small::weeks_in(&store.connection)? {
            weeks_before.insert(w.clone());
            pre_parts.push(Part::Week(w));
        }
        for p in &pre_parts {
            let key_str = p.as_str();
            if let Some(sent_fp) = cfg.sent.get(key_str)
                && small::fingerprint(&store.connection, p)?.as_str() == sent_fp.as_str()
            {
                clean_parts.insert(key_str.to_owned());
            }
        }
    }

    let mut downloaded_parts = 0u32;
    let mut joined_any = false;
    let tmp = small::ScratchDir::new()?;

    for (file, sealed) in pulled.files {
        let dl_start = Instant::now();
        let plain = lock::open(key, &file.name, &sealed)?;
        let opened = small::open(&plain, &tmp.path().join(&file.id), &store.config)?;
        let joined = join::join(store, &opened)?;
        log::info!(
            "sync_read bytes={} rows={} took_ms={}",
            sealed.len(),
            joined.rows,
            dl_start.elapsed().as_millis()
        );
        if let Some(fp) = file.properties.get("fingerprint") {
            cfg.seen.insert(file.name.clone(), fp.clone());
        }
        downloaded_parts += 1;
        if joined.rows > 0 {
            joined_any = true;
        }
    }

    let mut parts_to_check = vec![Part::Now];
    for w in small::weeks_in(&store.connection)? {
        parts_to_check.push(Part::Week(w));
    }

    if downloaded_parts > 0 {
        for p in &parts_to_check {
            let key_str = p.as_str();
            let arrived_only_from_remote = matches!(p, Part::Week(w) if !weeks_before.contains(w));
            if clean_all || clean_parts.contains(key_str) || arrived_only_from_remote {
                let fp = small::fingerprint(&store.connection, p)?;
                cfg.sent.insert(key_str.to_owned(), fp);
            }
        }
    }

    let ts = now_ms();
    let mut uploads = Vec::new();
    for part in parts_to_check {
        let part_key = part.as_str().to_owned();
        let fp = small::fingerprint(&store.connection, &part)?;
        if cfg.sent.get(&part_key).map(String::as_str) == Some(fp.as_str()) {
            continue;
        }
        let plain = small::write(store, &part, &pulled.my_device, save_name)?;
        let file_name = format!("{}.{}.{}", cfg.shared_id, pulled.my_device, part_key);
        let sealed = lock::seal(key, &file_name, &plain)?;
        let mut props = BTreeMap::new();
        props.insert("save".into(), cfg.shared_id.clone());
        props.insert("device".into(), pulled.my_device.clone());
        props.insert("kind".into(), platform_kind().into());
        props.insert("part".into(), part_key.clone());
        props.insert("fingerprint".into(), fp.clone());
        props.insert("format".into(), SCHEMA_VERSION.to_string());
        props.insert("time".into(), ts.to_string());
        let known_id = cfg.known_ids.get(&file_name).cloned();
        uploads.push(PreparedUpload {
            part_key,
            file_name,
            fp,
            sealed,
            props,
            known_id,
        });
    }

    Ok((
        joined_any,
        downloaded_parts,
        pulled.needs_update,
        pulled.my_device,
        uploads,
    ))
}

/// Phase 3 (async, no Store lock): upload encrypted parts to Drive and persist `sync.json`.
#[allow(clippy::too_many_arguments)]
pub(crate) async fn push_prepared(
    drive: &DriveClient,
    access: &str,
    save_dir: &Path,
    my_device: String,
    joined_any: bool,
    downloaded_parts: u32,
    needs_update: bool,
    uploads: Vec<PreparedUpload>,
    cfg: &mut SyncConfig,
) -> Result<SyncOutcome> {
    let mut uploaded_parts = 0u32;
    for up in uploads {
        let up_start = Instant::now();
        let len = up.sealed.len();
        let drive_id = drive
            .write(
                access,
                up.known_id.as_deref(),
                &up.file_name,
                &up.props,
                up.sealed,
            )
            .await?;
        log::info!(
            "sync_sent part={} bytes={} took_ms={}",
            up.part_key,
            len,
            up_start.elapsed().as_millis()
        );
        cfg.known_ids.insert(up.file_name, drive_id);
        cfg.sent.insert(up.part_key, up.fp);
        uploaded_parts += 1;
    }

    let ts = now_ms();
    cfg.devices.insert(
        my_device.clone(),
        DeviceSyncInfo {
            device: my_device,
            kind: platform_kind().into(),
            last_seen_ms: ts,
        },
    );
    cfg.last_sync_ms = Some(ts);
    cfg.needs_update = needs_update;
    cfg.last_error = if needs_update {
        Some("Update SkellySpeak on this device.".into())
    } else {
        None
    };
    cfg.write(save_dir)?;

    Ok(SyncOutcome {
        joined_any,
        uploaded_parts,
        downloaded_parts,
        needs_update,
    })
}

/// Convenience wrapper for tests running all three phases sequentially.
#[cfg(test)]
#[allow(clippy::too_many_arguments)]
pub(crate) async fn sync_once(
    drive: &DriveClient,
    access: &str,
    key: &[u8; 32],
    root: &Path,
    save_dir: &Path,
    save_name: &str,
    cfg: &mut SyncConfig,
    store: &mut Store,
) -> Result<SyncOutcome> {
    let pulled = pull_remote(drive, access, root, cfg).await?;
    let (joined_any, downloaded_parts, needs_update, my_device, uploads) =
        apply_and_prepare(pulled, key, save_name, cfg, store)?;
    push_prepared(
        drive,
        access,
        save_dir,
        my_device,
        joined_any,
        downloaded_parts,
        needs_update,
        uploads,
        cfg,
    )
    .await
}

fn has_local_content(store: &Store) -> Result<bool> {
    // True if the workspace already holds learner-created content before joining remote files.
    let has = store.connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM turns WHERE NOT EXISTS(SELECT 1 FROM received_turns r WHERE r.turn_id=turns.id))
             OR EXISTS(SELECT 1 FROM saved_topics)
             OR EXISTS(SELECT 1 FROM villages WHERE town_xp > 0 OR town_level > 1)
             OR EXISTS(SELECT 1 FROM drill_attempts)
             OR EXISTS(SELECT 1 FROM gym_rounds)
             OR EXISTS(SELECT 1 FROM cafe_shifts)
             OR EXISTS(SELECT 1 FROM garden_rounds)
             OR EXISTS(SELECT 1 FROM square_rounds)",
        [],
        |r| r.get::<_, bool>(0),
    )?;
    Ok(has)
}

/// Deletes every file in Google Drive belonging to `shared_id`.
pub(crate) async fn delete_remote_copies(
    drive: &DriveClient,
    access: &str,
    shared_id: &str,
) -> Result<u32> {
    let (listed, _) = drive.list(access).await?;
    let mut deleted = 0u32;
    for file in listed {
        if file.properties.get("save").map(String::as_str) == Some(shared_id) {
            drive.delete(access, &file.id).await?;
            deleted += 1;
        }
    }
    Ok(deleted)
}
