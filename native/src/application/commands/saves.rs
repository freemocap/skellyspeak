//! Native commands for creating, listing, switching, renaming, and deleting save slots.
use super::*;
use crate::storage::saves::{
    AppSettings, SaveList, SaveManifest, SaveRecord, SaveSlot, build_save_list, remove_save_files,
};
use std::path::Path;

fn ensure_not_recording(state: &Application) -> Result<()> {
    let capturing = state
        .capture
        .lock()
        .map_err(|_| crate::diagnostics::failures::poisoned(internal()))?
        .is_some();
    let listening = state
        .listening
        .lock()
        .map_err(|_| crate::diagnostics::failures::poisoned(internal()))?
        .is_some();
    let testing = state
        .microphone_test
        .lock()
        .map_err(|_| crate::diagnostics::failures::poisoned(internal()))?
        .is_some();
    if capturing || listening || testing {
        return Err(AppError::new(
            ErrorCode::Conflict,
            "Stop recording before switching saves.",
        ));
    }
    Ok(())
}

fn require_root(state: &Application) -> Result<&Path> {
    state.app_data_dir().ok_or_else(|| {
        AppError::new(
            ErrorCode::Storage,
            "Save management is unavailable for this workspace.",
        )
    })
}

fn close_ai_window(app: Option<&tauri::AppHandle>) {
    if let Some(app) = app
        && let Some(window) = app.get_webview_window("ai")
    {
        let _ = window.close();
    }
}

/// Opens `target`, syncs app-level settings into it, swaps it into `Application`,
/// and closes the previous save cleanly. If opening `target` fails, the current
/// save stays open and unchanged.
fn activate_save(
    state: &Arc<Application>,
    root: &Path,
    target: &SaveRecord,
    on_activated: impl FnOnce() -> Result<()>,
) -> Result<()> {
    ensure_not_recording(state)?;
    state
        .auth_epoch
        .fetch_add(1, std::sync::atomic::Ordering::SeqCst);
    let _ = state.flush_content();

    let ownership = state.root_ownership().ok_or_else(|| {
        AppError::new(
            ErrorCode::Conflict,
            "Workspace ownership is unavailable. Close other instances and restart.",
        )
    })?;
    let db_path = target.db_path(root);
    if let Some(parent) = db_path.parent() {
        store::prepare_private_directory(parent)
            .map_err(|e| AppError::new(ErrorCode::Storage, e.to_string()))?;
    }

    let unchecked = state.with_readers_closed(|stores| {
        if let Some(current) = stores.as_ref()
            && let Ok(settings) = AppSettings::from_store(current)
        {
            let _ = settings.write(root);
        }
        let mut next =
            Store::open_with_shared(&db_path, ownership.clone(), credentials::index_path(root))?;
        match AppSettings::load(root)? {
            Some(app_settings) => app_settings.apply_to_store(&mut next)?,
            None => {
                let app_settings = AppSettings::from_store(&next)?;
                app_settings.write(root)?;
            }
        }
        next.prepare_chat()?;
        on_activated()?;

        let session_id = next.session_id.clone();
        let published = next.connection.total_changes();
        let unchecked = next.unchecked;

        let previous = stores.take();
        drop(previous);
        state.clear_runtime_state();
        *stores = Some(next);
        state.set_active_session(Some(session_id), published);
        if let Ok(mut refusal) = state.refusal.lock() {
            *refusal = None;
        }
        if let Ok(mut fatal) = state.fatal.lock() {
            *fatal = None;
        }
        Ok(unchecked)
    })?;

    let _ = state.recover_credential_cleanup_with(credentials::remove);
    if unchecked {
        crate::application::scheduler::check_later(state);
    }
    state.scheduler_wake.notify_waiters();
    state.conversation_changed.notify_waiters();
    Ok(())
}

