//! Lines to pick and to build with, from the command to the message they belong to.
use super::*;
use crate::ai::{
    decisions,
    graph::{self as g, *},
    transport::provider::{Completion, RequestOutput},
};
use crate::learning::coaching::answer_lines::{AnswerLines, graph};
use serde_json::{Value, json};
use std::sync::Arc;
use tokio::sync::{mpsc, oneshot};

const REPLY: &str = "¿Quieres café o chocolate?";

/// Stands in for the server, and keeps what it was sent since it was last asked.
struct Server {
    requests: mpsc::UnboundedReceiver<(InvocationContext, oneshot::Sender<g::Result<Completion>>)>,
    /// So many times nobody says of any line that it answers.
    silent: usize,
    sent: Vec<graph_text_request::Prepared>,
}

impl Server {
    fn answers(&mut self, step: &Contract) -> Option<Value> {
        let line = |line: &str, meaning: &str| json!({"line": line, "meaning": meaning});
        if *step == graph::operation(AnswerLines::Pick) {
            let nobody = self.silent > 0;
            self.silent = self.silent.saturating_sub(1);
            let answer = |fits: bool| {
                let (choice, sure) = if fits {
                    ("answers", 0.9)
                } else {
                    ("something_else", 0.1)
                };
                json!({"type": "choice", "choice": choice, "confidence": 0.9,
                    "probabilities": {"answers": sure, "something_else": 1.0 - sure}})
            };
            Some(
                json!({"line:0": answer(!nobody), "line:1": answer(!nobody), "line:2": answer(false), "line:3": answer(false)}),
            )
        } else if *step == graph::operation(AnswerLines::Build) {
            let piece = |form: &str| json!({"form": form, "meaning": "word", "others": []});
            Some(json!({"lines": [
                {"line": "Un café.", "meaning": "A coffee.", "pieces": [piece("Un"), piece("café")]},
                {"line": "Chocolate.", "meaning": "Chocolate.", "pieces": [piece("Chocolate")]}]}))
        } else if step.name == "conversation.write-lines-to-pick" {
            Some(
                json!({"fitting": [line("Un café.", "A coffee."), line("Chocolate.", "Chocolate.")],
                "not_fitting": [
                    {"answers_instead": "Where is it?", "line": "Está allí.", "meaning": "It is there."},
                    {"answers_instead": "Who is it?", "line": "Es mi madre.", "meaning": "It is my mother."}]}),
            )
        } else {
            None
        }
    }

    /// Lets everything run that can.
    async fn work(&mut self, store: &mut Store) {
        for _ in 0..32 {
            let claim = store.graph_runtime.next(
                &mut store.connection,
                true,
                &store.config,
                &store.session_id,
            );
            let Some(claim) = claim.unwrap() else { break };
            let mut step = tokio::spawn(claim.invocation.execute(EvidenceLimits {
                observations: 16,
                bytes: 65_536,
            }));
            let report = tokio::select! {
                report = &mut step => report.unwrap(),
                Some((context, answer)) = self.requests.recv() => {
                    let operation = context.identity().operation.clone();
                    let prepared = store.graph_runtime.authorize_text(&store.connection, context.identity());
                    self.sent.push(prepared.unwrap());
                    let text = if operation == prose::operation_contract() {
                        Some(REPLY.to_owned())
                    } else {
                        self.answers(&operation).map(|value| value.to_string())
                    };
                    let given = text.map(|text| Completion {
                        text,
                        finish_reason: "stop".into(),
                        actual_model: "fixture".into(),
                        provider_id: "lines".into(),
                        input_tokens: Some(2),
                        output_tokens: Some(3),
                        diagnostics: None,
                    });
                    let nobody = Fault { code: "unexpected_operation".into(), path: "fixture".into() };
                    answer.send(given.ok_or(nobody)).ok().unwrap();
                    step.await.unwrap()
                }
            };
            store
                .graph_runtime
                .finish(
                    &mut store.connection,
                    &claim.conversation,
                    &claim.run,
                    report,
                )
                .unwrap();
        }
    }

    fn sent(&mut self) -> Vec<graph_text_request::Prepared> {
        std::mem::take(&mut self.sent)
    }
}

/// A conversation in which the partner has just said something, and nothing else is going on.
async fn asked_something(silent: usize) -> (tempfile::TempDir, Store, String, Server) {
    let (dir, mut store, conversation) = setup();
    store.connection.execute("UPDATE learner SET preferences=json_set(preferences,'$.execution.reading','on_demand','$.execution.assessment','on_demand','$.execution.replyBrief','on_demand')",[]).unwrap();
    let (sender, requests) = mpsc::unbounded_channel();
    store.graph_runtime.partner.bind(
        Arc::new(move |context| {
            let (answer, answered) = oneshot::channel();
            sender.send((context, answer)).ok().unwrap();
            Box::pin(async move { answered.await.unwrap() })
        }),
        Arc::new(|_, _| Box::pin(async { Ok(None) })),
    );
    let mut server = Server {
        requests,
        silent,
        sent: Vec::new(),
    };
    let first = send(&store, &conversation);
    store.execute(first).unwrap();
    server.work(&mut store).await;
    server.sent();
    (dir, store, conversation, server)
}

