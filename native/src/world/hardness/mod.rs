//! How hard a word or a line is for one learner, from 0 to 100. Nobody has made a list of what is easy: it comes out of their own
//! save (`history.rs`). What they have often said themselves is easy, what they have only heard is in between, and what never came
//! up is hard. Words that they looked up, opened with a coin or got wrong in a game are harder than that, and those that came well
//! in games are easier. A long line is harder than a short one of the same words.
//!
//! Words are compared as everywhere in the games. Where a script does not write spaces, two signs that follow one another take the
//! place of a word. As long as there is hardly anything to go by, the level of the learner says where to begin, together with what
//! came with the language, of which it is known for whom it was written.
mod history;

use super::gym::judge;
use super::named;
use super::pace;
use crate::configuration::Registry;
use crate::configuration::practice::{PracticeSet, SETS};
use crate::drill::comparison::matching_view;
use crate::learning::learner::pacing::record::Spot;
use crate::model::{Difficulty, Result};
use history::{Event, Lookups};
use regex::Regex;
use rusqlite::Connection;
use std::cell::RefCell;
use std::collections::HashMap;
use std::sync::LazyLock;
use unicode_normalization::UnicodeNormalization;

/// What it takes to say something that never came up, and how quickly that gets less the more often it did. With these numbers a
/// word is at 80 of 100 at first, at 50 once it was said, at 25 after four times and at 8 after twenty. They were chosen by us.
const NEW: f64 = 1.6;
const EASIER: f64 = 1.2;
/// So much more it takes for everything that went wrong with a word and was not made up for since, up to so many times.
const TROUBLE: f64 = 0.35;
const MOST_TROUBLE: f64 = 3.0;
/// Every word of a line takes this besides, however well it is known.
const ALSO: f64 = 0.04;
/// A line takes more than its hardest word, and less than all of them together. One is the sum, and more is closer to the hardest.
const TOGETHER: f64 = 1.5;
/// A level more or less is worth so many times as much.
const LEVEL: f64 = 4.0;
/// The phrasebook has what one needs first, and after that come the names of things in rooms and shops.
const PHRASEBOOK: f64 = 1.0;
const THINGS: f64 = 2.0;
/// For which level a word is that did not come with the language, as long as so few messages say little about what is seldom.
const ANY_WORD: f64 = 2.5;
const FEW_MESSAGES: f64 = 40.0;
/// Words that begin or end like one that came up at least so often are easier for it, up to this. They have to have so much in
/// common, and so many letters at least.
const KIN_FROM: f64 = 3.0;
const KIN: f64 = 1.5;
const IN_COMMON: f64 = 0.6;
const LETTERS: usize = 3;
/// Up to so many words that came up as often as this are known by heart, and nobody needs to say them again.
const BY_HEART: f64 = 12.0;
const SHORT: usize = 3;

/// How well a word is known, going by everything that has happened with it.
#[derive(Clone, Copy, Default)]
struct Known {
    /// How often it was said, with everything else measured by that.
    times: f64,
    /// What went wrong with it and was not made up for since.
    trouble: f64,
}

impl Known {
    fn came(&mut self, worth: f64) {
        self.times += worth;
        self.trouble = (self.trouble - worth / 2.0).max(0.0);
    }

    fn was_hard(&mut self, weight: f64) {
        self.times *= 1.0 - weight / 2.0;
        self.trouble = (self.trouble + weight).min(MOST_TROUBLE);
    }
}

/// One word of a text, or signs that follow one another without a space. Each is a number, and so is every two of them together.
enum Unit {
    Word(usize),
    Signs {
        signs: Vec<usize>,
        pairs: Vec<usize>,
    },
}

impl Unit {
    fn all(&self) -> impl Iterator<Item = usize> + '_ {
        let (word, signs, pairs): (Option<usize>, &[usize], &[usize]) = match self {
            Self::Word(word) => (Some(*word), &[], &[]),
            Self::Signs { signs, pairs } => (None, signs, pairs),
        };
        word.into_iter().chain(signs.iter().chain(pairs).copied())
    }

    /// Whatever can be looked up in it.
    fn words(&self) -> impl Iterator<Item = usize> + '_ {
        let (word, pairs): (Option<usize>, &[usize]) = match self {
            Self::Word(word) => (Some(*word), &[]),
            Self::Signs { pairs, .. } => (None, pairs),
        };
        word.into_iter().chain(pairs.iter().copied())
    }
}

/// Whether this is a sign that means something by itself, as Chinese ones do. Any other stands for a sound, and whoever knows it does
/// not know the words that it is in.
fn has_a_meaning(view: &str) -> bool {
    static SIGN: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"^\p{Ideographic}$").expect("a valid pattern"));
    SIGN.is_match(view)
}

