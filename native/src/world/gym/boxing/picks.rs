//! What there is to box with: what the learner has put into Practice themself, what people in the villages have said to them,
//! and the words and phrases that came with the language. The learner picks from it, and what stands first is proposed.
use super::super::heard::{self, Bounds};
use super::super::{judge, lines, standing};
use super::{GymKind, GymPick, GymPicksInput, GymPicksView};
use crate::configuration::cafe::Wanted;
use crate::configuration::practice::PracticeSet;
use crate::configuration::{LanguageContext, Registry};
use crate::drill::comparison::matching_view;
use crate::model::Result;
use crate::world::dice::Dice;
use crate::world::people::speaker;
use crate::world::store;
use rusqlite::{Connection, params};
use std::collections::BTreeSet;

/// So many there are to choose from at most, and so many of them at the top are the learner's own.
const PICKS: usize = 40;
const OWN: usize = 6;
/// So many out of the talks are thrown for: the newest lines, and the words that come up most.
const FROM_TALKS: usize = 60;
/// So many cards of the learner's own are looked at, the newest first.
const CARDS: u32 = 60;
/// The parts of the phrasebook that name things. Everything else in it is a phrase.
const NAMING: [&str; 3] = ["choosing", "eating", "when"];
/// Nobody boxes with numbers on numbers.
const COUNTING: &str = "counting";
/// Where the learner's own word goes in a phrase.
const OPEN: char = '…';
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

struct Candidate {
    text: String,
    variety: String,
    label: Option<String>,
    npc: Option<String>,
    own: bool,
}

/// What a phrase or a thing means, without the article that one of two may have.
fn meaning(label: &str) -> String {
    let small = label.to_lowercase();
    let bare = ["a ", "an ", "the "]
        .into_iter()
        .find_map(|article| small.strip_prefix(article));
    bare.unwrap_or(&small).trim().to_owned()
}

/// What the learner has put into Practice themself, the newest first. Cards that came there from here are not that.
fn own(db: &Connection, language: &str, bounds: Bounds) -> Result<Vec<Candidate>> {
    let cards: Vec<(String, String)> = db
        .prepare(
            "SELECT i.text,i.variety_id FROM drill_items i WHERE i.language_id=?1 AND i.archived=0
               AND NOT EXISTS(SELECT 1 FROM gym_lines l WHERE l.drill_item_id=i.id)
             ORDER BY i.rowid DESC LIMIT ?2",
        )?
        .query_map(params![language, CARDS], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<_>>()?;
    Ok(cards
        .into_iter()
        .filter(|(text, _)| bounds.fit(judge::parts(text).len()))
        .map(|(text, variety)| Candidate {
            text,
            variety,
            label: None,
            npc: None,
            own: true,
        })
        .collect())
}

/// Out of the learner's talks. Those come first that are still there in the voice of whoever said them.
fn from_talks(
    db: &Connection,
    learner: &str,
    language: &str,
    kind: GymKind,
    bounds: Bounds,
    dice: &mut Dice,
) -> Result<Vec<Candidate>> {
    let mut found = match kind {
        GymKind::Words => heard::words(db, learner, language)?,
        GymKind::Phrases | GymKind::Sentences => {
            heard::lines(db, learner, language, bounds, BTreeSet::new())?
        }
    };
    found.truncate(FROM_TALKS);
    let mut found = dice.shuffled(found);
    found.sort_by_key(|found| !found.said.as_ref().is_some_and(|said| said.voice));
    Ok(found
        .into_iter()
        .map(|found| Candidate {
            text: found.text,
            variety: found.variety,
            label: None,
            npc: found.said.map(|said| said.npc),
            own: false,
        })
        .collect())
}

/// Names of things: those in people's rooms, what the shop sells and the café serves, and what else the phrasebook names.
fn names(config: &Registry, context: &LanguageContext) -> Vec<(String, String)> {
    let (language, variety) = (&context.language_id, &context.variety_id);
    let book = config.phrasebook();
    let things = book.things.iter().filter_map(|thing| {
        let line = book.thing(language, variety, &thing.id)?;
        Some((line.text.clone(), thing.meaning.clone()))
    });
    let goods = config.village_templates().shop_items.iter();
    let goods = goods.filter_map(|item| {
        let name = book.name(language, variety, &item.id)?;
        Some((name.to_owned(), item.label.clone()))
    });
    let counter = config.cafe().counter(language, variety);
    let served = config.cafe().goods.iter().filter_map(|good| {
        let one = Wanted {
            good: &good.id,
            count: 1,
        };
        Some((counter?.say(&one)?.to_owned(), good.label.clone()))
    });
    things
        .chain(goods)
        .chain(served)
        .chain(phrases(config, context, |group| NAMING.contains(&group)))
        .collect()
}

/// The lines of some parts of the phrasebook that are whole as they are.
fn phrases<'c>(
    config: &'c Registry,
    context: &'c LanguageContext,
    wanted: impl Fn(&str) -> bool + 'c,
) -> impl Iterator<Item = (String, String)> + 'c {
    let book = config.phrasebook();
    book.phrases
        .iter()
        .filter(move |phrase| wanted(&phrase.group))
        .filter_map(move |phrase| {
            let line = book.line(&context.language_id, &context.variety_id, &phrase.id)?;
            Some((line.to_owned(), phrase.meaning.clone()))
        })
        .filter(|(text, meaning)| !text.contains(OPEN) && !meaning.contains(OPEN))
}

