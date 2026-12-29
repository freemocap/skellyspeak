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
    /// From the end of what was said to the recording, to its words, and to the message.
    pub recorded_after_ms: Option<u32>,
    pub understood_after_ms: Option<u32>,
    pub sent_after_ms: Option<u32>,
    pub saved: Option<u32>,
    pub first_request: Option<u32>,
    pub first_words: Option<u32>,
    pub answered: Option<u32>,
    /// The core has told the screen of the answer, in so much, and the screen has heard of it.
    pub handed_over: Option<u32>,
    pub handed_over_bytes: Option<u32>,
    pub received: Option<u32>,
    pub speech_request: Option<u32>,
    pub first_sound: Option<u32>,
    /// The screen has asked for the voice, has got the first of it, and it can be heard.
    pub voice_asked: Option<u32>,
    pub sound_handed_over: Option<u32>,
    pub sound_handed_over_bytes: Option<u32>,
    pub playing: Option<u32>,
}

#[derive(Clone, Copy, PartialEq)]
pub(super) enum Stage {
    Saved,
    FirstRequest,
    FirstWords,
    Answered,
    HandedOver,
    Received,
    SpeechRequest,
    FirstSound,
    VoiceAsked,
    SoundHandedOver,
    Playing,
}

struct Turn {
    began: Instant,
    told: bool,
    timing: TurnTiming,
}

struct Take {
    id: String,
    ended: Instant,
    recorded: Instant,
    understood: Option<Instant>,
}

#[derive(Default)]
struct Known {
    turns: VecDeque<Turn>,
    takes: VecDeque<Take>,
    /// Which message each request belongs to.
    requests: VecDeque<(InvocationIdentity, String)>,
    /// Which message each answer belongs to.
    answers: VecDeque<(String, String)>,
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

