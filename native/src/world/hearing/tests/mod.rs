//! What follows once it is known what a message does. The tests here say themselves what the model has
//! made out; `sentences` has what it really answered.
use super::super::deeds::{DeedKind, Refusal};
use super::*;
use crate::ai::decisions::{Answer, Answers};
use crate::configuration::hearing::label;

mod outcome;
mod sentences;

/// Answers that make a message do this and nothing else, in the notation of
/// tools/test-fixtures/village-talks/sentences.yaml: “order coffee, goodbye”. How it takes up what was said
/// stands among it (“asks”, “answers_and_asks”, “lost”), and so does a decision (“choose blue”, “several”).
pub(crate) fn answers(moment: &Moment, does: &str) -> Answers {
    let mut chosen = std::collections::BTreeMap::new();
    for said in does
        .split(',')
        .map(str::trim)
        .filter(|said| !said.is_empty())
    {
        let (what, item) = said.split_once(' ').unwrap_or((said, ""));
        let first = |questions: [String; 2]| {
            let mut asked = questions.into_iter();
            asked
                .find(|question| moment.questions.contains_key(question))
                .unwrap_or_else(|| panic!("nobody asks whether “{said}”"))
        };
        let (question, answer) = match what {
            "goodbye" => ("leaving".to_owned(), label::YES),
            "gift" => (
                first([format!("offered:{item}"), format!("held:{item}")]),
                label::GIVES,
            ),
            "thorns" => (format!("held:{item}"), label::GIVES),
            "none" => (format!("missing:{item}"), label::GIVES),
            "offer" => (format!("held:{item}"), label::SHOWS),
            "keep" => (format!("offered:{item}"), label::KEEPS),
            "purchase" | "short" => (
                first([format!("priced:{item}"), format!("ware:{item}")]),
                if moment.questions.contains_key(&format!("priced:{item}")) {
                    label::TAKES
                } else {
                    label::WANTS
                },
            ),
            "decline" => (format!("priced:{item}"), label::DECLINES),
            "order" | "request" => (format!("ware:{item}"), label::WANTS),
            "price" => (format!("ware:{item}"), label::PRICE),
            "choose" => ("choice".to_owned(), item),
            "several" => ("several".to_owned(), label::YES),
            label::ASKS | label::ANSWERS_AND_ASKS | label::LOST => ("turn".to_owned(), what),
            _ => panic!("“{said}” is nothing that a message can do"),
        };
        assert!(
            moment.questions.contains_key(&question),
            "nobody asks “{question}” here: {:?}",
            moment.questions.keys()
        );
        chosen.insert(question, answer.to_owned());
    }
    let quiet = |question: &str| match question.split(':').next() {
        Some("turn") => label::ANSWERS,
        Some("offered" | "priced") => label::NEITHER,
        Some("choice" | "part") => label::NONE,
        _ => label::NO,
    };
    moment
        .questions
        .iter()
        .map(|(id, question)| {
            let choice = chosen.get(id).map_or(quiet(id), String::as_str);
            assert!(question.criteria.contains_key(choice), "{id}: {choice}");
            (id.clone(), Some(sure(question, choice)))
        })
        .collect()
}

/// An answer without any doubt.
fn sure(question: &crate::ai::decisions::Question, choice: &str) -> Answer {
    let labels = question.criteria.keys();
    Answer {
        choice: choice.to_owned(),
        probabilities: labels
            .map(|label| (label.clone(), f64::from(u8::from(label == choice))))
            .collect(),
        confidence: 1.0,
    }
}

/// What a message did, in the same notation and in alphabetical order.
fn notation(heard: &Heard) -> Vec<String> {
    let deed = |deed: &Deed| match (deed.kind, deed.refusal) {
        (DeedKind::Goodbye, _) => "goodbye".to_owned(),
        (DeedKind::Refused, Some(Refusal::Thorns)) => format!("thorns {}", deed.item),
        (DeedKind::Refused, Some(Refusal::EmptyHanded)) => format!("none {}", deed.item),
        (DeedKind::Refused, _) => format!("short {}", deed.item),
        (DeedKind::Gift, _) => format!("gift {}", deed.item),
        (DeedKind::Offer, _) => format!("offer {}", deed.item),
        (DeedKind::Request, _) => format!("request {}", deed.item),
        (DeedKind::Purchase, _) => format!("purchase {}", deed.item),
        (DeedKind::Order, _) => format!("order {}", deed.item),
    };
    let prices = heard
        .prices
        .iter()
        .map(|price| format!("price {}", price.item));
    let mut done: Vec<_> = heard.deeds.iter().map(deed).chain(prices).collect();
    done.sort();
    done
}
