//! The game on the town square: somebody says whom they are looking for, and that person has to be found in the crowd. How many
//! people stand there, how much is said about them and what it pays is in `behavioral-shaping.yaml`. What can be seen of
//! somebody, and how a model is asked to say it, is in `content/world/square.yaml`; see `world::square`.
use super::{Result, error};
use crate::model::Difficulty;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use ts_rs::TS;

pub const PATH: &str = "world/square.yaml";
/// The fewest there can be to tell somebody apart from, and the most that the smallest screen has room for.
pub const FEWEST: u32 = 3;
pub const MOST: u32 = 12;
/// Nobody keeps more than this in mind while they look around.
pub const MOST_THINGS: u32 = 3;

/// How a line is put: from the first words that anybody learns to how people talk who grew up with a language.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, JsonSchema, TS,
)]
#[serde(rename_all = "snake_case")]
pub enum SquareWay {
    FirstWords,
    Short,
    Everyday,
    AtEase,
    Quick,
}

impl SquareWay {
    pub const ALL: [Self; 5] = [
        Self::FirstWords,
        Self::Short,
        Self::Everyday,
        Self::AtEase,
        Self::Quick,
    ];
}

/// How it is from some difficulty on.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct SquareStep {
    /// From 0 to 100.
    pub from: u8,
    /// So many stand in the crowd.
    pub people: u32,
    /// So many things are said about the one who is meant.
    pub things: u32,
    /// In so many of a hundred lines one of them is something that person does not have.
    pub missing: u32,
    /// In so many of a hundred somebody names a wrong color first, and takes it back.
    pub changes: u32,
    /// So many of a hundred others have something in common with whoever is meant.
    pub alike: u32,
    pub way: SquareWay,
    /// So many coins for each one who is found with the first press.
    pub at_once: u32,
}

/// Where it begins, by the level that somebody talks at.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct SquareBeginsPolicy {
    pub absolute_zero: u8,
    pub beginner: u8,
    pub intermediate: u8,
    pub advanced: u8,
    pub fluent: u8,
}

impl SquareBeginsPolicy {
    pub fn at(&self, level: &Difficulty) -> u8 {
        match level {
            Difficulty::AbsoluteZero => self.absolute_zero,
            Difficulty::Beginner => self.beginner,
            Difficulty::Intermediate => self.intermediate,
            Difficulty::Advanced => self.advanced,
            Difficulty::Fluent => self.fluent,
        }
    }

    fn in_order(&self) -> [u8; 5] {
        [
            self.absolute_zero,
            self.beginner,
            self.intermediate,
            self.advanced,
            self.fluent,
        ]
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct SquareCoinsPolicy {
    /// Found after somebody else.
    pub later: u32,
    /// On top, for whoever finds them at once, by ear, and before everything has been said.
    pub early: u32,
    /// On top, where everybody was found at once.
    pub all_at_once: u32,
    /// More coins than any round before.
    pub record: u32,
}

/// The square: how a round goes, and what comes of it.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct SquarePolicy {
    /// So many people are looked for in a round, and so many more lines are written, for those that nobody could be sure of.
    pub calls: u32,
    pub spare: u32,
    /// So many of the first ones are easier than the others.
    pub easier_first: u32,
    pub steps: Vec<SquareStep>,
    /// Where it begins, by how hard talks are for the learner. How it follows them from there on is the same as in the gym.
    pub begins_at: SquareBeginsPolicy,
    /// Somebody who was not found after so many others gives themself away.
    pub waves_after: u32,
    pub coins: SquareCoinsPolicy,
}

impl SquarePolicy {
    /// The step that holds at some difficulty.
    pub fn step(&self, challenge: u8) -> usize {
        let mut steps = self.steps.iter();
        steps
            .rposition(|step| step.from <= challenge)
            .unwrap_or_default()
    }

