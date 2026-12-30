//! Where the words of a garden come from: out of what people in the villages have said to the learner, with what it meant
//! there, and names of things that came with the language. Which words are any good is found by rules that hold for every
//! language: by how long a word is, how often it comes up and how it was explained.
use super::super::dice::Dice;
use super::super::gym::heard::{self, Names};
use super::super::hardness::Hardness;
use super::super::named;
use super::plants::Plant;
use crate::configuration::{LanguageContext, Registry};
use crate::drill::comparison::matching_view;
use crate::model::{GlossSegment, GlossSegmentKind, Result};
use rusqlite::{Connection, OptionalExtension};
use serde::Deserialize;
use std::collections::{BTreeMap, BTreeSet};

/// So much of the time a word has to mean the same, of a hundred.
const MEANS_THE_SAME: usize = 60;
/// Words that are closer than this to how hard they are to be are all as good, from 0 to 100.
const ABOUT: u8 = 10;

/// What a message said, word by word.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Gloss {
    /// The language it is explained in.
    pub explanation_language_id: String,
    pub segments: Vec<GlossSegment>,
}

/// The part of a text from one place in it to another, which are counted in UTF-16 units.
pub(super) fn between(text: &str, start: u32, end: u32) -> Option<&str> {
    let byte = |units: u32| {
        let mut before = 0;
        for (byte, sign) in text.char_indices() {
            if before == units {
                return Some(byte);
            }
            before += u32::try_from(sign.len_utf16()).unwrap_or(1);
        }
        (before == units).then_some(text.len())
    };
    text.get(byte(start)?..byte(end)?)
}

/// Without the marks around it.
pub(super) fn bare(text: &str) -> &str {
    text.trim_matches(|sign: char| !sign.is_alphanumeric() && !is_mark(sign))
}

/// Something that is put on a letter, which belongs to the word.
fn is_mark(sign: char) -> bool {
    unicode_normalization::char::is_combining_mark(sign)
}

/// Whether a word that means this is any good by itself: both of them are one thing, and it is not a name, which is the same
/// in both languages.
pub(super) fn is_good(text: &str, gloss: &str) -> bool {
    !gloss.is_empty()
        && !gloss.contains(char::is_whitespace)
        && matching_view(gloss) != matching_view(text)
        && heard::letters_only(text)
        && heard::stands_alone(text)
}

/// The one that is there most often, and how often that is. Of those that are equal it is the first by the alphabet.
fn commonest(all: &BTreeMap<String, usize>) -> Option<(&String, usize)> {
    let most = all.values().max()?;
    let (one, many) = all.iter().find(|(_, many)| *many == most)?;
    Some((one, *many))
}

/// How a word is written: small, if it ever is. A noun that is always written with a capital stays as it is.
fn written(forms: &BTreeMap<String, usize>) -> Option<String> {
    let small: BTreeMap<String, usize> = forms
        .iter()
        .filter(|(form, _)| **form == form.to_lowercase())
        .map(|(form, many)| (form.clone(), *many))
        .collect();
    commonest(&small)
        .or_else(|| commonest(forms))
        .map(|(form, _)| form.clone())
}

/// A word as it was met in all messages.
#[derive(Default)]
struct Met {
    forms: BTreeMap<String, usize>,
    /// By what it means, as meanings are compared.
    glosses: BTreeMap<String, BTreeMap<String, usize>>,
    messages: usize,
    is_a_name: bool,
    /// Where it was met last.
    npc: String,
    message: String,
    variety: String,
    /// The later a word came up, the lower it is.
    nth: usize,
}

impl Met {
    /// The meaning that it has most of the time.
    fn meaning(&self) -> Option<&str> {
        let many = |forms: &BTreeMap<String, usize>| forms.values().sum::<usize>();
        let all: usize = self.glosses.values().map(many).sum();
        let forms = self.glosses.values().max_by_key(|forms| many(forms))?;
        let (gloss, _) = commonest(forms)?;
        (many(forms) * 100 >= all * MEANS_THE_SAME).then_some(gloss.as_str())
    }

