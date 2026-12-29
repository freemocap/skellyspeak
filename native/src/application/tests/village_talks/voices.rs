//! The voice of an answer, from the moment in which there is an answer: told, waited for and handed on piece by piece.
use super::pace::{PIECES, Slow};
use super::server::{Mode, Server, Tape};
use super::stage::{Stage, Talk};
use super::*;
use crate::application::speech_reads::{Wanted, next_sound};
use crate::model::{Action, SpeechAudioState, SpeechUnavailableReason};
use crate::speech::stream_delivery::SoundDelivery;
use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::Value;
use std::time::Instant;

/// A villager with a voice, twenty times as fast as a real one.
async fn aloud() -> (Stage, Talk, Arc<Slow>, tokio::task::JoinHandle<()>) {
    let recorded = talks().join("talks/cafe-morning.yaml");
    let talk = Talk::read(&recorded);
    let tape = Tape::read(&recorded.with_extension("recorded.json")).unwrap();
    let server = Server::open(tape, Mode::Replay).await;
    let mut stage = Stage::set(&talk, server.clone()).await;
    let (slow, base) = Slow::open(server, 20).await;
    {
        let store = stage.app.lock().unwrap();
        let route = "UPDATE ai_config SET custom_config=json_set(custom_config,'$.baseUrl',?1)";
        store.connection.execute(route, [&base]).unwrap();
        let aloud = "UPDATE conversation_settings SET settings=json_set(settings,'$.readAloud',json('true')) WHERE conversation_id=?1";
        let talk = [&stage.chat.conversation_id];
        store.connection.execute(aloud, talk).unwrap();
    }
    stage.client = provider::client().unwrap();
    stage.opens(Mode::Replay).await;
    let running = tokio::spawn(crate::application::scheduler::scheduler(stage.app.clone()));
    (stage, talk, slow, running)
}

/// Says a line, and waits for nothing but the news of an answer to it.
async fn answered(stage: &Stage, talk: &Talk, line: usize) -> Value {
    let mut announced = stage.app.announced.subscribe();
    let turn = &stage.server.turn;
    turn.store(line, std::sync::atomic::Ordering::SeqCst);
    let text = talk.lines[line - 1].say.clone().unwrap();
    let sent = stage.sends(text, Default::default()).await;
    let news = async {
        loop {
            let (event, told) = announced.recv().await.unwrap();
            if event == "talk-answered" && told["turnId"] == sent {
                return told;
            }
        }
    };
    let patience = Duration::from_secs(30);
    tokio::time::timeout(patience, news)
        .await
        .expect("nobody was told of an answer")
}

struct Listener {
    app: Arc<Application>,
    operation: String,
    offset: u32,
    execution: Option<String>,
}

impl Listener {
    fn to(stage: &Stage, told: &Value) -> Self {
        Self {
            app: stage.app.clone(),
            operation: told["speechOperationId"].as_str().unwrap().into(),
            offset: 0,
            execution: None,
        }
    }

    async fn next(&self) -> SpeechAudioState {
        let wanted = Wanted {
            session: self.app.version().unwrap().session,
            operation: self.operation.clone(),
            offset: self.offset,
            execution: self.execution.clone(),
        };
        next_sound(self.app.clone(), wanted).await.unwrap()
    }

    /// Everything there is to hear, in how many answers, and how the first of it came in.
    async fn hears(mut self) -> (Vec<u8>, usize, SoundDelivery) {
        let (mut heard, mut answers, mut first) = (Vec::new(), 0, None);
        loop {
            answers += 1;
            match self.next().await {
                SpeechAudioState::Streaming {
                    execution_id,
                    sample_offset,
                    audio_base64,
                    delivery,
                    ..
                } => {
                    assert_eq!(sample_offset, self.offset);
                    heard.extend(STANDARD.decode(audio_base64).unwrap());
                    self.offset = heard.len() as u32 / 2;
                    self.execution = Some(execution_id);
                    first = first.or(delivery);
                }
                SpeechAudioState::Pending { .. } => {}
                SpeechAudioState::Ready { audio_base64, .. } => {
                    let whole = STANDARD.decode(audio_base64).unwrap();
                    assert!(whole.ends_with(&heard) && whole.len() == heard.len() + 44);
                    return (heard, answers, first.unwrap());
                }
                SpeechAudioState::Unavailable { message, .. } => panic!("{message}"),
            }
        }
    }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn an_answer_is_told_at_once_and_its_voice_comes_without_asking_again_and_again() {
    let (stage, talk, _slow, running) = aloud().await;
    let told = answered(&stage, &talk, 1).await;
    assert_eq!(told["conversationId"], stage.chat.conversation_id);
    assert_eq!(told["sessionId"], stage.app.version().unwrap().session);
    let turn = told["turnId"].as_str().unwrap().to_owned();
    let (villager, ..) = stage.heard(&turn);
    assert_eq!(told["text"].as_str().map(str::to_owned), villager);

    let (sound, answers, first) = Listener::to(&stage, &told).hears().await;
    assert_eq!(sound.len(), PIECES * 12_000);
    // One for each piece at most, one for a voice that is done, and one that waited in vain for its beginning.
    assert!(answers <= PIECES + 2, "asked {answers} times");
    assert_eq!(first.first_samples, 6_000);
    // What comes first is enough to begin with, unless more of it takes longer than a moment.
    assert!(first.samples >= 12_000 || first.since_first_ms >= 150);

    let timing = stage.app.timings.latest();
    let timing = timing.iter().find(|timing| timing.turn_id == turn).unwrap();
    assert_eq!(
        timing.handed_over_bytes,
        Some(told.to_string().len() as u32)
    );
    assert!(timing.handed_over >= timing.answered && timing.answered.is_some());

    // The next voice from the same place is known to be fast.
    let told = answered(&stage, &talk, 2).await;
    let (_, _, second) = Listener::to(&stage, &told).hears().await;
    assert!(second.usual.unwrap().samples_per_second > 24_000.0);
    running.abort();
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn whoever_waits_for_a_voice_learns_at_once_that_it_was_called_off() {
    let (stage, talk, _slow, running) = aloud().await;
    let told = answered(&stage, &talk, 1).await;
    let mut listener = Listener::to(&stage, &told);
    while listener.execution.is_none() {
        if let SpeechAudioState::Streaming { execution_id, .. } = listener.next().await {
            listener.execution = Some(execution_id);
        }
    }
    let operation_id = listener.operation.clone();
    stage.execute(Action::CancelMessageSpeech { operation_id });
    let called_off = Instant::now();
    let last = loop {
        match listener.next().await {
            SpeechAudioState::Streaming { audio_base64, .. } => {
                listener.offset += STANDARD.decode(audio_base64).unwrap().len() as u32 / 2;
            }
            other => break other,
        }
    };
    assert!(called_off.elapsed() < Duration::from_secs(5));
    let SpeechAudioState::Unavailable { reason, .. } = last else {
        panic!("{last:?}")
    };
    assert_eq!(reason, SpeechUnavailableReason::Cancelled);
    running.abort();
}