/// Every word that came up so far, with its number.
#[derive(Default)]
struct Words {
    numbers: HashMap<String, usize>,
    views: Vec<String>,
    /// The same by how they are written. Most words of a text have been there before.
    written: HashMap<String, Option<usize>>,
}

impl Words {
    fn number(&mut self, view: String) -> usize {
        let next = self.views.len();
        let number = *self.numbers.entry(view.clone()).or_insert(next);
        if number == next {
            self.views.push(view);
        }
        number
    }

    fn word(&mut self, written: &str) -> Option<usize> {
        if let Some(known) = self.written.get(written) {
            return *known;
        }
        let view = matching_view(written);
        let number = (!view.is_empty()).then(|| self.number(view));
        self.written.insert(written.to_owned(), number);
        number
    }

    fn units(&mut self, text: &str) -> Vec<Unit> {
        let runs = judge::runs(text, |word| self.word(word));
        let units = runs.into_iter().map(|run| {
            let signs: Vec<usize> = run.into_iter().map(|(_, _, word)| word).collect();
            if let [word] = signs.as_slice() {
                return Unit::Word(*word);
            }
            let pairs = signs.windows(2).map(|two| {
                let two = format!("{}{}", self.views[two[0]], self.views[two[1]]);
                self.number(two)
            });
            let pairs = pairs.collect();
            Unit::Signs { signs, pairs }
        });
        units.collect()
    }

    /// Everything in a text, each thing once.
    fn all(&mut self, text: &str) -> Vec<usize> {
        let mut all: Vec<usize> = self.units(text).iter().flat_map(Unit::all).collect();
        all.sort_unstable();
        all.dedup();
        all
    }
}

/// Of the words that begin or end like this one, how well the best of them is known and how much of it that is.
type Kin = HashMap<Vec<char>, f64>;

pub(super) struct Hardness {
    words: RefCell<Words>,
    known: Vec<Known>,
    /// What a word begins with that is in one of the phrases that came with the language, and what any other does.
    begins: HashMap<usize, f64>,
    any: f64,
    beginnings: Kin,
    ends: Kin,
    /// What it takes to say each word, as far as somebody has asked.
    efforts: RefCell<HashMap<usize, f64>>,
}

/// How hard something is.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct Hard {
    /// From 0 to 100.
    pub hardness: u8,
    /// It is short, and the learner has said it so often that there is nothing left to learn about it.
    pub by_heart: bool,
}

fn letters(view: &str) -> Vec<char> {
    view.nfd().collect()
}

/// The shortest part of a word that says something about it, of those at its beginning.
fn least(letters: usize) -> usize {
    LETTERS.max((letters as f64 * IN_COMMON).ceil() as usize)
}

fn step(level: &Difficulty) -> f64 {
    match level {
        Difficulty::AbsoluteZero => 0.0,
        Difficulty::Beginner => 1.0,
        Difficulty::Intermediate => 2.0,
        Difficulty::Advanced => 3.0,
        Difficulty::Fluent => 4.0,
    }
}

/// For which level the phrases of a set were written. Greetings come first of all, and nobody can guess what an idiom means.
fn written_for(set: PracticeSet) -> f64 {
    match set {
        PracticeSet::AbsoluteZero | PracticeSet::Social => 0.0,
        PracticeSet::Beginner => 1.0,
        PracticeSet::Intermediate => 2.0,
        PracticeSet::Advanced => 3.0,
        PracticeSet::Idiomatic => 3.5,
    }
}

/// What somebody at one level begins with where a word was written for another.
fn at_first(level: f64, word: f64) -> f64 {
    LEVEL.powf(level - word)
}

impl Hardness {
    /// Goes through everything that the save says about a language. That takes some milliseconds, so it is done once for all the
    /// lines there are to choose from.
    pub fn of(db: &Connection, config: &Registry, spot: Spot<'_>) -> Result<Self> {
        let level = step(&pace::now(db, config, spot, None)?.level);
        let mut words = Words::default();
        let mut begins: HashMap<usize, f64> = HashMap::new();
        let mut came_with_it = |text: &str, level_of_it: f64| {
            let begin = at_first(level, level_of_it);
            for word in words.all(text) {
                let known = begins.entry(word).or_insert(begin);
                *known = known.max(begin);
            }
        };
        let phrases = config.practice_phrases(spot.language, Some(spot.variety))?;
        for set in SETS {
            for line in phrases.phrases(set) {
                came_with_it(line, written_for(set));
            }
        }
        for phrase in named::phrases_in(config, spot.language, spot.variety, |_| true) {
            came_with_it(&phrase.text, PHRASEBOOK);
        }
        for thing in named::things_in(config, spot.language, spot.variety) {
            came_with_it(&thing.text, THINGS);
        }
        let mut all = Self {
            words: RefCell::new(words),
            known: Vec::new(),
            begins,
            any: 0.0,
            beginnings: Kin::new(),
            ends: Kin::new(),
            efforts: RefCell::default(),
        };
        let events = history::read(db, spot.learner, spot.language)?;
        let is_message = |event: &&Event| matches!(event, Event::Heard { .. } | Event::Said { .. });
        let messages = events.iter().filter(is_message).count() as f64;
        all.any = at_first(level, ANY_WORD) * FEW_MESSAGES / (FEW_MESSAGES + messages);
        all.go_through(events);
        all.find_kin();
        Ok(all)
    }

