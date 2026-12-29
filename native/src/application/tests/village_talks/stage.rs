//! Puts a talk on: a new workspace with the village as the talk needs it, the learner's lines one after the other, and
//! a look at what has become of it.
use super::built;
use super::server::{Mode, Server, Tape};
use super::*;
use crate::ai::graph::Disposition;
use crate::learning::coaching::answer_lines::AnswerLines;
use crate::learning::coaching::{AnswerWay, InputEvidence};
use crate::model::{Action, Difficulty};
use crate::speech::recording::owner::RecordingOwner;
use crate::world::{CreateVillageInput, OpenNpcConversationResult, WorldSnapshot};
use crate::world::{store as world, thorns, villagers};
use rusqlite::params;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::sync::atomic::Ordering;
use unicode_normalization::UnicodeNormalization;

pub(super) const SAVE: &str = "talk.sqlite3";

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Talk {
    pub about: String,
    pub region: String,
    pub with: String,
    #[serde(default)]
    pub inside: bool,
    pub level: Difficulty,
    /// Places without thorns, besides the welcome center.
    #[serde(default)]
    pub free: Vec<String>,
    #[serde(default)]
    pub bag: Vec<String>,
    #[serde(default)]
    pub coins: i64,
    /// What the learner has decided for people here before.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub decided: BTreeMap<String, String>,
    pub lines: Vec<Line>,
    #[serde(default)]
    pub after: After,
}

impl Talk {
    pub fn read(path: &Path) -> Self {
        serde_yaml_ng::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
    }

    pub fn write(&self, path: &Path) {
        std::fs::write(path, serde_yaml_ng::to_string(self).unwrap()).unwrap();
    }
}

/// Something the learner says, and what it brings about.
#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields, default)]
pub(super) struct Line {
    /// Typed, or a recording and what it says.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub say: Option<String>,
    /// `picked` among the lines that the AI has written for this moment, or `built` out of words that it
    /// has chosen for it. Which line it was is what they `say`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub by: Option<AnswerWay>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub voice: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub understood: Option<String>,
    /// The app is closed before this, and opened again.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub another_day: bool,
    /// The coins that the message itself has brought. Not looked at where it is left out.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pays: Option<i64>,
    /// How the talk goes on, as it was heard. Not looked at where it is left out.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub turn: Option<String>,
    /// What came true with the answer, and the words that did it: “order coffee: un cafecito”.
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub does: BTreeMap<String, String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub decides: Option<String>,
    /// Help with the message that the AI has made a mess of. It happens, and the talk goes on.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub fails: Vec<String>,
}

/// What it looks like in the end. Whatever is left out is not looked at. How many coins there are is not
/// among it: people leave a tip now and then.
#[derive(Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields, default)]
pub(super) struct After {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bag: Option<Vec<String>>,
    /// Whether the talk goes on when the learner walks up again.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub open: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub wishes: Option<BTreeMap<String, String>>,
    /// The places that are free.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub free: Option<Vec<String>>,
}

pub(super) struct Stage {
    pub app: Arc<Application>,
    pub server: Arc<Server>,
    pub client: reqwest::Client,
    pub chat: OpenNpcConversationResult,
    pub dir: tempfile::TempDir,
}

pub(super) async fn play(path: &Path, mode: Mode) {
    perform(path, mode, None).await;
}

