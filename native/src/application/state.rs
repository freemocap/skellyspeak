use super::*;

pub(crate) struct Application {
    pub(super) scheduler_idle: Mutex<super::scheduler::Idle>,
    pub(super) conversation_reads: Mutex<super::conversation_reads::Cache>,
    pub(super) conversation_told: Mutex<super::conversation_reads::Told>,
    inspection_cache: Mutex<super::response_cache::Cache>,
    pub(super) learning_reads: Mutex<super::learning_reads::Cache>,
    #[cfg(feature = "workflow-capture")]
    pub(super) local_timings: super::local_timing::Measurements,
    /// Which change of the workspace was the last, for whoever only wants to know whether there was one.
    published: std::sync::atomic::AtomicU64,
    /// Who the workspace belongs to while it is open.
    session: std::sync::RwLock<Option<String>>,
    /// Application data root when running with multi-save management.
    app_data_dir: Option<std::path::PathBuf>,
    /// Root process lock retained across workspace switches and refusals.
    root_ownership: Mutex<Option<crate::storage::store::WorkspaceOwnership>>,
    /// Serializes save-slot mutations (create, switch, rename, delete).
    pub(super) save_operations: Mutex<()>,
    pub(super) readers: super::readers::Readers,
    /// The window, once there is one.
    pub(super) window: std::sync::OnceLock<tauri::AppHandle>,
    /// What a window would have been told.
    #[cfg(test)]
    pub(crate) announced: tokio::sync::broadcast::Sender<(String, serde_json::Value)>,
    /// Requests and answers on their way into the workspace.
    pub(super) content: super::content::Waiting,
    /// Requests that were allowed in the moment in which their step was taken.
    pub(super) handed_over: super::graph_execution::HandedOver,
    pub(super) snapshots: Mutex<super::snapshot_reads::Cache>,
    pub(crate) timings: super::turn_timing::Timings,
    pub(super) resources: super::resources::Resources,
    pub(super) housekeeping: super::housekeeping::Failed,
    pub(super) scheduler_wake: tokio::sync::Notify,
    pub(super) conversation_changed: tokio::sync::Notify,
    /// Protected reports whose storage acknowledgement failed. Never diagnostics
    /// and never automatically resubmitted; reset explicitly clears this buffer.
    pub(super) graph_reports: Mutex<Vec<crate::ai::graph::InvocationReport>>,
    pub(super) reading_pending: crate::ai::results::pending::Registry<crate::ai::results::Retained>,
    pub(super) transcription_pending:
        crate::ai::results::pending::Registry<crate::ai::results::Retained>,
    pub(super) speech_streams: Mutex<crate::speech::stream_delivery::Registry>,
    pub(super) native_transcription_hosts: Mutex<super::native_transcription::Hosts>,
    pub(super) native_speech_hosts: Mutex<super::native_speech::Hosts>,
    pub(super) native_audio_slots: tokio::sync::Semaphore,
    pub(super) speech_pending: crate::ai::results::pending::Registry<crate::ai::results::Retained>,
    pub(super) reading: crate::language::reading::Registry,
    /// Rounds on a square that can begin at once.
    pub(crate) square: crate::world::square::Waiting,
    pub(crate) admission: admission::Admission,
    pub(super) generations: generation::Registry,
    pub(crate) listening: Mutex<Option<Arc<crate::speech::recording::continuous::Session>>>,
    pub(crate) microphone_test: Mutex<Option<crate::speech::recording::microphone_test::Session>>,
    pub(crate) capture: Mutex<Option<voice::Recording>>,
    /// Current manual take identity and its failed audio, if available for Retry.
    pub(crate) failed_take: Mutex<voice::RetryTake>,
    pub(crate) last_take: crate::speech::recording::last_take::LastTake,
    pub(crate) store: Mutex<Option<Store>>,
    /// Why the workspace could not be opened at startup. Commands report it
    /// rather than a generic failure, and the window stays open so the reason
    /// reaches the screen and the reset stays reachable.
    pub(super) refusal: Mutex<Option<AppError>>,
    /// A cleanup a previous reset recorded that this launch could not finish.
    pub(super) cleanup: Mutex<Option<AppError>>,
    pub(super) credential_cleanup: Mutex<Option<AppError>>,
    pub(super) credential_operations: Mutex<()>,
    pub(super) fatal: Mutex<Option<AppError>>,
    pub(super) signing_in: tokio::sync::Mutex<()>,
    pub(super) syncing: tokio::sync::Mutex<()>,
    pub(super) sync_wake: tokio::sync::Notify,
    pub(super) auth_epoch: std::sync::atomic::AtomicU64,
    /// What the servers in use have said about themselves.
    pub(super) servers: crate::ai::transport::servers::Servers,
    /// The AI View's place, kept while it moves between the panel and its window.
    pub(super) ai_view_selection: Mutex<Option<crate::model::AiViewSelection>>,
}
pub(crate) struct StoreGuard<'a> {
    store: Option<MutexGuard<'a, Option<Store>>>,
    published: &'a std::sync::atomic::AtomicU64,
    held: crate::diagnostics::meter::Held,
    #[cfg(feature = "workflow-capture")]
    timing: Option<super::local_timing::Pending<'a>>,
}
impl Deref for StoreGuard<'_> {
    type Target = Store;
    fn deref(&self) -> &Self::Target {
        self.store
            .as_ref()
            .expect("store guard released")
            .as_ref()
            .expect("application store is unavailable")
    }
}
impl DerefMut for StoreGuard<'_> {
    fn deref_mut(&mut self) -> &mut Self::Target {
        self.store
            .as_mut()
            .expect("store guard released")
            .as_mut()
            .expect("application store is unavailable")
    }
}
impl Drop for StoreGuard<'_> {
    fn drop(&mut self) {
        if let Some(store) = self.store.as_deref().and_then(Option::as_ref) {
            let changes = store.connection.total_changes();
            self.published
                .store(changes, std::sync::atomic::Ordering::Release);
        }
        #[cfg(feature = "workflow-capture")]
        let released = std::time::Instant::now();
        drop(self.store.take());
        self.held.released();
        #[cfg(feature = "workflow-capture")]
        if let Some(timing) = self.timing.take() {
            timing.released(released);
        }
    }
}
impl Application {
    pub(crate) fn inspect_cached<T: serde::Serialize + serde::de::DeserializeOwned>(
        &self,
        key: String,
        read: impl FnOnce() -> Result<T>,
    ) -> Result<T> {
        let cached = self
            .inspection_cache
            .lock()
            .map_err(|_| internal())?
            .get(&key);
        if let Some(bytes) = cached {
            return Ok(serde_json::from_slice(&bytes)?);
        }
        let value = read()?;
        let bytes = serde_json::to_vec(&value)?;
        self.inspection_cache
            .lock()
            .map_err(|_| internal())?
            .insert(key, bytes);
        Ok(value)
    }
    pub(crate) fn request_sync(&self) {
        self.sync_wake.notify_one();
    }