    fn plant(self, view: String, explanation: &str) -> Option<Plant> {
        let text = written(&self.forms)?;
        let gloss = self.meaning()?.to_owned();
        is_good(&text, &gloss).then(|| Plant {
            text,
            view,
            variety: self.variety,
            gloss: Some((gloss, explanation.to_owned())),
            npc: Some(self.npc),
            message: Some(self.message),
            ..Plant::default()
        })
    }
}

/// Words that people in the villages have said, the newest first, with what they mean in the language that things are
/// explained in now.
pub(super) fn of_talks(
    db: &Connection,
    learner: &str,
    language: &str,
    explanation: &str,
) -> Result<Vec<Plant>> {
    let names = Names::of(db)?;
    let mut messages = 0;
    let mut words: BTreeMap<String, Met> = BTreeMap::new();
    for (told, gloss) in glossed(db, learner, language)? {
        if gloss.explanation_language_id != explanation {
            continue;
        }
        messages += 1;
        let mut here = BTreeSet::new();
        for segment in gloss.segments {
            let (GlossSegmentKind::Gloss, Some(meaning)) = (segment.kind, segment.gloss) else {
                continue;
            };
            let Some(text) = between(&told.text, segment.start, segment.end).map(bare) else {
                continue;
            };
            let view = matching_view(text);
            if view.is_empty() {
                continue;
            }
            let nth = words.len();
            let met = words.entry(view.clone()).or_insert_with(|| Met {
                npc: told.npc.clone(),
                message: told.message.clone(),
                variety: told.variety.clone(),
                nth,
                ..Met::default()
            });
            *met.forms.entry(text.to_owned()).or_default() += 1;
            let meaning = bare(&meaning);
            let same = met.glosses.entry(matching_view(meaning)).or_default();
            *same.entry(meaning.to_owned()).or_default() += 1;
            met.is_a_name |= names.are_in(text, told.names());
            met.messages += usize::from(here.insert(view));
        }
    }
    let most = heard::everywhere(messages);
    let mut words: Vec<(String, Met)> = words
        .into_iter()
        .filter(|(_, met)| met.messages <= most && !met.is_a_name)
        .collect();
    words.sort_by_key(|(_, met)| met.nth);
    let words = words.into_iter();
    Ok(words
        .filter_map(|(view, met)| met.plant(view, explanation))
        .collect())
}

/// Words out of talks that are one thing by themselves and mean one thing, as words are compared. Whatever only holds others
/// together is not among them.
pub(super) fn that_stand_alone(
    db: &Connection,
    learner: &str,
    context: &LanguageContext,
) -> Result<BTreeSet<String>> {
    let explanation = &context.explanation_language_id;
    let words = of_talks(db, learner, &context.language_id, explanation)?;
    Ok(words.into_iter().map(|word| word.view).collect())
}

/// What people in the villages have said last, as far as each word of it is explained.
fn glossed(db: &Connection, learner: &str, language: &str) -> Result<Vec<(heard::Told, Gloss)>> {
    let mut gloss = db.prepare(
        "SELECT json_extract(t.context,'$.wordGloss') FROM messages m JOIN turns t ON t.id=m.turn_id
         WHERE m.id=?1 AND t.state NOT IN ('cancelled','invalidated')",
    )?;
    let mut all = Vec::new();
    for told in heard::told(db, learner, language)? {
        let saved: Option<Option<String>> =
            gloss.query_row([&told.message], |r| r.get(0)).optional()?;
        if let Some(saved) = saved.flatten() {
            all.push((told, serde_json::from_str(&saved)?));
        }
    }
    Ok(all)
}

/// Things that came with the language, each with what it is a picture of. Where two of them mean the same, it is the first.
fn of_things(config: &Registry, context: &LanguageContext) -> Vec<Plant> {
    let mut meanings = BTreeSet::new();
    let things = named::things(config, context).into_iter();
    things
        .filter(|thing| meanings.insert(named::meaning(&thing.label)))
        .map(|thing| Plant {
            view: matching_view(&thing.text),
            text: thing.text,
            variety: context.variety_id.clone(),
            label: Some(thing.label),
            thing: Some(thing.id),
            ..Plant::default()
        })
        .collect()
}