pub(super) fn list_saves_sync(state: &Application) -> Result<SaveList> {
    let _op = state
        .save_operations
        .lock()
        .map_err(|_| crate::diagnostics::failures::poisoned(internal()))?;
    let root = require_root(state)?;
    let manifest = SaveManifest::load_or_init(root)?;
    let stores = state
        .store
        .lock()
        .map_err(|_| crate::diagnostics::failures::poisoned(internal()))?;
    Ok(build_save_list(root, &manifest, stores.as_ref()))
}

pub(super) fn create_save_sync(state: &Arc<Application>, name: Option<String>) -> Result<SaveSlot> {
    let _op = state
        .save_operations
        .lock()
        .map_err(|_| crate::diagnostics::failures::poisoned(internal()))?;
    let root = require_root(state)?;
    let mut manifest = SaveManifest::load_or_init(root)?;
    let candidate = manifest.create(root, name.as_deref())?;
    let result = activate_save(state, root, &candidate, || Ok(()));
    if let Err(error) = result {
        // Roll back the newly created manifest entry and empty folder if opening failed.
        let _ = manifest.remove(root, &candidate.id);
        let _ = remove_save_files(root, &candidate);
        return Err(error);
    }
    let stores = state
        .store
        .lock()
        .map_err(|_| crate::diagnostics::failures::poisoned(internal()))?;
    let list = build_save_list(root, &manifest, stores.as_ref());
    list.saves
        .into_iter()
        .find(|s| s.id == candidate.id)
        .ok_or_else(internal)
}

pub(super) fn switch_save_sync(state: &Arc<Application>, save_id: &str) -> Result<SaveSlot> {
    let _op = state
        .save_operations
        .lock()
        .map_err(|_| crate::diagnostics::failures::poisoned(internal()))?;
    let root = require_root(state)?;
    let mut manifest = SaveManifest::load_or_init(root)?;
    let target = manifest.find(save_id)?.clone();
    let already_open = manifest.active_id == target.id
        && state
            .store
            .lock()
            .map_err(|_| crate::diagnostics::failures::poisoned(internal()))?
            .is_some();
    if !already_open {
        activate_save(state, root, &target, || {
            manifest.touch_active(root, &target.id)?;
            Ok(())
        })?;
    } else {
        manifest.touch_active(root, &target.id)?;
    }
    let stores = state
        .store
        .lock()
        .map_err(|_| crate::diagnostics::failures::poisoned(internal()))?;
    let list = build_save_list(root, &manifest, stores.as_ref());
    list.saves
        .into_iter()
        .find(|s| s.id == target.id)
        .ok_or_else(internal)
}

pub(super) fn rename_save_sync(state: &Application, save_id: &str, name: &str) -> Result<SaveList> {
    let _op = state
        .save_operations
        .lock()
        .map_err(|_| crate::diagnostics::failures::poisoned(internal()))?;
    let root = require_root(state)?;
    let mut manifest = SaveManifest::load_or_init(root)?;
    manifest.rename(root, save_id, name)?;
    let stores = state
        .store
        .lock()
        .map_err(|_| crate::diagnostics::failures::poisoned(internal()))?;
    Ok(build_save_list(root, &manifest, stores.as_ref()))
}

pub(super) fn delete_save_sync(
    state: &Arc<Application>,
    save_id: &str,
) -> Result<(SaveList, bool)> {
    let _op = state
        .save_operations
        .lock()
        .map_err(|_| crate::diagnostics::failures::poisoned(internal()))?;
    let root = require_root(state)?;
    let mut manifest = SaveManifest::load_or_init(root)?;
    if manifest.saves.len() <= 1 {
        return Err(AppError::new(
            ErrorCode::Validation,
            "Create another save before deleting the last one.",
        ));
    }
    let deleting_active = manifest.active_id == save_id;
    let removed = if deleting_active {
        let fallback = manifest
            .saves
            .iter()
            .filter(|s| s.id != save_id)
            .max_by(|a, b| a.last_played_at.cmp(&b.last_played_at))
            .ok_or_else(internal)?
            .clone();
        let mut removed_record = None;
        activate_save(state, root, &fallback, || {
            let (rec, _) = manifest.remove(root, save_id)?;
            manifest.touch_active(root, &fallback.id)?;
            removed_record = Some(rec);
            Ok(())
        })?;
        removed_record.ok_or_else(internal)?
    } else {
        let (rec, _) = manifest.remove(root, save_id)?;
        rec
    };
    remove_save_files(root, &removed)?;
    let stores = state
        .store
        .lock()
        .map_err(|_| crate::diagnostics::failures::poisoned(internal()))?;
    Ok((
        build_save_list(root, &manifest, stores.as_ref()),
        deleting_active,
    ))
}

