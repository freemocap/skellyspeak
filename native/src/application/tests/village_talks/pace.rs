//! How long somebody waits for an answer: a long talk, said aloud and listened to, with an AI that takes about as
//! long as a real one and a screen that asks for what the real one asks for. Prints when each part of every answer
//! came, how much was sent to the screen, and who kept the workspace for how long.
//!
//! cargo test --locked --lib how_long_an_answer_takes -- --ignored --nocapture
use super::server::{Mode, Server, Tape, request};
use super::stage::{Stage, Talk};
use super::*;
use crate::application::commands::workspace;
use crate::application::speech_reads::{Wanted, next_sound};
use crate::learning::coaching::InputEvidence;
use crate::model::SpeechAudioState;
use crate::speech::recording::owner::RecordingOwner;
use crate::speech::stream_delivery::SoundDelivery;
use crate::world::{snapshot, store as world};
use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::{Value, json};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Instant;
use tokio::io::AsyncWriteExt;

/// The lines of the recorded talk that can be said over and over again.
pub(super) const SAID: [usize; 3] = [1, 2, 4];

/// After how many milliseconds an answer begins, and between its parts.
fn takes(operation: &str) -> (u64, u64) {
    match operation {
        "conversation.generate-prose" => (950, 100),
        "conversation.hear-message" => (600, 0),
        "reading.translate" => (700, 0),
        _ => (1300, 0),
    }
}
const UNDERSTOOD_AFTER: u64 = 900;
const VOICE_AFTER: u64 = 350;
/// A quarter of a second of sound, and how long it takes to come.
const PIECE: usize = 6000;
const PIECE_EVERY: u64 = 60;
pub(super) const PIECES: usize = 18;

pub(super) struct Slow {
    server: Arc<Server>,
    /// So many times as fast as a real one.
    hurry: u64,
    /// What will have been said next.
    pub words: Mutex<String>,
}

impl Slow {
    /// Where it can be reached.
    pub async fn open(server: Arc<Server>, hurry: u64) -> (Arc<Self>, String) {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}/v1", listener.local_addr().unwrap());
        let words = Mutex::default();
        let slow = Arc::new(Self {
            server,
            hurry,
            words,
        });
        let serving = Arc::downgrade(&slow);
        tokio::spawn(async move {
            while let Ok((socket, _)) = listener.accept().await {
                let Some(slow) = serving.upgrade() else { break };
                tokio::spawn(async move { slow.serve(socket).await });
            }
        });
        (slow, base)
    }

    async fn serve(&self, mut socket: tokio::net::TcpStream) {
        let Some((head, body)) = request(&mut socket).await else {
            return;
        };
        let asked = tokio::time::Instant::now();
        let to = head.split_whitespace().nth(1).unwrap_or_default();
        let to = to.split('?').next().unwrap_or_default().to_owned();
        // What came of it, and how long after it was asked for.
        let mut parts: Vec<(u64, String)> = Vec::new();
        let kind = match to.as_str() {
            "/v1/protocol" => {
                let (kind, said) = self.server.protocol().await;
                parts.push((40, String::from_utf8(said).unwrap()));
                kind
            }
            "/v1/operations" => {
                let (operation, events) = self.server.answer(&body).await;
                let (begins, every) = takes(&operation);
                let mut at = begins;
                for event in events {
                    let frames = event["frames"].as_array().cloned();
                    for (nth, frame) in frames.iter().flatten().enumerate() {
                        let mut part = event.clone();
                        part["offset"] = json!(nth);
                        part["frames"] = json!([frame]);
                        parts.push((at, format!("{part}\n")));
                        at += every;
                    }
                    if frames.is_none() {
                        parts.push((at, format!("{event}\n")));
                    }
                }
                "application/x-ndjson"
            }
            "/v1/audio/transcriptions" => {
                parts.push((UNDERSTOOD_AFTER, self.heard()));
                "application/json"
            }
            "/v1/audio/speech" => {
                let start = json!({"version":3,"seq":0,"type":"start","format":"pcm_s16le","sample_rate":24000,"channels":1});
                parts.push((VOICE_AFTER, format!("{start}\n")));
                let sound = STANDARD.encode(vec![1_u8; PIECE * 2]);
                let asked: Value = serde_json::from_slice(&body).unwrap();
                for nth in 0..PIECES {
                    let timing = spoken(asked["text"].as_str().unwrap(), nth);
                    let piece = json!({"version":3,"seq":nth + 1,"type":"audio","response":{"audio_base64":sound,"alignment":timing},"receipt":{"request_id":"voice"}});
                    let at = VOICE_AFTER + PIECE_EVERY * nth as u64;
                    parts.push((at, format!("{piece}\n")));
                }
                let end = json!({"version":3,"seq":PIECES + 1,"type":"complete","usage":{"request_id":"voice","cost_micros":null}});
                parts.push((
                    VOICE_AFTER + PIECE_EVERY * PIECES as u64,
                    format!("{end}\n"),
                ));
                "application/x-ndjson"
            }
            other => panic!("nobody answers {other}"),
        };
        let head = format!("HTTP/1.1 200 OK\r\nContent-Type: {kind}\r\nConnection: close\r\n\r\n");
        if socket.write_all(head.as_bytes()).await.is_err() {
            return;
        }
        for (after, part) in parts {
            tokio::time::sleep_until(asked + Duration::from_millis(after) / self.hurry as u32)
                .await;
            // Whoever asked may have gone by now.
            if socket.write_all(part.as_bytes()).await.is_err() {
                return;
            }
        }
    }

    fn heard(&self) -> String {
        let text = self.words.lock().unwrap().clone();
        let words = text.split_whitespace().enumerate();
        let words: Vec<_> = words
            .map(|(nth, word)| json!({"start": nth as f64 * 0.3, "end": nth as f64 * 0.3 + 0.25, "word": word}))
            .collect();
        json!({
            "version": 3,
            "response": {"duration": 5.0, "language": "Spanish", "task": "transcribe", "text": text, "words": words, "segments": []},
            "usage": {"requested_model": "whisper-large-v3", "actual_model": null, "provider": "test", "request_id": "heard", "cost_micros": null},
        })
        .to_string()
    }
}

