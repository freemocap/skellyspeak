//! What is said to somebody who knows nothing of the language yet: the words there are for it
//! (`content/world/first-words.yaml`), and how much of it goes into one message.
use super::{Result, error, stories::Beat};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

pub const PATH: &str = "world/first-words.yaml";
/// The most words of one message. Whatever stands in square brackets counts as one.
const MOST_WORDS: usize = 11;
const MOST_SENTENCES: usize = 3;
/// The most words a talk has of its own, such as what somebody works with.
const OWN_WORDS: usize = 3;
/// What the AI fills in stands for one word that is always known.
const FILLED: &str = "\u{1}";
/// How a line says what whoever speaks is called, which the AI fills in, or the app for a guest. And how what the line is
/// for tells them to say it.
const OWN_NAME: [&str; 2] = ["[your name]", "[name]"];
const SAY_NAME: [&str; 2] = ["your name", "[name]"];
/// The phrase that answers somebody who asks for the learner's name.
const ASKED_NAME: &str = "my-name";

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct FirstWords {
    pub schema_version: u32,
    /// Plain English words in small letters, several to a line.
    pub words: Vec<String>,
}

/// How a message ends that somebody hears who knows nothing yet.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Ending {
    /// With one question, so that it is clear what to do next.
    Asks,
    /// Without one: the talk is over.
    Closes,
}

/// The words of a line in small letters. Whatever stands in square brackets is one word.
pub(super) fn words(line: &str) -> Vec<String> {
    let mut plain = String::new();
    let mut open = false;
    for letter in line.chars() {
        match letter {
            '[' => {
                open = true;
                plain.push_str(FILLED);
            }
            ']' => open = false,
            _ if open => {}
            _ => plain.push(letter),
        }
    }
    let inside = |letter: char| {
        letter.is_alphanumeric() || matches!(letter, '\'' | '’' | '-') || FILLED.contains(letter)
    };
    plain
        .split(|letter: char| !inside(letter))
        .map(|word| word.trim_matches('-').to_lowercase())
        .filter(|word| !word.is_empty())
        .collect()
}

/// How many sentences a line has: a mark that ends one, with nothing but a space or the end after it.
fn sentences(line: &str) -> usize {
    let ends = |letter: char| matches!(letter, '.' | '!' | '?' | '…');
    let letters: Vec<char> = line.trim().chars().collect();
    let marks = letters.iter().enumerate().filter(|(at, letter)| {
        ends(**letter) && letters.get(at + 1).is_none_or(|next| next.is_whitespace())
    });
    marks.count()
}

/// The question that a line ends with, without what is said before it.
pub fn question(line: &str) -> &str {
    let line = line.trim();
    let before = |(at, letter): &(usize, char)| {
        matches!(letter, '.' | '!') && line[at + 1..].starts_with(char::is_whitespace)
    };
    let said = line.char_indices().rfind(before);
    said.map_or(line, |(at, _)| line[at + 1..].trim_start())
}

/// Whether two lines ask the same, with or without a "too".
pub fn same_question(one: &str, other: &str) -> bool {
    let asked = |line| {
        let mut words = words(question(line));
        words.retain(|word| word != "too");
        words
    };
    asked(one) == asked(other)
}

impl FirstWords {
    fn known(&self) -> BTreeSet<&str> {
        self.words
            .iter()
            .flat_map(|line| line.split_whitespace())
            .collect()
    }

    pub fn validate(&self) -> Result<()> {
        if self.schema_version != 1 {
            return Err(error(PATH, "schema_version", "Expected schema_version 1."));
        }
        let mut seen = BTreeSet::new();
        for word in self.words.iter().flat_map(|line| line.split_whitespace()) {
            if words(word) != [word] {
                return Err(error(
                    PATH,
                    "invalid_word",
                    format!("'{word}' is no single word in small letters."),
                ));
            }
            if !seen.insert(word) {
                return Err(error(
                    PATH,
                    "duplicate_word",
                    format!("'{word}' is here twice."),
                ));
            }
        }
        if seen.is_empty() {
            return Err(error(PATH, "no_words", "Name the words there are."));
        }
        Ok(())
    }

