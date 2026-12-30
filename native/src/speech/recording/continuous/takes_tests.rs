use super::super::tests::{fixture, received};
use super::super::*;
use crate::model::Result;
use std::{io::Write, net::TcpStream, time::Duration};
use tokio::sync::mpsc::{UnboundedReceiver, error::TryRecvError, unbounded_channel};

const PATIENCE: Duration = Duration::from_secs(20);

/// Something that the service was asked to understand, and nobody has answered yet.
struct Asked {
    socket: TcpStream,
    /// How long it was. That tells one take from another.
    size: usize,
}
impl Asked {
    fn answer(mut self, status: &str, body: &str) {
        let length = body.len();
        write!(self.socket, "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {length}\r\nConnection: close\r\n\r\n{body}").unwrap();
    }
    fn understand(self, text: &str) {
        let body = format!(
            r#"{{"version":3,"response":{{"text":"{text}","request_id":"fixture-transcription"}}}}"#
        );
        self.answer("200 OK", &body);
    }
    fn refuse(self) {
        self.answer("400 Bad Request", "{}");
    }
}

/// Takes in everything at once, and answers it when the test does.
fn service() -> (String, UnboundedReceiver<Asked>) {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}/v1", listener.local_addr().unwrap());
    let (ask, asked) = unbounded_channel();
    std::thread::spawn(move || {
        for socket in listener.incoming() {
            let mut socket = socket.unwrap();
            let size = received(&mut socket);
            if ask.send(Asked { socket, size }).is_err() {
                break;
            }
        }
    });
    (url, asked)
}

/// Somebody at a microphone, who is listened to in one way.
struct Speaker {
    _dir: tempfile::TempDir,
    app: Arc<Application>,
    session: Arc<Session>,
    item: String,
    sent: u32,
    listening: tokio::task::JoinHandle<()>,
    asked: UnboundedReceiver<Asked>,
}
impl Speaker {
    async fn new(mode: ListeningMode) -> Self {
        let (url, asked) = service();
        let (_dir, app, session, item) = fixture(Vec::new(), &url);
        session.stop.store(0, Ordering::SeqCst);
        *session.browser.lock().unwrap() = Some(Default::default());
        *session.mode.lock().unwrap() = mode;
        session.settings.lock().unwrap().pause_ms = POLICY.shortest_pause_ms;
        let run = listen(app.clone(), session.clone(), "continuous-fixture".into());
        let listening = tokio::spawn(run);
        let mut speaker = Self {
            _dir,
            app,
            session,
            item,
            sent: 0,
            listening,
            asked,
        };
        speaker.sound(0.5, 0.0001).await;
        speaker
    }
    async fn sound(&mut self, seconds: f32, level: f32) {
        for piece in vec![level; (8000.0 * seconds) as usize].chunks(4000) {
            let push = || {
                let mut page = self.session.browser.lock().unwrap();
                page.as_mut().unwrap().push(self.sent, 8000, piece.to_vec())
            };
            // Only so much of it is taken before somebody has listened to it.
            let taken = async {
                while push().is_err() {
                    tokio::time::sleep(Duration::from_millis(5)).await;
                }
            };
            tokio::time::timeout(PATIENCE, taken).await.unwrap();
            self.sent += 1;
        }
    }
    /// One word, and the pause after it. No two of them are the same, so that each has to be understood by itself.
    async fn say(&mut self, seconds: f32) {
        self.sound(seconds, 0.1 + self.sent as f32 * 0.001).await;
        self.sound(0.4, 0.0001).await;
    }
    async fn next(&mut self) -> Asked {
        let next = tokio::time::timeout(PATIENCE, self.asked.recv()).await;
        next.expect("the service was not asked").unwrap()
    }
    async fn until(&self, what: &str, is: impl Fn(&ListeningStatus) -> bool) -> ListeningStatus {
        let known = async {
            loop {
                *self.session.lease.lock().unwrap() = Instant::now();
                let status = self.session.status.lock().unwrap().clone();
                if is(&status) {
                    return status;
                }
                tokio::time::sleep(Duration::from_millis(5)).await;
            }
        };
        let known = tokio::time::timeout(PATIENCE, known).await;
        known.unwrap_or_else(|_| panic!("it never came to this: {what}"))
    }
    async fn stop(self) -> (ListeningStatus, Vec<String>) {
        let _ = (self.session.stop).compare_exchange(0, 1, Ordering::SeqCst, Ordering::SeqCst);
        self.listening.await.unwrap();
        let status = self.session.status.lock().unwrap().clone();
        assert!(!status.listening && !status.processing && status.queued == 0);
        assert!(self.app.capture.lock().unwrap().is_none());
        let kept = self.app.lock().unwrap();
        let kept = kept.drill_attempts(&self.item, None, 20).unwrap().attempts;
        (status, kept.into_iter().map(|a| a.transcript).collect())
    }
}

use ListeningTakeState::{Completed, Failed, Processing, Queued};

fn states(status: &ListeningStatus) -> Vec<ListeningTakeState> {
    status.takes.iter().map(|take| take.state).collect()
}