    pub(crate) fn clear_graph_reports(&self) {
        *self
            .learning_reads
            .lock()
            .unwrap_or_else(|p| p.into_inner()) = Default::default();
        *self
            .scheduler_idle
            .lock()
            .unwrap_or_else(|p| p.into_inner()) = Default::default();
        *self
            .conversation_reads
            .lock()
            .unwrap_or_else(|p| p.into_inner()) = Default::default();
        *self
            .conversation_told
            .lock()
            .unwrap_or_else(|p| p.into_inner()) = Default::default();
        *self
            .inspection_cache
            .lock()
            .unwrap_or_else(|p| p.into_inner()) = Default::default();
        *self.snapshots.lock().unwrap_or_else(|p| p.into_inner()) = Default::default();
        self.last_take.forget();
        self.graph_reports
            .lock()
            .unwrap_or_else(|poison| poison.into_inner())
            .clear();
    }

    /// Open the workspace without ever aborting the launch. A refused database is
    /// an ordinary outcome, and it has to reach a screen that can reset it.
    /// `cleanup` is the failure, if any, of finishing a previous reset; the caller
    /// runs that before the log sink opens, because the log directory is part of it.
    #[cfg(test)]
    pub(crate) fn recording_fixture(workspace: &std::path::Path) -> Arc<Self> {
        Self::start(workspace, None)
    }
    #[cfg(test)]
    pub(crate) fn start(workspace: &std::path::Path, cleanup: Option<AppError>) -> Arc<Self> {
        let (store, refusal) = match Store::open(workspace) {
            Ok(store) => (Some(store), None),
            Err(error) => (None, Some(error)),
        };
        let root_ownership = store.as_ref().map(Store::ownership);
        Self::from_opened(None, root_ownership, store, refusal, cleanup)
    }

