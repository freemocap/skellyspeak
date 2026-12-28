//! When each stage of an answer was reached: what somebody waited for after a message. Written into the log once
//! for each message, and the last ones are kept for whoever wants to look at them. Only times, no words.
use super::*;
use crate::ai::graph::InvocationIdentity;
use serde::Serialize;
use std::collections::VecDeque;
use std::sync::PoisonError;
use std::time::Instant;
use ts_rs::TS;

const KEPT: usize = 100;

/// Whatever has not been reached after this long is not waited for.
const OVER: Duration = Duration::from_secs(30);

/// All in milliseconds from the message on, but for the ones before it.
#[derive(Clone, Default, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct TurnTiming {
    pub turn_id: String,
    pub conversation_id: String,
    /// When the message came, since 1970.
    #[ts(type = "number")]
    pub at_ms: u64,
    /// From the end of what was said to its words, and to the message.
    pub understood_after_ms: Option<u32>,
    pub sent_after_ms: Option<u32>,
    pub saved: Option<u32>,
    pub first_request: Option<u32>,
    pub first_words: Option<u32>,
    pub answered: Option<u32>,
    pub speech_request: Option<u32>,
    pub first_sound: Option<u32>,
}

#[derive(Clone, Copy)]
pub(super) enum Stage {
    Saved,
    FirstRequest,
    FirstWords,
    Answered,
    SpeechRequest,
    FirstSound,
}

struct Turn {
    began: Instant,
    told: bool,
    timing: TurnTiming,
}

struct Take {
    id: String,
    ended: Instant,
    understood: Option<Instant>,
}

#[derive(Default)]
struct Known {
    turns: VecDeque<Turn>,
    takes: VecDeque<Take>,
    /// Which message each request belongs to.
    requests: VecDeque<(InvocationIdentity, String)>,
}

#[derive(Default)]
pub(crate) struct Timings(Mutex<Known>);

fn millis(time: Duration) -> u32 {
    time.as_millis().min(u128::from(u32::MAX)) as u32
}

fn shorten<T>(list: &mut VecDeque<T>) {
    while list.len() > KEPT {
        list.pop_front();
    }
}

impl Timings {
    fn known(&self) -> std::sync::MutexGuard<'_, Known> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Somebody has stopped speaking.
    pub(crate) fn said(&self, recording: &str) {
        let mut known = self.known();
        known.takes.push_back(Take {
            id: recording.into(),
            ended: Instant::now(),
            understood: None,
        });
        shorten(&mut known.takes);
    }

    pub(crate) fn understood(&self, recording: &str) {
        let mut known = self.known();
        if let Some(take) = known.takes.iter_mut().find(|take| take.id == recording) {
            take.understood = Some(Instant::now());
        }
    }

    pub(super) fn begin(
        &self,
        turn: &str,
        conversation: &str,
        recordings: &[String],
        began: Instant,
    ) {
        let mut known = self.known();
        let take = known
            .takes
            .iter()
            .rev()
            .find(|take| recordings.contains(&take.id));
        let after = |then: Instant, since: Instant| millis(then.saturating_duration_since(since));
        let timing = TurnTiming {
            turn_id: turn.into(),
            conversation_id: conversation.into(),
            at_ms: std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map_or(0, |time| time.as_millis() as u64),
            understood_after_ms: take.and_then(|take| Some(after(take.understood?, take.ended))),
            sent_after_ms: take.map(|take| after(began, take.ended)),
            ..Default::default()
        };
        known.turns.push_back(Turn {
            began,
            told: false,
            timing,
        });
        shorten(&mut known.turns);
        drop(known);
        self.mark(turn, Stage::Saved);
    }

    pub(super) fn belongs(&self, identity: InvocationIdentity, turn: &str) {
        let mut known = self.known();
        known.requests.push_back((identity, turn.into()));
        shorten(&mut known.requests);
    }

    pub(super) fn reached(&self, identity: &InvocationIdentity, stage: Stage) {
        let turn = {
            let known = self.known();
            let mut requests = known.requests.iter().rev();
            requests
                .find(|(known, _)| known == identity)
                .map(|(_, turn)| turn.clone())
        };
        if let Some(turn) = turn {
            self.mark(&turn, stage);
        }
    }

    /// The first time counts.
    fn mark(&self, turn: &str, stage: Stage) {
        let mut known = self.known();
        let Some(turn) = known
            .turns
            .iter_mut()
            .rev()
            .find(|known| known.timing.turn_id == turn)
        else {
            return;
        };
        let after = millis(turn.began.elapsed());
        let timing = &mut turn.timing;
        let slot = match stage {
            Stage::Saved => &mut timing.saved,
            Stage::FirstRequest => &mut timing.first_request,
            Stage::FirstWords => &mut timing.first_words,
            Stage::Answered => &mut timing.answered,
            Stage::SpeechRequest => &mut timing.speech_request,
            Stage::FirstSound => &mut timing.first_sound,
        };
        slot.get_or_insert(after);
        if matches!(stage, Stage::FirstSound) && !turn.told {
            turn.told = true;
            let timing = timing.clone();
            drop(known);
            tell(&timing);
        }
    }

    /// Answers without a sound, and ones that never came, are written down as well.
    pub(super) fn tell_what_is_over(&self) {
        let mut over = Vec::new();
        for turn in self.known().turns.iter_mut() {
            if !turn.told && turn.began.elapsed() >= OVER {
                turn.told = true;
                over.push(turn.timing.clone());
            }
        }
        over.iter().for_each(tell);
    }

    pub(super) fn latest(&self) -> Vec<TurnTiming> {
        let known = self.known();
        known.turns.iter().map(|turn| turn.timing.clone()).collect()
    }
}

fn tell(timing: &TurnTiming) {
    if let Ok(timing) = serde_json::to_value(timing) {
        diagnostics::measured("turn_timing", timing);
    }
}

/// How long each of the last messages has waited for what, the oldest first.
#[tauri::command(async)]
pub(crate) fn get_turn_timings(state: tauri::State<'_, Arc<Application>>) -> Vec<TurnTiming> {
    state.timings.latest()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_stage_counts_once_from_the_message_and_from_the_end_of_what_was_said() {
        let timings = Timings::default();
        timings.said("take");
        timings.understood("take");
        let began = Instant::now();
        timings.begin("turn", "talk", &["take".into()], began);
        let identity = InvocationIdentity {
            engine: Some("engine".into()),
            execution: serde_json::from_str("1").unwrap(),
            artifact: "graph".into(),
            operation: crate::ai::graph::Contract::new("test/speak", 1),
        };
        timings.reached(&identity, Stage::FirstRequest);
        assert!(timings.latest()[0].first_request.is_none());
        timings.belongs(identity.clone(), "turn");
        timings.reached(&identity, Stage::FirstRequest);
        let first = timings.latest()[0].first_request;
        std::thread::sleep(Duration::from_millis(3));
        timings.reached(&identity, Stage::FirstRequest);
        timings.reached(&identity, Stage::FirstSound);
        let timing = timings.latest().remove(0);
        assert_eq!(timing.first_request, first);
        assert!(timing.first_sound >= first && first.is_some());
        assert!(timing.understood_after_ms.is_some() && timing.sent_after_ms.is_some());
        assert!(timing.first_words.is_none() && timing.answered.is_none());
    }
}
