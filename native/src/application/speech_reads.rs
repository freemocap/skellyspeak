//! The voice of a message on its way to the screen. Whoever asks for it waits here until there is something new to hear,
//! and sound that is still coming in is handed on without asking the workspace.
use super::*;
use crate::speech::alignment::SpeechAlignment;
use crate::speech::stream_delivery::Piece;
use base64::{Engine, engine::general_purpose::STANDARD};
use model::SpeechAudioState;
use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use tokio::time::Instant;
use ts_rs::TS;

/// After so long without anything new the screen is told that there is nothing yet, and asks again.
const PATIENCE: Duration = Duration::from_secs(10);

/// A voice that is coming in. Whatever becomes of it, whoever listens learns that nothing more comes.
pub(super) struct Voice<'a> {
    state: &'a Application,
    id: String,
    whole: AtomicBool,
}

impl Voice<'_> {
    pub(super) fn append(&self, pcm: &[u8], alignment: Option<&SpeechAlignment>) -> Result<()> {
        let mut streams = self.state.speech_streams.lock().map_err(|_| internal())?;
        streams.append(&self.id, pcm, alignment)
    }
    /// All of it has come.
    pub(super) fn complete(&self) {
        self.whole.store(true, Ordering::Relaxed);
    }
}

impl Drop for Voice<'_> {
    fn drop(&mut self) {
        if let Ok(mut streams) = self.state.speech_streams.lock() {
            streams.end(&self.id, self.whole.load(Ordering::Relaxed));
        }
    }
}

impl Application {
    /// Another voice begins to come in, for a message and from wherever it is made.
    pub(super) fn voice(
        &self,
        id: String,
        message: &str,
        target: &access::ResolvedTarget,
    ) -> Result<Voice<'_>> {
        let place = format!("{} {}", target.url, target.model);
        let mut streams = self.speech_streams.lock().map_err(|_| internal())?;
        streams.begin(&id, message, &place);
        drop(streams);
        Ok(Voice {
            state: self,
            id,
            whole: AtomicBool::new(false),
        })
    }
}

/// An answer in a talk, told as soon as it is a message. The talk itself follows with everything else that has changed.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct TalkAnswered {
    pub session_id: String,
    pub conversation_id: String,
    pub turn_id: String,
    pub message_id: String,
    pub text: String,
    /// Its voice, if that was asked for together with it.
    pub speech_operation_id: Option<String>,
}

pub(super) fn tell_answers(state: &Arc<Application>, store: &Store) {
    let (state, session) = (Arc::downgrade(state), store.session_id.clone());
    store.graph_runtime.bind_answers(Arc::new(move |answer| {
        let Some(state) = state.upgrade() else { return };
        let told = TalkAnswered {
            session_id: session.clone(),
            conversation_id: answer.conversation,
            turn_id: answer.turn,
            message_id: answer.message,
            text: answer.text,
            speech_operation_id: answer.speech,
        };
        let bytes = serde_json::to_string(&told).map_or(0, |told| told.len());
        state.timings.answers(&told.turn_id, &told.message_id);
        state.timings.handed_over(&told.turn_id, bytes);
        state.announce("talk-answered", told);
        state.request_sync();
    }));
}

/// A voice from some moment on. Whoever has heard the beginning goes on with the same one.
pub(super) struct Wanted {
    pub session: String,
    pub operation: String,
    pub offset: u32,
    pub execution: Option<String>,
}

enum Heard {
    News(SpeechAudioState),
    /// More is on its way.
    Coming(SpeechAudioState),
    /// The workspace knows what has become of it.
    Over,
    Unknown,
}

fn expired() -> AppError {
    AppError::new(
        ErrorCode::SessionExpired,
        "The application session changed. Refresh before continuing.",
    )
}

fn conflict(message: &str) -> AppError {
    AppError::new(ErrorCode::Conflict, message)
}

impl Wanted {
    fn coming_in(&self, state: &Application, execution: &str) -> Result<Heard> {
        if state.version()?.session != self.session {
            return Err(expired());
        }
        let piece = {
            let streams = state.speech_streams.lock();
            let streams =
                streams.map_err(|_| crate::diagnostics::failures::poisoned(internal()))?;
            streams.piece(execution, self.offset as usize)?
        };
        let streaming = |message_id, pcm: &[u8], alignment, delivery| SpeechAudioState::Streaming {
            operation_id: self.operation.clone(),
            message_id,
            execution_id: execution.into(),
            sample_offset: self.offset,
            audio_base64: STANDARD.encode(pcm),
            alignment,
            delivery,
        };
        Ok(match piece {
            Piece::Sound {
                source,
                pcm,
                alignment,
                delivery,
            } => Heard::News(streaming(
                source,
                &pcm,
                alignment.map(|timing| *timing),
                Some(delivery),
            )),
            Piece::Coming { source } if self.execution.is_some() => {
                Heard::Coming(streaming(source, &[], None, None))
            }
            Piece::Coming { source } => Heard::Coming(SpeechAudioState::Pending {
                operation_id: self.operation.clone(),
                message_id: source,
            }),
            Piece::Over => Heard::Over,
            Piece::Unknown => Heard::Unknown,
        })
    }