    pub(crate) fn start_in_directory(
        app_data_dir: &std::path::Path,
        cleanup: Option<AppError>,
    ) -> Arc<Self> {
        let root_lock_path = app_data_dir.join(store::WORKSPACE_FILE);
        let ownership = match store::WorkspaceOwnership::acquire_soon(&root_lock_path) {
            Ok(ownership) => ownership,
            Err(error) => {
                return Self::from_opened(
                    Some(app_data_dir.to_path_buf()),
                    None,
                    None,
                    Some(error),
                    cleanup,
                );
            }
        };
        let opened = (|| -> Result<Store> {
            let manifest = crate::storage::saves::SaveManifest::load_or_init(app_data_dir)?;
            let active = manifest.active()?;
            let db_path = active.db_path(app_data_dir);
            if let Some(parent) = db_path.parent() {
                store::prepare_private_directory(parent)
                    .map_err(|e| AppError::new(ErrorCode::Storage, e.to_string()))?;
            }
            let mut store = Store::open_with_shared(
                &db_path,
                ownership.clone(),
                credentials::index_path(app_data_dir),
            )?;
            match crate::storage::saves::AppSettings::load(app_data_dir)? {
                Some(app_settings) => {
                    app_settings.apply_to_store(&mut store)?;
                }
                None => {
                    let app_settings = crate::storage::saves::AppSettings::from_store(&store)?;
                    app_settings.write(app_data_dir)?;
                }
            }
            Ok(store)
        })();
        let (store, refusal) = match opened {
            Ok(store) => (Some(store), None),
            Err(error) => (None, Some(error)),
        };
        Self::from_opened(
            Some(app_data_dir.to_path_buf()),
            Some(ownership),
            store,
            refusal,
            cleanup,
        )
    }

    fn from_opened(
        app_data_dir: Option<std::path::PathBuf>,
        root_ownership: Option<store::WorkspaceOwnership>,
        store: Option<Store>,
        refusal: Option<AppError>,
        cleanup: Option<AppError>,
    ) -> Arc<Self> {
        let mut session = None;
        let mut published = 0;
        if let Some(store) = &store {
            session = Some(store.session_id.clone());
            published = store.connection.total_changes();
        }
        Arc::new(Self {
            published: published.into(),
            session: std::sync::RwLock::new(session),
            app_data_dir,
            root_ownership: Mutex::new(root_ownership),
            save_operations: Mutex::new(()),
            readers: Default::default(),
            window: Default::default(),
            #[cfg(test)]
            announced: tokio::sync::broadcast::channel(256).0,
            content: Default::default(),
            handed_over: Default::default(),
            snapshots: Default::default(),
            timings: Default::default(),
            resources: Default::default(),
            housekeeping: Default::default(),
            scheduler_idle: Default::default(),
            conversation_reads: Default::default(),
            conversation_told: Default::default(),
            inspection_cache: Default::default(),
            learning_reads: Default::default(),
            #[cfg(feature = "workflow-capture")]
            local_timings: Default::default(),
            scheduler_wake: Default::default(),
            conversation_changed: Default::default(),
            graph_reports: Mutex::new(Vec::new()),
            speech_streams: Default::default(),
            speech_pending: Default::default(),
            native_transcription_hosts: Default::default(),
            native_speech_hosts: Default::default(),
            native_audio_slots: tokio::sync::Semaphore::new(
                crate::speech::delivery::DELIVERY_ENTRIES,
            ),
            transcription_pending: Default::default(),
            reading_pending: Default::default(),
            admission: admission::Admission::new(),
            reading: Default::default(),
            generations: generation::Registry::default(),
            square: Default::default(),
            microphone_test: Mutex::new(None),
            capture: Mutex::new(None),
            failed_take: Default::default(),
            last_take: Default::default(),
            listening: Mutex::new(None),
            store: Mutex::new(store),
            refusal: Mutex::new(refusal),
            cleanup: Mutex::new(cleanup),
            credential_cleanup: Mutex::new(None),
            credential_operations: Mutex::new(()),
            fatal: Mutex::new(None),
            signing_in: tokio::sync::Mutex::new(()),
            syncing: tokio::sync::Mutex::new(()),
            sync_wake: Default::default(),
            auth_epoch: std::sync::atomic::AtomicU64::new(0),
            servers: Default::default(),
            ai_view_selection: Mutex::new(None),
        })
    }
    fn snapshot_error(slot: &Mutex<Option<AppError>>) -> Option<AppError> {
        match slot.lock() {
            Ok(value) => value.clone(),
            Err(_) => {
                let error = crate::diagnostics::failures::poisoned(internal());
                crate::diagnostics::failures::report("startup_state", &error);
                Some(error)
            }
        }
    }
    pub(super) fn refusal(&self) -> Option<AppError> {
        Self::snapshot_error(&self.refusal)
    }
    pub(super) fn startup_state(&self) -> StartupState {
        StartupState {
            refusal: self.refusal(),
            cleanup: Self::snapshot_error(&self.cleanup),
            credential_cleanup: Self::snapshot_error(&self.credential_cleanup),
        }
    }
    /// The state of the workspace after everything that has been written and is not being written still.
    pub(super) fn version(&self) -> Result<super::workspace_version::Version> {
        self.available()?;
        let session = self
            .session
            .read()
            .map_err(|_| crate::diagnostics::failures::poisoned(internal()))?
            .clone()
            .ok_or_else(|| {
                let refusal = self.refusal.lock().ok().and_then(|error| error.clone());
                refusal.unwrap_or_else(internal)
            })?;
        Ok(super::workspace_version::Version {
            session,
            changes: self.published.load(std::sync::atomic::Ordering::Acquire),
        })
    }