/// When each letter of a text is said that falls into a piece of its sound, as the voice reports it.
fn spoken(text: &str, piece: usize) -> Value {
    let letters: Vec<_> = text.chars().collect();
    let second =
        |nth: usize| nth as f64 * PIECE as f64 / 24_000.0 * PIECES as f64 / letters.len() as f64;
    let within = |nth: &usize| {
        let (from, every) = (second(*nth), PIECE as f64 / 24_000.0);
        from >= piece as f64 * every && from < (piece + 1) as f64 * every
    };
    let said: Vec<_> = (0..letters.len()).filter(within).collect();
    json!({
        "characters": said.iter().map(|nth| letters[*nth].to_string()).collect::<Vec<_>>(),
        "character_start_times_seconds": said.iter().map(|nth| second(*nth)).collect::<Vec<_>>(),
        "character_end_times_seconds": said.iter().map(|nth| second(nth + 1)).collect::<Vec<_>>(),
    })
}

/// Five seconds of sound, another one every time.
fn clip(nth: usize) -> Vec<u8> {
    const RATE: u32 = 48_000;
    let mut wav = std::io::Cursor::new(Vec::new());
    let spec = hound::WavSpec {
        channels: 1,
        sample_rate: RATE,
        bits_per_sample: 16,
        sample_format: hound::SampleFormat::Int,
    };
    let mut writer = hound::WavWriter::new(&mut wav, spec).unwrap();
    let pitch = 140.0 + nth as f32 * 7.0;
    let mut noise = nth as u32 + 1;
    for sample in 0..RATE * 5 {
        noise = noise.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        let time = sample as f32 / RATE as f32;
        let voice = (1..12)
            .map(|over| (time * pitch * over as f32 * std::f32::consts::TAU).sin() / over as f32)
            .sum::<f32>();
        let loud = (time * 4.0).sin().abs();
        let value = voice * loud * 3000.0 + (noise >> 24) as f32;
        writer.write_sample(value as i16).unwrap();
    }
    writer.finalize().unwrap();
    wav.into_inner()
}

