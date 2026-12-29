//! Stands between the application and the AI. It answers from a recording, or passes on what is asked and
//! keeps the answer.
use super::*;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::sync::Weak;
use std::sync::atomic::{AtomicUsize, Ordering};
use tokio::io::{AsyncReadExt, AsyncWriteExt};

#[derive(Clone, Copy, PartialEq)]
pub(super) enum Mode {
    /// Everything comes from the recording. Whatever is not in it is missing.
    Replay,
    /// Whatever is not in it is asked now.
    Record,
    /// The same, and whatever comes of it is written down as what should.
    Trust,
    /// Only what somebody says is asked for, and what was heard in the learner's answer.
    Listen,
}

/// Everything that came back over one talk.
#[derive(Default, Serialize, Deserialize)]
pub(super) struct Tape {
    /// What the server said about itself.
    pub protocol: Value,
    pub answers: Vec<Answer>,
}

#[derive(Clone, Serialize, Deserialize)]
pub(super) struct Answer {
    /// After how many of the learner's lines it was asked.
    pub turn: usize,
    pub operation: String,
    /// Tells apart what is asked more than once in a turn: the beginning of the digest of what it was about.
    pub about: String,
    /// The lines of the answer as they came, but for whom they were for.
    pub events: Vec<Value>,
}

pub(super) struct Server {
    pub base: String,
    pub turn: AtomicUsize,
    /// How often it was asked what it can do.
    pub introduced: AtomicUsize,
    pub tape: Mutex<Tape>,
    /// What was asked and nobody has recorded.
    pub missing: Mutex<Vec<String>>,
    mode: Mode,
    /// Whoever only listens pays out of this.
    purse: Option<Arc<Purse>>,
    /// What was asked for, as it was put, for whoever wants to know why something was said.
    pub asked: Mutex<Vec<Value>>,
    app: Mutex<Weak<Application>>,
    client: reqwest::Client,
}

/// What may be spent on listening, over every run that goes by the same file: it has a line for each answer,
/// with its price in dollars.
pub(super) struct Purse {
    path: PathBuf,
    limit: f64,
    spent: Mutex<f64>,
}

/// More than any one answer costs. As much is put aside for whatever is under way.
const ASIDE: f64 = 0.003;

impl Purse {
    pub fn open(path: PathBuf, limit: f64) -> Self {
        let known = std::fs::read_to_string(&path).unwrap_or_default();
        let price =
            |line: &str| -> f64 { line.split_whitespace().next().unwrap().parse().unwrap() };
        let spent = known.lines().map(price).sum();
        Self {
            path,
            limit,
            spent: Mutex::new(spent),
        }
    }

    pub fn spent(&self) -> f64 {
        *self.spent.lock().unwrap()
    }

    fn puts_aside(&self) -> bool {
        let mut spent = self.spent.lock().unwrap();
        let enough = *spent + ASIDE <= self.limit;
        if enough {
            *spent += ASIDE;
        }
        enough
    }

    /// Whatever does not say what it cost has cost what was put aside for it.
    fn pays(&self, operation: &str, came: &[Value]) {
        use std::io::Write;
        let usage = came.iter().map(|event| &event["response"]["usage"]["cost"]);
        let cost = usage.filter_map(Value::as_f64).next_back().unwrap_or(ASIDE);
        let mut spent = self.spent.lock().unwrap();
        *spent += cost - ASIDE;
        let file = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&self.path);
        writeln!(file.unwrap(), "{cost:.6} {operation}").unwrap();
    }
}

