//! What the two models are asked about the lines of a round. The first one writes them and knows who is meant. The second one is
//! only told what was said, and answers one question for each kind of thing that can be seen of somebody. Everything is put
//! together when lines are wanted and kept as it was sent. The words are in `world/square.yaml`.
use super::crowd::Tell;
use crate::ai::decisions::{Answers, Question, Questions};
use crate::ai::transport::provider::{self, Completion};
use crate::configuration::LanguageContext;
use crate::configuration::hearing::fill;
use crate::configuration::square::{SeenKind, SquareBook, SquareStep};
use crate::model::{AppError, ErrorCode, Result};
use crate::world::dice::Dice;
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::sync::LazyLock;
use unicode_normalization::UnicodeNormalization;

/// Longer than anybody says in one breath, in letters.
const LONGEST: usize = 260;
/// What stands for a kind of thing that nothing was said about.
const NOT_SAID: &str = "not_said";
/// The question whether it is a woman or a man, beside those of the kinds.
pub(super) const GENDER: &str = "gender";
/// And the one whether there is a mistake in it, with its two answers.
pub(super) const CORRECT: &str = "correct";
pub(super) const RIGHT: &str = "right";
const WRONG: &str = "wrong";

/// A line that is to be written.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Entry {
    /// Who says it.
    pub by: String,
    /// Whom they are looking for.
    pub who: String,
    /// What they say about them, in this order.
    pub seen: Vec<String>,
    /// How they put it.
    pub how: String,
}

/// One question about every line, with what each answer stands for.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Asks {
    pub instructions: String,
    pub criteria: BTreeMap<String, String>,
}

/// Everything that is asked about some lines of a round.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Asked {
    pub instructions: String,
    pub entries: Vec<Entry>,
    /// What the second model is told about all of them.
    pub setting: String,
    /// What it is asked about each, by the kind of thing.
    pub questions: BTreeMap<String, Asks>,
}

/// What was read in a line: how likely each answer is, for each kind of thing. A kind is not there that the model would not say
/// anything about.
pub(crate) type Read = BTreeMap<String, BTreeMap<String, f64>>;

fn unusable(path: &str, expected: &str) -> AppError {
    AppError::new(
        ErrorCode::Validation,
        "What was written for the square could not be used.",
    )
    .with_diagnostics(json!({
        "validation": {"stage": "square_lines", "path": path, "expected": expected}
    }))
}

/// A line as the second model reads it: without the marks that only help with reading aloud, such as the short vowels of Arabic,
/// over which it stumbles. What makes up one letter with its mark stays. The line that is heard and shown keeps all of them.
fn bare(line: &str) -> String {
    static HELPS_READING: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"[\p{Inherited}&&\p{Mn}]").expect("a valid pattern"));
    let line: String = line.nfc().collect();
    HELPS_READING.replace_all(&line, "").into_owned()
}

/// Whom somebody is looking for. Nobody comes up twice in a round, as long as there are others.
pub(super) fn whom(
    book: &SquareBook,
    women: impl Iterator<Item = bool>,
    dice: &mut Dice,
) -> Vec<String> {
    let mut hats = [Vec::new(), Vec::new()];
    women
        .map(|woman| {
            let (hat, all) = if woman {
                (&mut hats[0], &book.who.woman)
            } else {
                (&mut hats[1], &book.who.man)
            };
            if hat.is_empty() {
                *hat = dice.shuffled(all.clone());
            }
            hat.pop().unwrap_or_default()
        })
        .collect()
}

impl Entry {
    pub(super) fn new(
        book: &SquareBook,
        steps: &[SquareStep],
        tell: &Tell,
        who: String,
        by_a_woman: bool,
    ) -> Option<Self> {
        let writing = &book.writing;
        let mut seen = Vec::with_capacity(tell.facts.len());
        for (nth, fact) in tell.facts.iter().enumerate() {
            let said = &book.value(fact.kind.name(), fact.value)?.said;
            seen.push(match tell.takes_back {
                Some((at, wrong)) if at == nth => {
                    let color = book.value(fact.kind.name(), wrong)?.color.as_ref()?;
                    fill(&writing.takes_back, &[("seen", said), ("color", color)])
                }
                _ => said.clone(),
            });
        }
        let by = if by_a_woman {
            &writing.speaker.woman
        } else {
            &writing.speaker.man
        };
        Some(Self {
            by: by.clone(),
            who,
            seen,
            how: writing.ways.get(&steps.get(tell.step)?.way)?.clone(),
        })
    }
}

fn asks(kind: &SeenKind, line: &str, not_said: &str) -> Asks {
    let values = kind.values.iter();
    let mut criteria: BTreeMap<String, String> = values
        .map(|(name, value)| (name.clone(), value.means.clone()))
        .collect();
    criteria.insert(NOT_SAID.into(), not_said.to_owned());
    Asks {
        instructions: format!("{line} {}", kind.asks),
        criteria,
    }
}

