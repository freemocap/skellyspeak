//! What comes back, and what is made of it. An entry that cannot be used is left out, and so is a form
//! that could not stand where the word stands.
use super::super::text::{decoded, open, shown, unusable};
use super::{
    Asked, LineIdea, LineMarks, Part, WordForm, WordForms, WordKind, WordToBuild, WordsToBuild,
};
use crate::ai::transport::provider::Completion;
use crate::drill::comparison::matching_view;
use crate::model::Result;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

/// Longer than anybody would read on a small piece of paper.
const PIECE: usize = 60;
const LINE: usize = 300;
/// More forms than any person can be told apart by.
const FORMS: usize = 16;
/// With fewer words there is nothing to choose from.
const VERBS: usize = 2;
const WORDS: usize = 10;

/// An entry as the writer puts it down: a text, the same in Latin letters where it was asked for, and what
/// it means.
fn entry(written: &str, asked: &Asked, at_most: usize) -> Option<WordForm> {
    let parts: Vec<_> = written.split('|').collect();
    let (text, latin, meaning) = match parts.as_slice() {
        [text, meaning] => (text, None, meaning),
        [text, latin, meaning] => (text, Some(latin), meaning),
        _ => return None,
    };
    Some(WordForm {
        text: shown(text, at_most)?,
        romanized: latin
            .filter(|_| asked.romanized)
            .and_then(|latin| shown(latin, at_most)),
        meaning: shown(meaning, at_most)?,
    })
}

/// A word without the hyphen that says it is joined to the next one, and whether there was one.
fn parted(text: &str) -> (String, bool) {
    let word = text.trim_end_matches(['-', '\u{2010}', '\u{2011}']);
    (word.trim_end().to_owned(), word.len() < text.len())
}

/// Marks with … for the words. Whatever is a word itself is not one of them.
fn around(written: &str) -> Option<String> {
    let marks = written.replace("...", "…");
    let marks: String = marks.chars().filter(|one| !one.is_alphanumeric()).collect();
    let marks = marks.trim();
    let short = marks.chars().count() <= 6 && marks.matches('…').count() == 1;
    short.then(|| marks.to_owned())
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct WrittenWords {
    answers: Vec<String>,
    doing: Vec<String>,
    thing: Vec<String>,
    quality: Vec<String>,
    small: Vec<String>,
    phrase: Vec<String>,
    says: String,
    asks: String,
    pause: String,
}

/// The words, before anybody knows their forms.
pub(crate) fn chosen(completion: &Completion, asked: &Asked) -> Result<WordsToBuild> {
    let written: WrittenWords = decoded(completion)?;
    let marks = LineMarks {
        says: around(&written.says).ok_or_else(|| unusable("says", "marks around …"))?,
        asks: around(&written.asks).ok_or_else(|| unusable("asks", "marks around …"))?,
        pause: written.pause.trim().to_owned(),
    };
    if marks.pause.chars().count() > 2 || marks.pause.contains(char::is_alphanumeric) {
        return Err(unusable("pause", "a mark"));
    }
    let mut seen = BTreeSet::new();
    let mut words = Vec::new();
    for (kind, entries) in [
        (WordKind::Doing, written.doing),
        (WordKind::Thing, written.thing),
        (WordKind::Quality, written.quality),
        (WordKind::Small, written.small),
        (WordKind::Phrase, written.phrase),
    ] {
        for one in entries {
            let Some(one) = entry(&one, asked, PIECE) else {
                continue;
            };
            let (text, joined) = parted(&one.text);
            // “No” by itself and “not” within a line can be the same word, and are two things to say.
            let phrase = kind == WordKind::Phrase;
            if !text.contains(char::is_alphanumeric) || !seen.insert((phrase, text.to_lowercase()))
            {
                continue;
            }
            words.push(WordToBuild {
                kind,
                text,
                romanized: one.romanized,
                meaning: one.meaning,
                joined,
                forms: phrase.then(WordForms::default),
            });
        }
    }
    let verbs = words.iter().filter(|word| word.kind == WordKind::Doing);
    if verbs.count() < VERBS || words.len() < WORDS {
        return Err(unusable(
            "doing",
            "at least two verbs, and ten words in all",
        ));
    }
    // What only the learner knows is left open, and is theirs to write.
    let ideas = written
        .answers
        .iter()
        .filter_map(|one| entry(one, asked, LINE))
        .map(|one| LineIdea {
            text: open(&one.text),
            meaning: open(&one.meaning),
        });
    Ok(WordsToBuild {
        spaced: asked.spaced,
        marks,
        ideas: ideas.collect(),
        words,
    })
}

/// The forms of a word, by where it stands among the others.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Turned {
    pub nth: usize,
    pub forms: WordForms,
}