#[tauri::command]
pub(in crate::application) async fn list_saves(
    state: tauri::State<'_, Arc<Application>>,
) -> Result<SaveList> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || list_saves_sync(&state))
        .await
        .map_err(|cause| crate::diagnostics::failures::join(&cause, "saves_list", internal()))?
}

#[tauri::command]
pub(in crate::application) async fn create_save(
    app: tauri::AppHandle,
    state: tauri::State<'_, Arc<Application>>,
    name: Option<String>,
) -> Result<SaveSlot> {
    let state = state.inner().clone();
    let slot = tauri::async_runtime::spawn_blocking(move || create_save_sync(&state, name))
        .await
        .map_err(|cause| {
            crate::diagnostics::failures::join(&cause, "saves_create", internal())
        })??;
    close_ai_window(Some(&app));
    Ok(slot)
}

#[tauri::command]
pub(in crate::application) async fn switch_save(
    app: tauri::AppHandle,
    state: tauri::State<'_, Arc<Application>>,
    save_id: String,
) -> Result<SaveSlot> {
    let state = state.inner().clone();
    let slot = tauri::async_runtime::spawn_blocking(move || switch_save_sync(&state, &save_id))
        .await
        .map_err(|cause| {
            crate::diagnostics::failures::join(&cause, "saves_switch", internal())
        })??;
    close_ai_window(Some(&app));
    Ok(slot)
}

#[tauri::command]
pub(in crate::application) async fn rename_save(
    state: tauri::State<'_, Arc<Application>>,
    save_id: String,
    name: String,
) -> Result<SaveList> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || rename_save_sync(&state, &save_id, &name))
        .await
        .map_err(|cause| crate::diagnostics::failures::join(&cause, "saves_rename", internal()))?
}

