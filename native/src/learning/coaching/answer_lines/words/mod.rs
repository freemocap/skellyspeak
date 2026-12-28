//! Words to put together, by what they are good for, and every form they have. Which line comes of them
//! is the learner's own affair, and whoever hears it understands it or does not. The writer is asked
//! twice: first for the words, which are shown as soon as they are there, and then for their forms, in a
//! few requests at the same time, because verbs can have two dozen of them (`made`).
pub(crate) mod made;
mod marks;

use super::moment::Moment;
use crate::configuration::hearing::fill;
use crate::configuration::lines::LinesPrompt;
use crate::language::script_text::requires_romanization;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::BTreeMap;
use ts_rs::TS;

/// What a word is good for.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum WordKind {
    Doing,
    Thing,
    /// What something is like, how much, when and where.
    Quality,
    /// Whatever holds a line together.
    Small,
    /// Said by itself, whole, and set off from the rest.
    Phrase,
}

/// A word in one of its forms.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WordForm {
    pub text: String,
    /// The same in Latin letters, where the language is written in others.
    pub romanized: Option<String>,
    pub meaning: String,
}

/// Every form of a word, the one it lies there in among them. Nothing at all where it never changes.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WordForms {
    pub now: Vec<WordForm>,
    /// Of a verb, for what is over and for what is still to come.
    pub before: Vec<WordForm>,
    pub later: Vec<WordForm>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WordToBuild {
    pub kind: WordKind,
    pub text: String,
    pub romanized: Option<String>,
    pub meaning: String,
    /// It never stands by itself, and is written as one with the word after it.
    pub joined: bool,
    /// Not there yet, as long as this is empty.
    pub forms: Option<WordForms>,
}

/// How this language marks a line, with … in place of its words.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LineMarks {
    pub says: String,
    pub asks: String,
    pub pause: String,
}

/// Something that could be said with the words, for somebody who does not know what to say.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LineIdea {
    pub text: String,
    pub meaning: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WordsToBuild {
    /// The language puts spaces between its words.
    pub spaced: bool,
    pub marks: LineMarks,
    pub ideas: Vec<LineIdea>,
    pub words: Vec<WordToBuild>,
}

/// The words of one request for forms. Verbs have the most by far, so they are shared between two.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Part {
    Verbs,
    MoreVerbs,
    Others,
}

impl Part {
    pub const ALL: [Self; 3] = [Self::Verbs, Self::MoreVerbs, Self::Others];

    /// The words themselves, and where they stand among all of them.
    fn of(self, words: &[WordToBuild]) -> Vec<(usize, &WordToBuild)> {
        let all = || words.iter().enumerate();
        let verbs: Vec<_> = all()
            .filter(|(_, word)| word.kind == WordKind::Doing)
            .collect();
        let first = verbs.len().div_ceil(2);
        match self {
            Self::Verbs => verbs[..first].to_vec(),
            Self::MoreVerbs => verbs[first..].to_vec(),
            Self::Others => all()
                .filter(|(_, word)| !matches!(word.kind, WordKind::Doing | WordKind::Phrase))
                .collect(),
        }
    }
}

/// What is asked for one message, put together when the words are wanted and kept as it was sent.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Asked {
    /// For the words.
    pub words: String,
    pub moment: String,
    /// For the forms of verbs, and of everything else.
    pub verbs: String,
    pub others: String,
    /// How words are put before the writer again, and what it is told they are.
    pub given: String,
    pub kinds: BTreeMap<WordKind, String>,
    /// Everything is wanted in Latin letters as well.
    pub romanized: bool,
    pub spaced: bool,
}

/// How many entries of each kind there are, at least and at most. Four answers can need six verbs between
/// them and as many little words, and cannot be put together without.
const ANSWERS: (usize, usize) = (4, 4);
const VERBS: (usize, usize) = (5, 6);
const WORDS: (usize, usize) = (4, 5);
const SMALL: (usize, usize) = (5, 7);
const PHRASES: (usize, usize) = (3, 4);