    /// One message: short, whole, and made of nothing but first words and the talk's `own`.
    pub fn line(&self, path: &str, line: &str, own: &[String], ending: Ending) -> Result<()> {
        let paired = line.matches('[').count() == line.matches(']').count();
        let said = words(line);
        if said.is_empty() || said.len() > MOST_WORDS || !paired || line.contains(['{', '}']) {
            return Err(error(
                path,
                "invalid_short",
                format!(
                    "Say it in {MOST_WORDS} words at most, with [ ] around what the AI has to fill in. This has {}: {line}",
                    said.len()
                ),
            ));
        }
        if !(1..=MOST_SENTENCES).contains(&sentences(line)) {
            return Err(error(
                path,
                "invalid_short",
                format!("Say it in {MOST_SENTENCES} whole sentences at most: {line}"),
            ));
        }
        let asked = line.matches('?').count();
        let fits = match ending {
            Ending::Asks => asked == 1 && line.trim_end().ends_with('?'),
            Ending::Closes => asked == 0,
        };
        if !fits {
            return Err(error(
                path,
                "invalid_question",
                match ending {
                    Ending::Asks => format!("Ask one question, and at the end: {line}"),
                    Ending::Closes => {
                        format!("Nobody answers this any more, so it asks nothing: {line}")
                    }
                },
            ));
        }
        let known = self.known();
        let strange = said
            .iter()
            .find(|word| *word != FILLED && !known.contains(word.as_str()) && !own.contains(word));
        if let Some(strange) = strange {
            return Err(error(
                path,
                "not_a_first_word",
                format!(
                    "'{strange}' is not in first-words.yaml. Say it in simpler words, or list it in the talk's `words`: {line}"
                ),
            ));
        }
        Ok(())
    }

    /// A whole talk, message by message. Its last one may ask nothing and `end` the story.
    pub fn talk(&self, path: &str, beats: &[Beat], own: &[String], ends: bool) -> Result<()> {
        self.part(path, beats, own, ends)?;
        self.own(path, own, beats.iter().map(|beat| beat.short.as_str()))
    }

    /// Some of the messages of a talk, whose `own` words may belong to the others.
    pub fn part(&self, path: &str, beats: &[Beat], own: &[String], ends: bool) -> Result<()> {
        for (nth, beat) in beats.iter().enumerate() {
            let path = format!("{path}.beats.{}", nth + 1);
            let last = ends && nth + 1 == beats.len();
            let ending = if last { Ending::Closes } else { Ending::Asks };
            self.line(&path, &beat.short, own, ending)?;
            if !last && beat.answers.is_empty() {
                return Err(error(
                    path,
                    "nothing_to_answer",
                    "Whoever is asked something is shown at least one phrase that answers it.",
                ));
            }
        }
        // A name belongs to a hello, and to whoever has asked for the learner's. Anywhere else it is no answer to anything.
        let has = |text: &str, any: [&str; 2]| any.iter().any(|name| text.contains(name));
        let names = |beat: &Beat| has(&beat.short, OWN_NAME) || has(&beat.say, SAY_NAME);
        let asks = |beat: &Beat| beat.answers.iter().any(|id| id == ASKED_NAME);
        for (nth, two) in beats.windows(2).enumerate() {
            if names(&two[1]) && !two.iter().any(asks) {
                return Err(error(
                    format!("{path}.beats.{}", nth + 2),
                    "name_out_of_nowhere",
                    format!(
                        "People say their name with their hello, or when they ask the learner for theirs: {}",
                        two[1].short
                    ),
                ));
            }
        }
        Ok(())
    }