    pub(crate) fn app_data_dir(&self) -> Option<&std::path::Path> {
        self.app_data_dir.as_deref()
    }

    pub(crate) fn root_ownership(&self) -> Option<store::WorkspaceOwnership> {
        self.root_ownership
            .lock()
            .ok()
            .and_then(|guard| guard.clone())
    }

    /// Mirrors app-level AI config and device/display preferences to `app-settings.json`
    /// so every save shares the same login, models, and app preferences.
    pub(crate) fn sync_app_settings_from(&self, store: &Store) {
        let Some(root) = self.app_data_dir.as_deref() else {
            return;
        };
        if let Ok(settings) = crate::storage::saves::AppSettings::from_store(store) {
            let _ = settings.write(root);
        }
    }

    pub(super) fn set_active_session(&self, session_id: Option<String>, published: u64) {
        if let Ok(mut guard) = self.session.write() {
            *guard = session_id;
        }
        self.published
            .store(published, std::sync::atomic::Ordering::Release);
    }

    pub(super) fn clear_runtime_state(&self) {
        self.clear_graph_reports();
        self.start_housekeeping_anew();
        if let Ok(mut streams) = self.speech_streams.lock() {
            streams.clear();
        }
        if let Ok(mut take) = self.failed_take.lock() {
            *take = Default::default();
        }
        if let Ok(mut selection) = self.ai_view_selection.lock() {
            *selection = None;
        }
    }
    /// Whether nobody is speaking, being answered or listening, as far as the workspace knows.
    pub(super) fn is_quiet(&self) -> bool {
        let listening = |slot: &Mutex<
            Option<Arc<crate::speech::recording::continuous::Session>>,
        >| { slot.lock().is_ok_and(|session| session.is_none()) };
        let recording = self.capture.lock().is_ok_and(|slot| slot.is_none());
        recording
            && (listening(&self.listening)
                || self.scheduler_idle.lock().is_ok_and(|idle| idle.is_idle()))
    }
    /// Whether the workspace can be used at all. Asks nobody to wait.
    pub(super) fn available(&self) -> Result<()> {
        match self
            .fatal
            .lock()
            .map_err(|_| crate::diagnostics::failures::poisoned(internal()))?
            .as_ref()
        {
            Some(error) => Err(error.clone()),
            None => Ok(()),
        }
    }
    #[track_caller]
    pub(crate) fn lock(&self) -> Result<StoreGuard<'_>> {
        #[cfg(feature = "workflow-capture")]
        let started = std::time::Instant::now();
        let waiting = crate::diagnostics::meter::Waiting::begin();
        self.available()?;
        let store = self
            .store
            .lock()
            .map_err(|_| crate::diagnostics::failures::poisoned(internal()))?;
        let held = waiting.over();
        #[cfg(feature = "workflow-capture")]
        let timing = self
            .local_timings
            .acquired(std::panic::Location::caller(), started);
        if store.is_none() {
            if let Some(error) = self
                .refusal
                .lock()
                .map_err(|_| crate::diagnostics::failures::poisoned(internal()))?
                .as_ref()
            {
                return Err(error.clone());
            }
            return Err(internal());
        }
        Ok(StoreGuard {
            store: Some(store),
            published: &self.published,
            held,
            #[cfg(feature = "workflow-capture")]
            timing,
        })
    }
    pub(crate) fn credential_operation(&self) -> Result<MutexGuard<'_, ()>> {
        self.credential_operations
            .lock()
            .map_err(|_| crate::diagnostics::failures::poisoned(internal()))
    }
    fn clean_credentials_with(&self, remove: impl Fn(&str) -> Result<()>) -> Result<()> {
        loop {
            let id = self.lock()?.claim_credential_cleanup()?;
            let Some(id) = id else {
                return Ok(());
            };
            // A claimed unique ID cannot be reused while the external call blocks.
            let result = remove(&id);
            self.lock()?
                .finish_credential_cleanup(&id, result.is_ok())?;
            result?;
        }
    }
    pub(crate) fn clean_credentials(&self) -> Result<()> {
        self.clean_credentials_with(credentials::remove)
    }
    pub(super) fn recover_credential_cleanup_with(
        &self,
        remove: impl Fn(&str) -> Result<()>,
    ) -> Result<StartupState> {
        let _operation = self.credential_operation()?;
        let error = match self.clean_credentials_with(remove) {
            Ok(()) => None,
            Err(error) if error.code == ErrorCode::Credential => Some(error),
            Err(error) => return Err(error),
        };
        *self
            .credential_cleanup
            .lock()
            .map_err(|_| crate::diagnostics::failures::poisoned(internal()))? = error;
        Ok(self.startup_state())
    }
    pub(crate) fn write_credential_with<T>(
        &self,
        prepare: impl FnOnce(&mut Store) -> Result<()>,
        write: impl FnOnce(&str) -> Result<()>,
        commit: impl FnOnce(&mut Store, &str) -> Result<T>,
        remove: impl Fn(&str) -> Result<()>,
    ) -> Result<T> {
        let _credential_operation = self.credential_operation()?;
        let id = uuid::Uuid::new_v4().to_string();
        {
            let mut store = self.lock()?;
            prepare(&mut store)?;
            // Durable before the secret exists: a reset that cannot read the
            // database still has to be able to find every keychain entry.
            credentials::remember(&store.credential_index, &id)?;
            store.reserve_credential(&id)?;
        }
        let written = write(&id);
        let result = {
            let mut store = self.lock()?;
            store.credential_writes.remove(&id);
            written.and_then(|_| commit(&mut store, &id))
        };
        self.clean_credentials_with(remove)?;
        result
    }
    /// Tells the screen that something has happened. Nothing depends on whether it hears it.
    pub(crate) fn announce(&self, event: &str, told: impl serde::Serialize + Clone) {
        #[cfg(test)]
        let _ = self.announced.send((
            event.into(),
            serde_json::to_value(&told).expect("what is told can be written down"),
        ));
        if let Some(app) = self.window.get() {
            let _ = app.emit(event, told);
        }
    }
    pub(crate) fn notify_conversation_changed(&self) {
        self.conversation_changed.notify_waiters();
    }
    pub(crate) fn stop(&self, error: AppError) {
        crate::diagnostics::failures::report("scheduler_stopped", &error);
        *self.fatal.lock().expect("execution fault mutex") = Some(error);
    }
}

#[cfg(test)]
#[path = "tests/capture.rs"]
mod capture_tests;

#[cfg(test)]
#[path = "tests/startup_format.rs"]
mod startup_format_tests;

#[cfg(test)]
#[path = "tests/credential_io.rs"]
mod tests;
