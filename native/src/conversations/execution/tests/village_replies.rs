//! A villager answers once it is known what the learner's message does. Commands and the graph are the
//! app's own; the test stands in for the server.
use super::*;
use crate::ai::graph::*;
use crate::ai::transport::provider::Completion;
use crate::world::{CreateVillageInput, store as world, villagers};
use serde_json::json;
use std::sync::Arc;

/// A talk with the guide of a new village, in which nobody has said anything.
fn walked_up(store: &mut Store) -> String {
    let village = world::create_village(
        &store.connection,
        &store.session_id,
        &store.config,
        CreateVillageInput {
            region_id: "oaxaca-valley".into(),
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
    let guide = village.npcs.iter().find(|npc| npc.role == "guide").unwrap();
    villagers::open_npc_conversation(
        &store.connection,
        &store.session_id,
        &store.config,
        &village.id,
        &guide.id,
        false,
        None,
    )
    .unwrap()
    .conversation_id
}

fn say(store: &mut Store, chat: &str, text: &str) -> String {
    let snapshot = store.snapshot().unwrap();
    let current = snapshot
        .conversations
        .iter()
        .find(|c| c.id == chat)
        .unwrap();
    let revision = current.revision;
    apply(
        store,
        Action::SendMessage {
            conversation_id: chat.into(),
            text: text.into(),
            expected_revision: revision,
            input: Default::default(),
        },
    )
    .entity_id
}

/// What every operation was asked, in order, and a stand-in for whoever answers.
#[derive(Default)]
struct Asked {
    operations: Vec<String>,
    /// Every request for a reply, as it would have been sent.
    replies: Vec<String>,
}

/// Lets everything run that can. `hears` says what the model makes out, or nothing where it fails.
async fn run(store: &mut Store, chat: &str, turn: &str, hears: Option<&str>) -> Asked {
    run_until_answered(store, chat, turn, hears, Some("¡Hasta luego!")).await
}

/// The same with this answer, or with none.
async fn run_until_answered(
    store: &mut Store,
    chat: &str,
    turn: &str,
    hears: Option<&str>,
    says: Option<&str>,
) -> Asked {
    let (sender, mut requests) = tokio::sync::mpsc::unbounded_channel();
    *REQUESTS.lock().unwrap() = Some(sender);
    store.graph_runtime.partner.bind(
        Arc::new(|context| {
            let (answer, answered) = tokio::sync::oneshot::channel();
            let requests = REQUESTS.lock().unwrap().clone().unwrap();
            requests.send((context, answer)).ok().unwrap();
            Box::pin(async move { answered.await.unwrap() })
        }),
        Arc::new(|_, _| Box::pin(async { Ok(None) })),
    );
    let mut asked = Asked::default();
    for _ in 0..40 {
        let claim = store
            .graph_runtime
            .next(
                &mut store.connection,
                true,
                &store.config,
                &store.session_id,
            )
            .unwrap();
        let Some(claim) = claim else { break };
        let mut work = tokio::spawn(claim.invocation.execute(EvidenceLimits {
            observations: 16,
            bytes: 65_536,
        }));
        let report = tokio::select! {
            report = &mut work => report.unwrap(),
            Some((context, answer)) = requests.recv() => {
                let given = asked.answer(store, context.identity(), hears, says);
                answer.send(given).ok().unwrap();
                work.await.unwrap()
            }
        };
        store
            .graph_runtime
            .finish(&mut store.connection, chat, turn, report)
            .unwrap();
    }
    asked
}

type Request = (
    InvocationContext,
    tokio::sync::oneshot::Sender<crate::ai::graph::Result<Completion>>,
);
/// Where requests go. The workspace is bound to one provider for good, and is run more than once here.
static REQUESTS: std::sync::Mutex<Option<tokio::sync::mpsc::UnboundedSender<Request>>> =
    std::sync::Mutex::new(None);
/// So the tests take turns.
static ALONE: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

impl Asked {
    /// The answer to one request: what is heard, one reply, and a failure for everything else.
    fn answer(
        &mut self,
        store: &Store,
        identity: &InvocationIdentity,
        hears: Option<&str>,
        says: Option<&str>,
    ) -> crate::ai::graph::Result<Completion> {
        let runtime = &store.graph_runtime;
        let prepared = runtime.authorize_text(&store.connection, identity).unwrap();
        self.operations.push(json!(identity.operation).to_string());
        let text = if identity.operation == hearing_graph::operation_contract() {
            let body = &prepared.request.decisions.as_ref().unwrap().body;
            hears.map(|hears| judged(&body["questions"], hears).to_string())
        } else if identity.operation == prose::operation_contract() {
            let instructions = &prepared.request.messages[0].content;
            self.replies.push(instructions.clone());
            says.map(str::to_owned)
        } else {
            None
        };
        let text = text.ok_or(Fault {
            code: "nobody_answered".into(),
            path: "provider".into(),
        })?;
        Ok(Completion {
            text,
            finish_reason: "stop".into(),
            actual_model: "typesafe/jev-1.16-test".into(),
            provider_id: "fixture".into(),
            input_tokens: Some(1),
            output_tokens: Some(1),
            diagnostics: None,
        })
    }
}

/// Answers to these questions of which one is a yes to `leaving` or whatever else is heard.
fn judged(questions: &serde_json::Value, hears: &str) -> serde_json::Value {
    let mut answers = json!({});
    for (id, question) in questions.as_object().unwrap() {
        let labels: Vec<_> = question["criteria"].as_object().unwrap().keys().collect();
        let chosen = match (id.as_str(), hears) {
            ("leaving", "goodbye") => "yes",
            ("turn", _) => "answers",
            _ if labels.iter().any(|label| *label == "no") => "no",
            _ => "none",
        };
        let likely: serde_json::Map<_, _> = labels
            .iter()
            .map(|label| {
                (
                    (*label).clone(),
                    json!(f64::from(u8::from(*label == chosen))),
                )
            })
            .collect();
        answers[id] = json!({
            "type": "choice", "choice": chosen, "confidence": 1.0, "probabilities": likely
        });
    }
    answers
}

fn state(store: &Store, turn: &str) -> String {
    let read = "SELECT state FROM turns WHERE id=?1";
    store
        .connection
        .query_row(read, [turn], |r| r.get(0))
        .unwrap()
}

fn heard(store: &Store, turn: &str) -> Option<(String, String)> {
    let read = "SELECT turn,model FROM village_heard WHERE turn_id=?1";
    let row = store
        .connection
        .query_row(read, [turn], |r| Ok((r.get(0)?, r.get(1)?)));
    row.optional().unwrap()
}

fn deeds(store: &Store, turn: &str) -> Vec<(String, String)> {
    let read = "SELECT kind,words FROM village_deeds WHERE turn_id=?1";
    let mut rows = store.connection.prepare(read).unwrap();
    let rows = rows
        .query_map([turn], |r| Ok((r.get(0)?, r.get(1)?)))
        .unwrap();
    rows.collect::<rusqlite::Result<_>>().unwrap()
}

#[tokio::test]
async fn a_villager_answers_in_parallel_while_hearing_settles_deeds() {
    let _alone = ALONE.lock().await;
    let (_dir, mut store, _) = setup();
    let chat = walked_up(&mut store);
    let turn = say(&mut store, &chat, "Bueno, me retiro");
    // Nothing is known yet, and nothing is written down.
    assert!(heard(&store, &turn).is_none() && deeds(&store, &turn).is_empty());
    let asked = run(&mut store, &chat, &turn, Some("goodbye")).await;
    let at = |operation: &str| asked.operations.iter().position(|o| o.contains(operation));
    // Reply is prioritized and no longer waits for hearing to finish first.
    assert!(at("generate-prose").unwrap() < at("hear-message").unwrap());
    assert_eq!(asked.replies.len(), 1);
    let model = "typesafe/jev-1.16-test".to_owned();
    assert_eq!(heard(&store, &turn), Some(("leaving".into(), model)));
    let bye = ("goodbye".to_owned(), "me retiro".to_owned());
    assert_eq!(deeds(&store, &turn), [bye]);
    let said = store.conversation_snapshot(&chat, None).unwrap().messages;
    assert!(said.iter().any(|message| message.text == "¡Hasta luego!"));
}

/// With parallel hearing, a failed hearing node blocks telling without blocking the reply.
#[tokio::test]
async fn a_villager_still_answers_when_hearing_fails() {
    let _alone = ALONE.lock().await;
    let (_dir, mut store, _) = setup();
    let chat = walked_up(&mut store);
    let turn = say(&mut store, &chat, "Bueno, me retiro");
    let asked = run(&mut store, &chat, &turn, None).await;
    assert_eq!(asked.replies.len(), 1);
    // Everything else about the message goes on without it.
    assert!(
        asked
            .operations
            .iter()
            .any(|o| o.contains("assess-message"))
    );
    assert_eq!(state(&store, &turn), "succeeded");
    assert!(heard(&store, &turn).is_none());
    let said = store.conversation_snapshot(&chat, None).unwrap().messages;
    assert!(said.iter().any(|message| message.text == "¡Hasta luego!"));
    let nodes = |store: &Store| {
        let seen = store
            .graph_runtime
            .inspection(&store.connection, &chat, &turn);
        seen.unwrap().unwrap().nodes
    };
    let after = nodes(&store);
    assert_eq!(after["reply"], Disposition::Adopted);
    assert_eq!(after["hearing"], Disposition::Failed);
    assert_eq!(after["telling"], Disposition::Blocked);
}

/// What was heard stays heard: another try at the answer asks nothing about the message again, and
/// what it does is not done twice.
#[tokio::test]
async fn an_answer_that_failed_is_asked_for_again_without_re_running_hearing() {
    let _alone = ALONE.lock().await;
    let (_dir, mut store, _) = setup();
    let chat = walked_up(&mut store);
    let turn = say(&mut store, &chat, "Bueno, me retiro");
    let asked = run_until_answered(&mut store, &chat, &turn, Some("goodbye"), None).await;
    assert_eq!(asked.replies.len(), 1);
    assert_eq!(state(&store, &turn), "failed");
    let bye = [("goodbye".to_owned(), "me retiro".to_owned())];
    assert_eq!(deeds(&store, &turn), bye);

    apply(
        &mut store,
        Action::ControlTurn {
            turn_id: turn.clone(),
            control: TurnControl::Retry,
        },
    );
    let again = run(&mut store, &chat, &turn, None).await;
    assert!(!again.operations.iter().any(|o| o.contains("hear-message")));
    assert_eq!(again.replies, asked.replies);
    assert_eq!(heard(&store, &turn).unwrap().0, "leaving");
    assert_eq!(deeds(&store, &turn), bye);
}

/// Whoever does not live in a village is answered as ever, and nothing is asked first.
#[tokio::test]
async fn nobody_listens_like_that_outside_the_villages() {
    let _alone = ALONE.lock().await;
    let (_dir, mut store, conversation) = setup();
    let turn = say(&mut store, &conversation, "Adiós");
    let kind = reply_kind(&store.connection, &turn).unwrap();
    assert!(matches!(kind, context::Kind::Reply));
    let asked = run(&mut store, &conversation, &turn, None).await;
    assert!(!asked.operations.iter().any(|o| o.contains("hear-message")));
    assert_eq!(asked.replies.len(), 1);
}

/// Turns from before format 86 also have what the villager would have been told after the hearing.
#[test]
fn what_an_older_turn_has_captured_can_still_be_read() {
    let (_dir, mut store, _) = setup();
    let chat = walked_up(&mut store);
    let turn = say(&mut store, &chat, "Hola");
    let captured: String = store
        .connection
        .query_row(
            "SELECT json_extract(context,'$.hearing') FROM turns WHERE id=?1",
            [&turn],
            |r| r.get(0),
        )
        .unwrap();
    let written: serde_json::Value = serde_json::from_str(&captured).unwrap();
    assert!(written.get("script").is_none());
    let mut older = written.clone();
    older["script"] = json!({"answer_first": "There is a question in it."});
    let read: hearing_graph::Captured = serde_json::from_value(older).unwrap();
    assert_eq!(serde_json::to_value(&read).unwrap(), written);
}
