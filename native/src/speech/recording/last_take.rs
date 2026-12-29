//! The last thing that somebody has said in a talk. Its words go on their way as soon as they are understood. The
//! sound itself and what can be seen in it stay here, in memory, for whoever asks for them, until something else is said.
use super::owner::RecordingOwner;
use crate::application::Application;
use crate::model::{AppError, ErrorCode, Result};
use crate::speech::analysis::audio_inspection::{
    AudioInspection, AudioSignal, TranscriptionInspectionResult, attach_words,
};
use crate::speech::analysis::fluency::TranscriptTiming;
use base64::{Engine, engine::general_purpose::STANDARD};
use serde::Serialize;
use std::sync::{Arc, Mutex, PoisonError};
use tokio::sync::watch;
use ts_rs::TS;

/// What was said, and in what.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct UnderstoodTake {
    pub recording_id: String,
    pub owner: RecordingOwner,
    pub text: String,
}

type Looked = tauri::async_runtime::JoinHandle<Result<AudioInspection>>;
type Found = Option<Result<Arc<AudioInspection>>>;

#[derive(Clone)]
struct Held {
    install: String,
    take: UnderstoodTake,
    wav: Arc<Vec<u8>>,
    diagnostics: Option<serde_json::Value>,
    inspection: watch::Receiver<Found>,
}

#[derive(Default)]
pub(crate) struct LastTake(Mutex<Option<Held>>);

impl LastTake {
    fn held(&self) -> std::sync::MutexGuard<'_, Option<Held>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// How much of it is in memory.
    pub(crate) fn bytes(&self) -> usize {
        self.held().as_ref().map_or(0, |held| held.wav.len())
    }

    pub(crate) fn forget(&self) {
        *self.held() = None;
    }
}

pub(super) async fn looked_at(looking: Looked) -> Result<AudioInspection> {
    looking.await.map_err(|cause| {
        let stopped = "Audio processing stopped unexpectedly.";
        let error = AppError::new(ErrorCode::Provider, stopped);
        crate::diagnostics::failures::join(&cause, "take_inspection", error)
    })?
}

/// What was seen in a sound is kept, so that it does not have to be looked at a second time.
pub(super) fn put_away(state: &Arc<Application>, wav: Arc<Vec<u8>>, inspection: &AudioInspection) {
    let signal = AudioSignal::from_inspection(inspection);
    let state = Arc::downgrade(state);
    tauri::async_runtime::spawn_blocking(move || {
        let Some(state) = state.upgrade() else { return };
        let kept = (|| -> Result<()> {
            let digest = crate::ai::results::digest(&wav);
            let store = state.lock()?;
            crate::speech::analysis::signal_cache::save(&store.connection, &digest, &signal)?;
            store.prune_drill_audio()
        })();
        if let Err(error) = kept {
            crate::diagnostics::failures::report("take_put_away", &error);
        }
    });
}

/// Nobody waits for the picture of what was said. It is finished beside everything that comes next.
pub(super) fn hold(
    state: &Arc<Application>,
    install: String,
    take: UnderstoodTake,
    wav: Arc<Vec<u8>>,
    timing: Option<TranscriptTiming>,
    diagnostics: Option<serde_json::Value>,
    looking: Looked,
) {
    let (found, inspection) = watch::channel(None);
    *state.last_take.held() = Some(Held {
        install,
        take,
        wav: wav.clone(),
        diagnostics,
        inspection,
    });
    let owner = Arc::downgrade(state);
    tauri::async_runtime::spawn(async move {
        let inspection = looked_at(looking).await.map(|mut inspection| {
            attach_words(&mut inspection, timing.as_ref());
            if let Some(state) = owner.upgrade() {
                put_away(&state, wav, &inspection);
            }
            Arc::new(inspection)
        });
        let _ = found.send(Some(inspection));
    });
}

/// The sound of the last thing that was said in a talk, and everything that can be seen in it.
pub(crate) async fn inspect(
    state: &Application,
    recording: &str,
) -> Result<TranscriptionInspectionResult> {
    let gone = || {
        let message = "This recording is no longer available.";
        AppError::new(ErrorCode::NotFound, message)
    };
    let held = state.last_take.held().clone();
    let mut held = held
        .filter(|held| held.take.recording_id == recording)
        .ok_or_else(gone)?;
    if state.lock()?.learner_id()? != held.install {
        return Err(AppError::new(
            ErrorCode::SessionExpired,
            "Recording belongs to a different workspace.",
        ));
    }
    let found = held.inspection.wait_for(Option::is_some).await;
    let found = found.map_err(|_| gone())?.clone().ok_or_else(gone)??;
    Ok(TranscriptionInspectionResult {
        text: held.take.text,
        inspection: Arc::unwrap_or_clone(found),
        audio_base64: STANDARD.encode(held.wav.as_slice()),
        diagnostics: held.diagnostics,
    })
}

#[tauri::command]
pub async fn inspect_take(
    state: tauri::State<'_, Arc<Application>>,
    recording_id: String,
) -> Result<TranscriptionInspectionResult> {
    inspect(state.inner(), &recording_id).await
}
