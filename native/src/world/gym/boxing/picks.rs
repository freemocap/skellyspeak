//! What there is to box with: what the learner has put into Practice themself, what people in the villages have said to them, and
//! the words and phrases that came with the language. How hard something is decides first (`choice.rs`), and after that what the
//! learner has put there themself, what was not boxed with lately, and whose voice is still there. They come in an order in which
//! any six that follow one another make a good hand: from different people, with one among them that is easier, and with something of
//! every kind if that is wanted, however hard or easy that is.
use super::super::choice::{Around, made_of, much_alike, off, take};
use super::super::heard::{self, Bounds, Found};
use super::super::meanings::{self, Meaning};
use super::super::{challenge, judge, lines, standing};
use super::{GymKind, GymPick, GymPicksInput, GymPicksView, GymStation};
use crate::configuration::gym::{GymPolicy, PUNCHES};
use crate::configuration::{LanguageContext, Registry};
use crate::drill::comparison::matching_view;
use crate::learning::learner::pacing::record::Spot;
use crate::model::Result;
use crate::world::dice::Dice;
use crate::world::garden;
use crate::world::hardness::{Hard, Hardness};
use crate::world::named::{self, NAMING, meaning};
use crate::world::people::speaker;
use crate::world::store;
use rusqlite::{Connection, params};
use std::collections::{BTreeMap, BTreeSet};

/// So many there are to choose from at most. The last places are for what the learner has put into Practice themself and is harder
/// or easier than what is wanted.
const PICKS: usize = 60;
const OWN: usize = 12;
/// So many cards of the learner's own are looked at, the newest first.
const CARDS: u32 = 60;
/// Of every kind so many are looked at that are close enough to what is wanted, and so many to what is easier.
const NEAR: usize = 120;
const EASIER: usize = 40;
/// So many bouts are remembered. What came up in the one before the first of them can come again as if nothing had been, and with
/// every bout after that everything else has to be so many steps further from what is wanted.
const BOUTS: usize = 3;
const STEPS: usize = 2;
/// What is there where everything is mixed.
const EVERY: [GymKind; 3] = [GymKind::Words, GymKind::Phrases, GymKind::Sentences];
/// Nobody boxes with numbers on numbers.
const COUNTING: &str = "counting";
/// The name of one thing, with whatever belongs to it.
const NAME: Bounds = Bounds {
    shortest: 1,
    longest: 4,
};
/// A word of the learner's own, with an article at most.
const WORD: Bounds = Bounds {
    shortest: 1,
    longest: 2,
};

/// What is wanted: one kind of thing, or a mix of all of them.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Mix {
    One,
    All,
    /// At the speed bag one thing comes right after the other, so most of it is words there, and nothing is long.
    Quick,
}

impl Mix {
    fn of(station: GymStation, kind: GymKind) -> Self {
        match (kind, station) {
            (GymKind::Mixed, GymStation::SpeedBag) => Self::Quick,
            (GymKind::Mixed, _) => Self::All,
            _ => Self::One,
        }
    }

    /// What any six neighbors are, where they are not all the same.
    fn hand(self) -> Option<[GymKind; PUNCHES]> {
        use GymKind::{Phrases, Sentences, Words};
        match self {
            Self::One => None,
            Self::All => Some([Words, Words, Phrases, Phrases, Sentences, Sentences]),
            Self::Quick => Some([Words, Words, Words, Phrases, Phrases, Sentences]),
        }
    }

    /// How many words something of a kind has. Together with whole sentences, a phrase is what is shorter than a sentence.
    fn bounds(self, policy: &GymPolicy, kind: GymKind) -> Bounds {
        let ([shortest, phrase], [sentence, middle], [_, longest]) = (
            policy.lengths.short,
            policy.lengths.middle,
            policy.lengths.long,
        );
        let (shortest, longest) = match (kind, self) {
            (GymKind::Words, _) => return WORD,
            (GymKind::Phrases, Self::One) => (shortest, phrase),
            (GymKind::Phrases, _) => (shortest, sentence.saturating_sub(1).max(shortest)),
            (GymKind::Sentences | GymKind::Mixed, Self::Quick) => (sentence, middle),
            (GymKind::Sentences | GymKind::Mixed, _) => (sentence, longest),
        };
        Bounds {
            shortest: shortest as usize,
            longest: longest as usize,
        }
    }
}