/// Plays a talk and leaves its save behind. The learner can take a line back once it is answered, and send it
/// again: the `again`th.
pub(super) async fn perform(path: &Path, mode: Mode, again: Option<usize>) -> tempfile::TempDir {
    let mut talk = Talk::read(path);
    let recording = path.with_extension("recorded.json");
    let tape = match (Tape::read(&recording), mode) {
        (Some(tape), _) => tape,
        (None, Mode::Replay) => panic!("nobody has recorded {}", path.display()),
        (None, _) => Tape::default(),
    };
    let server = Server::open(tape, mode).await;
    let mut stage = Stage::set(&talk, server).await;
    // Nobody answers within the same second, and whoever reads a save goes by that.
    let pause = Duration::from_secs(u64::from(again.is_some()));
    let first = stage.opens(mode).await;
    tokio::time::sleep(pause).await;
    let mut wrong = Vec::new();
    for (nth, line) in talk.lines.iter_mut().enumerate() {
        if line.another_day {
            stage = stage.another_day().await;
        }
        stage.server.turn.store(nth + 1, Ordering::SeqCst);
        if let Some(way) = line.by {
            let found = stage.finds(way, line.say.as_deref()).await;
            if mode != Mode::Replay {
                stage.server.tape.lock().unwrap().write(&recording);
            }
            line.say = Some(found.unwrap_or_else(|why| panic!("line {}: {why}", nth + 1)));
        }
        let mut turn = stage.says(path, line, None).await;
        stage.settles(&turn).await;
        if again == Some(nth + 1) {
            tokio::time::sleep(pause).await;
            turn = stage.says(path, line, Some(turn)).await;
            stage.settles(&turn).await;
        }
        tokio::time::sleep(pause).await;
        if mode != Mode::Replay {
            // Whatever has been paid for is kept, however it goes on.
            stage.server.tape.lock().unwrap().write(&recording);
            println!("{}", stage.told(&turn));
        }
        let (seen, missing) = stage.looks(&turn);
        let mut check = |what: &str, is: String, should: String| {
            if is != should {
                wrong.push(format!("line {}: {what} {is} and not {should}", nth + 1));
            }
        };
        check(
            "does",
            format!("{:?}", seen.does),
            format!("{:?}", line.does),
        );
        check(
            "decides",
            format!("{:?}", seen.decides),
            format!("{:?}", line.decides),
        );
        check(
            "fails with",
            format!("{:?}", seen.fails),
            format!("{:?}", line.fails),
        );
        if line.pays.is_some() {
            check(
                "pays",
                format!("{:?}", seen.pays),
                format!("{:?}", line.pays),
            );
        }
        if line.turn.is_some() {
            check(
                "goes on as",
                format!("{:?}", seen.turn),
                format!("{:?}", line.turn),
            );
        }
        check("is missing", format!("{missing:?}"), "[]".into());
        *line = Line {
            say: line.say.take(),
            by: line.by,
            pays: line.by.and(seen.pays),
            voice: line.voice.take(),
            understood: line.understood.take(),
            another_day: line.another_day,
            ..seen
        };
    }
    stage.remembers(&first, talk.lines.len());
    // Once in a while is enough to know a server, and not before each of some fifty requests. Whatever a
    // message starts at the same time asks together, on every day of the talk.
    let introduced = stage.server.introduced.load(Ordering::SeqCst);
    assert!(
        introduced <= 12,
        "the server was asked {introduced} times what it can do"
    );
    let after = stage.leaves(&talk);
    let is = serde_json::to_value(&after).unwrap();
    let should = serde_json::to_value(&talk.after).unwrap();
    for (what, should) in should.as_object().unwrap() {
        if is[what] != *should {
            wrong.push(format!("in the end: {what} {} and not {should}", is[what]));
        }
    }
    if mode == Mode::Trust {
        talk.after = after;
        talk.write(path);
        wrong.clear();
    }
    let missing = stage.server.missing.lock().unwrap().join(", ");
    assert!(
        wrong.is_empty(),
        "{}:\n{}\nWhat the application has asked for and nobody has recorded: {missing}. To record a talk \
         again, see tools/test-fixtures/village-talks/README.md.",
        path.display(),
        wrong.join("\n")
    );
    stage.rests().await;
    stage.dir
}

