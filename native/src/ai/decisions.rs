//! Questions for a decision model. Each comes with the answers there are and what each of them means, and
//! goes back with one of them and how likely every one is. What is asked, and what follows from the
//! answers, belongs to whoever asks.
use crate::model::{AppError, ErrorCode, Result};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::BTreeMap;

/// The versions whose answers have been checked against what is asked here, the best of them first.
/// The server says which of them it carries.
pub const MODELS: [&str; 2] = ["typesafe/jev-1.16", "typesafe/jev-1.13"];
/// What every server carries that takes such questions at all.
pub const EARLIEST: &str = MODELS[1];

/// The same bounds as `server/app/inference/decisions.py`, so that nothing is sent that comes back
/// unanswered.
const LABEL: usize = 64;
const AT_MOST: usize = 64;
const QUESTION_BYTES: usize = 28_000 - 4_096;
const REQUEST_BYTES: usize = 100_000;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Question {
    pub instructions: String,
    /// What each answer means, by its name.
    pub criteria: BTreeMap<String, String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Answer {
    pub choice: String,
    pub probabilities: BTreeMap<String, f64>,
    pub confidence: f64,
}

impl Answer {
    /// How likely this answer is; nothing for one there was not.
    pub fn of(&self, label: &str) -> f64 {
        self.probabilities.get(label).copied().unwrap_or(0.0)
    }
}

/// A request, as it is sent.
#[derive(Debug, Clone, PartialEq)]
pub struct Payload {
    pub body: Value,
    /// Every version that will do, the best of them first. The server decides which one it is.
    pub versions: &'static [&'static str],
}

pub type Questions = BTreeMap<String, Question>;
/// By question. Nothing stands with one that the model has declined to answer.
pub type Answers = BTreeMap<String, Option<Answer>>;

fn invalid(path: &str, expected: &str) -> AppError {
    AppError::new(
        ErrorCode::Validation,
        "The decision model’s answer could not be used.",
    )
    .with_diagnostics(json!({
        "validation": {"stage": "decisions", "path": path, "expected": expected}
    }))
}

impl Payload {
    /// Settles on the best version that the server says it carries, and says which one that is. A server
    /// that carries none of them, or is silent about it, dates from when there was only the earliest.
    pub fn settle(&mut self, carried: &[String]) -> &'static str {
        let will_do = |model: &&&str| carried.iter().any(|carried| carried == **model);
        let model = self.versions.iter().find(will_do).copied();
        let model = model
            .or_else(|| self.versions.last().copied())
            .unwrap_or(EARLIEST);
        self.body["model"] = json!(model);
        model
    }
}

/// The request with these questions about `state`.
pub fn request(model: &str, state: &impl Serialize, questions: &Questions) -> Result<Value> {
    let state = serde_json::to_value(state)?;
    let label = |label: &String| !label.is_empty() && label.len() <= LABEL;
    if !state.is_object() || questions.is_empty() || questions.len() > AT_MOST {
        return Err(invalid("questions", "1 to 64 questions about an object"));
    }
    let known = state.to_string().len();
    let mut asked = serde_json::Map::new();
    for (id, question) in questions {
        let criteria = &question.criteria;
        let said = !question.instructions.trim().is_empty()
            && criteria.values().all(|meaning| !meaning.trim().is_empty());
        if !label(id)
            || !said
            || !(2..=AT_MOST).contains(&criteria.len())
            || !criteria.keys().all(label)
        {
            return Err(invalid(
                &format!("questions.{id}"),
                "an instruction and 2 to 64 named answers",
            ));
        }
        let whole = json!({
            "type": "choice", "instructions": question.instructions, "criteria": criteria
        });
        if known + whole.to_string().len() > QUESTION_BYTES {
            return Err(invalid(&format!("questions.{id}"), "a shorter question"));
        }
        asked.insert(id.clone(), whole);
    }
    let body = json!({"model": model, "state": state, "questions": asked});
    if body.to_string().len() > REQUEST_BYTES {
        return Err(invalid("questions", "a shorter request"));
    }
    Ok(body)
}

/// What came back, if it answers these questions and nothing else.
pub fn answers(raw: &Value, questions: &Questions) -> Result<Answers> {
    let raw = raw
        .as_object()
        .filter(|raw| raw.len() == questions.len())
        .ok_or_else(|| invalid("answers", "one answer to every question"))?;
    questions
        .iter()
        .map(|(id, question)| {
            let failure = || {
                invalid(
                    &format!("answers.{id}"),
                    "one of the named answers, with a probability from 0 to 1 for each of them",
                )
            };
            let given = raw.get(id).ok_or_else(failure)?;
            let answer = match given["type"].as_str() {
                Some("refusal") => None,
                Some("choice") => Some(answer(given, question).ok_or_else(failure)?),
                _ => return Err(failure()),
            };
            Ok((id.clone(), answer))
        })
        .collect()
}