    pub fn validate(&self, base: &str) -> Result<()> {
        let refuse = |code: &str, message: &str| Err(error(base, code, message));
        if self.calls == 0 || self.easier_first >= self.calls {
            return refuse(
                "invalid_square_round",
                "Somebody is looked for in every round, and not all of them are easier than that.",
            );
        }
        let fits = |step: &SquareStep| {
            (FEWEST..=MOST).contains(&step.people)
                && (1..=MOST_THINGS).contains(&step.things)
                && [step.missing, step.changes, step.alike]
                    .iter()
                    .all(|share| *share <= 100)
                && step.from <= 100
                && step.at_once >= self.coins.later
        };
        let rises = |pair: &[SquareStep]| {
            pair[0].from < pair[1].from
                && pair[0].people <= pair[1].people
                && pair[0].things <= pair[1].things
                && pair[0].at_once <= pair[1].at_once
        };
        if self.steps.first().is_none_or(|step| step.from != 0)
            || !self.steps.iter().all(fits)
            || !self.steps.windows(2).all(rises)
        {
            return refuse(
                "invalid_square_steps",
                "The first step begins at 0, and none has fewer people, has fewer things to hear or pays less than the one before.",
            );
        }
        let begins = self.begins_at.in_order();
        if begins.iter().any(|begins| *begins > 100) || begins.windows(2).any(|two| two[0] > two[1])
        {
            return refuse(
                "invalid_square_challenge",
                "It begins somewhere from 0 to 100, and no lower for whoever is further.",
            );
        }
        if self.waves_after < 2 {
            return refuse(
                "invalid_square_help",
                "Nobody gives themself away before the learner has tried at least twice.",
            );
        }
        if self.coins.later == 0 {
            return refuse("invalid_square_coins", "Everybody who is found pays.");
        }
        Ok(())
    }
}

/// One thing that can be so with somebody.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SeenValue {
    /// What the model is told that writes the line: “a straw hat”.
    pub said: String,
    /// What the model takes it for that reads the line: “A straw hat, or a hat that is not a cap.”
    pub means: String,
    /// The color alone, where it is one that can be named by mistake: “red”.
    #[serde(default)]
    pub color: Option<String>,
}

/// Something that people differ in, like what they have on their heads.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SeenKind {
    /// What the model is asked about a line.
    pub asks: String,
    pub values: BTreeMap<String, SeenValue>,
}

/// Whom somebody can be looking for.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SquareWho {
    pub woman: Vec<String>,
    pub man: Vec<String>,
}

/// What is said about a person of either kind.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct WomanOrMan {
    pub woman: String,
    pub man: String,
}

/// How the lines are written.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SquareWriting {
    /// {language} is the language with its variety.
    pub instructions: String,
    /// Stands before what the language itself has to say about how it is written.
    pub writing: String,
    /// How long a line is, and how it is put.
    pub ways: BTreeMap<SquareWay, String>,
    /// Who says it. In many languages the words depend on that.
    pub speaker: WomanOrMan,
    /// Somebody takes a color back. {seen} is what is right in the end, and {color} the one that they name first.
    pub takes_back: String,
}

/// Whether a line is good language.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SquareCorrect {
    /// What the model is asked about a line, and what its two answers stand for.
    pub asks: String,
    pub right: String,
    pub wrong: String,
}

/// How sure it has to be that a line fits the one who is meant.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SquareEnough {
    /// It fits them at least so well, from 0 to 1.
    pub fits: f64,
    /// And so many times better than anybody else.
    pub times_better: f64,
    /// It is at least so likely that there is no mistake in it, from 0 to 1.
    pub right: f64,
}

/// How a second model reads a line without knowing who is meant.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SquareReading {
    /// What it is told about all of the lines; {language} is the language with its variety.
    pub setting: String,
    /// Put before each question; {line} is the line.
    pub line: String,
    /// What the answer stands for that every question has besides the others.
    pub not_said: String,
    /// Whether it is about a woman or a man.
    pub gender: SeenKind,
    pub correct: SquareCorrect,
    pub enough: SquareEnough,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SquareBook {
    pub schema_version: u32,
    pub revision: String,
    pub who: SquareWho,
    /// Everything that can be said of somebody. What the app draws goes by the names of these.
    pub seen: BTreeMap<String, SeenKind>,
    pub writing: SquareWriting,
    pub reading: SquareReading,
}

impl SquareBook {
    pub fn value(&self, kind: &str, value: &str) -> Option<&SeenValue> {
        self.seen.get(kind)?.values.get(value)
    }