fn message(store: &Store, conversation: &str, role: &str) -> ChatMessage {
    let view = store.conversation_snapshot(conversation, None).unwrap();
    let mut messages = view.messages.into_iter().rev();
    messages.find(|message| message.role == role).unwrap()
}

fn wish(message: &str, lines: AnswerLines, again: bool) -> Action {
    Action::RequestAnswerLines {
        message_id: message.into(),
        lines,
        again,
    }
}

#[tokio::test]
async fn lines_come_with_the_message_they_answer_and_are_written_once() {
    let (dir, mut store, conversation, mut server) = asked_something(0).await;
    let theirs = message(&store, &conversation, "assistant");
    assert_eq!(
        (theirs.text.as_str(), theirs.lines_to_pick_state),
        (REPLY, None)
    );

    let first = apply(&mut store, wish(&theirs.id, AnswerLines::Pick, false));
    assert!(first.entity_id.starts_with("graph-helper:"));
    let waiting = message(&store, &conversation, "assistant");
    assert_eq!(
        waiting.lines_to_pick_state.as_deref(),
        Some("waiting_dependencies")
    );
    server.work(&mut store).await;
    let there = message(&store, &conversation, "assistant");
    assert_eq!(there.lines_to_pick_state.as_deref(), Some("succeeded"));
    let lines = there.lines_to_pick.unwrap().lines;
    assert_eq!(lines.iter().filter(|line| line.answers).count(), 2);
    assert_eq!((lines.len(), server.sent().len()), (4, 2));

    // Whoever comes back to the message finds them there.
    apply(&mut store, wish(&theirs.id, AnswerLines::Pick, false));
    apply(&mut store, wish(&theirs.id, AnswerLines::Pick, true));
    server.work(&mut store).await;
    assert_eq!(server.sent().len(), 0);

    // Both kinds can belong to one message.
    apply(&mut store, wish(&theirs.id, AnswerLines::Build, false));
    server.work(&mut store).await;
    let both = message(&store, &conversation, "assistant");
    assert_eq!(both.lines_to_build.unwrap().lines.len(), 2);
    assert_eq!(both.lines_to_pick.unwrap().lines, lines);
    assert_eq!(server.sent().len(), 1);

    drop(store);
    let store = Store::open(&dir.path().join("test.sqlite3")).unwrap();
    let reopened = message(&store, &conversation, "assistant");
    assert_eq!(reopened.lines_to_pick.unwrap().lines, lines);
}

#[tokio::test]
async fn asking_again_writes_others_where_none_came_about() {
    let (_dir, mut store, conversation, mut server) = asked_something(1).await;
    let theirs = message(&store, &conversation, "assistant").id;
    apply(&mut store, wish(&theirs, AnswerLines::Pick, false));
    server.work(&mut store).await;
    let failed = message(&store, &conversation, "assistant");
    assert_eq!(failed.lines_to_pick_state.as_deref(), Some("failed"));
    assert!(failed.lines_to_pick.is_none());
    let report = failed.lines_to_pick_error.unwrap();
    assert!(
        report.contains("at least one line that answers"),
        "{report}"
    );
    assert!(!report.contains("café"), "{report}");
    assert_eq!(server.sent().len(), 2);

    apply(&mut store, wish(&theirs, AnswerLines::Pick, false));
    server.work(&mut store).await;
    assert_eq!(server.sent().len(), 0, "nobody has asked for others");
    apply(&mut store, wish(&theirs, AnswerLines::Pick, true));
    server.work(&mut store).await;
    let there = message(&store, &conversation, "assistant");
    assert_eq!(there.lines_to_pick_state.as_deref(), Some("succeeded"));
    assert_eq!((there.lines_to_pick_error, server.sent().len()), (None, 2));
}

#[tokio::test]
async fn only_what_somebody_else_has_said_can_be_answered_with_them() {
    let (_dir, mut store, conversation, _server) = asked_something(0).await;
    let own = message(&store, &conversation, "user").id;
    for message in [own.as_str(), "nobody"] {
        let command = Command {
            session_id: store.session_id.clone(),
            action_id: id(),
            action: wish(message, AnswerLines::Pick, false),
        };
        assert!(store.execute(command).is_err(), "{message}");
    }
}

#[tokio::test]
async fn the_writer_and_the_judge_are_sent_what_was_said() {
    let (_dir, mut store, conversation, mut server) = asked_something(0).await;
    let theirs = message(&store, &conversation, "assistant").id;
    apply(&mut store, wish(&theirs, AnswerLines::Pick, false));
    server.work(&mut store).await;
    let sent = server.sent();
    let [writer, judge] = sent.as_slice() else {
        panic!("two requests");
    };
    let moment = &writer.request.messages[1].content;
    assert!(
        moment.contains(REPLY) && moment.contains("> Learner: "),
        "{moment}"
    );
    let RequestOutput::JsonSchema { schema, .. } = writer.output() else {
        panic!("lines have a form")
    };
    assert!(schema["properties"]["fitting"].is_object());
    let asked = judge.request.decisions.as_ref().unwrap();
    assert_eq!(judge.request.model, decisions::MODELS[0]);
    assert_eq!(asked.body["state"]["said_to_the_learner"], REPLY);
    let question = asked.body["questions"]["line:0"]["instructions"].as_str();
    assert!(question.unwrap().contains("“Un café.”"));
    // It is not told which of the lines were meant to answer.
    assert!(!asked.body.to_string().contains("Where is it?"));
}
