//! Which of several texts was said, where it should have been one of them. What was understood is seldom that text to the
//! letter. An article that many of them have says little about which one it was, and between two that both have it, it says
//! nothing. That is found by comparing the texts with each other, letter by letter from both ends of a word, because in some
//! languages an article is a word of its own and in others the beginning or the end of one.
use super::gym::judge::{self, Heard, NEARLY};
use unicode_segmentation::UnicodeSegmentation;

/// So much of what a text is worth has to have come across for it to be that one.
const CLOSE: f64 = 0.5;
/// Of what tells it from any other, so much more has to have come than of that other.
const AHEAD: f64 = 0.2;
/// From here on all of it came.
const WHOLE: f64 = 1.0 - 1e-9;
/// Words that have so much in common are too easily taken for each other. Two of five letters may be the same everywhere.
const ALIKE: f64 = 0.65;

/// The words of a text as they are compared, and what was understood in the place of each.
type Words = Vec<(String, Heard)>;

fn letters(word: &str) -> Vec<&str> {
    word.graphemes(true).collect()
}

/// How many letters are the same, one after the other.
fn same<'a>(one: impl Iterator<Item = &'a String>, other: impl Iterator<Item = &'a str>) -> usize {
    one.zip(other)
        .take_while(|(one, other)| one == other)
        .count()
}

/// How much of a word came across, going by what each of its letters is worth.
fn alike(word: &[&str], worth: &[f64], said: &str) -> f64 {
    let said = letters(said);
    let all: f64 = worth.iter().sum();
    // A letter that does not belong there costs as much as one of the word does here.
    let more = all / word.len() as f64;
    let mut before: Vec<f64> = (0..=said.len()).map(|many| many as f64 * more).collect();
    for (letter, worth) in word.iter().zip(worth) {
        let mut row = vec![before[0] + worth];
        for (at, other) in said.iter().enumerate() {
            let other = before[at] + if letter == other { 0.0 } else { *worth };
            row.push(other.min(before[at + 1] + worth).min(row[at] + more));
        }
        before = row;
    }
    1.0 - before[said.len()] / all.max(more * said.len() as f64)
}

/// All there is to say.
struct Texts(Vec<Vec<Vec<String>>>);

impl Texts {
    fn new<'t>(texts: impl IntoIterator<Item = &'t str>) -> Self {
        let texts = texts.into_iter().map(|text| {
            let words = judge::words(text, "").into_iter();
            words
                .map(|(word, _)| letters(&word).into_iter().map(str::to_owned).collect())
                .collect()
        });
        Self(texts.collect())
    }

    /// What each letter of a word that is in one of them is worth: how many of the others do not begin or end like that.
    fn worth(&self, word: &[&str]) -> Vec<f64> {
        let others = self.0.len().saturating_sub(1);
        if others == 0 {
            return vec![1.0; word.len()];
        }
        let mut without = vec![0_u32; word.len()];
        for text in &self.0 {
            let (mut begins, mut ends) = (0, 0);
            for other in text {
                // Where one word only begins like another, its last letter still tells them apart.
                let most = word.len() - usize::from(word != other.as_slice());
                begins = begins.max(same(other.iter(), word.iter().copied()).min(most));
                let back = same(other.iter().rev(), word.iter().rev().copied());
                ends = ends.max(back.min(most));
            }
            for (at, without) in without.iter_mut().enumerate() {
                *without += u32::from(at >= begins && at + ends < word.len());
            }
        }
        without
            .into_iter()
            .map(|many| f64::from(many) / others as f64)
            .collect()
    }

    /// How much of a text came across, or nothing where it is worth nothing, because all the others have all of it.
    fn came(&self, words: &Words) -> Option<f64> {
        let (mut came, mut all) = (0.0, 0.0);
        for (word, heard) in words {
            let word = letters(word);
            let worth = self.worth(&word);
            let sum: f64 = worth.iter().sum();
            if sum == 0.0 {
                continue;
            }
            // It has to come close as a whole, and so do the letters that count.
            let near = match &heard.instead {
                Some(said) if heard.alike < 1.0 => heard.alike.min(alike(&word, &worth, said)),
                _ => heard.alike,
            };
            came += if near >= NEARLY { sum * near } else { 0.0 };
            all += sum;
        }
        (all > 0.0).then_some(came / all)
    }
}