impl Stage {
    pub async fn set(talk: &Talk, server: Arc<Server>) -> Self {
        let dir = tempfile::tempdir().unwrap();
        let app = Application::start(&dir.path().join(SAVE), None);
        server.serves(&app);
        let chat = {
            let mut store = app.lock().unwrap();
            store.prepare_chat().unwrap();
            let route = "UPDATE ai_config SET route='custom',custom_config=json_set(custom_config,'$.baseUrl',?1,'$.bearerAuth',json('false'))";
            store.connection.execute(route, [&server.base]).unwrap();
            let village = world::create_village(
                &store.connection,
                &store.session_id,
                &store.config,
                CreateVillageInput {
                    region_id: talk.region.clone(),
                    template_id: None,
                    name: None,
                    language_id: None,
                    variety_id: None,
                    flavor: None,
                },
            )
            .unwrap()
            .villages
            .remove(0);
            let free: Vec<_> = talk.free.iter().map(String::as_str).collect();
            thorns::clear(&store.connection, &village.id, &free);
            for item in &talk.bag {
                let put = "INSERT INTO village_inventory(id,learner_id,village_id,item_id,quantity,purchase_mode) SELECT ?1,id,?2,?3,1,'gift' FROM learner";
                let id = uuid::Uuid::new_v4().to_string();
                store
                    .connection
                    .execute(put, params![id, village.id, item])
                    .unwrap();
            }
            for (wish, option) in &talk.decided {
                let decide = "INSERT INTO village_wishes(village_id,wish_id,option_id,npc_id,turn_id) SELECT ?1,?2,?3,id,'before' FROM village_npcs WHERE village_id=?1 LIMIT 1";
                store
                    .connection
                    .execute(decide, params![village.id, wish, option])
                    .unwrap();
            }
            if talk.coins > 0 {
                let save = "INSERT INTO currency_ledger(id,learner_id,delta,reason,source_kind,source_id,policy_id) SELECT ?1,id,?2,'adjustment','transaction',?1,'test' FROM learner";
                store
                    .connection
                    .execute(save, params!["saved", talk.coins])
                    .unwrap();
            }
            let npc = village
                .npcs
                .iter()
                .find(|npc| npc.template_npc_id == talk.with)
                .unwrap();
            let chat = villagers::open_npc_conversation(
                &store.connection,
                &store.session_id,
                &store.config,
                &village.id,
                &npc.id,
                talk.inside,
                Some(talk.level.clone()),
            )
            .unwrap();
            // Nothing in these talks is listened to, and speech would be the greatest part of a recording by far.
            let quiet = "UPDATE conversation_settings SET settings=json_set(settings,'$.readAloud',json('false')) WHERE conversation_id=?1";
            store
                .connection
                .execute(quiet, [&chat.conversation_id])
                .unwrap();
            chat
        };
        Self {
            app,
            server,
            client: provider::client().unwrap(),
            chat,
            dir,
        }
    }