fn answer(given: &Value, question: &Question) -> Option<Answer> {
    let likely = |value: &Value| {
        let value = value.as_f64()?;
        (0.0..=1.0).contains(&value).then_some(value)
    };
    let choice = given["choice"].as_str()?;
    let given_for = given["probabilities"].as_object()?;
    let probabilities = question
        .criteria
        .keys()
        .map(|label| Some((label.clone(), likely(given_for.get(label)?)?)))
        .collect::<Option<BTreeMap<_, _>>>()?;
    (question.criteria.contains_key(choice) && given_for.len() == probabilities.len()).then_some(
        Answer {
            choice: choice.to_owned(),
            probabilities,
            confidence: likely(&given["confidence"])?,
        },
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn questions() -> Questions {
        let criteria = [("no", "They stay."), ("yes", "They go.")];
        BTreeMap::from([(
            "leaving".to_owned(),
            Question {
                instructions: "Are they leaving?".into(),
                criteria: criteria.map(|(a, b)| (a.into(), b.into())).into(),
            },
        )])
    }

    fn given(yes: f64) -> Value {
        json!({"leaving": {"type": "choice", "choice": "yes", "confidence": yes,
            "probabilities": {"yes": yes, "no": 1.0 - yes}}})
    }

    #[test]
    fn a_question_goes_out_with_the_answers_there_are_and_comes_back_with_one() {
        let sent = request(MODELS[0], &json!({"message": "¡Adiós!"}), &questions()).unwrap();
        assert_eq!(sent["model"], "typesafe/jev-1.16");
        assert_eq!(sent["state"]["message"], "¡Adiós!");
        let question = &sent["questions"]["leaving"];
        assert_eq!(question["type"], "choice");
        assert_eq!(question["criteria"]["yes"], "They go.");

        let back = answers(&given(0.75), &questions()).unwrap();
        let leaving = back["leaving"].as_ref().unwrap();
        assert_eq!((leaving.choice.as_str(), leaving.of("yes")), ("yes", 0.75));
        assert_eq!(leaving.of("maybe"), 0.0);
    }

    #[test]
    fn a_question_the_model_declines_stays_open() {
        let declined = json!({"leaving": {"type": "refusal"}});
        let back = answers(&declined, &questions()).unwrap();
        assert!(back["leaving"].is_none());
    }

    #[test]
    fn whatever_does_not_answer_the_question_is_refused_and_says_where() {
        let mut wrong = vec![
            json!({}),
            json!({"other": given(0.5)["leaving"]}),
            json!([]),
            json!({"leaving": "yes"}),
        ];
        for (at, value) in [
            ("/leaving/choice", json!("maybe")),
            ("/leaving/type", json!("score")),
            ("/leaving/probabilities/yes", json!(1.2)),
            ("/leaving/probabilities/yes", json!("0.5")),
            ("/leaving/probabilities", json!({"yes": 1.0})),
            (
                "/leaving/probabilities",
                json!({"yes": 0.5, "no": 0.2, "maybe": 0.3}),
            ),
            ("/leaving/confidence", Value::Null),
        ] {
            let mut answer = given(0.5);
            *answer.pointer_mut(at).unwrap() = value;
            wrong.push(answer);
        }
        for answer in wrong {
            let failure = answers(&answer, &questions()).unwrap_err();
            let details = failure.diagnostics.unwrap();
            assert_eq!(details["validation"]["stage"], "decisions", "{answer}");
        }
    }

    #[test]
    fn nothing_is_sent_that_the_server_would_turn_away() {
        let state = json!({"message": "Hola"});
        let changed = |change: fn(&mut Question)| {
            let mut asked = questions();
            change(asked.get_mut("leaving").unwrap());
            asked
        };
        for asked in [
            BTreeMap::new(),
            changed(|question| question.instructions = " ".into()),
            changed(|question| drop(question.criteria.remove("no"))),
            changed(|question| drop(question.criteria.insert("no".into(), String::new()))),
            changed(|question| drop(question.criteria.insert("x".repeat(65), "Long.".into()))),
            changed(|question| question.instructions = "x".repeat(QUESTION_BYTES)),
            (0..65)
                .map(|n| (n.to_string(), questions()["leaving"].clone()))
                .collect(),
        ] {
            assert!(request(EARLIEST, &state, &asked).is_err());
        }
        assert!(request(EARLIEST, &json!("Hola"), &questions()).is_err());
        assert!(request(EARLIEST, &state, &questions()).is_ok());
    }

    #[test]
    fn the_best_version_a_server_carries_is_asked() {
        let carried = |models: &[&str]| models.iter().map(|model| (*model).to_owned()).collect();
        let best = |models: Vec<String>| {
            let mut payload = Payload {
                body: request(MODELS[0], &json!({}), &questions()).unwrap(),
                versions: &MODELS,
            };
            let model = payload.settle(&models);
            assert_eq!(payload.body["model"], model);
            model
        };
        assert_eq!(
            best(carried(&["typesafe/jev-1.13", "typesafe/jev-1.16"])),
            "typesafe/jev-1.16"
        );
        assert_eq!(best(carried(&["typesafe/jev-1.13"])), "typesafe/jev-1.13");
        // One that nobody has tried is not taken, and a server that is silent has the first.
        assert_eq!(best(carried(&["typesafe/jev-2.0"])), "typesafe/jev-1.13");
        assert_eq!(best(vec![]), "typesafe/jev-1.13");
    }
}
