//! What the writer is asked for one message, put together when the lines are wanted and kept as it was
//! sent. Nothing here knows a language: what there is to say about one comes from its own configuration.
use super::AnswerLines;
use crate::ai::decisions::{Question, Questions};
use crate::configuration::LanguageContext;
use crate::configuration::hearing::fill;
use crate::configuration::lines::{LineEnough, LinesPrompt};
use crate::language::script_text::requires_romanization;
use crate::model::Difficulty;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::BTreeMap;

/// So many lines of either kind, and so many to build with.
pub(super) const ASKS: usize = 2;

/// Where the learner is, as far as it matters for what they could say there.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct Around {
    /// They stand in front of each other in a village, and here is where.
    pub place: Option<String>,
    /// Who they talk with.
    pub who: String,
    pub bag: Vec<String>,
    pub wares: Vec<String>,
}

/// What was said, oldest first, and by whom.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Said {
    pub by_learner: bool,
    pub text: String,
}

/// A message somebody answers, and what there is to know for whoever writes lines for them.
#[derive(Clone, Copy)]
pub(crate) struct Moment<'a> {
    pub language: &'a LanguageContext,
    /// The language the learner reads explanations in.
    pub explanation: &'a str,
    pub level: &'a Difficulty,
    pub around: &'a Around,
    /// What came before the message, oldest first.
    pub before: &'a [Said],
    pub said: &'a str,
}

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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Asked {
    pub instructions: String,
    pub moment: String,
    /// What the meanings are written in.
    pub explanation: String,
    /// The lines are wanted in Latin letters as well.
    pub romanized: bool,
    /// The language puts spaces between its words.
    pub spaced: bool,
    /// Only for lines to pick from.
    pub check: Option<Check>,
}

fn listed(rules: &[String]) -> String {
    rules.iter().map(|rule| format!("\n- {rule}")).collect()
}

impl Asked {
    pub fn new(prompt: &LinesPrompt, lines: AnswerLines, about: Moment<'_>) -> Self {
        let Moment {
            language,
            explanation,
            level,
            around,
            before,
            said,
        } = about;
        let speech = format!("{} ({})", language.target_name, language.variety_name);
        let (length, instructions) = match lines {
            AnswerLines::Pick => (&prompt.pick.length, &prompt.pick.instructions),
            AnswerLines::Build => (&prompt.build.length, &prompt.build.instructions),
        };
        let words = [
            ("language", speech.as_str()),
            ("explanation", explanation),
            ("length", length.at(level)),
        ];
        let real = fill(&prompt.real, &words);
        let latin = requires_romanization(&language.script);
        let mut parts = vec![fill(
            instructions,
            &[
                words[0],
                ("real", &real),
                ("choice", &prompt.choice),
                ("learner", &prompt.learner),
            ],
        )];
        let rules = |intro: &str, scope: &str| {
            let rules = language.guidance(scope);
            (!rules.is_empty()).then(|| format!("{}{}", fill(intro, &words), listed(&rules)))
        };
        parts.extend(rules(&prompt.writing, "target_writing"));
        parts.push(format!(
            "{}{}",
            fill(&prompt.explanation, &words),
            listed(&language.guidance("explanation_writing"))
        ));
        if latin {
            parts.extend(rules(&prompt.romanized, "romanization"));
        }
        let moment = &prompt.moment;
        let spoken = |one: &Said| {
            let speaker = if one.by_learner {
                &moment.own
            } else {
                &moment.partner
            };
            format!("{speaker}: {}", one.text)
        };
        let who = fill(&moment.who, &[("who", &around.who)]);
        let place = around.place.as_ref().map_or_else(
            || moment.chat.clone(),
            |place| fill(&moment.place, &[("where", place)]),
        );
        let things = |line: &str, items: &[String]| {
            let named = items.join(", ");
            let named = if items.is_empty() {
                &moment.nothing
            } else {
                &named
            };
            fill(line, &[("items", named)])
        };
        let mut scene = Vec::new();
        if around.place.is_some() {
            scene.push(moment.village.clone());
        }
        scene.extend([place.clone(), who.clone()]);
        if around.place.is_some() {
            scene.push(things(&moment.bag, &around.bag));
        }
        if !around.wares.is_empty() {
            scene.push(things(&moment.wares, &around.wares));
        }
        if !before.is_empty() {
            scene.push(moment.before.clone());
            scene.extend(before.iter().map(|one| format!("> {}", spoken(one))));
        }
        scene.push(format!("{} {said}", moment.said));
        let check = &prompt.pick.check;
        Self {
            instructions: parts.join("\n\n"),
            moment: scene.join("\n"),
            explanation: explanation.to_owned(),
            romanized: latin,
            spaced: language.word_spacing,
            check: (lines == AnswerLines::Pick).then(|| Check {
                setting: format!("{} {place} {who}", fill(LEARNER, &words[..1])),
                earlier: before.iter().map(spoken).collect(),
                instructions: check.instructions.clone(),
                criteria: check.criteria.clone(),
                enough: check.enough,
            }),
        }
    }

