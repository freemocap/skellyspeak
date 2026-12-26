use super::{asked::*, graph, *};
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

fn asked(lines: AnswerLines, id: &str, around: &Around) -> Asked {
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
    let about = Moment {
        language: &language(id),
        explanation: "English",
        level: &Difficulty::Beginner,
        around,
        before: &before,
        said: SAID,
    };
    Asked::new(&CONTENT.conversation_prompt().lines, lines, about)
}

fn cafe() -> Around {
    Around {
        place: Some("inside the café".into()),
        who: "Carmen, café owner".into(),
        bag: vec!["bread (“pan”)".into()],
        wares: vec!["a coffee (“un café”)".into(), "a hot chocolate".into()],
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

fn line(line: &str, meaning: &str) -> Value {
    json!({"line": line, "meaning": meaning})
}

fn picks() -> Value {
    json!({
        "fitting": [line("Un café, por favor.", "A coffee, please."), line("Prefiero chocolate.", "I prefer chocolate.")],
        "not_fitting": [
            {"answers_instead": "Where is the café?", "line": "El café está allí.", "meaning": "The café is over there."},
            {"answers_instead": "Who made it?", "line": "Lo hizo mi madre.", "meaning": "My mother made it."},
        ],
    })
}

fn builds() -> Value {
    let piece = |form: &str, meaning: &str, others: Value| json!({"form": form, "meaning": meaning, "others": others});
    json!({"lines": [
        {"line": "Quiero un café.", "meaning": "I want a coffee.", "pieces": [
            piece("Quiero", "I want", json!([{"form": "quiere", "meaning": "he wants"}, {"form": "quiero", "meaning": "I want"}])),
            piece("un", "a", json!([])), piece("café", "coffee", json!([]))]},
        // One word is missing, so nobody could build it.
        {"line": "Un chocolate, por favor.", "meaning": "A chocolate, please.", "pieces": [
            piece("chocolate", "chocolate", json!([])), piece("por favor", "please", json!([]))]},
    ]})
}

/// What the decision model says about the lines, one after the other.
fn verdict(answers: &[&str]) -> Value {
    let one = |(nth, choice): (usize, &&str)| {
        let sure = if *choice == "answers" { 0.9 } else { 0.1 };
        let answer = match *choice {
            "refusal" => json!({"type": "refusal"}),
            choice => json!({"type": "choice", "choice": choice, "confidence": 0.9,
                "probabilities": {"answers": sure, "something_else": 1.0 - sure}}),
        };
        (format!("line:{nth}"), answer)
    };
    Value::Object(answers.iter().enumerate().map(one).collect())
}

fn target() -> ResolvedTarget {
    ResolvedTarget {
        audio_resolution: None,
        route: ConnectionRoute::Custom,
        revision: 3,
        url: "http://127.0.0.1:12345/v1".into(),
        model: "writer".into(),
        credential: None,
    }
}

fn source() -> SourceText {
    SourceText {
        id: "message".into(),
        text: SAID.into(),
    }
}

/// Runs the graph with these answers, and says which steps were taken and what came out.
async fn written(lines: AnswerLines, answers: Vec<Value>) -> (Vec<String>, Option<Value>) {
    let answers = Arc::new(Mutex::new(answers.into_iter()));
    let compiled = graph::compile(
        lines,
        Arc::new(move |_| {
            let next = answers.lock().unwrap().next().expect("one more answer");
            Box::pin(async move { Ok(completion(&next)) })
        }),
    )
    .unwrap();
    let artifact = compiled.identity().to_owned();
    let mut engine = Engine::new([Arc::new(compiled)]).unwrap();
    let inputs = graph::capture(
        lines,
        &source(),
        &asked(lines, "spanish", &cafe()),
        &target(),
        "install",
    )
    .unwrap();
    engine
        .apply(Event::Begin {
            run: "run".into(),
            artifact,
            inputs,
            scope: "scope".into(),
            policy: Default::default(),
        })
        .unwrap();
    let mut steps = Vec::new();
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
        steps.push(format!("{}: {}", work.operation.name, sent.model));
        assert_eq!(sent.decisions.is_some(), request.schema().is_none());
        let report = engine
            .claim(work.execution)
            .unwrap()
            .execute(EvidenceLimits {
                observations: 16,
                bytes: 65_536,
            })
            .await;
        let made = report.outcome.is_ok();
        engine.apply(Event::SettleObserved(report)).unwrap();
        if !made {
            return (steps, None);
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
    let made = engine.outputs("run").unwrap().unwrap();
    (steps, made.get(graph::PORT).cloned())
}

#[test]
fn the_writer_is_told_where_it_is_and_what_there_is_to_say_something_with() {
    let asked = asked(AnswerLines::Pick, "spanish", &cafe());
    for part in [
        "Spanish (",
        "three to six words",
        "fitting: two lines",
        "not_fitting: two lines",
        "in English",
    ] {
        assert!(asked.instructions.contains(part), "{part}");
    }
    assert!(!asked.instructions.contains('{'), "{}", asked.instructions);
    assert!(!asked.romanized && asked.spaced);
    for part in [
        "Magic brambles",
        "inside the café",
        "Carmen, café owner",
        "bread (“pan”)",
        "a hot chocolate",
        "> Partner: ¡Buenos días!\n> Learner: Hola",
        SAID,
    ] {
        assert!(asked.moment.contains(part), "{part}");
    }
    // Somebody the learner writes to has no brambles around them and sells nothing.
    let friend = Around {
        who: "Lucía, nurse, Lima".into(),
        ..Around::default()
    };
    let written = self::asked(AnswerLines::Build, "spanish", &friend);
    assert!(written.moment.contains("write messages") && !written.moment.contains("brambles"));
    assert!(written.check.is_none() && written.instructions.contains("pieces:"));
}

#[test]
fn another_writing_comes_with_latin_letters_and_the_fields_in_the_order_they_are_thought_of() {
    let arabic = asked(AnswerLines::Pick, "arabic", &cafe());
    assert!(arabic.romanized && arabic.instructions.contains("in Latin letters"));
    let other = &arabic.schema(AnswerLines::Pick)["properties"]["not_fitting"]["items"];
    let fields: Vec<_> = other["properties"].as_object().unwrap().keys().collect();
    assert_eq!(fields, ["answers_instead", "line", "meaning", "romanized"]);
    let mandarin = asked(AnswerLines::Build, "mandarin", &cafe());
    assert!(mandarin.romanized && !mandarin.spaced);
    let line = &mandarin.schema(AnswerLines::Build)["properties"]["lines"]["items"];
    let piece = &line["properties"]["pieces"]["items"];
    let fields: Vec<_> = piece["properties"].as_object().unwrap().keys().collect();
    assert_eq!(fields, ["form", "meaning", "others", "romanized"]);
    // Nothing in Latin letters is asked for where the language is written in them.
    let spanish = asked(AnswerLines::Build, "spanish", &cafe()).schema(AnswerLines::Build);
    assert!(!spanish.to_string().contains("romanized"));
}

#[tokio::test]
async fn what_a_line_does_is_what_the_decision_model_says_it_does() {
    let said = verdict(&["answers", "answers", "something_else", "something_else"]);
    let (steps, lines) = written(AnswerLines::Pick, vec![picks(), said]).await;
    assert_eq!(
        steps,
        [
            "conversation.write-lines-to-pick: writer".to_owned(),
            format!(
                "conversation.judge-lines-to-pick: {}",
                crate::ai::decisions::MODELS[0]
            ),
        ]
    );
    let lines = lines.unwrap();
    assert_eq!(lines["source"]["id"], "message");
    let lines: LinesToPick = serde_json::from_value(lines["value"].clone()).unwrap();
    assert_eq!(lines.lines.len(), 4);
    let answers: Vec<_> = lines.lines.iter().filter(|line| line.answers).collect();
    assert_eq!(answers.len(), 2);
    assert!(answers.iter().all(|line| line.instead.is_none()));
    assert!(
        lines
            .lines
            .iter()
            .any(|line| line.instead.as_deref() == Some("Who made it?"))
    );

    // A line that was written to answer and does not is left out: nothing says what it would answer. One
    // that was not and does all the same is as good as any. And one that nobody judged is not shown.
    let said = verdict(&["answers", "something_else", "answers", "refusal"]);
    let (_, lines) = written(AnswerLines::Pick, vec![picks(), said]).await;
    let lines: LinesToPick = serde_json::from_value(lines.unwrap()["value"].clone()).unwrap();
    let mut texts: Vec<_> = lines.lines.iter().map(|line| line.text.as_str()).collect();
    texts.sort_unstable();
    assert_eq!(texts, ["El café está allí.", "Un café, por favor."]);
    assert!(lines.lines.iter().all(|line| line.answers));

    let nothing = verdict(&["something_else"; 4]);
    let (steps, lines) = written(AnswerLines::Pick, vec![picks(), nothing]).await;
    assert_eq!((steps.len(), lines), (2, None));
}

#[tokio::test]
async fn a_line_can_be_built_if_its_pieces_make_it_up() {
    let (steps, lines) = written(AnswerLines::Build, vec![builds()]).await;
    assert_eq!(steps, ["conversation.write-lines-to-build: writer"]);
    let lines: LinesToBuild = serde_json::from_value(lines.unwrap()["value"].clone()).unwrap();
    assert!(lines.spaced);
    let [line] = lines.lines.as_slice() else {
        panic!("one of the two is whole: {lines:?}");
    };
    assert_eq!(line.text, "Quiero un café.");
    // The word itself is no other form of it.
    assert_eq!(line.pieces[0].others.len(), 1);
    assert_eq!(line.pieces[0].others[0].text, "quiere");

    let broken = json!({"lines": [builds()["lines"][1]]});
    assert_eq!(written(AnswerLines::Build, vec![broken]).await.1, None);
    let strange = json!({"lines": "none"});
    assert_eq!(written(AnswerLines::Build, vec![strange]).await.1, None);
}

#[test]
fn the_same_message_has_its_lines_in_the_same_order_and_another_one_in_another() {
    let order = |message: &str| {
        let drafted = made::drafted(&completion(&picks()), SAID).unwrap();
        let said = verdict(&["answers", "answers", "something_else", "something_else"]);
        let questions = asked(AnswerLines::Pick, "spanish", &cafe())
            .questions(drafted.iter().map(|line| line.text.as_str()))
            .unwrap();
        let answers = crate::ai::decisions::answers(&said, &questions).unwrap();
        let enough = CONTENT.conversation_prompt().lines.pick.check.enough;
        let lines = made::judged(drafted, &answers, enough, message).unwrap();
        let lines = lines.lines;
        lines.iter().map(|line| line.answers).collect::<Vec<_>>()
    };
    assert_eq!(order("a"), order("a"));
    let first: std::collections::BTreeSet<_> = (0..40).map(|n| order(&n.to_string())).collect();
    assert!(first.len() > 3, "{first:?}");
}

#[test]
fn what_was_just_said_and_the_same_line_twice_are_not_offered() {
    let mut twice = picks();
    twice["fitting"][1]["line"] = json!("un cafe por favor");
    twice["not_fitting"][0]["line"] = json!("¿quieres café o chocolate?");
    let drafted = made::drafted(&completion(&twice), SAID).unwrap();
    let texts: Vec<_> = drafted.iter().map(|line| line.text.as_str()).collect();
    assert_eq!(texts, ["Un café, por favor.", "Lo hizo mi madre."]);
}

#[test]
fn a_line_nobody_can_be_sure_of_is_left_out() {
    let enough = CONTENT.conversation_prompt().lines.pick.check.enough;
    let lines = |likely: [f64; 4]| {
        let drafted = made::drafted(&completion(&picks()), SAID).unwrap();
        let answer = |(nth, likely): (usize, f64)| {
            let label = |label: &str| label.to_owned();
            let answer = crate::ai::decisions::Answer {
                choice: label("answers"),
                probabilities: [
                    (label("answers"), likely),
                    (label("something_else"), 1.0 - likely),
                ]
                .into(),
                confidence: 0.5,
            };
            (format!("line:{nth}"), Some(answer))
        };
        let answers = likely.into_iter().enumerate().map(answer).collect();
        let shown = made::judged(drafted, &answers, enough, "message").map(|made| made.lines);
        let mut shown: Vec<_> = shown
            .unwrap_or_default()
            .into_iter()
            .map(|line| (line.text, line.answers))
            .collect();
        shown.sort();
        shown
    };
    let line = |text: &str, answers| (text.to_owned(), answers);
    let (coffee, chocolate) = (
        line("Un café, por favor.", true),
        line("Prefiero chocolate.", true),
    );
    // The one about the place is half an answer, and the other one is an answer after all.
    assert_eq!(
        lines([0.99, 0.45, 0.6, 0.9]),
        [
            line("Lo hizo mi madre.", true),
            chocolate.clone(),
            coffee.clone()
        ]
    );
    assert_eq!(
        lines([0.99, 0.2, 0.33, 0.0]),
        [
            line("El café está allí.", false),
            line("Lo hizo mi madre.", false),
            coffee
        ]
    );
    assert_eq!(lines([0.3, 0.2, 0.33, 0.6]), []);
}

#[test]
fn what_only_the_learner_knows_is_left_open_for_them() {
    for (written, shown) in [
        ("Me llamo …", "Me llamo …"),
        ("Me llamo ....", "Me llamo …"),
        ("Soy de ... , ¿y tú?", "Soy de … , ¿y tú?"),
        ("我叫……。", "我叫…"),
        ("اسمي … .", "اسمي …"),
    ] {
        let mut asked = picks();
        asked["fitting"][0]["line"] = json!(written);
        let drafted = made::drafted(&completion(&asked), SAID).unwrap();
        assert_eq!(drafted[0].text, shown, "{written}");
    }
}

/// Found out with Arabic, where every piece comes in Latin letters as well: the provider refused the form as
/// soon as the pieces were counted, and nobody could build a line.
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
    for lines in AnswerLines::ALL {
        let form = asked(lines, "arabic", &cafe()).schema(lines);
        assert_eq!(deepest(&form), 1, "{form}");
    }
    // So what is too much is taken away afterwards.
    let mut many = builds();
    let form = |form: &str| json!({"form": form, "meaning": "want"});
    many["lines"][0]["pieces"][0]["others"] =
        json!([form("quiere"), form("quieren"), form("queremos")]);
    let asked = asked(AnswerLines::Build, "spanish", &cafe());
    let made = made::pieces(&completion(&many), &asked, "message").unwrap();
    assert_eq!(made.lines[0].pieces[0].others.len(), 2);
}
