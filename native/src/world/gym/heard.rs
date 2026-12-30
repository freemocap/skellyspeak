//! What people in the villages have said to the learner, as far as it can be said again: whole sentences, and single words.
use super::{GymLength, judge};
use crate::configuration::gym::GymPolicy;
use crate::drill::comparison::matching_view;
use crate::drill::conversation_source::revision;
use crate::drill::previews::{DrillConversationRef, DrillSource, valid_text};
use crate::model::Result;
use crate::world::said;
use regex::Regex;
use rusqlite::{Connection, params};
use std::collections::{BTreeMap, BTreeSet};
use std::sync::LazyLock;
use unicode_normalization::UnicodeNormalization;
use unicode_segmentation::UnicodeSegmentation;

/// So many messages are looked through, beginning with the newest.
const LOOKS_BACK: u32 = 400;
/// A word by itself has so many letters at least. What is shorter mostly holds others together, and is hard to make out
/// alone.
const LETTERS: usize = 4;
/// A word that comes up in more than one of so many messages holds others together too, whatever it is.
const EVERYWHERE: usize = 12;

/// A line that somebody has said, or that came with the language.
#[derive(Clone)]
pub(super) struct Found {
    pub text: String,
    /// As lines are compared.
    pub view: String,
    pub variety: String,
    pub words: usize,
    pub said: Option<Said>,
    pub source: DrillSource,
}

/// Where in the talks it is from.
#[derive(Clone)]
pub(super) struct Said {
    pub npc: String,
    pub village: String,
    pub message: String,
    /// The voice it was said with is still there.
    pub voice: bool,
}

/// Numbers and pictures are read out in ways that nobody can check, so lines are of letters and marks only.
pub(in crate::world) fn letters_only(text: &str) -> bool {
    static ELSE: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"[^\p{L}\p{M}\p{P}\p{Z}\p{Cf}]").expect("a valid pattern"));
    !ELSE.is_match(text)
}

/// Whether nothing is missing of it before or after: no comma or colon at its end, and no quote that only begins in it.
fn whole(text: &str) -> bool {
    static GOES_ON: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"[[\p{Terminal_Punctuation}--\p{Sentence_Terminal}]\p{Pd}\p{Ps}]$")
            .expect("a valid pattern")
    });
    static QUOTE: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"^\p{Quotation_Mark}$").expect("a valid pattern"));
    if GOES_ON.is_match(text) {
        return false;
    }
    let signs: Vec<char> = text.chars().collect();
    let letter = |at: Option<usize>| {
        at.and_then(|at| signs.get(at))
            .is_some_and(|sign| sign.is_alphabetic())
    };
    let quotes = signs
        .iter()
        .enumerate()
        // One between two letters belongs to a word.
        .filter(|(at, _)| !(letter(at.checked_sub(1)) && letter(Some(at + 1))))
        .filter(|(_, sign)| QUOTE.is_match(sign.encode_utf8(&mut [0; 4])))
        .count();
    let count = |sign: char| signs.iter().filter(|other| **other == sign).count();
    quotes % 2 == 0 && count('(') == count(')')
}

/// How many words something has that is said in one go, at least and at most.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct Bounds {
    pub shortest: usize,
    pub longest: usize,
}

impl GymLength {
    /// The one that so many words belong to.
    pub(super) fn with(policy: &GymPolicy, words: usize) -> Self {
        [Self::Short, Self::Middle, Self::Long]
            .into_iter()
            .find(|length| Bounds::of(policy, *length).fit(words))
            .unwrap_or(Self::Any)
    }
}

impl Bounds {
    pub fn of(policy: &GymPolicy, length: GymLength) -> Self {
        let lengths = &policy.lengths;
        let [shortest, longest] = match length {
            GymLength::Short => lengths.short,
            GymLength::Middle => lengths.middle,
            GymLength::Long => lengths.long,
            GymLength::Any => [lengths.short[0], lengths.long[1]],
        };
        Self {
            shortest: shortest as usize,
            longest: longest as usize,
        }
    }

    pub fn fit(&self, words: usize) -> bool {
        (self.shortest..=self.longest).contains(&words)
    }

    /// How many words a line has, if it can be said here at all.
    pub fn words(&self, line: &str) -> Option<usize> {
        let fits = valid_text(line) && letters_only(line) && whole(line);
        let words = if fits { judge::parts(line).len() } else { 0 };
        self.fit(words).then_some(words)
    }
}

/// How somebody is called is written in too many ways to be heard right.
pub(in crate::world) struct Names {
    learner: Vec<String>,
}

impl Names {
    pub fn of(db: &Connection) -> Result<Self> {
        let name: String = db.query_row("SELECT name FROM learner WHERE singleton=1", [], |r| {
            r.get(0)
        })?;
        let learner = said::words(&name).into_iter();
        Ok(Self {
            learner: learner
                .filter(|part| part.graphemes(true).count() > 2)
                .collect(),
        })
    }