/// When the screen had what, from the moment on in which the message was sent.
#[derive(Clone, Default)]
struct Moments {
    text: Option<u128>,
    voice: Option<u128>,
    sound: Option<u128>,
    plays: Option<u128>,
}

#[derive(Default)]
struct Screen {
    sent: Mutex<Option<(String, Instant)>>,
    moments: Mutex<Moments>,
    /// How much came to the screen, and in how many answers.
    received: Mutex<(usize, usize)>,
    /// How much the biggest one of them was.
    biggest: Mutex<usize>,
}

impl Screen {
    fn after(&self, turn: &str) -> Option<u128> {
        let sent = self.sent.lock().unwrap();
        let (known, at) = sent.as_ref()?;
        (known == turn).then(|| at.elapsed().as_millis())
    }

    fn got(&self, bytes: usize) {
        let mut received = self.received.lock().unwrap();
        received.0 += bytes;
        received.1 += 1;
        let mut biggest = self.biggest.lock().unwrap();
        *biggest = (*biggest).max(bytes);
    }
}

/// Looks on like the screen: at the talk whenever it changes, and at everything beside it now and then.
async fn looks_on(app: Arc<Application>, conversation: String, screen: Arc<Screen>) {
    let mut revision = -1;
    let mut known = String::new();
    let mut nth = 0;
    loop {
        let shown = workspace::watch(
            app.clone(),
            conversation.clone(),
            revision,
            None,
            Some(known),
        );
        let shown = shown.await.unwrap();
        screen.got(shown.len());
        let shown: Value = serde_json::from_str(&shown).unwrap();
        revision = shown["revision"].as_i64().unwrap() as i32;
        known = shown["known"].as_str().unwrap().to_owned();
        let changed = |list: &str| -> Vec<Value> {
            let entries = shown["lists"][list]["changed"].as_object();
            entries
                .into_iter()
                .flat_map(|entries| entries.values().cloned())
                .collect()
        };
        for message in &changed("messages") {
            if message["role"] == "assistant"
                && let Some(after) = screen.after(message["turnId"].as_str().unwrap())
            {
                let _ = screen.moments.lock().unwrap().text.get_or_insert(after);
            }
        }
        nth += 1;
        let (app, beside) = (app.clone(), nth);
        let looked = tokio::task::spawn_blocking(move || {
            let mut bytes = 0;
            if beside % 2 == 0 {
                bytes += app.read_snapshot().unwrap().len();
            }
            if beside % 3 != 0 {
                {
                    let mut guard = app.lock().unwrap();
                    let store: &mut Store = &mut guard;
                    let change = store.connection.transaction().unwrap();
                    world::settle_world(&change, &store.config).unwrap();
                    change.commit().unwrap();
                }
                let world = app.read(|store| {
                    snapshot::read_world_snapshot(
                        &store.connection,
                        &store.session_id,
                        &store.config,
                    )
                });
                bytes += serde_json::to_string(&world.unwrap()).unwrap().len();
            }
            bytes
        });
        let bytes = looked.await.unwrap();
        if bytes > 0 {
            screen.got(bytes);
        }
    }
}

/// Asks for the voice of an answer as soon as it hears of one.
async fn hears_of_answers(app: Arc<Application>, screen: Arc<Screen>) {
    let mut announced = app.announced.subscribe();
    while let Ok((event, told)) = announced.recv().await {
        let turn = told["turnId"].as_str().unwrap_or_default().to_owned();
        let after = screen.after(&turn);
        if event != "talk-answered" || after.is_none() {
            continue;
        }
        screen.got(told.to_string().len());
        screen.moments.lock().unwrap().voice = after;
        let speech = told["speechOperationId"].as_str().unwrap().to_owned();
        tokio::spawn(listens(app.clone(), turn, speech, screen.clone()));
    }
}

