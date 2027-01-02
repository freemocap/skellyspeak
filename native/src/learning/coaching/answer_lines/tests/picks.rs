use super::super::picks::{Asked, made};
use super::*;

fn asked(id: &str) -> Asked {
    let prompt = &CONTENT.conversation_prompt().lines;
    asks(id, Difficulty::Beginner, &cafe(), |about| {
        Asked::new(prompt, about)
    })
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

/// Has the lines written and judged, and says which steps that took and which lines there are.
async fn written(said: Value) -> (Vec<String>, Option<LinesToPick>) {
    let (steps, mut made) = run(Wanted::Picks(asked("spanish")), move |request| {
        if request.schema().is_some() {
            picks()
        } else {
            said.clone()
        }
    })
    .await;
    let judged = (made.len() == 2).then(|| made.remove(1));
    let lines = judged.map(|judged| {
        assert_eq!(judged["source"]["id"], "message");
        serde_json::from_value(judged["value"].clone()).unwrap()
    });
    (steps, lines)
}

#[test]
fn the_writer_is_told_where_it_is_and_what_there_is_to_say_something_with() {
    let asked = asked("spanish");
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
    assert!(!asked.romanized);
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
}

#[test]
fn another_writing_comes_with_latin_letters_and_the_fields_in_the_order_they_are_thought_of() {
    let arabic = asked("arabic");
    assert!(arabic.romanized && arabic.instructions.contains("in Latin letters"));
    let other = &arabic.schema()["properties"]["not_fitting"]["items"];
    let fields: Vec<_> = other["properties"].as_object().unwrap().keys().collect();
    assert_eq!(fields, ["answers_instead", "line", "meaning", "romanized"]);
    // Nothing in Latin letters is asked for where the language is written in them.
    assert!(!asked("spanish").schema().to_string().contains("romanized"));
}

#[tokio::test]
async fn what_a_line_does_is_what_the_decision_model_says_it_does() {
    let said = verdict(&["answers", "answers", "something_else", "something_else"]);
    let (steps, lines) = written(said).await;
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
    let lines = lines.unwrap().lines;
    assert_eq!(lines.len(), 4);
    let answers: Vec<_> = lines.iter().filter(|line| line.answers).collect();
    assert_eq!(answers.len(), 2);
    assert!(answers.iter().all(|line| line.instead.is_none()));
    assert!(
        lines
            .iter()
            .any(|line| line.instead.as_deref() == Some("Who made it?"))
    );

    // A line that was written to answer and does not is left out: nothing says what it would answer. One
    // that was not and does all the same is as good as any. And one that nobody judged is not shown.
    let said = verdict(&["answers", "something_else", "answers", "refusal"]);
    let lines = written(said).await.1.unwrap().lines;
    let mut texts: Vec<_> = lines.iter().map(|line| line.text.as_str()).collect();
    texts.sort_unstable();
    assert_eq!(texts, ["El café está allí.", "Un café, por favor."]);
    assert!(lines.iter().all(|line| line.answers));

    // When the decision model rejects every candidate (for example on an open-ended declarative
    // partner turn), degrade gracefully to the writer's fitting lines plus clean distractors
    // instead of failing the Pick panel.
    let (steps, lines) = written(verdict(&["something_else"; 4])).await;
    assert_eq!(steps.len(), 2);
    let recovered = lines.unwrap().lines;
    assert_eq!(recovered.iter().filter(|line| line.answers).count(), 2);
    assert_eq!(recovered.iter().filter(|line| !line.answers).count(), 2);
}

#[test]
fn the_same_message_has_its_lines_in_the_same_order_and_another_one_in_another() {
    let order = |message: &str| {
        let drafted = made::drafted(&completion(&picks()), SAID).unwrap();
        let said = verdict(&["answers", "answers", "something_else", "something_else"]);
        let asked = asked("spanish");
        let questions = asked.questions(drafted.iter().map(|line| line.text.as_str()));
        let answers = crate::ai::decisions::answers(&said, &questions).unwrap();
        let lines = made::judged(drafted, &answers, asked.check.enough, message).unwrap();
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
            coffee.clone()
        ]
    );
    // If no candidate clears the Jev threshold, recover the writer's fitting lines alongside any
    // cleanly judged distractor rather than returning an empty error.
    assert_eq!(
        lines([0.3, 0.2, 0.33, 0.6]),
        [line("El café está allí.", false), chocolate, coffee]
    );
}

#[test]
fn what_only_the_learner_knows_is_left_open_for_them() {
    for (written, shown) in [
        ("Me llamo …", "Me llamo …"),
        ("Me llamo ....", "Me llamo …"),
        ("Soy de ... , ¿y tú?", "Soy de …, ¿y tú?"),
        ("我叫……。", "我叫…"),
        ("اسمي … .", "اسمي …"),
    ] {
        let mut asked = picks();
        asked["fitting"][0]["line"] = json!(written);
        let drafted = made::drafted(&completion(&asked), SAID).unwrap();
        assert_eq!(drafted[0].text, shown, "{written}");
    }
}
