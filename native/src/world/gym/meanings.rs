//! What a line or a word out of a talk means, and how it is read, as far as that was found out in the talk. Nobody is asked for it
//! here, and nothing is said where only a part of it is known.
use super::heard::Found;
use crate::drill::comparison::matching_view;
use crate::drill::previews::DrillSource;
use crate::model::{GlossSegment, GlossSegmentKind, Result, WordGlossView};
use rusqlite::{Connection, OptionalExtension, params};
use unicode_segmentation::UnicodeSegmentation;

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(super) struct Meaning {
    /// In the language things are explained in.
    pub text: Option<String>,
    /// How it is read, where that is written down for a language.
    pub romanized: Option<String>,
}

/// What is saved of a message: all that it means, and a note on each of its words.
struct Notes {
    text: String,
    translation: Option<String>,
    words: Vec<GlossSegment>,
}

/// The sentences of a text that have a word in them, each with where it begins.
fn sentences(text: &str) -> Vec<(usize, &str)> {
    text.split_sentence_bound_indices()
        .filter(|(_, sentence)| sentence.unicode_words().next().is_some())
        .collect()
}

impl Notes {
    fn of(db: &Connection, message: &str, explanation: &str) -> Result<Option<Self>> {
        let row: Option<(String, Option<String>, Option<String>)> = db
            .query_row(
                "SELECT m.text,json_extract(t.context,'$.translation'),json_extract(t.context,'$.wordGloss')
                 FROM messages m JOIN turns t ON t.id=m.turn_id
                 WHERE m.id=?1 AND m.role='assistant' AND json_extract(t.context,'$.languageContext.explanation_language_id')=?2",
                params![message, explanation],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()?;
        let Some((text, translation, words)) = row else {
            return Ok(None);
        };
        let words = words
            .map(|words| serde_json::from_str::<WordGlossView>(&words))
            .transpose()?
            .filter(|words| words.explanation_language_id == explanation)
            .map(|words| words.segments);
        Ok(Some(Self {
            text,
            translation,
            words: words.unwrap_or_default(),
        }))
    }

    /// The notes on some part of the text, if there is one on every word of it. Places in them are counted in UTF-16 units.
    fn on(&self, start: usize, end: usize) -> Option<Vec<&GlossSegment>> {
        let units = |byte: usize| self.text[..byte].encode_utf16().count() as u32;
        let (from, to) = (units(start), units(end));
        let inside = |note: &&GlossSegment| {
            note.kind == GlossSegmentKind::Gloss && note.start >= from && note.end <= to
        };
        let notes: Vec<&GlossSegment> = self.words.iter().filter(inside).collect();
        let every = self.text[start..end]
            .unicode_word_indices()
            .all(|(at, word)| {
                let (from, to) = (units(start + at), units(start + at + word.len()));
                notes.iter().any(|note| note.start < to && note.end > from)
            });
        (every && !notes.is_empty()).then_some(notes)
    }

    fn romanized(&self, start: usize, end: usize) -> Option<String> {
        let read = self.on(start, end)?.into_iter();
        let read: Option<Vec<&str>> = read.map(|note| note.romanization.as_deref()).collect();
        read.map(|read| read.join(" "))
    }

    /// A sentence of the message, or all of it. As long as the translation has as many sentences, one belongs to the other.
    fn line(&self, start: usize, end: usize) -> Meaning {
        let whole = |translation: &String| {
            let (said, means) = (sentences(&self.text), sentences(translation));
            let nth = said
                .iter()
                .position(|(at, sentence)| *at <= start && end <= at + sentence.len())?;
            (said.len() == means.len()).then(|| means[nth].1.trim().to_owned())
        };
        Meaning {
            text: self.translation.as_ref().and_then(whole),
            romanized: self.romanized(start, end),
        }
    }

    /// A word of the message, wherever it stands in it for the first time.
    fn word(&self, word: &str) -> Meaning {
        let view = matching_view(word);
        let mut words = self.text.unicode_word_indices();
        let found = words
            .find(|(_, other)| matching_view(other) == view)
            .and_then(|(at, other)| Some((at, at + other.len(), self.on(at, at + other.len())?)));
        let Some((start, end, notes)) = found else {
            return Meaning::default();
        };
        // One that is explained together with others does not mean that by itself.
        let [note] = notes.as_slice() else {
            return Meaning::default();
        };
        let units = self.text[start..end].encode_utf16().count() as u32;
        if note.end - note.start != units {
            return Meaning::default();
        }
        Meaning {
            text: note.gloss.clone(),
            romanized: note.romanization.clone(),
        }
    }
}

/// The language that things are explained in now.
pub(super) fn explained_in(db: &Connection) -> Result<String> {
    Ok(db.query_row(
        "SELECT json_extract(preferences,'$.explanationLanguage') FROM learner WHERE singleton=1",
        [],
        |r| r.get(0),
    )?)
}

/// What a line out of a talk means.
pub(super) fn of_line(db: &Connection, explanation: &str, source: &DrillSource) -> Result<Meaning> {
    let DrillSource::Conversation { source_ref, .. } = source else {
        return Ok(Meaning::default());
    };
    let (start, end) = (source_ref.start_byte as usize, source_ref.end_byte as usize);
    let notes = Notes::of(db, &source_ref.message_id, explanation)?;
    Ok(notes
        .filter(|notes| notes.text.get(start..end).is_some())
        .map(|notes| notes.line(start, end))
        .unwrap_or_default())
}

/// The same for a line or a single word that was found in the talks.
pub(super) fn of(db: &Connection, explanation: &str, found: &Found) -> Result<Meaning> {
    match (&found.source, &found.said) {
        (DrillSource::Own, Some(said)) => {
            let notes = Notes::of(db, &said.message, explanation)?;
            Ok(notes
                .map(|notes| notes.word(&found.text))
                .unwrap_or_default())
        }
        (source, _) => of_line(db, explanation, source),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn notes(text: &str, translation: &str, words: &[(&str, &str, Option<&str>)]) -> Notes {
        let mut from = 0;
        let words = words.iter().map(|(word, gloss, read)| {
            let at = from + text[from..].find(word).unwrap();
            from = at + word.len();
            let units = |byte: usize| text[..byte].encode_utf16().count() as u32;
            GlossSegment {
                start: units(at),
                end: units(from),
                kind: GlossSegmentKind::Gloss,
                gloss: Some((*gloss).into()),
                romanization: read.map(str::to_owned),
                pronunciation: None,
            }
        });
        Notes {
            text: text.into(),
            translation: Some(translation.into()),
            words: words.collect(),
        }
    }

    fn meaning(text: &str, romanized: Option<&str>) -> Meaning {
        Meaning {
            text: Some(text.into()),
            romanized: romanized.map(str::to_owned),
        }
    }

    #[test]
    fn a_sentence_means_what_stands_in_its_place_in_the_translation() {
        let text = "😊 ¡Hola! ¿Ya comiste? Yo no.";
        let all = notes(text, "Hello! Have you eaten yet? I haven't.", &[]);
        let place = |line: &str| {
            let at = text.find(line).unwrap();
            (at, at + line.len())
        };
        let (start, end) = place("¿Ya comiste?");
        assert_eq!(all.line(start, end), meaning("Have you eaten yet?", None));
        // Where two sentences became one, nobody can tell which part of it this is.
        let joined = notes(text, "Hello! Have you eaten yet, as I haven't?", &[]);
        assert_eq!(joined.line(start, end), Meaning::default());
        // Part of a sentence is no sentence of its own, and two of them are not one.
        let (_, end) = place("Yo no.");
        assert_eq!(all.line(start, end), Meaning::default());
    }

    #[test]
    fn how_a_line_is_read_is_only_said_if_it_is_known_of_every_word() {
        let words = [
            ("你", "you", Some("nǐ")),
            ("想", "want", Some("xiǎng")),
            ("喝", "drink", Some("hē")),
            ("咖啡", "coffee", Some("kāfēi")),
            ("吗", "question", Some("ma")),
        ];
        let text = "你好。你想喝咖啡吗？";
        let (start, end) = (text.find("你想").unwrap(), text.len());
        // There is no note on the greeting before it.
        let without = notes(&text[start..], "Do you want coffee?", &words);
        assert_eq!(
            without.line(0, end - start),
            meaning("Do you want coffee?", Some("nǐ xiǎng hē kāfēi ma"))
        );
        let mut some = words.to_vec();
        some.remove(2);
        let some = notes(&text[start..], "Do you want coffee?", &some);
        assert_eq!(some.line(0, end - start).romanized, None);
    }

    #[test]
    fn a_word_means_what_it_meant_in_its_message() {
        let words = [
            ("شُو", "what", Some("shu")),
            ("اسْمَك", "your name", Some("ismak")),
        ];
        let all = notes("شُو اسْمَك؟", "What's your name?", &words);
        assert_eq!(all.word("اسمك"), meaning("your name", Some("ismak")));
        assert_eq!(all.word("قهوة"), Meaning::default());
        // “Hasta luego” is explained as one, so neither of its words means that.
        let both = notes(
            "Hasta luego.",
            "See you later.",
            &[("Hasta luego", "see you later", None)],
        );
        assert_eq!(both.word("luego"), Meaning::default());
    }
}
