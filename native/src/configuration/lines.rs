//! How lines are written for somebody who picks an answer or builds one; see `learning::coaching::answer_lines`.
use super::{Result, error};
use crate::model::Difficulty;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub(crate) const PATH: &str = "prompts/conversation/lines.yaml";

/// The names of the answers, which the app goes by.
pub(crate) mod label {
    pub const ANSWERS: &str = "answers";
    pub const SOMETHING_ELSE: &str = "something_else";
}

/// How long a line is, by the level of the talk.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct LineLength {
    pub absolute_zero: String,
    pub beginner: String,
    pub intermediate: String,
    pub advanced: String,
    pub fluent: String,
}

impl LineLength {
    pub fn at(&self, level: &Difficulty) -> &str {
        match level {
            Difficulty::AbsoluteZero => &self.absolute_zero,
            Difficulty::Beginner => &self.beginner,
            Difficulty::Intermediate => &self.intermediate,
            Difficulty::Advanced => &self.advanced,
            Difficulty::Fluent => &self.fluent,
        }
    }

    fn all(&self) -> [&String; 5] {
        [
            &self.absolute_zero,
            &self.beginner,
            &self.intermediate,
            &self.advanced,
            &self.fluent,
        ]
    }
}

/// How likely it has to be that a line answers.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct LineEnough {
    /// For one that was written to. One that was not has less than this.
    pub answers: f64,
    /// For one that was not, and does all the same.
    pub answers_after_all: f64,
}

/// What a decision model is asked about each of the lines.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct LineCheck {
    pub enough: LineEnough,
    pub instructions: String,
    pub criteria: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct PickPrompt {
    pub length: LineLength,
    pub instructions: String,
    pub check: LineCheck,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct BuildPrompt {
    pub length: LineLength,
    pub instructions: String,
}

/// What is said about the moment the lines are for.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct LinesMoment {
    pub village: String,
    pub chat: String,
    pub who: String,
    pub place: String,
    pub bag: String,
    pub wares: String,
    pub nothing: String,
    pub before: String,
    pub partner: String,
    pub own: String,
    pub said: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct LinesPrompt {
    pub real: String,
    pub choice: String,
    pub learner: String,
    pub pick: PickPrompt,
    pub build: BuildPrompt,
    pub writing: String,
    pub explanation: String,
    pub romanized: String,
    pub moment: LinesMoment,
}

impl LinesPrompt {
    pub(super) fn validate(&self) -> Result<()> {
        let fail = |at: &str, message: &str| Err(error(format!("{PATH}#{at}"), "lines", message));
        let labels = [label::ANSWERS, label::SOMETHING_ELSE];
        let check = &self.pick.check;
        if !check.criteria.keys().eq(labels.iter()) {
            return fail(
                "pick.check",
                "The answers have names of their own, which the app knows.",
            );
        }
        if !check.instructions.contains("{line}") {
            return fail("pick.check", "Say which line it is about: {line}.");
        }
        let LineEnough {
            answers,
            answers_after_all,
        } = check.enough;
        if !(answers > 0.0 && answers <= answers_after_all && answers_after_all < 1.0) {
            return fail(
                "pick.check.enough",
                "Expected more than 0 and less than 1, and no less for a line that was not written to answer.",
            );
        }
        let moment = &self.moment;
        let texts = [
            ("real", &self.real),
            ("choice", &self.choice),
            ("learner", &self.learner),
            ("pick.instructions", &self.pick.instructions),
            ("build.instructions", &self.build.instructions),
            ("writing", &self.writing),
            ("explanation", &self.explanation),
            ("romanized", &self.romanized),
            ("moment.village", &moment.village),
            ("moment.chat", &moment.chat),
            ("moment.who", &moment.who),
            ("moment.place", &moment.place),
            ("moment.bag", &moment.bag),
            ("moment.wares", &moment.wares),
            ("moment.nothing", &moment.nothing),
            ("moment.before", &moment.before),
            ("moment.partner", &moment.partner),
            ("moment.own", &moment.own),
            ("moment.said", &moment.said),
        ];
        let lengths = [
            ("pick.length", self.pick.length.all()),
            ("build.length", self.build.length.all()),
        ];
        let lengths = lengths
            .iter()
            .flat_map(|(at, all)| all.iter().map(move |text| (*at, *text)));
        let answers = check.criteria.values().map(|text| ("pick.check", text));
        if let Some((at, _)) = texts
            .into_iter()
            .chain(lengths)
            .chain(answers)
            .find(|(_, text)| text.trim().is_empty())
        {
            return fail(at, "Say something here.");
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::configuration::Registry;

    #[test]
    fn a_check_the_app_could_not_read_is_refused() {
        type Change = fn(&mut LinesPrompt);
        let bundled = Registry::bundled()
            .unwrap()
            .conversation_prompt()
            .lines
            .clone();
        assert!(bundled.validate().is_ok());
        let broken: [(&str, Change); 6] = [
            ("pick.check.enough", |prompt| {
                prompt.pick.check.enough.answers_after_all = 0.1;
            }),
            ("pick.check", |prompt| {
                prompt.pick.check.criteria.remove(label::ANSWERS);
            }),
            ("pick.check", |prompt| {
                prompt.pick.check.instructions = "Is it an answer?".into();
            }),
            ("build.length", |prompt| prompt.build.length.fluent.clear()),
            ("moment.said", |prompt| prompt.moment.said = " ".into()),
            ("learner", |prompt| prompt.learner.clear()),
        ];
        for (at, change) in broken {
            let mut prompt = bundled.clone();
            change(&mut prompt);
            let failure = prompt.validate().unwrap_err();
            assert_eq!(failure.path, format!("{PATH}#{at}"));
        }
    }
}