fn record(fields: impl IntoIterator<Item = (&'static str, Value)>) -> Value {
    let properties: BTreeMap<_, _> = fields.into_iter().collect();
    let names: Vec<_> = properties.keys().collect();
    json!({"type": "object", "additionalProperties": false, "required": names, "properties": properties})
}

impl Asked {
    pub fn new(prompt: &LinesPrompt, about: Moment<'_>) -> Self {
        let speech = about.speech();
        let build = &prompt.build;
        let level = build.levels.at(about.level);
        let latin = requires_romanization(&about.language.script);
        let words = [
            ("learner", prompt.learner.as_str()),
            ("language", &speech),
            ("explanation", about.explanation),
            ("length", &level.lines),
            ("verbs", &level.verbs),
            ("latin", if latin { &build.latin } else { "" }),
        ];
        let whole = |instructions: &str| {
            let mut parts = vec![fill(instructions, &words)];
            parts.extend(about.rules("target_writing", &fill(&prompt.writing, &words)));
            parts.push(about.explained(&fill(&build.explanation, &words)));
            if latin {
                parts.extend(about.rules("romanization", &build.romanized));
            }
            parts.join("\n\n")
        };
        let which = |which: &str| whole(&fill(&build.forms, &[("which", which)]));
        let kinds = &build.kinds;
        Self {
            words: whole(&build.words),
            moment: about.told(&prompt.moment).whole,
            verbs: which(&build.which.verbs),
            others: which(&build.which.others),
            given: build.given.clone(),
            kinds: [
                (WordKind::Doing, kinds.doing.clone()),
                (WordKind::Thing, kinds.thing.clone()),
                (WordKind::Quality, kinds.quality.clone()),
                (WordKind::Small, kinds.small.clone()),
            ]
            .into(),
            romanized: latin,
            spaced: about.language.word_spacing,
        }
    }

    /// The instructions for the forms of one part, and its words with the lines they are for.
    pub(super) fn turning(&self, part: Part, words: &WordsToBuild) -> [String; 2] {
        let instructions = match part {
            Part::Verbs | Part::MoreVerbs => &self.verbs,
            Part::Others => &self.others,
        };
        let listed: Vec<_> = part
            .of(&words.words)
            .into_iter()
            .map(|(_, word)| {
                let kind = self.kinds.get(&word.kind).map_or("", String::as_str);
                format!("- {} | {} ({kind})", word.text, word.meaning)
            })
            .collect();
        let lines: Vec<_> = words
            .ideas
            .iter()
            .map(|idea| format!("- {}", idea.text))
            .collect();
        let given = fill(
            &self.given,
            &[("words", &listed.join("\n")), ("lines", &lines.join("\n"))],
        );
        [instructions.clone(), given]
    }

    /// The form the words have to come in: entries, which name their word, what it is in Latin letters and
    /// what it means, one after the other. As fields of their own they would take twice as long to write.
    pub(super) fn schema(&self) -> Value {
        let text = || json!({"type": "string"});
        let entries = |(least, most): (usize, usize)| json!({"type": "array", "items": text(), "minItems": least, "maxItems": most});
        record([
            ("answers", entries(ANSWERS)),
            ("doing", entries(VERBS)),
            ("thing", entries(WORDS)),
            ("quality", entries(WORDS)),
            ("small", entries(SMALL)),
            ("phrase", entries(PHRASES)),
            ("says", text()),
            ("asks", text()),
            ("pause", text()),
        ])
    }

    /// The form their forms have to come in. The fields are written in the order of the alphabet, so the
    /// word comes first. Nothing is counted: a provider refuses a form that counts within a list.
    pub(super) fn forms(part: Part) -> Value {
        let text = || json!({"type": "string"});
        let list = |items: Value| json!({"type": "array", "items": items});
        let mut fields = vec![("base", text())];
        fields.extend(match part {
            Part::Others => vec![("forms", list(text()))],
            Part::Verbs | Part::MoreVerbs => ["before", "later", "now"]
                .map(|time| (time, list(text())))
                .to_vec(),
        });
        record([("words", list(record(fields)))])
    }
}
