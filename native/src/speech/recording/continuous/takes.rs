//! What becomes of the takes of a listening run. They are understood one after the other, or several at a time where that is
//! how it is listened, and each of them is told as soon as it is done.
use super::super::{
    continuous_policy::{ListeningMode, POLICY},
    last_take::UnderstoodTake,
    voice,
};
use super::{ListeningStatus, ListeningTakeState, Session};
use crate::{application::Application, model::*};
use std::sync::{Arc, atomic::Ordering};
use tokio::sync::{Semaphore, mpsc};

/// So many seats there are. A take has one of them, or all of them where nobody is to be understood beside it.
const SEATS: u32 = POLICY.flow_takes_at_once;
/// No run ever has more takes on their way than this.
const MOST: u32 = if POLICY.flow_pending_takes > POLICY.max_pending_takes {
    POLICY.flow_pending_takes
} else {
    POLICY.max_pending_takes
};

/// A take that the microphone is done with.
pub(super) struct Recorded {
    pub request: voice::Transcription,
    pub wav: Vec<u8>,
    /// How it was listened when it was said.
    pub mode: ListeningMode,
}

pub(super) fn line() -> (mpsc::Sender<Recorded>, mpsc::Receiver<Recorded>) {
    mpsc::channel(MOST as usize)
}

/// Goes on until no more takes can come and the last one is done.
pub(super) async fn understand(
    state: Arc<Application>,
    session: Arc<Session>,
    mut takes: mpsc::Receiver<Recorded>,
) {
    let seats = Arc::new(Semaphore::new(SEATS as usize));
    while let Some(Recorded { request, wav, mode }) = takes.recv().await {
        let needs = SEATS / mode.takes_at_once();
        let Ok(seat) = seats.clone().acquire_many_owned(needs).await else {
            return;
        };
        let id = request.id.clone();
        session.note(&id, None);
        let (state, session) = (state.clone(), session.clone());
        tauri::async_runtime::spawn(async move {
            let _seat = seat;
            let understood = voice::transcribe(state.clone(), request, wav);
            let understood = tauri::async_runtime::spawn(understood).await;
            let understood = understood.unwrap_or_else(|cause| {
                let message = "Take processing stopped unexpectedly.";
                Err(crate::diagnostics::failures::join(
                    &cause,
                    "continuous_transcription",
                    AppError::new(ErrorCode::Conflict, message),
                ))
            });
            session.note(&id, Some(&understood));
            // Whoever waits for it asks now, and not when their next look is due.
            state.announce("take-finished", id);
            session.count_failures(mode, understood.err());
        });
    }
    // Every seat is free again once all of them are done.
    let _ = seats.acquire_many(SEATS).await;
}

impl ListeningStatus {
    fn count(&self, state: ListeningTakeState) -> u32 {
        let takes = self.takes.iter().filter(|take| take.state == state);
        u32::try_from(takes.count()).unwrap_or(u32::MAX)
    }

    /// Takes that wait for their turn, and those whose turn it is.
    pub(super) fn pending(&self) -> u32 {
        self.count(ListeningTakeState::Queued) + self.count(ListeningTakeState::Processing)
    }
}

impl Session {
    /// It is a take's turn now, or this has come of it.
    fn note(&self, id: &str, understood: Option<&Result<UnderstoodTake>>) {
        let mut status = self.status.lock().expect("listening status");
        if let Some(take) = status.takes.iter_mut().find(|t| t.recording_id == id) {
            match understood {
                None => take.state = ListeningTakeState::Processing,
                Some(Ok(understood)) => {
                    take.state = ListeningTakeState::Completed;
                    take.text = Some(understood.text.clone());
                }
                Some(Err(failure)) => {
                    take.state = ListeningTakeState::Failed;
                    take.failure = Some(failure.clone());
                }
            }
        }
        status.queued = status.count(ListeningTakeState::Queued);
        status.processing = status.count(ListeningTakeState::Processing) > 0;
        // Publication may have succeeded before a cleanup failure. Always refresh.
        status.completed += u32::from(understood.is_some());
    }

    /// One take that was not understood ends a run, unless it goes on from take to take. There it needs several in a row.
    fn count_failures(&self, mode: ListeningMode, failure: Option<AppError>) {
        let Some(failure) = failure else {
            self.failed_in_a_row.store(0, Ordering::SeqCst);
            return;
        };
        let failed = self.failed_in_a_row.fetch_add(1, Ordering::SeqCst) + 1;
        if failed >= mode.failures_in_a_row() {
            self.error(failure);
        }
    }
}

#[cfg(all(test, desktop))]
#[path = "takes_tests.rs"]
mod tests;