/// Whether the player begins with so much, by the rule in ui/src/platform/audio/speech-stream-player.ts.
fn begins(delivery: &SoundDelivery, samples: u32) -> bool {
    let ahead = f64::from(samples) / 24_000.0;
    let usual = delivery.usual;
    if let Some(usual) = usual.filter(|usual| usual.samples_per_second >= 1.3 * 24_000.0) {
        return ahead >= (f64::from(usual.gap_ms) / 500.0 + 0.1).max(0.3);
    }
    let gap = f64::from(delivery.largest_gap_ms) / 500.0 + 0.3;
    delivery.pieces >= 2 && delivery.since_first_ms >= 250 && ahead >= gap.clamp(0.75, 3.0)
}

/// Fetches the voice as the player does, and plays it once there is enough of it.
async fn listens(app: Arc<Application>, turn: String, operation: String, screen: Arc<Screen>) {
    let session = app.version().unwrap().session;
    let (mut offset, mut execution) = (0_u32, None);
    loop {
        let wanted = Wanted {
            session: session.clone(),
            operation: operation.clone(),
            offset,
            execution: execution.clone(),
        };
        let heard = next_sound(app.clone(), wanted).await.unwrap();
        screen.got(serde_json::to_string(&heard).unwrap().len());
        let after = screen.after(&turn);
        let mut moments = screen.moments.lock().unwrap();
        match heard {
            SpeechAudioState::Streaming {
                execution_id,
                audio_base64,
                delivery: Some(delivery),
                ..
            } => {
                offset += STANDARD.decode(audio_base64).unwrap().len() as u32 / 2;
                execution = Some(execution_id);
                moments.sound = moments.sound.or(after);
                if begins(&delivery, offset) {
                    moments.plays = moments.plays.or(after);
                }
            }
            SpeechAudioState::Streaming { .. } | SpeechAudioState::Pending { .. } => {}
            _ => {
                moments.sound = moments.sound.or(after);
                moments.plays = moments.plays.or(after);
                return;
            }
        }
    }
}

/// Speaks, and sends what was understood as soon as the screen knows it.
async fn speaks(stage: &Stage, screen: &Screen, nth: usize) -> (String, Instant) {
    let owner = RecordingOwner::Conversation(stage.chat.conversation_id.clone());
    let (recording, take) = voice::transcribe_clip(stage.app.clone(), owner, clip(nth))
        .await
        .unwrap();
    let input = InputEvidence {
        recording_ids: Some(vec![recording]),
        modality: "speech_transcript".into(),
        ..Default::default()
    };
    let sent = Instant::now();
    let turn = stage.sends(take.text.trim().to_owned(), input).await;
    *screen.moments.lock().unwrap() = Default::default();
    *screen.sent.lock().unwrap() = Some((turn.clone(), sent));
    (turn, sent)
}

fn middle(mut values: Vec<u128>) -> u128 {
    values.sort_unstable();
    values.get(values.len() / 2).copied().unwrap_or_default()
}