/// Where something is from.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Origin {
    Own,
    Talk { voice: bool },
    Language,
}

struct Candidate {
    text: String,
    variety: String,
    label: Option<String>,
    kind: GymKind,
    origin: Origin,
    /// What it was found as in a talk.
    found: Option<Found>,
    hard: Hard,
    /// So many steps further it is from what is wanted, because it came up in one of the last bouts.
    lately: usize,
    /// What it is made of, to compare it with others.
    words: Vec<String>,
}

/// Everything there is of some kinds.
struct Pool<'a> {
    db: &'a Connection,
    config: &'a Registry,
    learner: &'a str,
    context: &'a LanguageContext,
    hardness: &'a Hardness,
    around: Around<'a>,
    mix: Mix,
    /// What came up in the last bouts, and how much further that is from what is wanted.
    lately: BTreeMap<String, usize>,
    /// What is in it already, or is not wanted, and everything that is meant by it.
    seen: BTreeSet<String>,
    meanings: BTreeSet<String>,
}

impl Pool<'_> {
    fn candidate(
        &mut self,
        kind: GymKind,
        origin: Origin,
        text: String,
        variety: String,
        label: Option<String>,
    ) -> Option<Candidate> {
        let view = matching_view(&text);
        let means = label.as_deref().map(meaning);
        let same = means
            .as_ref()
            .is_some_and(|means| self.meanings.contains(means));
        if same || !self.seen.insert(view.clone()) {
            return None;
        }
        self.meanings.extend(means);
        Some(Candidate {
            hard: self.hardness.line(&text),
            lately: self.lately.get(&view).copied().unwrap_or(0),
            words: made_of(&text),
            text,
            variety,
            label,
            kind,
            origin,
            found: None,
        })
    }

    /// What the learner has put into Practice themself, the newest first. Cards that came there from here are not that.
    fn own(&mut self, kind: GymKind, bounds: Bounds) -> Result<Vec<Candidate>> {
        let cards: Vec<(String, String)> = self
            .db
            .prepare(
                "SELECT i.text,i.variety_id FROM drill_items i WHERE i.language_id=?1 AND i.archived=0
                   AND NOT EXISTS(SELECT 1 FROM gym_lines l WHERE l.drill_item_id=i.id)
                 ORDER BY i.rowid DESC LIMIT ?2",
            )?
            .query_map(params![self.context.language_id, CARDS], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })?
            .collect::<rusqlite::Result<_>>()?;
        let fits = |text: &str| bounds.fit(judge::parts(text).len());
        Ok(cards
            .into_iter()
            .filter(|(text, _)| fits(text))
            .filter_map(|(text, variety)| self.candidate(kind, Origin::Own, text, variety, None))
            .collect())
    }

    fn talks(&mut self, kind: GymKind, found: Vec<Found>) -> Vec<Candidate> {
        let mut all = Vec::with_capacity(found.len());
        for found in found {
            let voice = found.said.as_ref().is_some_and(|said| said.voice);
            let origin = Origin::Talk { voice };
            let (text, variety) = (found.text.clone(), found.variety.clone());
            if let Some(candidate) = self.candidate(kind, origin, text, variety, None) {
                all.push(Candidate {
                    found: Some(found),
                    ..candidate
                });
            }
        }
        all
    }

    /// What came with the language.
    fn language(&mut self, kind: GymKind, bounds: Bounds) -> Result<Vec<Candidate>> {
        let named = match kind {
            GymKind::Words => named::things(self.config, self.context),
            GymKind::Phrases => named::phrases(self.config, self.context, |group| {
                group != COUNTING && !NAMING.contains(&group)
            })
            .collect(),
            GymKind::Sentences | GymKind::Mixed => Vec::new(),
        };
        // Phrases of the phrasebook are phrases however long they are, unless it has to be quick.
        let longest = match (kind, self.mix) {
            (GymKind::Words, _) => NAME.longest,
            (_, Mix::Quick) => self.config.behavioral_shaping().gym.lengths.short[1] as usize,
            _ => usize::MAX,
        };
        let fits = |text: &str| (1..=longest).contains(&judge::parts(text).len());
        let named = named
            .into_iter()
            .filter(|one| fits(&one.text))
            .map(|one| (one.text, Some(one.label)));
        let phrases = if kind == GymKind::Words {
            Vec::new()
        } else {
            lines::with_the_language(self.config, self.context, bounds, BTreeSet::new())?
        };
        let phrases = phrases.into_iter().map(|found| (found.text, None));
        let variety = self.context.variety_id.clone();
        Ok(named
            .chain(phrases)
            .filter_map(|(text, label)| {
                self.candidate(kind, Origin::Language, text, variety.clone(), label)
            })
            .collect())
    }

    /// Of everything, what is near enough to what is wanted. What came out of the learner's own talks is taken before the rest, so
    /// that the same thing is not there twice.
    fn all(&mut self, kinds: &[GymKind], dice: &mut Dice) -> Result<Vec<Candidate>> {
        let policy = &self.config.behavioral_shaping().gym;
        let told = heard::told(self.db, self.learner, &self.context.language_id)?;
        let names = heard::Names::of(self.db)?;
        let any = Bounds {
            shortest: self.mix.bounds(policy, GymKind::Phrases).shortest,
            longest: self.mix.bounds(policy, GymKind::Sentences).longest,
        };
        let mut lines = if kinds == [GymKind::Words] {
            Vec::new()
        } else {
            heard::lines_of(&told, &names, any, BTreeSet::new())
        };
        let mut all = Vec::new();
        for kind in kinds {
            let bounds = self.mix.bounds(policy, *kind);
            let mut own = self.own(*kind, bounds)?;
            let found = if *kind == GymKind::Words {
                // A word that says nothing without the others is no word to box with.
                let good = garden::good_words(self.db, self.learner, self.context)?;
                let words = heard::words_of(&told).into_iter();
                words
                    .filter(|word| good.contains(&matching_view(&word.text)))
                    .collect()
            } else {
                let (of_it, others) = lines.into_iter().partition(|line| bounds.fit(line.words));
                lines = others;
                of_it
            };
            let mut others = self.talks(*kind, found);
            others.extend(self.language(*kind, bounds)?);
            let mut others = dice.shuffled(others);
            own = dice.shuffled(own);
            all.append(&mut own);
            for (wanted, many) in [(self.around.wanted, NEAR), (self.around.easier(), EASIER)] {
                others.sort_by_key(|one| (one.hard.by_heart, off(one.hard.hardness, wanted)));
                all.extend(others.drain(..many.min(others.len())));
            }
        }
        Ok(all)
    }
}