/// Every word that grows in the gardens of a language or could be planted there, as far as there is a meaning to show for it.
/// A word that means the same as one that was planted is not a new one, like another form of it, and neither is one that means
/// the same as a word that was thrown out. What came with the language is in no order, and that is another one each time that
/// `dice` are thrown.
pub(super) fn all(
    db: &Connection,
    config: &Registry,
    learner: &str,
    context: &LanguageContext,
    dice: &mut Dice,
) -> Result<Vec<Plant>> {
    let explanation = &context.explanation_language_id;
    let said = of_talks(db, learner, &context.language_id, explanation)?;
    let things = dice.shuffled(of_things(config, context));
    let mut found: BTreeMap<String, Plant> = BTreeMap::new();
    let mut order = Vec::new();
    for word in said.into_iter().chain(things) {
        if let Some(same) = found.get_mut(&word.view) {
            same.learn(word);
        } else {
            order.push(word.view.clone());
            found.insert(word.view.clone(), word);
        }
    }
    let mut all = Vec::new();
    let mut meanings = BTreeSet::new();
    for (mut plant, left_out) in Plant::all(db, learner, &context.language_id)? {
        meanings.extend(plant.meanings());
        let same = found.remove(&plant.view);
        if left_out {
            continue;
        }
        if let Some(same) = same {
            plant.learn(same);
        }
        if plant.is_explained_in(explanation) {
            all.push(plant);
        }
    }
    let new = order.into_iter().filter_map(|view| found.remove(&view));
    all.extend(new.filter(|word| {
        let mut mine = word.meanings().into_iter();
        !mine.any(|meaning| meanings.contains(&meaning))
    }));
    Ok(all)
}

/// Puts words into the order in which they come up in a round, as far as they go together: those that can grow again, the
/// longest waiting first, then new ones, and at last those that still rest. Of the new ones those come first that somebody has
/// looked up, and then words out of talks and things with a picture in turns. Where that says nothing, those come first that are
/// about as hard as is `wanted`, from 0 to 100. Nobody needs to plant a word that they know by heart, so those are the very last.
///
/// Whatever makes one word come up rather than another belongs here.
pub(super) fn rank(words: Vec<Plant>, today: i64, hardness: &Hardness, wanted: u8) -> Vec<Plant> {
    let off = |word: &Plant| hardness.line(&word.text).hardness.abs_diff(wanted) / ABOUT;
    let (new, known): (Vec<_>, Vec<_>) = words.into_iter().partition(|word| word.due_on.is_none());
    let (by_heart, mut new): (Vec<_>, Vec<_>) = new
        .into_iter()
        .partition(|word| hardness.line(&word.text).by_heart);
    let (mut due, mut resting): (Vec<_>, Vec<_>) = known
        .into_iter()
        .partition(|word| word.due_on <= Some(today));
    for known in [&mut due, &mut resting] {
        known.sort_by_cached_key(|word| (word.due_on, off(word), word.step, word.id));
    }
    new.sort_by_cached_key(off);
    let (looked_up, new): (Vec<_>, Vec<_>) = new.into_iter().partition(|word| word.looked_up);
    let (things, said): (Vec<_>, Vec<_>) = new.into_iter().partition(|word| word.thing.is_some());
    let mut in_turns = Vec::with_capacity(things.len() + said.len());
    let (mut things, mut said) = (things.into_iter(), said.into_iter());
    loop {
        let turn = [said.next(), things.next()];
        if turn.iter().all(Option::is_none) {
            break;
        }
        in_turns.extend(turn.into_iter().flatten());
    }
    due.into_iter()
        .chain(looked_up)
        .chain(in_turns)
        .chain(resting)
        .chain(by_heart)
        .collect()
}