    /// Until nothing is going on in the app any more, so that it can be closed.
    pub async fn rests(&self) {
        while Arc::strong_count(&self.app) > 1 {
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    }

    /// Closes the app and opens it again, from what is in its save.
    async fn another_day(self) -> Self {
        self.rests().await;
        let Self {
            app,
            server,
            client,
            chat,
            dir,
        } = self;
        drop(app);
        let app = Application::start(&dir.path().join(SAVE), None);
        server.serves(&app);
        Self {
            app,
            server,
            client,
            chat,
            dir,
        }
    }

    pub fn execute(&self, action: Action) -> String {
        let mut store = self.app.lock().unwrap();
        let session_id = store.session_id.clone();
        let command = Command {
            session_id,
            action_id: uuid::Uuid::new_v4().to_string(),
            action,
        };
        store.execute(command).unwrap().entity_id
    }

    /// Sends a message the way the screen does, with everything that waits for one.
    pub async fn sends(&self, text: String, input: InputEvidence) -> String {
        let action = Action::SendMessage {
            conversation_id: self.chat.conversation_id.clone(),
            text,
            expected_revision: self.conversation().revision,
            input,
        };
        let command = Command {
            session_id: self.app.version().unwrap().session,
            action_id: uuid::Uuid::new_v4().to_string(),
            action,
        };
        let app = self.app.clone();
        let receipt = tokio::task::spawn_blocking(move || {
            let receipt = app.execute_command(command);
            app.scheduler_wake.notify_waiters();
            app.conversation_changed.notify_waiters();
            receipt
        });
        receipt.await.unwrap().unwrap().entity_id
    }

    pub fn conversation(&self) -> crate::model::Conversation {
        let snapshot = self.app.lock().unwrap().snapshot().unwrap();
        let mut all = snapshot.conversations.into_iter();
        all.find(|known| known.id == self.chat.conversation_id)
            .unwrap()
    }

    /// The villager speaks first, as soon as the window is open.
    pub async fn opens(&self, mode: Mode) -> String {
        let current = self.conversation();
        let turn = self.execute(Action::StartConversation {
            conversation_id: current.id.clone(),
            configuration: crate::conversations::direction::ConversationStartConfig {
                prompt_editor: None,
                difficulty: current.settings.difficulty.clone(),
                variety_id: current.settings.variety_id.clone(),
                direction: current.settings.direction.clone(),
            },
            message: None,
            input: None,
            expected_revision: current.revision,
        });
        self.settles(&turn).await;
        if mode != Mode::Replay {
            println!("{}", self.told(&turn));
        }
        turn
    }

    /// Asks for lines to answer the villager with, and takes this one, or the first that will do.
    async fn finds(
        &self,
        way: AnswerWay,
        known: Option<&str>,
    ) -> std::result::Result<String, String> {
        let lines = match way {
            AnswerWay::Picked => AnswerLines::Pick,
            AnswerWay::Built => AnswerLines::Build,
            _ => panic!("whoever says or writes a line has it already"),
        };
        let theirs = || {
            let store = self.app.lock().unwrap();
            let shown = store.conversation_snapshot(&self.chat.conversation_id, None);
            let mut messages = shown.unwrap().messages.into_iter().rev();
            messages
                .find(|message| message.role == "assistant")
                .unwrap()
        };
        self.execute(Action::RequestAnswerLines {
            message_id: theirs().id,
            lines,
            again: false,
        });
        let late = tokio::time::Instant::now() + Duration::from_secs(60);
        loop {
            let woken = self.app.scheduler_wake.notified();
            tokio::pin!(woken);
            woken.as_mut().enable();
            graph_execution::schedule(&self.app, &self.client)
                .await
                .unwrap();
            let message = theirs();
            let offered: Option<Vec<String>> = match lines {
                AnswerLines::Pick => message.lines_to_pick.map(|written| {
                    let answers = written.lines.into_iter().filter(|line| line.answers);
                    answers.map(|line| line.text).collect()
                }),
                AnswerLines::Build => message
                    .words_to_build
                    .filter(|words| words.words.iter().all(|word| word.forms.is_some()))
                    .map(|words| built::lines(&words, known)),
            };
            if let Some(offered) = offered {
                let found = match known {
                    // However the marks over one letter are ordered.
                    Some(known) => offered.iter().find(|line| line.nfc().eq(known.nfc())),
                    // What only the learner knows is for them to write.
                    None => offered.iter().find(|line| !line.contains('…')),
                };
                return found
                    .cloned()
                    .ok_or_else(|| format!("{known:?} is not among {offered:?}"));
            }
            if let Some(why) = message
                .lines_to_pick_error
                .or(message.words_to_build_error)
                .or(message.word_forms_error)
            {
                return Err(format!("no lines came: {why}"));
            }
            assert!(tokio::time::Instant::now() < late, "no lines came in time");
            let patience = tokio::time::Instant::now() + Duration::from_millis(500);
            let _ = tokio::time::timeout_at(patience, woken).await;
        }
    }

    /// Sends a line, or sends it in place of one that was sent before.
    pub async fn says(&self, path: &Path, line: &Line, instead: Option<String>) -> String {
        let (text, input) = match (&line.say, &line.voice) {
            (Some(text), None) => {
                let input = InputEvidence {
                    way: line.by,
                    suggestion: line.by == Some(AnswerWay::Picked),
                    scaffold: line.by == Some(AnswerWay::Built),
                    missed: (line.by == Some(AnswerWay::Picked)).then_some(0),
                    ..Default::default()
                };
                (text.clone(), input)
            }
            (None, Some(voice)) => {
                let clip = std::fs::read(path.with_file_name(voice)).unwrap();
                let owner = RecordingOwner::Conversation(self.chat.conversation_id.clone());
                let heard = voice::transcribe_clip(self.app.clone(), owner, clip).await;
                let (recording, heard) = heard.unwrap();
                let input = InputEvidence {
                    recording_ids: Some(vec![recording]),
                    modality: "speech_transcript".into(),
                    ..Default::default()
                };
                // As it stands in the field for the message, where it is put before it is sent.
                (heard.text.trim().to_owned(), input)
            }
            _ => panic!("a line is either typed or spoken"),
        };
        if let Some(understood) = &line.understood {
            assert_eq!(&text, understood);
        }
        let conversation_id = self.chat.conversation_id.clone();
        let expected_revision = self.conversation().revision;
        self.execute(match instead {
            None => Action::SendMessage {
                conversation_id,
                text,
                expected_revision,
                input,
            },
            Some(turn_id) => Action::ReviseTurn {
                conversation_id,
                turn_id,
                text,
                expected_revision,
                input,
            },
        })
    }

    pub fn state(&self, turn: &str) -> String {
        let store = self.app.lock().unwrap();
        let read = "SELECT state FROM turns WHERE id=?1";
        store
            .connection
            .query_row(read, [turn], |r| r.get(0))
            .unwrap()
    }

    /// Until everything about a message is done: the answer, and all the help with it.
    pub async fn settles(&self, turn: &str) {
        let late = tokio::time::Instant::now() + Duration::from_secs(120);
        loop {
            let woken = self.app.scheduler_wake.notified();
            tokio::pin!(woken);
            woken.as_mut().enable();
            graph_execution::schedule(&self.app, &self.client)
                .await
                .unwrap();
            if !matches!(self.state(turn).as_str(), "pending" | "assisting") {
                break;
            }
            let patience = tokio::time::Instant::now() + Duration::from_millis(500);
            let _ = tokio::time::timeout_at(patience, woken).await;
            assert!(
                tokio::time::Instant::now() < late,
                "{}",
                self.nodes(turn).join("\n")
            );
        }
    }

    fn graph(&self, turn: &str) -> BTreeMap<String, Disposition> {
        let store = self.app.lock().unwrap();
        let runtime = &store.graph_runtime;
        let seen = runtime.inspection(&store.connection, &self.chat.conversation_id, turn);
        seen.unwrap().unwrap().nodes
    }

    /// What is known about whatever has not worked out.
    fn why(&self, turn: &str) -> String {
        let store = self.app.lock().unwrap();
        let (db, runtime) = (&store.connection, &store.graph_runtime);
        let seen = runtime.inspection(db, &self.chat.conversation_id, turn);
        let seen = seen.unwrap().unwrap();
        let failed = seen
            .nodes
            .iter()
            .filter(|(_, state)| matches!(state, Disposition::Failed | Disposition::Unknown));
        let mut known = vec![format!("{:?}", self.server.missing.lock().unwrap())];
        for (node, _) in failed {
            for attempt in seen.attempts.get(node).into_iter().flatten() {
                let (engine, revision) = (&seen.engine, &seen.revision);
                let back =
                    crate::ai::inspection::attempt(db, engine, turn, revision, node, &attempt.id);
                let back = back.unwrap();
                known.push(format!("{node}: {:?} {:?}", back.outcome, back.evidence));
            }
        }
        known.join("\n")
    }

    fn nodes(&self, turn: &str) -> Vec<String> {
        let nodes = self.graph(turn).into_iter();
        nodes
            .map(|(node, state)| format!("{node}: {state:?}"))
            .collect()
    }

    pub fn world(&self) -> WorldSnapshot {
        let store = self.app.lock().unwrap();
        world::open_world(&store.connection, &store.session_id, &store.config).unwrap()
    }

    /// What a line has brought about, and what help is missing with it.
    fn looks(&self, turn: &str) -> (Line, Vec<String>) {
        let failed = self.graph(turn).into_iter().filter(|(_, state)| {
            use Disposition::{Blocked, Failed, Unknown};
            matches!(state, Failed | Unknown | Blocked)
        });
        let world = self.world();
        let deeds = world
            .recent_deeds
            .iter()
            .filter(|deed| deed.turn_id == turn);
        let does = deeds.map(|deed| {
            let kind = serde_json::to_value(deed.kind).unwrap();
            let did = format!("{} {}", kind.as_str().unwrap(), deed.item_id);
            (did.trim().to_owned(), deed.words.clone())
        });
        let state = self.state(turn);
        assert_eq!(state, "succeeded", "nobody answered: {}", self.why(turn));
        let store = self.app.lock().unwrap();
        let read = "SELECT turn,option_id FROM village_heard WHERE turn_id=?1";
        let heard = store
            .connection
            .query_row(read, [turn], |r| Ok((r.get(0)?, r.get(1)?)));
        let (went_on, decides) = heard.unwrap();
        let read = "SELECT delta FROM currency_ledger WHERE source_kind='turn' AND source_id=?1 AND reason='favor_completed'";
        let paid = store.connection.query_row(read, [turn], |r| r.get(0));
        let seen = Line {
            pays: paid.ok(),
            turn: Some(went_on),
            does: does.collect(),
            decides,
            fails: failed.map(|(node, _)| node).collect(),
            ..Line::default()
        };
        // Everybody can see what was said in their own language as well.
        let shown = store
            .conversation_snapshot(&self.chat.conversation_id, None)
            .unwrap();
        let missing = shown
            .messages
            .iter()
            .filter(|message| message.turn_id == turn)
            .filter(|message| message.translation_state.as_deref() != Some("succeeded"))
            .map(|message| format!("translation for the {}", message.role))
            .collect();
        (seen, missing)
    }

    /// Every step of the app writes down what its engine knows, so that has to be little however long a talk gets: a new
    /// engine follows one that is full. And how the first answer came about can still be looked at.
    fn remembers(&self, first: &str, lines: usize) {
        let store = self.app.lock().unwrap();
        let db = &store.connection;
        let count = |read: &str| db.query_row(read, [], |r| r.get::<_, i64>(0)).unwrap();
        let followed =
            count("SELECT COUNT(*)-COUNT(DISTINCT substr(catalog,1,56)) FROM graph_engines");
        assert!(lines < 5 || followed > 0, "one engine had all of it");
        let kept = count("SELECT MAX(length(checkpoint)) FROM graph_engines");
        assert!(kept < 420 * 1024, "{kept} bytes are written at every step");

        let seen = store
            .graph_runtime
            .inspection(db, &self.chat.conversation_id, first);
        let seen = seen.unwrap().unwrap();
        let attempt = &seen.attempts["reply"][0].id;
        let back = crate::ai::inspection::attempt(
            db,
            &seen.engine,
            first,
            &seen.revision,
            "reply",
            attempt,
        );
        assert!(back.unwrap().outcome.is_some());
    }

    /// What has become of the village.
    fn leaves(&self, talk: &Talk) -> After {
        let world = self.world();
        let village = &world.villages[0];
        let mut npcs = village.npcs.iter();
        let npc = npcs.find(|npc| npc.template_npc_id == talk.with).unwrap();
        let here = if talk.inside {
            npc.room.as_ref()
        } else {
            Some(&npc.talk)
        };
        let mut bag: Vec<_> = world
            .inventory
            .iter()
            .map(|held| held.item_id.clone())
            .collect();
        bag.sort();
        let free = village.buildings.iter().filter(|place| place.tier > 0);
        let mut free: Vec<_> = free.map(|place| place.archetype_id.clone()).collect();
        free.sort();
        After {
            bag: Some(bag),
            open: here.map(|talk| talk.open),
            wishes: Some(
                village
                    .wishes
                    .iter()
                    .map(|wish| (wish.id.clone(), wish.option.clone()))
                    .collect(),
            ),
            free: Some(free),
        }
    }

    /// What was answered in a turn, the phrases that the app offers for it, and whether the talk goes on.
    pub fn heard(&self, turn: &str) -> (Option<String>, Vec<String>, bool) {
        let shown = {
            let store = self.app.lock().unwrap();
            let shown = store.conversation_snapshot(&self.chat.conversation_id, None);
            shown.unwrap().messages
        };
        let mut theirs = shown.into_iter().rev();
        let theirs = theirs.find(|message| message.turn_id == turn && message.role == "assistant");
        let world = self.world();
        let mut npcs = world.villages[0].npcs.iter();
        let npc = npcs.find(|npc| npc.id == self.chat.npc_id).unwrap();
        let talk = match (&npc.room, self.chat.inside) {
            (Some(room), true) => room,
            _ => &npc.talk,
        };
        let offered = if talk.open {
            &talk.answers
        } else {
            &talk.onward
        };
        (
            theirs.map(|message| message.text),
            offered.clone(),
            talk.open,
        )
    }

    /// Whoever is talked with has never been stuck, or is not any more.
    pub fn free(&self) -> bool {
        let world = self.world();
        let mut npcs = world.villages[0].npcs.iter();
        npcs.any(|npc| npc.id == self.chat.npc_id && npc.free)
    }

    /// How the talk goes on after what the learner said, as it was heard.
    pub fn goes_on(&self, turn: &str) -> Option<String> {
        let store = self.app.lock().unwrap();
        let read = "SELECT turn FROM village_heard WHERE turn_id=?1";
        store.connection.query_row(read, [turn], |r| r.get(0)).ok()
    }

    /// A phrase of the phrasebook in the language of the talk.
    pub fn phrase(&self, id: &str) -> Option<String> {
        let store = self.app.lock().unwrap();
        let (language, variety) = (&self.chat.language_id, &self.chat.variety_id);
        let known = store.config.phrasebook().line(language, variety, id);
        known.map(str::to_owned)
    }

    /// A line and the answer to it, to be read while it is recorded.
    fn told(&self, turn: &str) -> String {
        let store = self.app.lock().unwrap();
        let shown = store
            .conversation_snapshot(&self.chat.conversation_id, None)
            .unwrap();
        let said = shown
            .messages
            .iter()
            .filter(|message| message.turn_id == turn);
        let said = said.map(|message| match message.role.as_str() {
            "user" => format!("  > {}", message.text),
            _ => format!("    {}", message.text),
        });
        said.collect::<Vec<_>>().join("\n")
    }
}