/// The lower it is, the better this one goes with the hand that it would come into.
fn place(
    one: &Candidate,
    wanted: u8,
    kind: Option<GymKind>,
    hand: &[Candidate],
) -> impl Ord + use<> {
    let person = |one: &Candidate| {
        let said = one.found.as_ref().and_then(|found| found.said.as_ref());
        said.map(|said| said.npc.clone())
    };
    let who = person(one);
    let also = |same: &dyn Fn(&Candidate) -> bool| hand.iter().filter(|other| same(other)).count();
    let from_talk = |one: &Candidate| matches!(one.origin, Origin::Talk { .. });
    (
        hand.iter()
            .any(|other| much_alike(&one.words, &other.words)),
        kind.is_some_and(|kind| kind != one.kind),
        off(one.hard.hardness, wanted) + one.lately,
        one.origin != Origin::Own,
        // What people have said and what came with the language take turns.
        also(&|other| from_talk(other) == from_talk(one)),
        also(&|other| who.is_some() && person(other) == who),
        one.origin == Origin::Talk { voice: false },
    )
}

/// What came up in the last bouts of a language, as lines are compared, and how much further it is from what is wanted now.
fn lately(
    db: &Connection,
    learner: &str,
    language: &str,
) -> Result<(BTreeMap<String, usize>, u32)> {
    let texts: Vec<(String, String)> = db
        .prepare(
            "SELECT DISTINCT b.id,i.text FROM gym_bouts b, gym_combos c, json_each(c.order_json) o, drill_items i
             WHERE b.learner_id=?1 AND b.language_id=?2 AND c.bout_id=b.id
               AND i.id=json_extract(b.items_json,'$['||o.value||'].item')
               AND b.id IN (SELECT id FROM gym_bouts WHERE learner_id=?1 AND language_id=?2 ORDER BY started_at DESC LIMIT ?3)
             ORDER BY b.started_at DESC,b.id",
        )?
        .query_map(params![learner, language, BOUTS as u32], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })?
        .collect::<rusqlite::Result<_>>()?;
    let mut lately = BTreeMap::new();
    let mut bouts: Vec<String> = Vec::new();
    for (bout, text) in texts {
        if bouts.last() != Some(&bout) {
            bouts.push(bout);
        }
        let steps = (BOUTS + 1).saturating_sub(bouts.len()) * STEPS;
        lately.entry(matching_view(&text)).or_insert(steps);
    }
    let all = db.query_row(
        "SELECT COUNT(*) FROM gym_bouts WHERE learner_id=?1 AND language_id=?2",
        [learner, language],
        |r| r.get(0),
    )?;
    Ok((lately, all))
}