const TRANSCRIPTION: &str = "audio.transcription";
type Reply = (&'static str, Vec<u8>);

fn digest(text: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    format!("{:x}", Sha256::digest(text))[..12].to_owned()
}

impl Server {
    pub async fn open(tape: Tape, mode: Mode) -> Arc<Self> {
        Self::start(tape, mode, None).await
    }

    pub async fn listens(purse: Arc<Purse>) -> Arc<Self> {
        Self::start(Tape::default(), Mode::Listen, Some(purse)).await
    }

    async fn start(tape: Tape, mode: Mode, purse: Option<Arc<Purse>>) -> Arc<Self> {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let server = Arc::new(Self {
            base: format!("http://{}/v1", listener.local_addr().unwrap()),
            turn: AtomicUsize::new(0),
            introduced: AtomicUsize::new(0),
            tape: Mutex::new(tape),
            missing: Mutex::default(),
            mode,
            purse,
            asked: Mutex::default(),
            app: Default::default(),
            // One connection for each question: the local server may close one just as it is taken up again.
            client: reqwest::Client::builder()
                .no_proxy()
                .pool_max_idle_per_host(0)
                .build()
                .unwrap(),
        });
        let serving = Arc::downgrade(&server);
        tokio::spawn(async move {
            while let Ok((socket, _)) = listener.accept().await {
                let Some(server) = serving.upgrade() else {
                    break;
                };
                tokio::spawn(async move { server.serve(socket).await });
            }
        });
        server
    }

    pub fn serves(&self, app: &Arc<Application>) {
        *self.app.lock().unwrap() = Arc::downgrade(app);
    }

    async fn serve(self: Arc<Self>, mut socket: tokio::net::TcpStream) {
        let Some((head, body)) = request(&mut socket).await else {
            return;
        };
        let to = head.split_whitespace().nth(1).unwrap_or_default();
        let (kind, answer) = match to.split('?').next().unwrap_or_default() {
            "/v1/protocol" => {
                self.introduced.fetch_add(1, Ordering::SeqCst);
                self.protocol().await
            }
            "/v1/operations" => self.operation(&body).await,
            "/v1/audio/transcriptions" => self.transcription(&head, body).await,
            other => panic!("nobody has recorded {other}"),
        };
        let head = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
            answer.len()
        );
        // Whoever asked may have gone by now.
        let _ = socket.write_all(head.as_bytes()).await;
        let _ = socket.write_all(&answer).await;
    }

    pub async fn protocol(&self) -> Reply {
        let known = self.tape.lock().unwrap().protocol.clone();
        let said = if known.is_null() {
            let request = self.client.get(format!("{}/protocol", local_ai::BASE));
            let said = request.bearer_auth(local_ai::token().as_str()).send();
            let said: Value = said.await.unwrap().json().await.unwrap();
            // As much of it as the application goes by.
            let kept = json!({
                "protocol": said["protocol"], "version": said["version"],
                "operations_versions": said["operations_versions"], "decisions": said["decisions"],
                "audio": {"version": said["audio"]["version"], "routing": said["audio"]["routing"]},
            });
            self.tape.lock().unwrap().protocol = kept.clone();
            kept
        } else {
            known
        };
        ("application/json", said.to_string().into_bytes())
    }

    /// Which operation of the graph is behind a request, as the workspace has it.
    fn operation_of(&self, id: &str) -> String {
        let app = self.app.lock().unwrap().upgrade();
        let app = app.expect("the talk goes on");
        let store = app.lock().unwrap();
        let found: String = store
            .connection
            .query_row(
                "SELECT operation_contract FROM graph_transport_identities WHERE operation_id=?1
                 UNION ALL SELECT operation_contract FROM workspace_graph_transport_identities WHERE operation_id=?1",
                [id],
                |r| r.get(0),
            )
            .unwrap();
        name_of(&found)
    }

    /// What was recorded about this, once.
    fn recorded(&self, operation: &str, about: &str) -> Option<Answer> {
        let turn = self.turn.load(Ordering::SeqCst);
        let tape = self.tape.lock().unwrap();
        let mut candidates: Vec<_> = tape
            .answers
            .iter()
            .filter(|answer| answer.turn == turn && answer.operation == operation)
            .collect();
        // What is put differently today is about the same thing, as long as nothing else was asked like that.
        // Both messages of a turn are read with the learner, and one of them can still be missing.
        let one_of_two = operation.starts_with("reading.") && self.mode != Mode::Replay;
        if candidates.len() > 1 || one_of_two {
            candidates.retain(|answer| answer.about == about);
        }
        candidates.first().map(|answer| (*answer).clone())
    }

    fn keep(&self, operation: &str, about: &str, events: Vec<Value>) -> Answer {
        let answer = Answer {
            turn: self.turn.load(Ordering::SeqCst),
            operation: operation.into(),
            about: about.into(),
            events,
        };
        self.tape.lock().unwrap().answers.push(answer.clone());
        answer
    }

    fn miss(&self, operation: &str) {
        let turn = self.turn.load(Ordering::SeqCst);
        let missing = format!("{operation} after line {turn}");
        self.missing.lock().unwrap().push(missing);
    }

    async fn operation(&self, body: &[u8]) -> Reply {
        let mut lines = String::new();
        for event in self.answer(body).await.1 {
            lines.push_str(&format!("{event}\n"));
        }
        ("application/x-ndjson", lines.into_bytes())
    }

    /// Which operation was asked for, and the lines that answer it.
    pub async fn answer(&self, body: &[u8]) -> (String, Vec<Value>) {
        let asked: Value = serde_json::from_slice(body).unwrap();
        let [item] = &asked["items"].as_array().unwrap()[..] else {
            panic!("the application asks for one thing at a time")
        };
        let (id, attempt) = (&item["operation_id"], &item["attempt_id"]);
        let operation = self.operation_of(id.as_str().unwrap());
        let request = &item["request"];
        let about = about(request);
        let answer = match (self.recorded(&operation, &about), self.mode) {
            (Some(answer), _) => answer,
            (None, Mode::Record | Mode::Trust) => {
                let came = self.asks(&operation, body).await;
                self.keep(&operation, &about, came)
            }
            (None, Mode::Listen) => Answer {
                turn: 0,
                events: self.hears(&operation, request, body).await,
                operation,
                about,
            },
            (None, Mode::Replay) => {
                self.miss(&operation);
                Answer {
                    turn: 0,
                    operation,
                    about,
                    events: refused("NOT_RECORDED"),
                }
            }
        };
        let lines = answer.events.into_iter().map(|mut event| {
            if event["type"] != "complete" {
                event["operation_id"] = id.clone();
                event["attempt_id"] = attempt.clone();
            }
            event
        });
        (answer.operation, lines.collect())
    }

    async fn asks(&self, operation: &str, body: &[u8]) -> Vec<Value> {
        let sent = self
            .client
            .post(format!("{}/operations", local_ai::BASE))
            .bearer_auth(local_ai::token().as_str())
            .header("content-type", "application/json")
            .body(body.to_vec())
            .send()
            .await
            .unwrap();
        assert!(sent.status().is_success(), "{operation}: {}", sent.status());
        let came = events(&sent.text().await.unwrap());
        let refused = came.iter().find(|event| event["type"] == "error");
        assert!(refused.is_none(), "{operation}: {refused:?}");
        came
    }

    /// The learner is always understood, and has to do without help.
    async fn hears(&self, operation: &str, request: &Value, body: &[u8]) -> Vec<Value> {
        let purse = self.purse.as_ref().expect("whoever listens has a purse");
        match operation {
            "conversation.generate-prose" | "conversation.hear-message" => {
                if !purse.puts_aside() {
                    return refused("NOTHING_LEFT_TO_SPEND");
                }
                let came = self.asks(operation, body).await;
                purse.pays(operation, &came);
                if operation == "conversation.generate-prose" {
                    self.asked.lock().unwrap().push(request["messages"].clone());
                }
                came
            }
            "learning.assess-message" => {
                let known = Tape::read(&talks().join("talks/diego-stuck.recorded.json")).unwrap();
                let mut answers = known.answers.into_iter();
                answers
                    .find(|answer| answer.operation == operation)
                    .unwrap()
                    .events
            }
            _ => refused("NOT_ASKED"),
        }
    }

    async fn transcription(&self, head: &str, body: Vec<u8>) -> Reply {
        let answer = match (self.recorded(TRANSCRIPTION, ""), self.mode) {
            (Some(answer), _) => answer,
            (None, Mode::Record | Mode::Trust) => {
                let sent = self
                    .client
                    .post(format!("{}/audio/transcriptions", local_ai::BASE))
                    .bearer_auth(local_ai::token().as_str())
                    .header("content-type", header(head, "content-type").unwrap())
                    .body(body)
                    .send()
                    .await
                    .unwrap();
                assert!(
                    sent.status().is_success(),
                    "transcription: {}",
                    sent.status()
                );
                self.keep(TRANSCRIPTION, "", vec![sent.json().await.unwrap()])
            }
            (None, Mode::Replay | Mode::Listen) => {
                self.miss(TRANSCRIPTION);
                panic!("nobody has recorded what was understood");
            }
        };
        (
            "application/json",
            answer.events[0].to_string().into_bytes(),
        )
    }
}