    /// A recording has arrived. Where the screen records, it has worked on it since somebody stopped speaking.
    pub(crate) fn said(&self, recording: &str, stopped_ms_ago: Option<u32>) {
        let mut known = self.known();
        if known.takes.iter().any(|take| take.id == recording) {
            return;
        }
        let recorded = Instant::now();
        let before = Duration::from_millis(stopped_ms_ago.unwrap_or_default().into());
        known.takes.push_back(Take {
            id: recording.into(),
            ended: recorded.checked_sub(before).unwrap_or(recorded),
            recorded,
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
            recorded_after_ms: take.map(|take| after(take.recorded, take.ended)),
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
        self.mark(turn, Stage::Saved, Duration::ZERO, None);
    }

    /// An answer has become a message of its own.
    pub(super) fn answers(&self, turn: &str, message: &str) {
        let mut known = self.known();
        known.answers.push_back((message.into(), turn.into()));
        shorten(&mut known.answers);
    }

    /// The screen has been told of an answer, with so much.
    pub(super) fn handed_over(&self, turn: &str, bytes: usize) {
        self.mark(turn, Stage::HandedOver, Duration::ZERO, Some(bytes));
    }

    pub(super) fn sound_handed_over(&self, message: &str, bytes: usize) {
        let turn = {
            let known = self.known();
            let mut answers = known.answers.iter().rev();
            answers
                .find(|(known, _)| known == message)
                .map(|(_, turn)| turn.clone())
        };
        if let Some(turn) = turn {
            self.mark(&turn, Stage::SoundHandedOver, Duration::ZERO, Some(bytes));
        }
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
            self.mark(&turn, stage, Duration::ZERO, None);
        }
    }

    /// The first time counts.
    fn mark(&self, turn: &str, stage: Stage, ago: Duration, bytes: Option<usize>) {
        let mut known = self.known();
        let Some(turn) = known
            .turns
            .iter_mut()
            .rev()
            .find(|known| known.timing.turn_id == turn)
        else {
            return;
        };
        let after = millis(turn.began.elapsed().saturating_sub(ago));
        let timing = &mut turn.timing;
        let slot = match stage {
            Stage::Saved => &mut timing.saved,
            Stage::FirstRequest => &mut timing.first_request,
            Stage::FirstWords => &mut timing.first_words,
            Stage::Answered => &mut timing.answered,
            Stage::HandedOver => &mut timing.handed_over,
            Stage::Received => &mut timing.received,
            Stage::SpeechRequest => &mut timing.speech_request,
            Stage::FirstSound => &mut timing.first_sound,
            Stage::VoiceAsked => &mut timing.voice_asked,
            Stage::SoundHandedOver => &mut timing.sound_handed_over,
            Stage::Playing => &mut timing.playing,
        };
        if slot.is_some() {
            return;
        }
        *slot = Some(after);
        let bytes = bytes.map(|bytes| bytes.min(u32::MAX as usize) as u32);
        match stage {
            Stage::HandedOver => timing.handed_over_bytes = bytes,
            Stage::SoundHandedOver => timing.sound_handed_over_bytes = bytes,
            _ => {}
        }
        if stage == Stage::Playing && !turn.told {
            turn.told = true;
            let timing = timing.clone();
            drop(known);
            tell(&timing);
        }
    }

    /// Answers without a sound, and ones that never came, are written down as well: once something else has been said,
    /// or after a while.
    pub(super) fn tell_what_is_over(&self) {
        let mut over = Vec::new();
        let turns = &mut self.known().turns;
        let last = turns.len().saturating_sub(1);
        for (nth, turn) in turns.iter_mut().enumerate() {
            if !turn.told && (nth < last || turn.began.elapsed() >= OVER) {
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

/// What only the screen knows of an answer, and how long ago that was. It says so once, when the voice can be heard or
/// nobody waits for it any more.
#[tauri::command]
pub(crate) fn note_screen_moments(
    state: tauri::State<'_, Arc<Application>>,
    turn_id: String,
    received_ms_ago: Option<u32>,
    voice_asked_ms_ago: Option<u32>,
    playing_ms_ago: Option<u32>,
) {
    for (stage, ago) in [
        (Stage::Received, received_ms_ago),
        (Stage::VoiceAsked, voice_asked_ms_ago),
        (Stage::Playing, playing_ms_ago),
    ] {
        if let Some(ago) = ago {
            let ago = Duration::from_millis(ago.into());
            state.timings.mark(&turn_id, stage, ago, None);
        }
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
        timings.said("take", Some(40));
        timings.said("take", None);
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
        assert!(timing.recorded_after_ms.is_some_and(|after| after >= 40));
        assert!(timing.understood_after_ms >= timing.recorded_after_ms);
        assert!(timing.sent_after_ms >= timing.recorded_after_ms);
        assert!(timing.first_words.is_none() && timing.answered.is_none());
    }

    #[test]
    fn what_the_screen_is_told_and_what_it_says_itself_belong_to_the_message() {
        let timings = Timings::default();
        timings.begin("turn", "talk", &[], Instant::now());
        timings.answers("turn", "answer");
        std::thread::sleep(Duration::from_millis(250));
        timings.handed_over("older", 7);
        timings.handed_over("turn", 900);
        timings.handed_over("turn", 5);
        timings.sound_handed_over("other", 7);
        timings.sound_handed_over("answer", 64_000);
        timings.mark("turn", Stage::Received, Duration::from_millis(240), None);
        timings.mark("turn", Stage::Playing, Duration::ZERO, None);
        let timing = timings.latest().remove(0);
        assert_eq!(timing.handed_over_bytes, Some(900));
        assert_eq!(timing.sound_handed_over_bytes, Some(64_000));
        assert!(timing.received < timing.handed_over && timing.playing >= timing.handed_over);
        assert!(timing.voice_asked.is_none());
        assert!(timings.known().turns[0].told);
    }

    #[test]
    fn a_message_without_a_voice_is_written_down_once_the_next_one_comes() {
        let timings = Timings::default();
        timings.begin("first", "talk", &[], Instant::now());
        timings.tell_what_is_over();
        assert!(!timings.known().turns[0].told);
        timings.begin("second", "talk", &[], Instant::now());
        timings.tell_what_is_over();
        let told: Vec<_> = timings.known().turns.iter().map(|turn| turn.told).collect();
        assert_eq!(told, [true, false]);
    }
}