/// What came with the language.
fn with_the_language(
    db: &Connection,
    config: &Registry,
    learner: &str,
    context: &LanguageContext,
    kind: GymKind,
    bounds: Bounds,
    dice: &mut Dice,
) -> Result<Vec<Candidate>> {
    let named = match kind {
        GymKind::Words => names(config, context),
        GymKind::Phrases => phrases(config, context, |group| {
            group != COUNTING && !NAMING.contains(&group)
        })
        .collect(),
        GymKind::Sentences => Vec::new(),
    };
    let mut all: Vec<Candidate> = named
        .into_iter()
        .filter(|(text, _)| kind != GymKind::Words || NAME.fit(judge::parts(text).len()))
        .map(|(text, label)| Candidate {
            text,
            variety: context.variety_id.clone(),
            label: Some(label),
            npc: None,
            own: false,
        })
        .collect();
    // The phrases for the very beginning are short. Whole sentences come at the level of the learner first, and harder ones
    // only after those.
    let (sets, harder): (Vec<PracticeSet>, &[PracticeSet]) = match kind {
        GymKind::Words => (Vec::new(), &[]),
        GymKind::Phrases => (vec![PracticeSet::AbsoluteZero], &[]),
        GymKind::Sentences => (
            lines::sets(db, config, learner, context)?.to_vec(),
            &[PracticeSet::Intermediate, PracticeSet::Advanced],
        ),
    };
    let lines = |sets: &[PracticeSet]| -> Result<Vec<Candidate>> {
        let found = lines::with_the_language(config, context, sets, bounds, BTreeSet::new())?;
        let found = found.into_iter().map(|found| Candidate {
            text: found.text,
            variety: found.variety,
            label: None,
            npc: None,
            own: false,
        });
        Ok(found.collect())
    };
    all.extend(lines(&sets)?);
    let mut all = dice.shuffled(all);
    for set in harder {
        all.extend(dice.shuffled(lines(&[*set])?));
    }
    Ok(all)
}

pub(super) fn read(
    db: &Connection,
    config: &Registry,
    input: &GymPicksInput,
) -> Result<GymPicksView> {
    let learner = store::learner_id(db)?;
    let town = standing::stands(db, config, &learner, &input.village_id)?;
    let context = config.resolve_pair(
        &town.language,
        Some(&town.variety),
        &input.explanation,
        input.explanation_variety.as_deref(),
    )?;
    let lengths = &config.behavioral_shaping().gym.lengths;
    let bounds = |shortest: u32, longest: u32| Bounds {
        shortest: shortest as usize,
        longest: longest as usize,
    };
    let kind = input.kind;
    let bounds = match kind {
        GymKind::Words => WORD,
        GymKind::Phrases => bounds(lengths.short[0], lengths.short[1]),
        GymKind::Sentences => bounds(lengths.middle[0], lengths.long[1]),
    };
    // The same all day, and other ones tomorrow.
    let mut dice = Dice::of(&format!(
        "{}:{}:{}",
        input.village_id,
        kind.key(),
        standing::today(db)?
    ));
    let own = dice.shuffled(own(db, &town.language, bounds)?);
    let talks = from_talks(db, &learner, &town.language, kind, bounds, &mut dice)?;
    let language = with_the_language(db, config, &learner, &context, kind, bounds, &mut dice)?;

    // Lines that somebody has thrown out, here or in Practice, are not wanted here either.
    let mut seen: BTreeSet<String> = db
        .prepare(
            "SELECT view FROM gym_lines WHERE learner_id=?1 AND language_id=?2 AND (left_out=1 OR drill_item_id IS NULL)",
        )?
        .query_map([&learner, &town.language], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    let mut meanings = BTreeSet::new();
    let mut new = |one: &Candidate| {
        let same_meaning = one
            .label
            .as_ref()
            .is_some_and(|label| meanings.contains(&meaning(label)));
        if same_meaning || !seen.insert(matching_view(&one.text)) {
            return false;
        }
        meanings.extend(one.label.as_deref().map(meaning));
        true
    };
    // The learner's own first, then what people have said and what came with the language in turns.
    let mut own = own.into_iter();
    let mut chosen: Vec<Candidate> = own.by_ref().filter(&mut new).take(OWN).collect();
    let (mut talks, mut language) = (talks.into_iter(), language.into_iter());
    while chosen.len() < PICKS {
        let turn: Vec<Candidate> = [
            talks.by_ref().find(&mut new),
            language.by_ref().find(&mut new),
        ]
        .into_iter()
        .flatten()
        .collect();
        if turn.is_empty() {
            break;
        }
        chosen.extend(turn);
    }
    chosen.extend(own.filter(&mut new));
    chosen.truncate(PICKS);
    let picks = chosen.into_iter().map(|one| {
        let who = one.npc.map(|npc| speaker(db, config, &npc));
        Ok(GymPick {
            text: one.text,
            variety_id: one.variety,
            label: one.label,
            who: who.transpose()?.flatten(),
            own: one.own,
        })
    });
    Ok(GymPicksView {
        kind,
        picks: picks.collect::<Result<_>>()?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_parts_of_the_phrasebook_that_are_named_here_are_in_it() {
        let config = Registry::bundled().unwrap();
        let groups = &config.phrasebook().groups;
        for named in NAMING.iter().chain([&COUNTING]) {
            assert!(groups.iter().any(|group| group.id == *named), "{named}");
        }
        assert_eq!(meaning("A cat"), meaning("The cat"));
        assert_ne!(meaning("The cups"), meaning("A cup"));
    }
}
