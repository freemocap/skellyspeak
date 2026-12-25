//! How a decision model is asked what a message to a villager does; see `world::hearing`.
use super::{Result, error};
use crate::ai::decisions::Question;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub(crate) const PATH: &str = "prompts/conversation/hearing.yaml";

/// The names of the answers, which the app goes by.
pub(crate) mod label {
    pub const YES: &str = "yes";
    pub const NO: &str = "no";
    pub const GIVES: &str = "gives";
    pub const KEEPS: &str = "keeps";
    pub const SHOWS: &str = "shows";
    pub const TAKES: &str = "takes";
    pub const DECLINES: &str = "declines";
    pub const NEITHER: &str = "neither";
    pub const WANTS: &str = "wants";
    pub const PRICE: &str = "price";
    pub const ANSWERS: &str = "answers";
    pub const ANSWERS_AND_ASKS: &str = "answers_and_asks";
    pub const ASKS: &str = "asks";
    pub const LOST: &str = "lost";
    /// Beside the things or options that a question is about.
    pub const NONE: &str = "none";
    pub const LEAVING: &str = "leaving";
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct HearingQuestion {
    pub instructions: String,
    pub criteria: BTreeMap<String, String>,
}

/// What the learner decides for a villager, which has the options as its answers.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct HearingChoice {
    pub instructions: String,
    pub option: String,
    pub none: String,
}

/// What some of the words of a message are about, which has everything as its answers that a
/// message can be about at that moment.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct HearingPart {
    pub instructions: String,
    pub leaving: String,
    pub item: String,
    pub none: String,
}

/// Where the two of them are.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct HearingPlace {
    pub inside: String,
    pub outside: String,
    pub thorns: String,
}

/// How likely an answer has to be for something to come of it.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields, rename_all = "snake_case")]
pub struct HearingEnough {
    /// A yes to what was just asked: whether something is for them, whether it is taken, or which of
    /// several things it is.
    pub settles: f64,
    pub hands_over: f64,
    pub wants: f64,
    /// The same thing once more, when it stands in front of the learner already.
    pub wants_again: f64,
    pub wants_while_giving: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct HearingPrompt {
    /// Who talks with whom, and where.
    pub setting: String,
    #[serde(rename = "where")]
    pub place: HearingPlace,
    pub nothing: String,
    pub leaving: HearingQuestion,
    pub turn: HearingQuestion,
    pub offered: HearingQuestion,
    pub priced: HearingQuestion,
    pub held: HearingQuestion,
    pub missing: HearingQuestion,
    pub served: HearingQuestion,
    pub served_when_asked: HearingQuestion,
    pub sold: HearingQuestion,
    pub sold_when_asked: HearingQuestion,
    pub choice: HearingChoice,
    pub several: HearingQuestion,
    pub part: HearingPart,
    pub enough: HearingEnough,
}

/// Puts a text together from the words that belong between its braces.
pub(crate) fn fill(text: &str, words: &[(&str, &str)]) -> String {
    words.iter().fold(text.to_owned(), |text, (name, word)| {
        text.replace(&format!("{{{name}}}"), word)
    })
}

impl HearingQuestion {
    pub fn ask(&self, words: &[(&str, &str)]) -> Question {
        Question {
            instructions: fill(&self.instructions, words),
            criteria: self
                .criteria
                .iter()
                .map(|(label, meaning)| (label.clone(), fill(meaning, words)))
                .collect(),
        }
    }
}

impl HearingPrompt {
    fn questions(&self) -> [(&'static str, &HearingQuestion, &'static [&'static str]); 11] {
        use label::*;
        const WARE: &[&str] = &[NO, PRICE, WANTS];
        [
            ("leaving", &self.leaving, &[NO, YES]),
            ("turn", &self.turn, &[ANSWERS, ANSWERS_AND_ASKS, ASKS, LOST]),
            ("offered", &self.offered, &[GIVES, KEEPS, NEITHER]),
            ("priced", &self.priced, &[DECLINES, NEITHER, TAKES]),
            ("held", &self.held, &[GIVES, NO, SHOWS]),
            ("missing", &self.missing, &[GIVES, NO]),
            ("served", &self.served, WARE),
            ("served_when_asked", &self.served_when_asked, WARE),
            ("sold", &self.sold, WARE),
            ("sold_when_asked", &self.sold_when_asked, WARE),
            ("several", &self.several, &[NO, YES]),
        ]
    }

    pub(super) fn validate(&self) -> Result<()> {
        let fail = |at: &str, message: &str| Err(error(format!("{PATH}#{at}"), "hearing", message));
        for (at, question, labels) in self.questions() {
            if !question.criteria.keys().eq(labels.iter()) {
                return fail(
                    at,
                    "The answers have names of their own, which the app knows.",
                );
            }
            let mut said = question.criteria.values().chain([&question.instructions]);
            if said.any(|text| text.trim().is_empty()) {
                return fail(at, "Say what is asked, and what each answer means.");
            }
        }
        let texts = [
            ("setting", &self.setting),
            ("where.inside", &self.place.inside),
            ("where.outside", &self.place.outside),
            ("where.thorns", &self.place.thorns),
            ("nothing", &self.nothing),
            ("choice.instructions", &self.choice.instructions),
            ("choice.option", &self.choice.option),
            ("choice.none", &self.choice.none),
            ("part.instructions", &self.part.instructions),
            ("part.leaving", &self.part.leaving),
            ("part.item", &self.part.item),
            ("part.none", &self.part.none),
        ];
        if let Some((at, _)) = texts.iter().find(|(_, text)| text.trim().is_empty()) {
            return fail(at, "Say something here.");
        }
        let enough = self.enough;
        let all = [
            enough.settles,
            enough.hands_over,
            enough.wants,
            enough.wants_again,
            enough.wants_while_giving,
        ];
        if all.iter().any(|enough| !(*enough > 0.0 && *enough < 1.0)) {
            return fail("enough", "Enough is more than 0 and less than 1.");
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::configuration::Registry;

    fn bundled() -> HearingPrompt {
        let registry = Registry::bundled().unwrap();
        registry.conversation_prompt().hearing.clone()
    }

    #[test]
    fn a_question_is_put_with_the_words_of_the_moment() {
        let asked = bundled()
            .held
            .ask(&[("villager", "Mateo"), ("item", "loaf of bread")]);
        assert_eq!(
            asked.instructions,
            "The learner has this with them: loaf of bread. Does `message` give or offer it to Mateo?"
        );
        assert!(asked.criteria[label::GIVES].contains("whether Mateo wants it"));
        let left: Vec<_> = asked
            .criteria
            .values()
            .filter(|text| text.contains('{'))
            .collect();
        assert!(left.is_empty(), "{left:?}");
    }

    #[test]
    fn an_answer_the_app_does_not_know_is_refused() {
        type Change = fn(&mut HearingPrompt);
        let broken: [(&str, Change); 5] = [
            ("leaving", |prompt| {
                prompt
                    .leaving
                    .criteria
                    .insert("maybe".into(), "Who knows.".into());
            }),
            ("held", |prompt| {
                drop(prompt.held.criteria.remove(label::SHOWS))
            }),
            ("sold", |prompt| prompt.sold.instructions.clear()),
            ("part.none", |prompt| prompt.part.none = " ".into()),
            ("enough", |prompt| prompt.enough.wants = 1.0),
        ];
        assert!(bundled().validate().is_ok());
        for (at, change) in broken {
            let mut prompt = bundled();
            change(&mut prompt);
            let failure = prompt.validate().unwrap_err();
            assert_eq!(failure.path, format!("{PATH}#{at}"));
        }
    }
}