#[derive(Default, Deserialize)]
#[serde(deny_unknown_fields, default)]
struct WrittenForms {
    base: String,
    /// Of a verb.
    now: Vec<String>,
    before: Vec<String>,
    later: Vec<String>,
    /// Of anything else.
    forms: Vec<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct WrittenTurned {
    words: Vec<WrittenForms>,
}

fn has_latin(text: &str) -> bool {
    text.contains(|one: char| one.is_ascii_alphabetic())
}

/// Which of the forms can stand where the word stands, each once.
fn forms(word: &WordToBuild, written: &[String], asked: &Asked) -> Vec<WordForm> {
    let mut seen = BTreeSet::new();
    written
        .iter()
        .filter_map(|one| entry(one, asked, PIECE))
        .map(|one| WordForm {
            text: parted(&one.text).0,
            ..one
        })
        // An article beside the word is a word of its own, and lies there as one.
        .filter(|one| {
            word.kind == WordKind::Doing
                || word.text.contains(char::is_whitespace)
                || !one.text.contains(char::is_whitespace)
        })
        // The writer slips into the other letters now and then, in the middle of a word.
        .filter(|one| !asked.romanized || has_latin(&word.text) || !has_latin(&one.text))
        .filter(|one| one.text.contains(char::is_alphanumeric))
        .filter(|one| seen.insert((one.text.to_lowercase(), one.meaning.to_lowercase())))
        .take(FORMS)
        .collect()
}

/// The forms of every word of a part. One that nothing was written about never changes.
pub(crate) fn turned(
    completion: &Completion,
    asked: &Asked,
    words: &WordsToBuild,
    part: Part,
) -> Result<Vec<Turned>> {
    let written: WrittenTurned = decoded(completion)?;
    let turn = |(nth, word): (usize, &WordToBuild)| {
        let view = matching_view(&word.text);
        let every = || written.words.iter();
        let base = |one: &WrittenForms| parted(one.base.trim()).0;
        let has = |one: &WrittenForms| {
            let forms = one.now.iter().chain(&one.forms);
            let mut forms = forms.filter_map(|form| entry(form, asked, PIECE));
            forms.any(|form| matching_view(&parted(&form.text).0) == view)
        };
        // It is named as it was given, or with other marks, or the way a dictionary lists it.
        let found = every()
            .find(|one| base(one) == word.text)
            .or_else(|| every().find(|one| matching_view(&base(one)) == view))
            .or_else(|| every().find(|one| has(one)))
            .map(|one| {
                let now = if part == Part::Others {
                    &one.forms
                } else {
                    &one.now
                };
                WordForms {
                    now: forms(word, now, asked),
                    before: forms(word, &one.before, asked),
                    later: forms(word, &one.later, asked),
                }
            });
        let mut forms = found.unwrap_or_default();
        // Whoever turned a word has to be able to turn it back.
        if !forms.now.iter().any(|one| one.text == word.text) {
            forms.now.insert(
                0,
                WordForm {
                    text: word.text.clone(),
                    romanized: word.romanized.clone(),
                    meaning: word.meaning.clone(),
                },
            );
        }
        let other = |one: &WordForm| one.text != word.text;
        let changes = [&forms.now, &forms.before, &forms.later]
            .into_iter()
            .flatten()
            .any(other);
        Turned {
            nth,
            forms: if changes { forms } else { WordForms::default() },
        }
    };
    Ok(part.of(&words.words).into_iter().map(turn).collect())
}

impl WordsToBuild {
    /// These words with the forms that are there already, if they are the same words.
    pub(crate) fn keeping(self, there: Option<Self>) -> Self {
        let bare = |words: &Self| {
            let mut words = words.clone();
            for word in &mut words.words {
                word.forms = None;
            }
            words
        };
        match there {
            Some(there) if bare(&there) == bare(&self) => there,
            _ => self,
        }
    }

    pub(crate) fn turn(&mut self, turned: Vec<Turned>) {
        for Turned { nth, forms } in turned {
            if let Some(word) = self.words.get_mut(nth) {
                word.forms = Some(forms);
            }
        }
    }
}