    fn go_through(&mut self, events: Vec<Event>) {
        // What was said last to the learner in each talk, and how many of its words are known to have been looked up.
        let mut told: HashMap<String, Vec<usize>> = HashMap::new();
        let mut looked_up = 0;
        for event in events {
            match event {
                Event::Heard { talk, text } => {
                    let units = self.words.get_mut().units(&text);
                    self.came(units.iter().flat_map(Unit::all), Event::HEARD);
                    told.insert(talk, units.iter().flat_map(Unit::words).collect());
                    looked_up = 0;
                }
                Event::Said {
                    talk,
                    text,
                    worth,
                    lookups,
                } => {
                    if let (Some(lookups), Some(words)) = (lookups, told.remove(&talk)) {
                        self.were_looked_up(words, lookups, looked_up);
                    }
                    looked_up = 0;
                    let said = self.words.get_mut().all(&text);
                    self.came(said, worth);
                }
                Event::Played {
                    text,
                    said,
                    came,
                    missed,
                    opened,
                } => {
                    let read = self.at_places(&text, &opened);
                    let words = self.words.get_mut();
                    let (wanted, said) = (words.all(&text), words.all(&said));
                    let (there, gone): (Vec<usize>, Vec<usize>) = wanted
                        .into_iter()
                        .partition(|word| said.binary_search(word).is_ok());
                    let (read, known): (Vec<usize>, Vec<usize>) =
                        there.into_iter().partition(|word| read.contains(word));
                    self.came(read, Event::READ_ALOUD);
                    self.came(known, came);
                    self.were_hard(gone, missed);
                }
                Event::Came { text, worth } => {
                    let all = self.words.get_mut().all(&text);
                    self.came(all, worth);
                }
                Event::Hard { text, weight } => {
                    let all = self.words.get_mut().all(&text);
                    self.were_hard(all, weight);
                }
                Event::LookedUp { text } => {
                    let all = self.words.get_mut().all(&text);
                    self.were_hard(all, Event::LOOKED_UP);
                    looked_up += 1;
                }
                Event::Opened { text, word } => {
                    let opened = self.at_places(&text, &[word]);
                    self.were_hard(opened, Event::LOOKED_UP);
                }
            }
        }
    }

    /// The words at some places of a line, which are counted in parts.
    fn at_places(&mut self, text: &str, places: &[u32]) -> Vec<usize> {
        if places.is_empty() {
            return Vec::new();
        }
        let parts = judge::parts(text);
        let there = places.iter().filter_map(|place| parts.get(*place as usize));
        there
            .flat_map(|part| self.words.get_mut().all(&text[part.start..part.end]))
            .collect()
    }

    fn at(&mut self, word: usize) -> &mut Known {
        if self.known.len() <= word {
            self.known.resize(word + 1, Known::default());
        }
        &mut self.known[word]
    }

    fn came(&mut self, words: impl IntoIterator<Item = usize>, worth: f64) {
        for word in words {
            self.at(word).came(worth);
        }
    }

    fn were_hard(&mut self, words: impl IntoIterator<Item = usize>, weight: f64) {
        for word in words {
            self.at(word).was_hard(weight);
        }
    }

    /// Some words of a message were looked up. As it is not known which ones, they are taken to be those that were known least.
    fn were_looked_up(&mut self, mut words: Vec<usize>, lookups: Lookups, known: usize) {
        words.sort_unstable();
        words.dedup();
        let (many, weight) = match lookups {
            Lookups::Words(many) => (many as usize, Event::LOOKED_UP),
            Lookups::Much => (words.len().div_ceil(3), Event::NOT_FOLLOWED),
        };
        let mut words: Vec<(f64, usize)> = words
            .into_iter()
            .map(|word| (self.begin(word) + self.at(word).times, word))
            .collect();
        words.sort_by(|one, other| one.partial_cmp(other).unwrap_or(std::cmp::Ordering::Equal));
        let least = words.into_iter().take(many.saturating_sub(known));
        self.were_hard(least.map(|(_, word)| word), weight);
    }