    /// The words a talk has of its own: not many, and each is said in one of its `lines`.
    pub fn own<'a>(
        &self,
        path: &str,
        own: &[String],
        lines: impl IntoIterator<Item = &'a str>,
    ) -> Result<()> {
        if own.len() > OWN_WORDS {
            return Err(error(
                path,
                "too_many_words",
                format!("A talk has {OWN_WORDS} words of its own at most."),
            ));
        }
        let said: BTreeSet<String> = lines.into_iter().flat_map(words).collect();
        if let Some(idle) = own.iter().find(|word| !said.contains(*word)) {
            return Err(error(
                path,
                "unused_word",
                format!("'{idle}' is listed in `words`, and nobody says it."),
            ));
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn few() -> FirstWords {
        FirstWords {
            schema_version: 1,
            words: vec![
                "hello i am you do want this is a the my".into(),
                "tea coffee good-morning thank".into(),
            ],
        }
    }

    fn code(result: Result<()>) -> String {
        result.err().map(|error| error.code).unwrap_or_default()
    }

    fn beat(short: &str, answers: &[&str]) -> Beat {
        Beat {
            say: "Something.".into(),
            short: short.into(),
            answers: answers.iter().map(|id| (*id).to_owned()).collect(),
            wares: false,
        }
    }

    #[test]
    fn a_first_message_is_short_and_asks_one_thing_in_first_words() {
        let few = few();
        let line = |line: &str| code(few.line("here", line, &["wheel".into()], Ending::Asks));
        assert_eq!(line("Hello! I am [your name]. Do you want tea?"), "");
        assert_eq!(line("Good-morning! Is this the wheel?"), "");
        assert_eq!(line("Do you want tea? Hello!"), "invalid_question");
        assert_eq!(
            line("Do you want tea? Do you want coffee?"),
            "invalid_question"
        );
        assert_eq!(line("Hello! I am [your name]."), "invalid_question");
        assert_eq!(line("Do you want a carpet?"), "not_a_first_word");
        assert_eq!(
            question("Hello! This is the tea. Do you want this, a coffee or tea?"),
            "Do you want this, a coffee or tea?"
        );
        assert_eq!(question("Do you want tea?"), "Do you want tea?");
        assert!(same_question(
            "Hello! Do you want tea?",
            "I drink it. Do you want tea, too?"
        ));
        assert!(!same_question("Do you want tea?", "Do you want coffee?"));
        assert_eq!(line("Do you want this [unfinished?"), "invalid_short");
        assert_eq!(
            line("Hello! Hello! Hello! Do you want tea?"),
            "invalid_short"
        );
        assert_eq!(
            line("Do you want tea do you want tea do you want tea?"),
            "invalid_short"
        );
    }

    #[test]
    fn only_the_last_message_of_a_talk_asks_nothing() {
        let few = few();
        let first = beat("Hello! Do you want tea?", &["yes"]);
        let last = beat("This is the tea.", &[]);
        let talk = |beats: &[Beat], own: &[&str], ends| {
            let own: Vec<String> = own.iter().map(|word| (*word).to_owned()).collect();
            code(few.talk("here", beats, &own, ends))
        };
        assert_eq!(talk(&[first.clone(), last.clone()], &[], true), "");
        assert_eq!(talk(&[first.clone(), last], &[], false), "invalid_question");
        assert_eq!(
            talk(&[first.clone(), first.clone()], &[], true),
            "invalid_question"
        );
        // Whoever is asked is shown an answer, and words that nobody says are not listed.
        let mute = beat("Do you want tea?", &[]);
        assert_eq!(talk(&[mute], &[], false), "nothing_to_answer");
        assert_eq!(
            talk(std::slice::from_ref(&first), &["carpet"], false),
            "unused_word"
        );
        assert_eq!(
            talk(&[first], &["one", "two", "three", "four"], false),
            "too_many_words"
        );
    }

    /// “I am Manuel.” was the second thing that everybody who was stuck had to say, whatever they had been told.
    #[test]
    fn nobody_says_their_name_out_of_nowhere() {
        let few = few();
        let talk = |beats: &[Beat]| code(few.talk("here", beats, &[], false));
        let hello = beat("Hello! I am [your name]. Do you want tea?", &["yes"]);
        let named = beat("I am [your name]. Do you want tea?", &["yes"]);
        let asks = beat("I am [your name]. Do you want tea?", &["my-name"]);
        let plain = beat("This is the tea. Do you want this?", &["yes"]);
        // With a hello, once the learner has told theirs, or together with asking for it.
        assert_eq!(talk(&[hello.clone(), plain.clone()]), "");
        assert_eq!(talk(&[plain.clone(), asks.clone(), named.clone()]), "");
        let nowhere = "name_out_of_nowhere";
        assert_eq!(talk(&[hello.clone(), named]), nowhere);
        // What it is for says so as well, and a guest has a name that the app knows.
        let told = Beat {
            say: "Tell them your name. Ask whether they want this.".into(),
            ..plain
        };
        assert_eq!(talk(&[hello.clone(), told]), nowhere);
        let guest = beat("I am [name]. Do you want tea?", &["yes"]);
        assert_eq!(talk(&[hello, guest]), nowhere);
    }

    #[test]
    fn every_first_word_is_there_once() {
        assert!(few().validate().is_ok());
        for wrong in ["tea tea", "Tea", "good, bad"] {
            let mut words = few();
            words.words = vec![wrong.into()];
            assert!(words.validate().is_err(), "{wrong}");
        }
    }
}
