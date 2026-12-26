//! Four lines to pick from. The writer is asked for two that answer and two that answer something else,
//! and a decision model says what each of them does (`made`).
pub(crate) mod made;

use super::moment::Moment;
use crate::ai::decisions::{Question, Questions};
use crate::configuration::hearing::fill;
use crate::configuration::lines::{LineEnough, LinesPrompt};
use crate::language::script_text::requires_romanization;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::BTreeMap;

/// So many lines of either kind.
const ASKS: usize = 2;
/// Said to the decision model, which is not told what the writer was asked for.
const LEARNER: &str = "A learner of {language} is in a conversation.";

/// What a decision model is asked about every line, and has to know for that.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Check {
    pub setting: String,
    pub earlier: Vec<String>,
    pub instructions: String,
    pub criteria: BTreeMap<String, String>,
    pub enough: LineEnough,
}

/// What is asked for one message, put together when the lines are wanted and kept as it was sent.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Asked {
    pub instructions: String,
    pub moment: String,
    /// What the meanings are written in.
    pub explanation: String,
    /// The lines are wanted in Latin letters as well.
    pub romanized: bool,
    pub check: Check,
}

impl Asked {
    pub fn new(prompt: &LinesPrompt, about: Moment<'_>) -> Self {
        let speech = about.speech();
        let words = [
            ("learner", prompt.learner.as_str()),
            ("language", &speech),
            ("explanation", about.explanation),
            ("length", prompt.pick.length.at(about.level)),
        ];
        let latin = requires_romanization(&about.language.script);
        let pick = &prompt.pick;
        let mut parts = vec![fill(&pick.instructions, &words)];
        parts.extend(about.rules("target_writing", &fill(&prompt.writing, &words)));
        parts.push(about.explained(&fill(&pick.explanation, &words)));
        if latin {
            parts.extend(about.rules("romanization", &pick.romanized));
        }
        let told = about.told(&prompt.moment);
        Self {
            instructions: parts.join("\n\n"),
            moment: told.whole,
            explanation: about.explanation.to_owned(),
            romanized: latin,
            check: Check {
                setting: format!("{} {} {}", fill(LEARNER, &words), told.place, told.who),
                earlier: told.earlier,
                instructions: pick.check.instructions.clone(),
                criteria: pick.check.criteria.clone(),
                enough: pick.check.enough,
            },
        }
    }

    /// The form the answer has to come in. A model writes the fields in the order they are sent, which is
    /// that of the alphabet, and the names are chosen for it: first which other question a line answers,
    /// then the line, then what it means.
    pub fn schema(&self) -> Value {
        let text = |description: &str| json!({"type": "string", "description": description});
        let record = |fields: Vec<(&str, Value)>| {
            let names: Vec<_> = fields.iter().map(|(name, _)| *name).collect();
            let properties: BTreeMap<_, _> = fields.iter().cloned().collect();
            json!({"type": "object", "additionalProperties": false, "required": names, "properties": properties})
        };
        let two = |items: Value| json!({"type": "array", "items": items, "minItems": ASKS, "maxItems": ASKS});
        let mut line = vec![
            ("line", text("The whole line")),
            (
                "meaning",
                text(&format!("What it means, in {}", self.explanation)),
            ),
        ];
        if self.romanized {
            line.push(("romanized", text("The line in Latin letters")));
        }
        let question = format!("The other question, in {}", self.explanation);
        let mut other = vec![("answers_instead", text(&question))];
        other.extend(line.clone());
        record(vec![
            ("fitting", two(record(line))),
            ("not_fitting", two(record(other))),
        ])
    }

    fn question(nth: usize) -> String {
        format!("line:{nth}")
    }

    /// One question for every line, which does not say what the line was meant to do.
    pub(super) fn questions<'a>(&self, lines: impl Iterator<Item = &'a str>) -> Questions {
        let ask = |(nth, line): (usize, &str)| {
            let question = Question {
                instructions: fill(&self.check.instructions, &[("line", line)]),
                criteria: self.check.criteria.clone(),
            };
            (Self::question(nth), question)
        };
        lines.enumerate().map(ask).collect()
    }
}