    /// What the workspace knows of it, and who says it.
    fn known(&self, state: &Application) -> Result<(SpeechAudioState, Option<String>)> {
        let store = state.lock()?;
        if self.session != store.session_id {
            return Err(expired());
        }
        let audio = store.speech_audio(&self.operation)?;
        let execution = store.speech_stream_execution(&self.operation)?;
        let another = self.execution.is_some() && self.execution != execution;
        if another && !matches!(audio, SpeechAudioState::Unavailable { .. }) {
            return Err(conflict("Speech execution changed during playback."));
        }
        Ok((audio, execution))
    }
}

/// The page can begin with so much sound. A second request for the rest of that would have to wait for whatever else the
/// page is doing, so it is handed over in one go, unless it takes longer than a moment to come in.
const TO_BEGIN_WITH: u32 = 12_000;
const A_MOMENT: Duration = Duration::from_millis(150);

/// How long the first of a voice still waits for a little more.
fn waits_for_more(audio: &SpeechAudioState) -> Option<Duration> {
    let SpeechAudioState::Streaming {
        sample_offset: 0,
        delivery: Some(came),
        ..
    } = audio
    else {
        return None;
    };
    let since = Duration::from_millis(came.since_first_ms.into());
    (came.samples < TO_BEGIN_WITH && since < A_MOMENT).then(|| A_MOMENT - since)
}

/// The next of it, as soon as there is any.
pub(super) async fn next_sound(
    state: Arc<Application>,
    wanted: Wanted,
) -> Result<SpeechAudioState> {
    let until = Instant::now() + PATIENCE;
    let news = state.speech_streams.lock().map_err(|_| internal())?.news();
    let wanted = Arc::new(wanted);
    let mut execution = wanted.execution.clone();
    loop {
        // First listening, then looking: nothing that happens in between is missed.
        let (sound, change) = (news.notified(), state.conversation_changed.notified());
        tokio::pin!(sound, change);
        sound.as_mut().enable();
        change.as_mut().enable();
        let heard = match &execution {
            Some(execution) => wanted.coming_in(&state, execution)?,
            None => Heard::Unknown,
        };
        let (nothing, coming) = match heard {
            Heard::News(audio) => {
                let Some(moment) = waits_for_more(&audio) else {
                    return Ok(audio);
                };
                tokio::select! {
                    () = sound => {}
                    () = tokio::time::sleep(moment) => {}
                }
                continue;
            }
            Heard::Coming(nothing) => (nothing, true),
            gone => {
                let (asked, voice) = (state.clone(), wanted.clone());
                let look = tauri::async_runtime::spawn_blocking(move || voice.known(&asked));
                let known = look.await.map_err(|cause| {
                    crate::diagnostics::failures::join(&cause, "speech_audio_read", internal())
                })?;
                let (audio, now) = known?;
                if !matches!(audio, SpeechAudioState::Pending { .. }) {
                    return Ok(audio);
                }
                if now.is_some() && now != execution {
                    execution = now;
                    continue;
                }
                if wanted.execution.is_some() && matches!(gone, Heard::Unknown) {
                    return Err(conflict("Speech stream delivery expired."));
                }
                (audio, false)
            }
        };
        tokio::select! {
            () = sound => {}
            () = change, if !coming => {}
            () = tokio::time::sleep_until(until) => return Ok(nothing),
        }
    }
}

#[tauri::command]
pub(super) async fn read_speech_audio(
    state: tauri::State<'_, Arc<Application>>,
    session_id: String,
    operation_id: String,
    sample_offset: Option<u32>,
    execution_id: Option<String>,
) -> Result<tauri::ipc::Response> {
    let state = state.inner().clone();
    let offset = sample_offset.unwrap_or(0);
    let wanted = Wanted {
        session: session_id,
        operation: operation_id,
        offset,
        execution: execution_id,
    };
    let audio = next_sound(state.clone(), wanted).await?;
    let told = serde_json::to_string(&audio)?;
    if offset == 0
        && let SpeechAudioState::Streaming { message_id, .. }
        | SpeechAudioState::Ready { message_id, .. } = &audio
    {
        state.timings.sound_handed_over(message_id, told.len());
    }
    Ok(tauri::ipc::Response::new(told))
}