#[tokio::test(flavor = "multi_thread", worker_threads = 6)]
#[ignore = "measures, for a minute or two"]
async fn how_long_an_answer_takes() {
    crate::ai::graph::COMPARED.store(false, Ordering::Relaxed);
    let lines = std::env::var("SKELLY_LINES").map_or(9, |lines| lines.parse().unwrap());
    let recorded = talks().join("talks/cafe-morning.yaml");
    let talk = Talk::read(&recorded);
    let tape = Tape::read(&recorded.with_extension("recorded.json")).unwrap();
    let server = Server::open(tape, Mode::Replay).await;
    let mut stage = Stage::set(&talk, server.clone()).await;
    let (slow, base) = Slow::open(server, 1).await;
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
    let screen = Arc::new(Screen::default());
    let going = AtomicBool::new(true);
    let running = tokio::spawn(crate::application::scheduler::scheduler(stage.app.clone()));
    let looking = tokio::spawn(looks_on(
        stage.app.clone(),
        stage.chat.conversation_id.clone(),
        screen.clone(),
    ));
    let hearing = tokio::spawn(hears_of_answers(stage.app.clone(), screen.clone()));
    let mut all = Vec::new();
    for nth in 0..lines {
        let line = SAID[nth % SAID.len()];
        stage.server.turn.store(line, Ordering::SeqCst);
        *slow.words.lock().unwrap() = talk.lines[line - 1].say.clone().unwrap();
        // Nobody says the same thing twice in a real talk, and whatever is new has to be spoken.
        for cache in ["graph_audio_cache", "workspace_graph_audio_cache"] {
            let forget = format!("DELETE FROM {cache}");
            let store = stage.app.lock().unwrap();
            store.connection.execute(&forget, []).unwrap();
        }
        *screen.received.lock().unwrap() = Default::default();
        *screen.biggest.lock().unwrap() = 0;
        crate::diagnostics::meter::take();
        let (turn, sent) = speaks(&stage, &screen, nth).await;
        while going.load(Ordering::SeqCst) {
            let plays = screen.moments.lock().unwrap().plays.is_some();
            let done = !matches!(stage.state(&turn).as_str(), "pending" | "assisting");
            if plays && done {
                break;
            }
            assert!(
                sent.elapsed() < Duration::from_secs(60),
                "no end to it: {}, played: {plays}",
                stage.state(&turn)
            );
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
        let known = stage.app.timings.latest();
        let timing = known.iter().find(|known| known.turn_id == turn).unwrap();
        let moments = screen.moments.lock().unwrap().clone();
        let (bytes, answers) = *screen.received.lock().unwrap();
        println!(
            "{:>2}  words {:>5}  sent 0  first request {:>5}  first words {:>5}  answered {:>5}  voice asked {:>5}  first sound {:>5}  |  screen: text {:>5}  voice known {:>5}  sound {:>5}  plays {:>5}  |  {:>5} KB in {:>3} answers, the biggest {:>4} KB",
            nth + 1,
            timing.understood_after_ms.unwrap_or_default(),
            timing.first_request.unwrap_or_default(),
            timing.first_words.unwrap_or_default(),
            timing.answered.unwrap_or_default(),
            timing.speech_request.unwrap_or_default(),
            timing.first_sound.unwrap_or_default(),
            moments.text.unwrap_or_default(),
            moments.voice.unwrap_or_default(),
            moments.sound.unwrap_or_default(),
            moments.plays.unwrap_or_default(),
            bytes / 1024,
            answers,
            *screen.biggest.lock().unwrap() / 1024,
        );
        let gap = |later: Option<u32>, before: Option<u32>| {
            u128::from(
                later
                    .unwrap_or_default()
                    .saturating_sub(before.unwrap_or_default()),
            )
        };
        all.push((
            u128::from(timing.understood_after_ms.unwrap_or_default()),
            gap(timing.speech_request, timing.answered),
            u128::from(timing.first_sound.unwrap_or_default()),
            moments.plays.unwrap_or_default(),
        ));
        if std::env::var_os("SKELLY_BUSY").is_some() {
            let busy = crate::diagnostics::meter::take();
            for visit in busy["workspace"].as_array().unwrap().iter().take(14) {
                println!(
                    "        {:<58} {:>4} x  kept {:>7} ms, longest {:>6}  waited {:>7} ms, longest {:>6}",
                    visit["at"].as_str().unwrap(),
                    visit["kept"]["times"],
                    visit["kept"]["togetherMs"],
                    visit["kept"]["longestMs"],
                    visit["waited"]["togetherMs"],
                    visit["waited"]["longestMs"],
                );
            }
        }
        // They are listened to before the next one.
        tokio::time::sleep(Duration::from_secs(2)).await;
    }
    println!(
        "in the middle: words {}  answered to voice asked {}  sent to first sound {}  sent to playing {}  end of speaking to playing {}",
        middle(all.iter().map(|one| one.0).collect()),
        middle(all.iter().map(|one| one.1).collect()),
        middle(all.iter().map(|one| one.2).collect()),
        middle(all.iter().map(|one| one.3).collect()),
        middle(all.iter().map(|one| one.0 + one.3).collect()),
    );
    let missing = stage.server.missing.lock().unwrap().clone();
    println!("nobody has recorded: {missing:?}");
    going.store(false, Ordering::SeqCst);
    looking.abort();
    hearing.abort();
    running.abort();
}