/// The head of a request and what is in it, or nothing if whoever asked has gone.
pub(super) async fn request(socket: &mut tokio::net::TcpStream) -> Option<(String, Vec<u8>)> {
    let mut request = Vec::new();
    loop {
        let mut chunk = vec![0; 64 * 1024];
        let count = socket.read(&mut chunk).await.unwrap_or(0);
        if count == 0 {
            return None;
        }
        request.extend_from_slice(&chunk[..count]);
        let Some(end) = request.windows(4).position(|four| four == b"\r\n\r\n") else {
            continue;
        };
        let head = String::from_utf8_lossy(&request[..end]).into_owned();
        let length = header(&head, "content-length").map_or(0, |n| n.parse().unwrap());
        if request.len() >= end + 4 + length {
            return Some((head, request[end + 4..end + 4 + length].to_vec()));
        }
    }
}

fn refused(code: &str) -> Vec<Value> {
    let refused = json!({"type": "error", "code": code, "status": 404});
    vec![refused, json!({"type": "complete", "count": 1})]
}

/// The name of an operation, as the graph keeps its contract.
pub(super) fn name_of(contract: &str) -> String {
    let contract: String = serde_json::from_str(contract).unwrap();
    match contract.split_once(':') {
        Some((_, name)) => name.to_owned(),
        None => contract,
    }
}