    /// `names` are the kinds and values that the app can draw.
    pub fn validate(&self, names: &BTreeMap<&str, Vec<&str>>) -> Result<()> {
        let fail = |at: &str, message: &str| Err(error(format!("{PATH}#{at}"), "square", message));
        if self.schema_version != 1 || self.revision.trim().is_empty() {
            return fail("revision", "Expected schema_version 1 and a revision.");
        }
        if self.who.woman.is_empty() || self.who.man.is_empty() {
            return fail("who", "Somebody has to be looked for.");
        }
        let written: BTreeMap<&str, Vec<&str>> = self
            .seen
            .iter()
            .map(|(kind, seen)| {
                (
                    kind.as_str(),
                    seen.values.keys().map(String::as_str).collect(),
                )
            })
            .collect();
        if written != *names {
            return fail(
                "seen",
                "What can be said of somebody is what the app draws, no more and no less.",
            );
        }
        let writing = &self.writing;
        if !writing.ways.keys().eq(SquareWay::ALL.iter()) {
            return fail(
                "writing.ways",
                "There are words for each way of putting it.",
            );
        }
        for (at, text, places) in [
            (
                "writing.instructions",
                &writing.instructions,
                &["{language}"][..],
            ),
            ("writing.writing", &writing.writing, &["{language}"]),
            (
                "writing.takes_back",
                &writing.takes_back,
                &["{seen}", "{color}"],
            ),
            ("reading.setting", &self.reading.setting, &["{language}"]),
            ("reading.line", &self.reading.line, &["{line}"]),
        ] {
            if let Some(place) = places.iter().find(|place| !text.contains(**place)) {
                return fail(at, &format!("There is no place for {place} in it."));
            }
        }
        let gender = &self.reading.gender;
        if !gender.values.keys().eq(["man", "woman"].iter()) {
            return fail("reading.gender", "It is about a woman or about a man.");
        }
        let kinds = self.seen.values().chain([gender]);
        let empty = kinds
            .flat_map(|kind| {
                let values = kind.values.values();
                let values = values
                    .flat_map(|value| [&value.said, &value.means].into_iter().chain(&value.color));
                values.chain([&kind.asks])
            })
            .chain(self.who.woman.iter().chain(&self.who.man))
            .chain(writing.ways.values())
            .chain([
                &writing.speaker.woman,
                &writing.speaker.man,
                &self.reading.not_said,
                &self.reading.correct.asks,
                &self.reading.correct.right,
                &self.reading.correct.wrong,
            ])
            .any(|text| text.trim().is_empty());
        if empty {
            return fail("seen", "Say something everywhere.");
        }
        let SquareEnough {
            fits,
            times_better,
            right,
        } = self.reading.enough;
        let share = |of: f64| of > 0.0 && of < 1.0;
        if !(share(fits) && times_better > 1.0 && share(right)) {
            return fail(
                "reading.enough",
                "A line fits more than not at all, better than anybody else, and is right more or less surely.",
            );
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::configuration::Registry;

    #[test]
    fn every_difficulty_has_a_step_and_none_is_easier_than_the_one_before() {
        let config = Registry::bundled().unwrap();
        let policy = &config.behavioral_shaping().square;
        policy.validate("test").unwrap();
        assert_eq!(policy.step(0), 0);
        assert_eq!(policy.step(100), policy.steps.len() - 1);
        for challenge in 1..=100 {
            assert!(policy.step(challenge) >= policy.step(challenge - 1));
        }
        type Change = fn(&mut SquarePolicy);
        let wrong: [Change; 9] = [
            |policy| policy.calls = 0,
            |policy| policy.steps.clear(),
            |policy| policy.steps[0].from = 1,
            |policy| policy.steps[1].people = MOST + 1,
            |policy| policy.steps.last_mut().unwrap().things = 1,
            |policy| policy.waves_after = 1,
            |policy| policy.coins.later = 0,
            |policy| policy.steps[0].at_once = 0,
            |policy| policy.steps[2].at_once = 1,
        ];
        for change in wrong {
            let mut policy = policy.clone();
            change(&mut policy);
            assert!(policy.validate("test").is_err());
        }
    }

    #[test]
    fn a_book_the_app_could_not_use_is_refused() {
        type Change = fn(&mut SquareBook);
        let config = Registry::bundled().unwrap();
        let names = crate::world::square::names();
        config.square().validate(&names).unwrap();
        let wrong: [(&str, Change); 8] = [
            ("who", |book| book.who.man.clear()),
            ("seen", |book| drop(book.seen.remove("glasses"))),
            ("seen", |book| {
                book.seen.get_mut("shirt").unwrap().asks.clear();
            }),
            ("writing.ways", |book| {
                drop(book.writing.ways.remove(&SquareWay::Quick));
            }),
            ("writing.takes_back", |book| {
                book.writing.takes_back = "{seen}".into();
            }),
            ("reading.line", |book| book.reading.line = "Who?".into()),
            ("reading.enough", |book| {
                book.reading.enough.times_better = 1.0
            }),
            ("reading.enough", |book| book.reading.enough.right = 1.0),
        ];
        for (at, change) in wrong {
            let mut book = config.square().clone();
            change(&mut book);
            let failure = book.validate(&names).unwrap_err().to_string();
            assert!(failure.contains(&format!("#{at}")), "{failure}");
        }
    }
}