impl Asked {
    pub fn new(book: &SquareBook, language: &LanguageContext, entries: Vec<Entry>) -> Self {
        let speech = format!("{} ({})", language.target_name, language.variety_name);
        let speech = [("language", speech.as_str())];
        let rules: String = language
            .guidance("target_writing")
            .iter()
            .map(|rule| format!("\n- {rule}"))
            .collect();
        let mut instructions = fill(&book.writing.instructions, &speech);
        if !rules.is_empty() {
            let under = fill(&book.writing.writing, &speech);
            instructions = format!("{instructions}\n\n{under}{rules}");
        }
        let reading = &book.reading;
        let kinds = book.seen.iter().map(|(name, kind)| (name.as_str(), kind));
        let mut questions: BTreeMap<String, Asks> = kinds
            .chain([(GENDER, &reading.gender)])
            .map(|(name, kind)| {
                (
                    name.to_owned(),
                    asks(kind, &reading.line, &reading.not_said),
                )
            })
            .collect();
        let correct = &reading.correct;
        let criteria = [(RIGHT, &correct.right), (WRONG, &correct.wrong)];
        questions.insert(
            CORRECT.into(),
            Asks {
                instructions: format!("{} {}", reading.line, correct.asks),
                criteria: criteria
                    .map(|(name, means)| (name.to_owned(), means.clone()))
                    .into(),
            },
        );
        Self {
            instructions,
            entries,
            setting: fill(&reading.setting, &speech),
            questions,
        }
    }

    /// What the writer is given besides the instructions.
    pub fn given(&self) -> String {
        let entries: Vec<Value> = self
            .entries
            .iter()
            .enumerate()
            .map(|(nth, entry)| {
                json!({"nth": nth, "by": entry.by, "who": entry.who, "seen": entry.seen, "how": entry.how})
            })
            .collect();
        json!({"entries": entries}).to_string()
    }

    pub fn schema() -> Value {
        json!({
            "type": "object", "additionalProperties": false, "required": ["lines"],
            "properties": {
                "lines": {
                    "type": "array",
                    "items": {
                        "type": "object", "additionalProperties": false, "required": ["nth", "said"],
                        "properties": {"nth": {"type": "integer"}, "said": {"type": "string"}}
                    }
                }
            }
        })
    }

    /// The lines that were written, each in its place. One that nobody could say is left out.
    pub fn written(&self, completion: &Completion) -> Result<Vec<Option<String>>> {
        #[derive(Deserialize)]
        #[serde(deny_unknown_fields)]
        struct Line {
            nth: usize,
            said: String,
        }
        #[derive(Deserialize)]
        #[serde(deny_unknown_fields)]
        struct Written {
            lines: Vec<Line>,
        }
        if completion.finish_reason == "error" {
            return Err(unusable("$", "a complete answer"));
        }
        let written: Written = serde_json::from_str(&completion.text).map_err(|cause| {
            let failure = unusable("$", "an answer in the asked form");
            crate::diagnostics::response::json_context(&cause, "square_lines", failure)
        })?;
        let mut lines = vec![None; self.entries.len()];
        for Line { nth, said } in written.lines {
            let (said, _) = provider::strip_prose_emojis(&said);
            let said = said.split_whitespace().collect::<Vec<_>>().join(" ");
            let long = said.chars().count();
            if let Some(place) = lines.get_mut(nth)
                && (1..=LONGEST).contains(&long)
                && !said.contains('\0')
            {
                *place = Some(said);
            }
        }
        if lines.iter().all(Option::is_none) {
            return Err(unusable("lines", "at least one line"));
        }
        Ok(lines)
    }

    pub fn state(&self) -> Value {
        json!({"setting": self.setting})
    }

    /// Every question about every line.
    pub fn questions(&self, lines: &[Option<String>]) -> Questions {
        let mut all = Questions::new();
        for (nth, line) in lines.iter().enumerate() {
            let Some(line) = line.as_deref().map(bare) else {
                continue;
            };
            for (kind, asks) in &self.questions {
                let question = Question {
                    instructions: fill(&asks.instructions, &[("line", &line)]),
                    criteria: asks.criteria.clone(),
                };
                all.insert(format!("{nth}:{kind}"), question);
            }
        }
        all
    }

    /// What was read in each of the lines.
    pub fn read(&self, lines: &[Option<String>], answers: &Answers) -> Vec<Read> {
        let read = |nth: usize| {
            let answer = |kind: &String| {
                let answer = answers.get(&format!("{nth}:{kind}"))?.as_ref()?;
                Some((kind.clone(), answer.probabilities.clone()))
            };
            self.questions.keys().filter_map(answer).collect()
        };
        (0..lines.len()).map(read).collect()
    }
}

/// How likely it is that there is no mistake in a line.
pub(super) fn is_right(read: &Read) -> f64 {
    let answers = read.get(CORRECT);
    let right = answers.and_then(|answers| answers.get(RIGHT));
    right.copied().unwrap_or_default()
}

/// How likely it is that nothing was said about a kind of thing.
pub(super) fn left_out(read: &Read, kind: &str) -> f64 {
    let not_said = read.get(kind).and_then(|said| said.get(NOT_SAID));
    not_said.copied().unwrap_or(1.0)
}