#[tauri::command]
pub(in crate::application) async fn delete_save(
    app: tauri::AppHandle,
    state: tauri::State<'_, Arc<Application>>,
    save_id: String,
) -> Result<SaveList> {
    let state = state.inner().clone();
    let (list, switched) =
        tauri::async_runtime::spawn_blocking(move || delete_save_sync(&state, &save_id))
            .await
            .map_err(|cause| {
                crate::diagnostics::failures::join(&cause, "saves_delete", internal())
            })??;
    if switched {
        close_ai_window(Some(&app));
    }
    Ok(list)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn create_switch_rename_and_delete_saves_preserve_isolation_and_share_app_settings() {
        let dir = tempfile::tempdir().unwrap();
        let app = Application::start_in_directory(dir.path(), None);
        assert!(app.refusal().is_none());

        let initial = list_saves_sync(&app).unwrap();
        assert_eq!(initial.saves.len(), 1);
        let first_id = initial.active_id.clone();

        // Update an app-level setting (model + theme) and a per-save setting (my_languages + onboarding) in Save 1.
        {
            let mut store = app.lock().unwrap();
            let cfg = store.connection_config().unwrap();
            store
                .set_models(
                    cfg.revision,
                    "custom/std",
                    "custom/fast",
                    &cfg.audio,
                    model::AssessmentAdapter::JevChoice,
                )
                .unwrap();
            let snap = store.snapshot().unwrap();
            let mut prefs = snap.learner.preferences;
            prefs.theme = model::Theme::Dark;
            prefs.my_languages = vec!["japanese".into()];
            prefs.onboarding = model::OnboardingStatus::Completed;
            prefs.onboarding_required = false;
            let session_id = store.session_id.clone();
            store
                .execute(Command {
                    session_id,
                    action_id: uuid::Uuid::new_v4().to_string(),
                    action: model::Action::UpdateLearner {
                        expected_revision: snap.learner.revision,
                        name: "Hero 1".into(),
                        preferences: prefs,
                    },
                })
                .unwrap();
            app.sync_app_settings_from(&store);
        }

        // Create Save 2 — inherits app-level settings (model + theme) but starts fresh on onboarding & languages.
        let second = create_save_sync(&app, Some("Arabic run".into())).unwrap();
        assert_eq!(second.name, "Arabic run");
        assert!(second.active);
        assert!(!second.started);
        {
            let store = app.lock().unwrap();
            assert_eq!(
                store.connection_config().unwrap().standard_model,
                "custom/std"
            );
            let snap = store.snapshot().unwrap();
            assert_eq!(snap.learner.preferences.theme, model::Theme::Dark);
            assert!(snap.learner.preferences.onboarding_required);
            assert!(snap.learner.preferences.my_languages.is_empty());
        }

        // Change an app-level setting in Save 2 and switch back to Save 1.
        {
            let mut store = app.lock().unwrap();
            let cfg = store.connection_config().unwrap();
            store
                .set_models(
                    cfg.revision,
                    "custom/std-v2",
                    "custom/fast",
                    &cfg.audio,
                    model::AssessmentAdapter::JevChoice,
                )
                .unwrap();
            app.sync_app_settings_from(&store);
        }

        let back = switch_save_sync(&app, &first_id).unwrap();
        assert_eq!(back.id, first_id);
        assert!(back.started);
        {
            let store = app.lock().unwrap();
            // Save 1 picked up the new app-level model AND kept its own languages & name.
            assert_eq!(
                store.connection_config().unwrap().standard_model,
                "custom/std-v2"
            );
            let snap = store.snapshot().unwrap();
            assert_eq!(snap.learner.name, "Hero 1");
            assert_eq!(snap.learner.preferences.my_languages, vec!["japanese"]);
        }

        // Rename Save 1, then delete Save 2.
        let renamed = rename_save_sync(&app, &first_id, "Main save").unwrap();
        assert_eq!(
            renamed
                .saves
                .iter()
                .find(|s| s.id == first_id)
                .unwrap()
                .name,
            "Main save"
        );
        let (after_delete, switched) = delete_save_sync(&app, &second.id).unwrap();
        assert!(!switched);
        assert_eq!(after_delete.saves.len(), 1);
        assert_eq!(after_delete.active_id, first_id);
    }

    #[test]
    fn switching_to_a_healthy_save_recovers_from_a_refused_save() {
        let dir = tempfile::tempdir().unwrap();
        let app = Application::start_in_directory(dir.path(), None);
        let first_id = list_saves_sync(&app).unwrap().active_id;
        let second = create_save_sync(&app, Some("Corruptible".into())).unwrap();
        drop(app);

        // Corrupt the active save's database file on disk.
        let corrupt_db = dir
            .path()
            .join(crate::storage::saves::SAVES_DIR)
            .join(&second.id)
            .join(store::WORKSPACE_FILE);
        std::fs::write(&corrupt_db, b"corrupted").unwrap();

        // Relaunch: active save is refused, yet list_saves still works and switching to Save 1 recovers!
        let app = Application::start_in_directory(dir.path(), None);
        assert!(app.refusal().is_some());
        let list = list_saves_sync(&app).unwrap();
        assert_eq!(list.saves.len(), 2);
        assert!(
            list.saves
                .iter()
                .find(|s| s.id == second.id)
                .unwrap()
                .unreadable
        );

        let recovered = switch_save_sync(&app, &first_id).unwrap();
        assert_eq!(recovered.id, first_id);
        assert!(app.refusal().is_none());
        assert!(app.lock().is_ok());
    }
}
