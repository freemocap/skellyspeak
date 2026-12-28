//! How lines are written for somebody who picks an answer, and words for somebody who builds one; see
//! `learning::coaching::answer_lines`.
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

/// Something that goes by the level of the talk.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ByLevel<T> {
    pub absolute_zero: T,
    pub beginner: T,
    pub intermediate: T,
    pub advanced: T,
    pub fluent: T,
}

impl<T> ByLevel<T> {
    pub fn at(&self, level: &Difficulty) -> &T {
        match level {
            Difficulty::AbsoluteZero => &self.absolute_zero,
            Difficulty::Beginner => &self.beginner,
            Difficulty::Intermediate => &self.intermediate,
            Difficulty::Advanced => &self.advanced,
            Difficulty::Fluent => &self.fluent,
        }
    }

    fn all(&self) -> [&T; 5] {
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
    pub length: ByLevel<String>,
    pub instructions: String,
    pub explanation: String,
    pub romanized: String,
    pub check: LineCheck,
}

/// What the words to build with are good for at one level.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct BuildLevel {
    /// How long the lines are that can be made of them.
    pub lines: String,
    /// The form in which a verb lies there.
    pub verbs: String,
}

/// Which forms are wanted, of verbs and of everything else.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct WhichForms {
    pub verbs: String,
    pub others: String,
}

/// What the writer is told a word is.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct KindNames {
    pub doing: String,
    pub thing: String,
    pub quality: String,
    pub small: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct BuildPrompt {
    pub levels: ByLevel<BuildLevel>,
    /// Asks for the words, and for lines that can be made of them.
    pub words: String,
    /// Asks for the forms of some of them.
    pub forms: String,
    pub which: WhichForms,
    pub kinds: KindNames,
    /// How words that need their forms are put before the writer, with the lines.
    pub given: String,
    pub explanation: String,
    pub latin: String,
    pub romanized: String,
}

/// What is said about the moment the lines are for.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct LinesMoment {
    pub village: String,
    pub chat: String,
    pub who: String,
    pub place: String,
    /// Where that is as long as the brambles have whoever the learner talks with.
    pub caught: String,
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
    pub learner: String,
    pub pick: PickPrompt,
    pub build: BuildPrompt,
    pub writing: String,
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
        let build = &self.build;
        // Without its place in the wording, nobody would be told what changes from one time to the next.
        for (at, text, places) in [
            ("pick.check", &check.instructions, &["{line}"][..]),
            ("pick.instructions", &self.pick.instructions, &["{length}"]),
            ("build.words", &build.words, &["{length}", "{verbs}"]),
            ("build.forms", &build.forms, &["{which}"]),
            ("build.given", &build.given, &["{words}", "{lines}"]),
        ] {
            if let Some(place) = places.iter().find(|place| !text.contains(**place)) {
                return fail(at, &format!("There is no place for {place} in it."));
            }
        }
        let moment = &self.moment;
        let texts = [
            ("learner", &self.learner),
            ("pick.explanation", &self.pick.explanation),
            ("pick.romanized", &self.pick.romanized),
            ("build.which.verbs", &build.which.verbs),
            ("build.which.others", &build.which.others),
            ("build.kinds", &build.kinds.doing),
            ("build.kinds", &build.kinds.thing),
            ("build.kinds", &build.kinds.quality),
            ("build.kinds", &build.kinds.small),
            ("build.explanation", &build.explanation),
            ("build.latin", &build.latin),
            ("build.romanized", &build.romanized),
            ("writing", &self.writing),
            ("moment.village", &moment.village),
            ("moment.chat", &moment.chat),
            ("moment.who", &moment.who),
            ("moment.place", &moment.place),
            ("moment.caught", &moment.caught),
            ("moment.bag", &moment.bag),
            ("moment.wares", &moment.wares),
            ("moment.nothing", &moment.nothing),
            ("moment.before", &moment.before),
            ("moment.partner", &moment.partner),
            ("moment.own", &moment.own),
            ("moment.said", &moment.said),
        ];
        let lengths = self.pick.length.all().map(|text| ("pick.length", text));
        let levels = build.levels.all().into_iter();
        let levels = levels.flat_map(|one| [&one.lines, &one.verbs]);
        let answers = check.criteria.values().map(|text| ("pick.check", text));
        if let Some((at, _)) = texts
            .into_iter()
            .chain(lengths)
            .chain(levels.map(|text| ("build.levels", text)))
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
    fn a_wording_the_app_could_not_use_is_refused() {
        type Change = fn(&mut LinesPrompt);
        let bundled = Registry::bundled()
            .unwrap()
            .conversation_prompt()
            .lines
            .clone();
        assert!(bundled.validate().is_ok());
        let broken: [(&str, Change); 9] = [
            ("pick.check.enough", |prompt| {
                prompt.pick.check.enough.answers_after_all = 0.1;
            }),
            ("pick.check", |prompt| {
                prompt.pick.check.criteria.remove(label::ANSWERS);
            }),
            ("pick.check", |prompt| {
                prompt.pick.check.instructions = "Is it an answer?".into();
            }),
            ("build.levels", |prompt| {
                prompt.build.levels.fluent.verbs.clear();
            }),
            ("build.words", |prompt| {
                prompt.build.words = "Choose {length}.".into();
            }),
            ("build.given", |prompt| {
                prompt.build.given = "Words: {words}".into();
            }),
            ("build.kinds", |prompt| {
                prompt.build.kinds.small.clear();
            }),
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