/// How likely it is that this, or nothing, was said about a kind of thing.
pub(super) fn likely(read: &BTreeMap<String, f64>, so: impl Fn(&str) -> bool) -> f64 {
    let sum: f64 = read
        .iter()
        .filter(|(value, _)| value.as_str() == NOT_SAID || so(value))
        .map(|(_, likely)| likely)
        .sum();
    sum.min(1.0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::decisions;
    use crate::configuration::Registry;
    use crate::world::square::seen::{Fact, Kind};

    fn asked() -> Asked {
        let config = Registry::bundled().unwrap();
        let language = config
            .resolve("arabic", None, "english")
            .expect("a language");
        let steps = &config.behavioral_shaping().square.steps;
        let tell = Tell {
            person: 3,
            facts: vec![
                Fact::new(Kind::Shirt, "red"),
                Fact::new(Kind::Glasses, "no"),
                Fact::new(Kind::HairColor, "blond"),
            ],
            takes_back: Some((2, "brown")),
            step: steps.len() - 1,
        };
        let entry = |who: &str| Entry::new(config.square(), steps, &tell, who.into(), true);
        let entries = vec![entry("my sister").unwrap(), entry("my aunt").unwrap()];
        Asked::new(config.square(), &language, entries)
    }

    fn completion(text: String) -> Completion {
        Completion {
            diagnostics: None,
            text,
            finish_reason: "stop".into(),
            actual_model: "test".into(),
            provider_id: "test".into(),
            input_tokens: None,
            output_tokens: None,
        }
    }

    #[test]
    fn the_writer_is_told_everything_and_the_reader_only_what_was_said() {
        let asked = asked();
        assert!(asked.instructions.contains("Arabic ("));
        assert!(!asked.instructions.contains('{'));
        // How Arabic is written comes from its own configuration.
        assert!(asked.instructions.contains("tashkil"));
        let entry = &asked.entries[0];
        assert_eq!(entry.seen[..2], ["a red shirt", "no glasses"]);
        assert!(entry.seen[2].starts_with("blond hair") && entry.seen[2].contains("brown"));
        assert!(asked.given().contains("my sister"));

        let lines = [Some("أختي".to_owned()), None];
        let questions = asked.questions(&lines);
        assert_eq!(questions.len(), Kind::ALL.len() + 2);
        for (id, question) in &questions {
            assert!(id.starts_with("0:"));
            assert!(question.instructions.contains("أختي"), "{id}");
            assert!(!question.instructions.contains("sister"), "{id}");
            let not_said = question.criteria.contains_key(NOT_SAID);
            assert_eq!(not_said, id != "0:correct", "{id}");
        }
        assert!(decisions::request(decisions::EARLIEST, &asked.state(), &questions).is_ok());
    }

    #[test]
    fn four_lines_of_the_longest_kind_fit_into_one_request() {
        let mut asked = asked();
        asked.entries = vec![asked.entries[0].clone(); 4];
        let lines = vec![Some("ก".repeat(LONGEST)); 4];
        let questions = asked.questions(&lines);
        assert!(decisions::request(decisions::EARLIEST, &asked.state(), &questions).is_ok());
    }

    #[test]
    fn whoever_reads_is_not_led_astray_by_the_marks_that_help_with_reading() {
        assert_eq!(bare("أَبْحَثُ عَنْ أُخْتِي"), "أبحث عن أختي");
        // Other marks belong to their letters, however they are put together.
        for line in [
            "मेरी बहन के लंबे बाल हैं",
            "น้องสาวผมยาว",
            "Chị tôi đội mũ rơm",
            "がっこう",
            "ёлка й",
        ] {
            assert_eq!(bare(line), line);
            assert_eq!(bare(&line.nfd().collect::<String>()), line);
        }
    }

    #[test]
    fn a_line_stands_in_its_place_or_is_left_out() {
        let asked = asked();
        let written =
            |lines: Value| asked.written(&completion(json!({"lines": lines}).to_string()));
        let both = written(json!([
            {"nth": 1, "said": " Busco  a mi tía. "}, {"nth": 0, "said": "Mi hermana 😀 lleva gafas."}
        ]));
        assert_eq!(
            both.unwrap(),
            [
                Some("Mi hermana lleva gafas.".to_owned()),
                Some("Busco a mi tía.".to_owned())
            ]
        );
        let one = written(json!([
            {"nth": 0, "said": "x".repeat(LONGEST + 1)}, {"nth": 1, "said": "Sí."}, {"nth": 7, "said": "No."}
        ]));
        assert_eq!(one.unwrap(), [None, Some("Sí.".to_owned())]);
        assert!(written(json!([])).is_err());
        assert!(asked.written(&completion("{".into())).is_err());
    }

    #[test]
    fn nobody_is_looked_for_twice_as_long_as_there_are_others() {
        let config = Registry::bundled().unwrap();
        let book = config.square();
        let mut dice = Dice::of("whom");
        let many = book.who.woman.len();
        let mut all = whom(book, std::iter::repeat_n(true, many), &mut dice);
        all.sort();
        all.dedup();
        assert_eq!(all.len(), many);
        assert_eq!(whom(book, [false; 9].into_iter(), &mut dice).len(), 9);
    }
}