/// The same where every letter counts.
fn plain<'w>(words: impl IntoIterator<Item = &'w (String, Heard)>) -> Option<f64> {
    let (mut came, mut all) = (0.0, 0.0);
    for (word, heard) in words {
        let long = letters(word).len() as f64;
        came += if heard.alike >= NEARLY {
            long * heard.alike
        } else {
            0.0
        };
        all += long;
    }
    (all > 0.0).then_some(came / all)
}

/// A text that it could have been.
struct Candidate<'t> {
    place: usize,
    text: &'t str,
    words: Words,
}

impl Candidate<'_> {
    fn whole(&self) -> bool {
        plain(&self.words).is_some_and(|came| came >= WHOLE)
    }

    /// How much of this one and of another one came across, as far as they are not the same.
    fn against(&self, other: &Self) -> (Option<f64>, Option<f64>) {
        let both = Texts::new([self.text, other.text]);
        (both.came(&self.words), both.came(&other.words))
    }

    /// Whether all of it is in another one, as “la casa” is in “la casa blanca”, and the rest of that one was said as well.
    fn gives_way(&self, other: &Self) -> bool {
        matches!(self.against(other), (None, Some(rest)) if rest >= CLOSE)
    }

    fn is_ahead(&self, other: &Self) -> bool {
        let (mine, theirs) = match self.against(other) {
            (Some(mine), Some(theirs)) => (mine, theirs),
            // One of them is all in the other. It was that one as far as the rest of the other was not said.
            (None, Some(theirs)) => (1.0 - theirs, theirs),
            (Some(mine), None) => (mine, 1.0 - mine),
            (None, None) => {
                let came = |one: &Self| plain(&one.words).unwrap_or(0.0);
                (came(self), came(other))
            }
        };
        mine - theirs >= AHEAD
    }
}

/// Which of these `places` was said, if it was clearly one of them. `texts` is all there is to say, and the likeliest place
/// comes first.
pub(super) fn find<'t>(
    texts: impl IntoIterator<Item = &'t str>,
    places: &[usize],
    said: &str,
) -> Option<usize> {
    let texts: Vec<&str> = texts.into_iter().collect();
    let there: Vec<Candidate<'_>> = places
        .iter()
        .filter_map(|place| {
            texts.get(*place).map(|text| Candidate {
                place: *place,
                text,
                words: judge::words(text, said),
            })
        })
        .collect();
    let left: Vec<&Candidate<'_>> = there
        .iter()
        .filter(|one| !there.iter().any(|other| one.gives_way(other)))
        .collect();
    // Of two that came whole both were said in one breath, and the likelier one counts. Whoever writes down everything there
    // is has heard nothing: that is what some do with a noise when they know what to expect.
    let whole: Vec<_> = left.iter().filter(|one| one.whole()).collect();
    match whole.as_slice() {
        [one] | [one, _] => return Some(one.place),
        [] => {}
        _ => return None,
    }
    let all = Texts::new(texts.iter().copied());
    let close = |one: &Candidate<'_>| {
        let came = all.came(&one.words).or_else(|| plain(&one.words));
        came.is_some_and(|came| came >= CLOSE)
    };
    let ahead = |one: &Candidate<'_>| {
        let others = left.iter().filter(|other| other.place != one.place);
        others.into_iter().all(|other| one.is_ahead(other))
    };
    let clear = left.iter().find(|one| close(one) && ahead(one));
    clear.map(|one| one.place)
}

/// Whether two texts are so different that whoever says one of them is not easily taken to have said the other.
pub(super) fn apart(one: &str, other: &str) -> bool {
    let differs = |text: &str, said: &str| {
        let said_words = judge::words(said, "");
        let words = judge::words(text, said);
        let own = words
            .iter()
            .filter(|(word, _)| !said_words.iter().any(|(other, _)| other == word));
        plain(own).is_some_and(|came| came < ALIKE)
    };
    differs(one, other) && differs(other, one)
}

#[cfg(test)]
#[path = "closed_set_tests.rs"]
mod tests;