    fn begin(&self, word: usize) -> f64 {
        self.begins.get(&word).copied().unwrap_or(self.any)
    }

    /// Every beginning and every end of the words that are known well.
    fn find_kin(&mut self) {
        let words = self.words.borrow();
        let well = self.known.iter().enumerate();
        for (word, known) in well.filter(|(_, known)| known.times >= KIN_FROM) {
            let mut letters = letters(&words.views[word]);
            let long = letters.len();
            for kin in [&mut self.beginnings, &mut self.ends] {
                for many in least(long)..=long {
                    let share = known.times * many as f64 / long as f64;
                    let best = kin.entry(letters[..many].to_vec()).or_default();
                    *best = best.max(share);
                }
                letters.reverse();
            }
        }
    }

    /// How much easier a word is for beginning or ending like another one.
    fn kin(&self, view: &str) -> f64 {
        let mut letters = letters(view);
        let long = letters.len();
        let mut best = 0.0_f64;
        for kin in [&self.beginnings, &self.ends] {
            for many in least(long)..=long {
                if let Some(share) = kin.get(&letters[..many]) {
                    best = best.max(share * many as f64 / long as f64);
                }
            }
            letters.reverse();
        }
        (best / 2.0).min(KIN)
    }

    /// How often it is as if a word had been said.
    fn times(&self, word: usize) -> f64 {
        let own = self.known.get(word).map_or(0.0, |known| known.times);
        let kin = if own < KIN_FROM {
            self.kin(&self.words.borrow().views[word]) * (1.0 - own / KIN_FROM)
        } else {
            0.0
        };
        self.begin(word) + own + kin
    }

    /// What it takes to say a word, from nothing on.
    fn effort(&self, word: usize) -> f64 {
        if let Some(effort) = self.efforts.borrow().get(&word) {
            return *effort;
        }
        let trouble = self.known.get(word).map_or(0.0, |known| known.trouble);
        let effort = NEW * (1.0 + TROUBLE * trouble) / (1.0 + self.times(word)).powf(EASIER);
        self.efforts.borrow_mut().insert(word, effort);
        effort
    }

    /// The same for a sign in a pair that never came up. One with a meaning of its own is easier for having been met in others.
    fn alone(&self, sign: usize) -> f64 {
        if !has_a_meaning(&self.words.borrow().views[sign]) {
            return f64::INFINITY;
        }
        let known = self.known.get(sign).copied().unwrap_or_default();
        let times = ((self.begin(sign) + known.times) / 2.0).min(KIN);
        NEW * (1.0 + TROUBLE * known.trouble) / (1.0 + times).powf(EASIER)
    }

    /// What it takes to say each part of a text: a word, or two signs that follow one another. A sign is as easy as the better known
    /// one of the two pairs that it is in.
    fn efforts(&self, unit: &Unit) -> Vec<f64> {
        match unit {
            Unit::Word(word) => vec![self.effort(*word)],
            Unit::Signs { signs, pairs } => {
                let of =
                    |pair: Option<&usize>| pair.map_or(f64::INFINITY, |pair| self.effort(*pair));
                let signs: Vec<f64> = (0..signs.len())
                    .map(|at| {
                        let before = at.checked_sub(1).and_then(|at| pairs.get(at));
                        let known = of(before).min(of(pairs.get(at)));
                        known.min(self.alone(signs[at]))
                    })
                    .collect();
                let many = (signs.len() / 2).max(1);
                let part = |part: &[f64]| part.iter().sum::<f64>() / part.len() as f64;
                let last = (many - 1) * 2;
                let parts = signs[..last].chunks(2).map(part);
                parts.chain([part(&signs[last..])]).collect()
            }
        }
    }

    pub fn line(&self, text: &str) -> Hard {
        let units = self.words.borrow_mut().units(text);
        let parts: Vec<f64> = units.iter().flat_map(|unit| self.efforts(unit)).collect();
        let sum: f64 = parts.iter().map(|part| (part + ALSO).powf(TOGETHER)).sum();
        let hardness = 100.0 * (1.0 - (-sum.powf(1.0 / TOGETHER)).exp());
        let known = NEW / (1.0 + BY_HEART).powf(EASIER);
        Hard {
            hardness: hardness.round().clamp(0.0, 100.0) as u8,
            by_heart: !parts.is_empty()
                && parts.len() <= SHORT
                && parts.iter().all(|part| *part <= known),
        }
    }
}