    pub fn are_in(&self, line: &str, speaker: [&str; 2]) -> bool {
        let line = said::words(line);
        let whole = |name: &str| {
            let name = said::words(name);
            !name.is_empty() && name.iter().all(|part| line.contains(part))
        };
        speaker.into_iter().any(whole) || self.learner.iter().any(|part| line.contains(part))
    }
}

/// A message of somebody in a village.
pub(in crate::world) struct Told {
    pub message: String,
    conversation: String,
    turn: String,
    pub text: String,
    pub npc: String,
    names: [String; 2],
    village: String,
    pub variety: String,
    voice: bool,
}

/// The messages of a language, the newest first.
pub(in crate::world) fn told(db: &Connection, learner: &str, language: &str) -> Result<Vec<Told>> {
    Ok(db
        .prepare(
            "SELECT m.id,m.conversation_id,m.turn_id,m.text,n.id,n.display_name,n.romanized_name,v.id,v.variety_id,
                    EXISTS(SELECT 1 FROM graph_audio_deliveries d
                           JOIN graph_audio_receipts r ON r.id=d.receipt_id AND r.alignment IS NOT NULL
                           JOIN graph_audio_cache k ON k.receipt_id=r.id
                           WHERE d.message_id=m.id)
             FROM messages m
             JOIN turns t ON t.id=m.turn_id
             JOIN conversations c ON c.id=m.conversation_id
             JOIN village_npcs n ON n.contact_id=c.contact_id
             JOIN villages v ON v.id=n.village_id AND v.learner_id=?1 AND v.language_id=?2
             WHERE m.role='assistant' AND c.language_id=?2
               AND NOT EXISTS(SELECT 1 FROM turns child WHERE child.replaces_turn_id=t.id)
             ORDER BY m.rowid DESC LIMIT ?3",
        )?
        .query_map(params![learner, language, LOOKS_BACK], |r| {
            Ok(Told {
                message: r.get(0)?,
                conversation: r.get(1)?,
                turn: r.get(2)?,
                text: r.get(3)?,
                npc: r.get(4)?,
                names: [r.get(5)?, r.get(6)?],
                village: r.get(7)?,
                variety: r.get(8)?,
                voice: r.get(9)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?)
}

impl Told {
    fn said(&self) -> Said {
        Said {
            npc: self.npc.clone(),
            village: self.village.clone(),
            message: self.message.clone(),
            voice: self.voice,
        }
    }

    pub fn names(&self) -> [&str; 2] {
        [&self.names[0], &self.names[1]]
    }
}

/// Every sentence of so many words out of the learner's talks in a language, the newest first and each of them once.
/// Those that are in `seen` already are left out.
pub(super) fn lines(
    db: &Connection,
    learner: &str,
    language: &str,
    bounds: Bounds,
    seen: BTreeSet<String>,
) -> Result<Vec<Found>> {
    let names = Names::of(db)?;
    Ok(lines_of(
        &told(db, learner, language)?,
        &names,
        bounds,
        seen,
    ))
}

/// The same out of these messages.
pub(super) fn lines_of(
    told: &[Told],
    names: &Names,
    bounds: Bounds,
    mut seen: BTreeSet<String>,
) -> Vec<Found> {
    let mut found = Vec::new();
    for told in told {
        for (at, sentence) in told.text.split_sentence_bound_indices() {
            let line = sentence.trim();
            let Some(words) = bounds.words(line) else {
                continue;
            };
            let view = matching_view(line);
            if names.are_in(line, told.names()) || !seen.insert(view.clone()) {
                continue;
            }
            let start = at + (sentence.len() - sentence.trim_start().len());
            found.push(Found {
                text: line.to_owned(),
                view,
                variety: told.variety.clone(),
                words,
                said: Some(told.said()),
                source: DrillSource::Conversation {
                    revision: revision(&told.text),
                    source_ref: DrillConversationRef {
                        conversation_id: told.conversation.clone(),
                        message_id: told.message.clone(),
                        turn_id: told.turn.clone(),
                        role: "assistant".into(),
                        start_byte: u32::try_from(start).unwrap_or(u32::MAX),
                        end_byte: u32::try_from(start + line.len()).unwrap_or(u32::MAX),
                    },
                },
            });
        }
    }
    found
}

/// Letters of a word, in any script: what marks put on them does not count, and a sign that is put together out of several
/// letters counts as those.
fn letters(word: &str) -> usize {
    static ON_THEM: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"^\p{Mn}$").expect("a valid pattern"));
    word.nfd()
        .filter(|sign| !ON_THEM.is_match(sign.encode_utf8(&mut [0; 4])))
        .count()
}

/// Whether something is long enough to be made out by itself. Where no spaces are written between words, each sign of one is a
/// syllable mostly and not only a letter.
pub(in crate::world) fn stands_alone(text: &str) -> bool {
    let words: Vec<(usize, &str)> = text.unicode_word_indices().collect();
    let is_sign = |word: &str| word.graphemes(true).nth(1).is_none();
    let touch = |at: usize| {
        let ends = |(start, word): (usize, &str)| start + word.len();
        words
            .get(at + 1)
            .is_some_and(|next| next.0 == ends(words[at]))
    };
    let long = words.iter().enumerate().map(|(at, (_, word))| {
        let in_a_run = touch(at) || (at > 0 && touch(at - 1));
        letters(word) * if is_sign(word) && in_a_run { 2 } else { 1 }
    });
    long.sum::<usize>() >= LETTERS
}

/// In so many of all messages a word can be at most. What is in more of them holds others together.
pub(in crate::world) fn everywhere(messages: usize) -> usize {
    (messages / EVERYWHERE).max(3)
}

/// Single words out of the learner's talks in a language, those from the most talks first. They are found by how often they
/// come up and by nothing else: what stands in one message of twelve holds sentences together, and what begins with a
/// capital inside of one is a name in most languages. Where a script does not write spaces, no words can be told apart.
pub(super) fn words_of(told: &[Told]) -> Vec<Found> {
    struct Word {
        text: String,
        variety: String,
        said: Said,
        messages: usize,
    }
    let mut words: BTreeMap<String, Word> = BTreeMap::new();
    for message in told {
        let mut here = BTreeSet::new();
        for sentence in message.text.unicode_sentences() {
            for (nth, word) in sentence.unicode_words().enumerate() {
                let small = word.to_lowercase();
                let has_capitals = small != word.to_uppercase();
                // Whatever begins a sentence has a capital there, so it says nothing about the word.
                let name = has_capitals && word != small;
                if name || (nth == 0 && has_capitals) || letters(word) < LETTERS {
                    continue;
                }
                let view = matching_view(word);
                if !letters_only(word) || !here.insert(view.clone()) {
                    continue;
                }
                words
                    .entry(view)
                    .or_insert_with(|| Word {
                        text: word.to_owned(),
                        variety: message.variety.clone(),
                        said: message.said(),
                        messages: 0,
                    })
                    .messages += 1;
            }
        }
    }
    let most = everywhere(told.len());
    let mut words: Vec<(String, Word)> = words
        .into_iter()
        .filter(|(_, word)| word.messages <= most)
        .collect();
    words.sort_by_key(|(_, word)| std::cmp::Reverse(word.messages));
    words
        .into_iter()
        .map(|(view, word)| Found {
            text: word.text,
            view,
            variety: word.variety,
            words: 1,
            // It is said by itself here, which its voice in the talk is not.
            said: Some(word.said),
            source: DrillSource::Own,
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_line_is_a_whole_sentence_of_letters_and_marks() {
        let bounds = Bounds {
            shortest: 2,
            longest: 9,
        };
        for (line, words) in [
            ("¿Tienes un poco más de tiempo?", Some(6)),
            ("هَلْ تُرِيدُ قَهْوَةً؟", Some(3)),
            ("我们走吧！", Some(2)),
            ("C’est l’heure.", Some(2)),
            ("Me dijo: «Ven aquí».", Some(4)),
            ("He said \"come here\".", Some(4)),
            ("Qué bien", Some(2)),
            // Too short, and too long.
            ("¡Hola!", None),
            (
                "Uno dos tres cuatro cinco seis siete ocho nueve diez.",
                None,
            ),
            // Numbers and pictures.
            ("Son las 3 ahora.", None),
            ("¡Qué bien! 😊", None),
            ("Cuesta mucho €.", None),
            // Something is missing of these.
            ("Mira esto:", None),
            ("Pan, queso,", None),
            ("Me dijo «ven aquí", None),
            ("Vino a casa (con ella", None),
            ("Vino a casa —", None),
        ] {
            assert_eq!(bounds.words(line), words, "{line}");
        }
    }

    #[test]
    fn a_line_with_the_name_of_somebody_in_it_is_left_alone() {
        let names = Names {
            learner: vec!["jonathan".into()],
        };
        for (line, speaker, named) in [
            ("Soy Lucía.", ["Lucía", ""], true),
            ("我是桂芳。", ["桂芳", "Guifang"], true),
            ("¿Quieres pan, Jonathan?", ["Lucía", ""], true),
            ("La luz es buena.", ["Luz Marina", ""], false),
            ("¿Quieres pan?", ["Lucía", ""], false),
        ] {
            assert_eq!(names.are_in(line, speaker), named, "{line}");
        }
    }

    #[test]
    fn a_word_stands_alone_if_it_is_long_enough_in_any_script() {
        for (word, alone) in [
            ("mercado", true),
            ("cómo", true),
            ("pan", false),
            ("l’eau", true),
            ("por favor", true),
            ("قَهْوَة", true),
            ("مِن", false),
            ("पानी", true),
            ("커피", true),
            // Two signs are as long as four letters, and one is not.
            ("咖啡", true),
            ("水", false),
            ("お茶", true),
            ("コーヒー", true),
            ("แมว", true),
            ("ที่", false),
        ] {
            assert_eq!(stands_alone(word), alone, "{word}");
        }
    }

    #[test]
    fn letters_are_counted_in_any_script() {
        for (word, count) in [
            ("más", 3),
            ("mercado", 7),
            ("قَهْوَة", 4),
            ("पानी", 4),
            // Two signs that are two letters each.
            ("커피", 4),
            ("咖", 1),
        ] {
            assert_eq!(letters(word), count, "{word}");
        }
    }
}
