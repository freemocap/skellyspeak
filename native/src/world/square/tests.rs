//! From an empty door to a round that is ready, with a stand-in for the two models: one writes down what it was told, and the other
//! reads it without knowing who is meant.
use super::{PrepareSquareRoundInput, SquareRoundView, prepare};
use crate::ai::decisions::MODELS;
use crate::application::Application;
use crate::configuration::Registry;
use crate::model::{ErrorCode, Result};
use crate::world::square::seen::Kind;
use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};

/// How the stand-in behaves, and what it was asked.
#[derive(Default)]
struct Service {
    written: AtomicUsize,
    read: AtomicUsize,
    /// It turns away so many of the next requests to write.
    refuses: Mutex<usize>,
    /// It is not sure about lines that name one of these.
    unsure_of: Mutex<Vec<&'static str>>,
    /// Who was speaking in the lines.
    by: Mutex<Vec<String>>,
}

impl Service {
    /// The line says just what it was told to say.
    fn write(&self, given: &Value) -> Value {
        self.written.fetch_add(1, Ordering::SeqCst);
        let lines = given["entries"].as_array().unwrap().iter().map(|entry| {
            let by = entry["by"].as_str().unwrap().to_owned();
            self.by.lock().unwrap().push(by);
            let seen = entry["seen"].as_array().unwrap().iter();
            let seen: Vec<&str> = seen.map(|one| one.as_str().unwrap()).collect();
            let who = entry["who"].as_str().unwrap();
            json!({"nth": entry["nth"], "said": format!("{who}; {}.", seen.join("; "))})
        });
        json!({"lines": lines.collect::<Vec<_>>()})
    }

    /// Whatever stands in the line is so.
    fn read(&self, questions: &Value) -> Value {
        self.read.fetch_add(1, Ordering::SeqCst);
        let config = Registry::bundled().unwrap();
        let book = config.square();
        let answer = |(id, question): (&String, &Value)| {
            let kind = id.split_once(':').unwrap().1;
            let asked = question["instructions"].as_str().unwrap();
            let line = asked.split(['“', '”']).nth(1).unwrap();
            let says = |said: &str| line.contains(&format!("; {said}"));
            if kind == "correct" {
                let likely = BTreeMap::from([("right", 0.99), ("wrong", 0.01)]);
                return (
                    id.clone(),
                    json!({"type": "choice", "choice": "right", "confidence": 0.99, "probabilities": likely}),
                );
            }
            let value = if kind == "gender" {
                let woman = ["sister", "aunt", "a woman"]
                    .iter()
                    .any(|one| line.contains(one));
                Some(if woman { "woman" } else { "man" })
            } else {
                let mut values = book.seen[kind].values.iter();
                values
                    .find(|(_, value)| says(&value.said))
                    .map(|(name, _)| name.as_str())
            };
            let unsure = self
                .unsure_of
                .lock()
                .unwrap()
                .iter()
                .any(|one| line.contains(one));
            let sure = if unsure { 0.2 } else { 0.99 };
            let choice = value.unwrap_or("not_said");
            let criteria = question["criteria"].as_object().unwrap();
            let other = (1.0 - sure) / (criteria.len() - 1) as f64;
            let likely: BTreeMap<&String, f64> = criteria
                .keys()
                .map(|name| (name, if name == choice { sure } else { other }))
                .collect();
            let answer = json!({"type": "choice", "choice": choice, "confidence": sure, "probabilities": likely});
            (id.clone(), answer)
        };
        let all = questions.as_object().unwrap().iter().map(answer);
        Value::Object(all.collect())
    }