    /// The form the answer has to come in. A model writes the fields in the order they are sent, which is
    /// that of the alphabet, and the names are chosen for it: first which other question a line answers,
    /// then the line, then what it means and what it is made of.
    ///
    /// How many pieces a line has is said in words and seen to afterwards (`made`). A provider refuses a form
    /// that counts within what it counts already.
    pub fn schema(&self, lines: AnswerLines) -> Value {
        let text = |description: &str| json!({"type": "string", "description": description});
        let meaning = format!("What it means, in {}", self.explanation);
        let short = format!("{meaning}, in one to three words");
        let record = |mut fields: Vec<(&str, Value)>, latin: &str| {
            if self.romanized && !latin.is_empty() {
                fields.push(("romanized", text(latin)));
            }
            let names: Vec<_> = fields.iter().map(|(name, _)| *name).collect();
            let properties: BTreeMap<_, _> = fields.iter().cloned().collect();
            json!({"type": "object", "additionalProperties": false, "required": names, "properties": properties})
        };
        let (whole, part) = ("The line in Latin letters", "The same in Latin letters");
        match lines {
            AnswerLines::Pick => {
                let line = [
                    ("line", text("The whole line")),
                    ("meaning", text(&meaning)),
                ];
                let question = format!("The other question, in {}", self.explanation);
                let mut other = vec![("answers_instead", text(&question))];
                other.extend(line.clone());
                record(
                    vec![
                        ("fitting", two(record(line.to_vec(), whole))),
                        ("not_fitting", two(record(other, whole))),
                    ],
                    "",
                )
            }
            AnswerLines::Build => {
                let form = record(
                    vec![("form", text("The other form")), ("meaning", text(&short))],
                    part,
                );
                let exactly = "As it is written in the middle of a sentence, without punctuation";
                let piece = record(
                    vec![
                        ("form", text(exactly)),
                        ("meaning", text(&short)),
                        ("others", list(form)),
                    ],
                    part,
                );
                let line = record(
                    vec![
                        ("line", text("The whole line, with its punctuation")),
                        ("meaning", text(&meaning)),
                        ("pieces", list(piece)),
                    ],
                    whole,
                );
                record(vec![("lines", two(line))], "")
            }
        }
    }

    pub(super) fn question(nth: usize) -> String {
        format!("line:{nth}")
    }

    /// One question for every line, which does not say what the line was meant to do.
    pub(super) fn questions<'a>(&self, lines: impl Iterator<Item = &'a str>) -> Option<Questions> {
        let check = self.check.as_ref()?;
        let ask = |(nth, line): (usize, &str)| {
            let question = Question {
                instructions: fill(&check.instructions, &[("line", line)]),
                criteria: check.criteria.clone(),
            };
            (Self::question(nth), question)
        };
        Some(lines.enumerate().map(ask).collect())
    }
}

/// Said to the decision model, which is not told what the writer was asked for.
const LEARNER: &str = "A learner of {language} is in a conversation.";

fn list(items: Value) -> Value {
    json!({"type": "array", "items": items})
}

fn two(items: Value) -> Value {
    json!({"type": "array", "items": items, "minItems": ASKS, "maxItems": ASKS})
}
