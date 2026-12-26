//! What both ways to answer are tried with: a moment in a café, and a graph that runs to its end.
mod picks;
mod words;

use super::graph::{self, Step, Wanted};
use super::moment::{Around, Moment, Said};
use super::*;
use crate::ai::connections::access::ResolvedTarget;
use crate::ai::graph::*;
use crate::ai::transport::provider::Completion;
use crate::configuration::{LanguageContext, Registry as Content};
use crate::language::source_graph::SourceText;
use crate::model::{ConnectionRoute, Difficulty};
use serde_json::{Value, json};
use std::sync::{Arc, LazyLock, Mutex};

const SAID: &str = "¿Quieres café o chocolate?";

static CONTENT: LazyLock<Content> = LazyLock::new(|| Content::bundled().unwrap());

fn language(id: &str) -> LanguageContext {
    CONTENT.resolve_pair(id, None, "english", None).unwrap()
}

/// Asks somebody who has just been offered coffee or chocolate.
fn asks<T>(id: &str, level: Difficulty, around: &Around, ask: impl Fn(Moment<'_>) -> T) -> T {
    let before = [
        Said {
            by_learner: false,
            text: "¡Buenos días!".into(),
        },
        Said {
            by_learner: true,
            text: "Hola".into(),
        },
    ];
    ask(Moment {
        language: &language(id),
        explanation: "English",
        level: &level,
        around,
        before: &before,
        said: SAID,
    })
}

fn cafe() -> Around {
    Around {
        place: Some("inside the café".into()),
        who: "Carmen, café owner".into(),
        bag: vec!["bread (“pan”)".into()],
        wares: vec!["a coffee (“un café”)".into(), "a hot chocolate".into()],
    }
}

/// Somebody the learner writes to has no brambles around them and sells nothing.
fn friend() -> Around {
    Around {
        who: "Lucía, nurse, Lima".into(),
        ..Around::default()
    }
}

fn completion(value: &Value) -> Completion {
    Completion {
        text: value.to_string(),
        finish_reason: "stop".into(),
        actual_model: "model".into(),
        provider_id: "request".into(),
        input_tokens: None,
        output_tokens: None,
        diagnostics: None,
    }
}

fn source() -> SourceText {
    SourceText {
        id: "message".into(),
        text: SAID.into(),
    }
}

/// Runs a graph with what `answer` says to each request, and says which steps were taken and what came out
/// of every one that went well.
async fn run(
    wanted: Wanted,
    answer: impl Fn(&graph::Request) -> Value + Send + Sync + 'static,
) -> (Vec<String>, Vec<Value>) {
    let target = ResolvedTarget {
        audio_resolution: None,
        route: ConnectionRoute::Custom,
        revision: 3,
        url: "http://127.0.0.1:12345/v1".into(),
        model: "writer".into(),
        credential: None,
    };
    let next = Arc::new(Mutex::new(Value::Null));
    let said = next.clone();
    let lines = match wanted {
        Wanted::Picks(_) => AnswerLines::Pick,
        Wanted::Words(_) => AnswerLines::Build,
    };
    let compiled = graph::compile(
        lines,
        Arc::new(move |_| {
            let given = completion(&said.lock().unwrap());
            Box::pin(async move { Ok(given) })
        }),
    )
    .unwrap();
    let artifact = compiled.identity().to_owned();
    let mut engine = Engine::new([Arc::new(compiled)]).unwrap();
    engine
        .apply(Event::Begin {
            run: "run".into(),
            artifact,
            inputs: graph::capture(&wanted, &source(), &target, "install").unwrap(),
            scope: "scope".into(),
            policy: Default::default(),
        })
        .unwrap();
    let (mut steps, mut made) = (Vec::new(), Vec::new());
    loop {
        let work = engine
            .apply(Event::Advance(Capacity {
                local: 1,
                provider: 1,
            }))
            .unwrap();
        let Some(work) = work.into_iter().next() else {
            break;
        };
        let request = graph::decode(&work.operation, &work.inputs).unwrap();
        let sent = request.text_request("a".into(), "o".into()).unwrap();
        assert_eq!(sent.decisions.is_some(), request.schema().is_none());
        steps.push(format!("{}: {}", work.operation.name, sent.model));
        *next.lock().unwrap() = answer(&request);
        let report = engine
            .claim(work.execution)
            .unwrap()
            .execute(EvidenceLimits {
                observations: 16,
                bytes: 65_536,
            })
            .await;
        if let Ok(values) = &report.outcome {
            let port = Step::of(&work.operation).unwrap().port();
            made.push(values[port].clone());
        }
        let done = report.outcome.is_ok();
        engine.apply(Event::SettleObserved(report)).unwrap();
        if !done {
            continue;
        }
        let view = engine.inspect("run").unwrap();
        let taken = view.attempts.iter().find_map(|(node, attempts)| {
            let last = attempts
                .last()
                .filter(|last| last.execution == work.execution)?;
            Some((node.clone(), last.id))
        });
        let (node, attempt) = taken.unwrap();
        engine
            .apply(Event::Adopt {
                run: "run".into(),
                node,
                attempt,
            })
            .unwrap();
    }
    (steps, made)
}

/// Found out with Arabic: the provider refuses a form that counts within what is counted already.
#[test]
fn nothing_is_counted_within_what_is_counted() {
    fn deepest(shape: &Value) -> usize {
        let within = match shape {
            Value::Object(fields) => fields.values().map(deepest).max(),
            Value::Array(items) => items.iter().map(deepest).max(),
            _ => None,
        };
        within.unwrap_or(0) + usize::from(shape.get("maxItems").is_some())
    }
    let prompt = &CONTENT.conversation_prompt().lines;
    let picks = asks("arabic", Difficulty::Beginner, &cafe(), |about| {
        super::picks::Asked::new(prompt, about)
    });
    assert_eq!(deepest(&picks.schema()), 1);
    let words = asks("arabic", Difficulty::Beginner, &cafe(), |about| {
        super::words::Asked::new(prompt, about)
    });
    assert_eq!(deepest(&words.schema()), 1);
    for part in super::words::Part::ALL {
        assert_eq!(deepest(&super::words::Asked::forms(part)), 0);
    }
}