pub(super) fn read(
    db: &Connection,
    config: &Registry,
    input: &GymPicksInput,
) -> Result<GymPicksView> {
    let learner = store::learner_id(db)?;
    let town = standing::stands(db, config, &learner, &input.village_id)?;
    challenge::check(input.challenge)?;
    let context = config.resolve_pair(
        &town.language,
        Some(&town.variety),
        &input.explanation,
        input.explanation_variety.as_deref(),
    )?;
    let follows = challenge::follows(db, config, &learner, &town.language)?;
    let wanted = input.challenge.unwrap_or(follows.at(input.station));
    let (lately, bouts) = lately(db, &learner, &town.language)?;
    // The same all day, and other ones tomorrow or after the next bout.
    let mut dice = Dice::of(&format!(
        "{}:{}:{}:{}:{bouts}",
        input.village_id,
        input.station.key(),
        input.kind.key(),
        standing::today(db)?
    ));
    let mix = Mix::of(input.station, input.kind);
    let kinds = mix.hand().map(|hand| dice.shuffled(hand.to_vec()));
    let policy = &config.behavioral_shaping().gym.challenge;
    let spot = Spot {
        learner: &learner,
        language: &town.language,
        variety: &town.variety,
    };
    let mut pool = Pool {
        db,
        config,
        learner: &learner,
        context: &context,
        hardness: &Hardness::of(db, config, spot)?,
        around: Around::new(policy, wanted, dice.below(PUNCHES)),
        mix,
        lately,
        // Lines that somebody has thrown out, here or in Practice, are not wanted here either.
        seen: db
            .prepare(
                "SELECT view FROM gym_lines WHERE learner_id=?1 AND language_id=?2 AND (left_out=1 OR drill_item_id IS NULL)",
            )?
            .query_map([&learner, &town.language], |r| r.get(0))?
            .collect::<rusqlite::Result<_>>()?,
        meanings: BTreeSet::new(),
    };
    let all = if kinds.is_some() {
        pool.all(&EVERY, &mut dice)?
    } else {
        pool.all(&[input.kind], &mut dice)?
    };
    let around = pool.around;
    // What is known by heart only comes up if there is nothing else at all.
    let (mut heart, mut left): (Vec<_>, Vec<_>) =
        all.into_iter().partition(|one| one.hard.by_heart);
    let mut chosen: Vec<Candidate> = Vec::with_capacity(PICKS);
    while chosen.len() < PICKS - OWN {
        let nth = chosen.len();
        let hand = &chosen[nth.saturating_sub(PUNCHES - 1)..];
        let kind = kinds.as_ref().map(|kinds| kinds[nth % PUNCHES]);
        let key = |one: &Candidate| place(one, around.at(nth), kind, hand);
        let next = take(&mut left, key)
            .or_else(|| (nth < PUNCHES).then(|| take(&mut heart, key)).flatten());
        let Some(next) = next else {
            break;
        };
        chosen.push(next);
    }
    let missing = PICKS - chosen.len();
    let own = left
        .into_iter()
        .chain(heart)
        .filter(|one| one.origin == Origin::Own);
    chosen.extend(own.take(missing));
    let picks = chosen.into_iter().map(|one| {
        let said = one.found.as_ref().and_then(|found| found.said.as_ref());
        let who = said.map(|said| speaker(db, config, &said.npc));
        let found = one.found.as_ref();
        let meaning = found.map(|found| meanings::of(db, &input.explanation, found));
        let Meaning { text, romanized } = meaning.transpose()?.unwrap_or_default();
        let book = config.phrasebook();
        let written = || book.romanized(&town.language, &one.variety, &one.text);
        Ok(GymPick {
            romanized: romanized.or_else(|| written().map(str::to_owned)),
            who: who.transpose()?.flatten(),
            text: one.text,
            variety_id: one.variety,
            label: one.label,
            meaning: text,
            own: one.origin == Origin::Own,
            hardness: one.hard.hardness,
        })
    });
    Ok(GymPicksView {
        kind: input.kind,
        challenge: wanted,
        picks: picks.collect::<Result<_>>()?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_language_comes_with_enough_of_every_kind_for_a_mix() {
        let config = Registry::bundled().unwrap();
        let policy = &config.behavioral_shaping().gym;
        let hands = policy.bag.combos.div_ceil(3) as usize;
        let mut too_few = Vec::new();
        for language in config.language_projection() {
            let variety = Some(language.default_variety.as_str());
            // Nobody has a gym where nobody can count.
            let counts = config
                .phrasebook()
                .line(&language.id, &language.default_variety, "one");
            if counts.is_none() {
                continue;
            }
            let explained_in = if language.id == "english" {
                "spanish"
            } else {
                "english"
            };
            let context = config
                .resolve_pair(&language.id, variety, explained_in, None)
                .unwrap();
            for mix in [Mix::All, Mix::Quick] {
                let lines = |kind| {
                    let bounds = mix.bounds(policy, kind);
                    let lines =
                        lines::with_the_language(&config, &context, bounds, BTreeSet::new());
                    lines.unwrap().len()
                };
                let hand = mix.hand().unwrap();
                let there = [
                    (GymKind::Words, named::things(&config, &context).len()),
                    (GymKind::Phrases, lines(GymKind::Phrases)),
                    (GymKind::Sentences, lines(GymKind::Sentences)),
                ];
                for (kind, many) in there {
                    let wanted = hand.iter().filter(|other| **other == kind).count() * hands;
                    if many < wanted {
                        too_few.push(format!("{} {mix:?} {kind:?}: {many}", language.id));
                    }
                }
            }
        }
        assert!(too_few.is_empty(), "{too_few:?}");
    }

    #[test]
    fn the_part_of_the_phrasebook_that_counts_is_in_it() {
        let config = Registry::bundled().unwrap();
        let groups = &config.phrasebook().groups;
        assert!(groups.iter().any(|group| group.id == COUNTING));
    }
}