    async fn serve(self: Arc<Self>, mut socket: TcpStream) {
        let mut received = Vec::new();
        let (head, body) = loop {
            let mut buffer = [0; 8192];
            let count = socket.read(&mut buffer).await.unwrap();
            if count == 0 {
                return;
            }
            received.extend_from_slice(&buffer[..count]);
            let Some(end) = received.windows(4).position(|at| at == b"\r\n\r\n") else {
                continue;
            };
            let head = String::from_utf8_lossy(&received[..end]).to_lowercase();
            let long = head
                .lines()
                .find_map(|line| line.strip_prefix("content-length: "));
            let long: usize = long.map_or(0, |long| long.parse().unwrap());
            if received.len() >= end + 4 + long {
                break (head, received[end + 4..end + 4 + long].to_vec());
            }
        };
        let (status, kind, answer) = if head.starts_with("get /v1/protocol ") {
            let said = json!({"operations_versions": [3], "decisions": {"models": MODELS}});
            ("200 OK", "application/json", said.to_string())
        } else {
            let sent: Value = serde_json::from_slice(&body).unwrap();
            let item = &sent["items"][0];
            let request = &item["request"];
            let refuses = request["questions"].is_null() && {
                let mut left = self.refuses.lock().unwrap();
                let one_more = *left > 0;
                *left = left.saturating_sub(1);
                one_more
            };
            let mut response = json!({"id": "stand-in", "model": request["model"],
                "usage": {"prompt_tokens": 900, "completion_tokens": 200, "input_tokens": 900, "output_tokens": 0}});
            if request["questions"].is_null() {
                let given = request["messages"][1]["content"].as_str().unwrap();
                let content = self
                    .write(&serde_json::from_str(given).unwrap())
                    .to_string();
                response["choices"] =
                    json!([{"finish_reason": "stop", "message": {"content": content}}]);
            } else {
                response["answers"] = self.read(&request["questions"]);
            }
            let (operation, attempt) = (&item["operation_id"], &item["attempt_id"]);
            let line = if refuses {
                json!({"type": "error", "operation_id": operation, "attempt_id": attempt, "code": "BUSY", "status": 503, "retry_after": null})
            } else {
                json!({"type": "result", "operation_id": operation, "attempt_id": attempt, "response": response})
            };
            let end = json!({"type": "complete", "count": 1});
            ("200 OK", "application/x-ndjson", format!("{line}\n{end}\n"))
        };
        let answer = format!(
            "HTTP/1.1 {status}\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{answer}",
            answer.len()
        );
        let _ = socket.write_all(answer.as_bytes()).await;
    }
}

/// An app with a village whose square is open, and with the stand-in for an AI.
async fn on_the_square() -> (tempfile::TempDir, Arc<Application>, Arc<Service>, String) {
    let dir = tempfile::tempdir().unwrap();
    let state = Application::start(&dir.path().join("square.sqlite3"), None);
    let service = Arc::new(Service::default());
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://{}/v1", listener.local_addr().unwrap());
    let own = service.clone();
    tokio::spawn(async move {
        while let Ok((socket, _)) = listener.accept().await {
            tokio::spawn(own.clone().serve(socket));
        }
    });
    let village = {
        let store = state.lock().unwrap();
        store
            .connection
            .execute(
                "UPDATE ai_config SET route='custom',custom_config=json_set(custom_config,'$.baseUrl',?1,'$.bearerAuth',json('false'))",
                [&base],
            )
            .unwrap();
        crate::world::tests::with_a_square(&store)
    };
    (dir, state, service, village)
}

async fn ask(state: &Arc<Application>, village: &str, challenge: u8) -> Result<SquareRoundView> {
    let session = state.lock().unwrap().session_id.clone();
    let input = PrepareSquareRoundInput {
        village_id: village.to_owned(),
        challenge: Some(challenge),
        explanation: "english".into(),
        explanation_variety: None,
    };
    prepare(state.clone(), session, input).await
}

fn runs(state: &Arc<Application>) -> i64 {
    let store = state.lock().unwrap();
    let sql = "SELECT COUNT(*) FROM workspace_graph_runs WHERE kind='square_lines'";
    store.connection.query_row(sql, [], |r| r.get(0)).unwrap()
}