/// What a request is about, as far as it takes to tell it from the others of its kind: the last thing that
/// is said in it, or everything there is to judge.
pub(super) fn about(request: &Value) -> String {
    match request["messages"].as_array().and_then(|said| said.last()) {
        Some(last) => digest(last["content"].as_str().unwrap_or_default().as_bytes()),
        None => digest(request["state"].to_string().as_bytes()),
    }
}

/// The lines of an answer without whom they were for. Whatever came while it was being written is put together.
pub(super) fn events(came: &str) -> Vec<Value> {
    let mut events: Vec<Value> = Vec::new();
    for line in came.lines() {
        let mut event: Value = serde_json::from_str(line).unwrap();
        if let Some(fields) = event.as_object_mut() {
            fields.remove("operation_id");
            fields.remove("attempt_id");
        }
        let frames = event["type"] == "frames";
        match events
            .last_mut()
            .filter(|last| frames && last["type"] == "frames")
        {
            Some(last) => {
                let more = event["frames"].as_array().unwrap().clone();
                last["frames"].as_array_mut().unwrap().extend(more);
            }
            None => events.push(event),
        }
    }
    events
}

fn header<'a>(head: &'a str, name: &str) -> Option<&'a str> {
    head.lines().find_map(|line| {
        let (key, value) = line.split_once(':')?;
        key.eq_ignore_ascii_case(name).then(|| value.trim())
    })
}

impl Tape {
    pub fn read(path: &Path) -> Option<Self> {
        let text = std::fs::read(path).ok()?;
        Some(serde_json::from_slice(&text).unwrap())
    }

    /// One line for each answer, so that a change can be read.
    pub fn write(&self, path: &Path) {
        let mut answers: Vec<_> = self.answers.iter().collect();
        answers.sort_by_key(|answer| (answer.turn, answer.operation.clone(), answer.about.clone()));
        let answers: Vec<_> = answers
            .iter()
            .map(|answer| json!(answer).to_string())
            .collect();
        let text = format!(
            "{{\"protocol\":{},\n\"answers\":[\n{}\n]}}\n",
            self.protocol,
            answers.join(",\n")
        );
        std::fs::write(path, text).unwrap();
    }
}