#[tokio::test]
async fn several_takes_are_understood_at_once_and_each_is_told_as_soon_as_it_is() -> Result<()> {
    let mut speaker = Speaker::new(ListeningMode::Flow).await;
    let mut told = speaker.app.announced.subscribe();
    speaker.say(0.4).await;
    speaker.say(0.8).await;
    // Neither of them has been answered, and both are on their way.
    let (one, other) = (speaker.next().await, speaker.next().await);
    let (short, long) = if one.size < other.size {
        (one, other)
    } else {
        (other, one)
    };
    let status = speaker.until("two takes", |s| s.takes.len() == 2).await;
    assert_eq!(states(&status), [Processing, Processing]);
    assert!(status.listening && status.processing && status.queued == 0);

    long.understand("dos");
    let status = speaker.until("one is done", |s| s.completed == 1).await;
    assert_eq!(states(&status), [Processing, Completed]);
    assert!(status.listening && status.processing);
    assert_eq!(status.takes[1].text.as_deref(), Some("dos"));
    let (event, id) = told.recv().await.unwrap();
    assert_eq!(event, "take-finished");
    assert_eq!(id, status.takes[1].recording_id.as_str());
    short.understand("uno");
    speaker.until("both are done", |s| s.completed == 2).await;

    let (status, kept) = speaker.stop().await;
    assert!(status.failure.is_none(), "{:?}", status.failure);
    let said: Vec<_> = status.takes.iter().map(|t| t.text.as_deref()).collect();
    assert_eq!(said, [Some("uno"), Some("dos")]);
    assert_eq!(kept.len(), 2);
    Ok(())
}

#[tokio::test]
async fn three_are_on_their_way_at_most_and_eight_with_those_that_wait() {
    let mut speaker = Speaker::new(ListeningMode::Flow).await;
    for nth in 0..9 {
        speaker.say(0.3 + nth as f32 * 0.02).await;
    }
    let mut going = vec![
        speaker.next().await,
        speaker.next().await,
        speaker.next().await,
    ];
    let status = speaker.until("too many of them", |s| !s.listening).await;
    let failure = status.failure.as_ref().unwrap();
    assert!(failure.message.contains("fell behind"), "{failure:?}");
    assert_eq!((status.takes.len(), status.queued), (8, 5));
    assert_eq!(
        states(&status)[..4],
        [Processing, Processing, Processing, Queued]
    );
    let nobody = speaker.asked.try_recv();
    assert!(matches!(nobody, Err(TryRecvError::Empty)));
    // One that is done makes room for the next.
    for done in 1..=8 {
        going.remove(0).understand("sí");
        speaker.until("one more", |s| s.completed == done).await;
        if done <= 5 {
            going.push(speaker.next().await);
        }
    }
    let (status, kept) = speaker.stop().await;
    assert_eq!(states(&status), [Completed; 8]);
    assert_eq!(kept.len(), 8);
}

#[tokio::test]
async fn a_take_that_is_not_understood_does_not_end_it_and_three_in_a_row_do() {
    let mut speaker = Speaker::new(ListeningMode::Flow).await;
    for (nth, understood) in [false, false, true, false, false].into_iter().enumerate() {
        speaker.say(0.4).await;
        let asked = speaker.next().await;
        if understood {
            asked.understand("sí");
        } else {
            asked.refuse();
        }
        let status = speaker.until("it is done", |s| s.completed == nth as u32 + 1);
        let status = status.await;
        assert!(status.listening && status.failure.is_none());
        assert_eq!(status.takes[nth].failure.is_none(), understood);
    }
    speaker.say(0.4).await;
    speaker.next().await.refuse();
    let status = speaker.until("it has ended", |s| !s.listening).await;
    let (failure, last) = (&status.failure, &status.takes[5].failure);
    assert!(failure.is_some());
    assert_eq!(
        failure.as_ref().map(|failure| &failure.message),
        last.as_ref().map(|failure| &failure.message)
    );
    let (status, kept) = speaker.stop().await;
    assert_eq!(
        states(&status),
        [Failed, Failed, Completed, Failed, Failed, Failed]
    );
    assert_eq!(kept, ["sí"]);
}

#[tokio::test]
async fn everywhere_else_one_comes_after_the_other_and_a_failure_is_the_end() {
    let mut speaker = Speaker::new(ListeningMode::Auto).await;
    speaker.say(0.4).await;
    let first = speaker.next().await;
    speaker.say(0.5).await;
    let status = speaker.until("two takes", |s| s.takes.len() == 2).await;
    assert_eq!(states(&status), [Processing, Queued]);
    tokio::time::sleep(Duration::from_millis(100)).await;
    assert!(matches!(speaker.asked.try_recv(), Err(TryRecvError::Empty)));
    first.understand("uno");
    let second = speaker.next().await;
    let status = speaker.until("the first is done", |s| s.completed == 1);
    assert_eq!(states(&status.await), [Completed, Processing]);
    second.refuse();
    let status = speaker.until("it has ended", |s| !s.listening).await;
    assert!(status.failure.is_some());
    assert_eq!(states(&status), [Completed, Failed]);
    let (_, kept) = speaker.stop().await;
    assert_eq!(kept, ["uno"]);
}

#[tokio::test]
async fn whoever_gives_a_run_up_can_begin_the_next_while_a_take_is_still_on_its_way() {
    for given_up in [true, false] {
        let mut speaker = Speaker::new(ListeningMode::Flow).await;
        speaker.say(0.4).await;
        let asked = speaker.next().await;
        assert!(speaker.session.holds_up_the_next(), "it still listens");
        let stop = if given_up { 2 } else { 1 };
        speaker.session.stop.store(stop, Ordering::SeqCst);
        let status = speaker.until("the microphone is off", |s| !s.listening);
        assert_eq!(states(&status.await), [Processing]);
        assert_eq!(speaker.session.holds_up_the_next(), !given_up);
        // It is understood all the same, and kept.
        asked.understand("sí");
        let session = speaker.session.clone();
        let (status, kept) = speaker.stop().await;
        assert_eq!(states(&status), [Completed]);
        assert_eq!(kept, ["sí"]);
        assert!(!session.holds_up_the_next());
    }
}