#[tokio::test(flavor = "multi_thread")]
async fn a_round_is_ready_before_it_begins_and_stays_until_somebody_plays_it() {
    let (_dir, state, service, village) = on_the_square().await;
    let round = ask(&state, &village, 62).await.unwrap();
    assert_eq!(round.calls.len(), 8);
    assert_eq!((round.challenge, round.there.len()), (62, 10));
    assert_eq!(service.written.load(Ordering::SeqCst), 3);
    assert_eq!(service.read.load(Ordering::SeqCst), 3);
    for call in &round.calls {
        assert!((call.person as usize) < round.people.len());
        assert!(!call.text.is_empty() && !call.who.voice.is_empty());
    }
    assert!(round.calls.last().unwrap().comes.is_none());
    // Whoever still has brambles around them does not walk about on the square.
    let names: Vec<&str> = round
        .calls
        .iter()
        .map(|call| call.who.name.as_str())
        .collect();
    assert!(names.contains(&"Itzel"), "{names:?}");
    assert!(!names.contains(&"Diego"), "{names:?}");
    // What they say depends on whether a woman or a man says it.
    let by = service.by.lock().unwrap().clone();
    assert!(by.contains(&"a woman".to_owned()) && by.contains(&"a man".to_owned()));

    // Another look at the door takes the one that is there, as hard as it is wanted now.
    let again = ask(&state, &village, 64).await.unwrap();
    assert_eq!(
        (again.id.as_str(), again.challenge),
        (round.id.as_str(), 64)
    );
    assert_eq!(runs(&state), 3);
    // Something harder is another round.
    let harder = ask(&state, &village, 95).await.unwrap();
    assert_ne!(harder.id, round.id);
    assert_eq!(harder.there.len(), 12);

    let ready = state.square.find(&round.id).unwrap();
    {
        let store = state.lock().unwrap();
        super::begin(&store.connection, &store.config, &ready).unwrap();
        let sql = "SELECT COUNT(*) FROM square_calls WHERE round_id=?1 AND npc_id IS NOT NULL";
        let kept: i64 = store
            .connection
            .query_row(sql, [&round.id], |r| r.get(0))
            .unwrap();
        assert_eq!(kept, 8);
    }
    state.square.begun(&round.id);
    assert!(state.square.find(&round.id).is_none());
    let next = ask(&state, &village, 62).await.unwrap();
    assert_ne!(next.id, round.id);
    // What it took is in the statistics, beside everything else that an AI was asked.
    let store = state.lock().unwrap();
    let usage = crate::ai::workspace_graph::usage(&store.connection, Some("spanish"), None);
    assert!(usage.unwrap().input >= 4 * 900);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_line_that_nobody_can_be_sure_of_is_never_heard() {
    let (_dir, state, service, village) = on_the_square().await;
    service.unsure_of.lock().unwrap().push("my brother");
    let round = ask(&state, &village, 20).await.unwrap();
    assert!(round.calls.len() >= 6, "{}", round.calls.len());
    assert!(
        !round
            .calls
            .iter()
            .any(|call| call.text.contains("my brother"))
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn where_the_service_fails_it_says_so_and_the_next_try_works() {
    let (_dir, state, service, village) = on_the_square().await;
    *service.refuses.lock().unwrap() = 3;
    let failure = ask(&state, &village, 40).await.unwrap_err();
    assert!(failure.message.contains("503"), "{}", failure.message);
    let round = ask(&state, &village, 40).await.unwrap();
    assert_eq!(round.calls.len(), 8);
    // Nobody is sure of anything: then there is no round, and it does not go on forever.
    service.unsure_of.lock().unwrap().push(";");
    let asked = service.written.load(Ordering::SeqCst);
    let failure = ask(&state, &village, 90).await.unwrap_err();
    assert_eq!(failure.code, ErrorCode::Provider);
    assert_eq!(service.written.load(Ordering::SeqCst) - asked, 6);
}

#[tokio::test(flavor = "multi_thread")]
async fn whoever_asks_again_does_not_wait_for_the_one_before() {
    let (_dir, state, service, village) = on_the_square().await;
    let asks = [10, 40, 80].map(|challenge| {
        let (state, village) = (state.clone(), village.clone());
        tokio::spawn(async move { ask(&state, &village, challenge).await })
    });
    let mut rounds = Vec::new();
    for asked in asks {
        rounds.push(asked.await.unwrap());
    }
    let ready: Vec<u8> = rounds
        .iter()
        .flatten()
        .map(|round| round.challenge)
        .collect();
    assert!(!ready.is_empty() && ready.len() <= 2, "{ready:?}");
    for given_up in rounds.iter().filter_map(|round| round.as_ref().err()) {
        assert_eq!(given_up.code, ErrorCode::Conflict);
    }
    assert!(service.written.load(Ordering::SeqCst) <= 6);
}

#[test]
fn everything_that_can_be_drawn_can_be_said() {
    let config = Registry::bundled().unwrap();
    for kind in Kind::ALL {
        for value in kind.values() {
            assert!(config.square().value(kind.name(), value).is_some());
        }
    }
}
