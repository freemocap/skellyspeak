//! Bouts at the bags: what is boxed with, and which combinations are called out. What a bout comes to is in `results.rs`.
use super::super::standing::{self, Said};
use super::super::{challenge, heard, judge, meanings, missing, refuse};
use super::items::Item;
use super::{GymBoutView, GymKind, GymLineView, GymPickInput, GymStation, StartGymBoutInput};
use crate::configuration::Registry;
use crate::configuration::gym::{GymPolicy, PUNCHES};
use crate::drill::comparison::matching_view;
use crate::drill::previews::{DrillSource, valid_text};
use crate::drill::sessions;
use crate::learning::learner::pacing::record::Spot;
use crate::model::{AppError, ErrorCode, Result};
use crate::world::cards::{Card, all_of, card_of_all};
use crate::world::dice::Dice;
use crate::world::hardness::Hardness;
use crate::world::people::speaker;
use crate::world::{earnings, store};
use rusqlite::{Connection, OptionalExtension, params};
use std::collections::BTreeSet;
use std::ops::RangeInclusive;

/// What one to six is called stands in the phrasebook, under these names.
const NUMBERS: [&str; PUNCHES] = ["one", "two", "three", "four", "five", "six"];
/// So often the dice are thrown for the combinations of a bout, until everything comes up in them.
const THROWS: usize = 40;
/// So many things can be said in one go.
const MOST: usize = 40;

pub(super) struct Bout {
    pub id: String,
    pub village: Option<String>,
    pub language: String,
    pub session: String,
    pub station: GymStation,
    pub items: Vec<Item>,
    /// So many combinations make all of it, where there is an end to it. At the speed bag each word is one.
    pub combos: Option<u32>,
    /// What everything belongs to that is said in it. Each combination had a card of its own before there was one for all.
    card: Option<Card>,
    over: bool,
}

impl Bout {
    pub const COLUMNS: &'static str = "id,village_id,language_id,session_id,station,items_json,combos,drill_item_id,own_card,finished_at IS NOT NULL";

    pub fn read(r: &rusqlite::Row<'_>) -> rusqlite::Result<(Self, String)> {
        let station: String = r.get(4)?;
        let (card, own): (Option<String>, bool) = (r.get(7)?, r.get(8)?);
        Ok((
            Self {
                id: r.get(0)?,
                village: r.get(1)?,
                language: r.get(2)?,
                session: r.get(3)?,
                station: GymStation::parse(&station).unwrap_or(GymStation::Bag),
                items: Vec::new(),
                combos: r.get(6)?,
                card: card.map(|id| Card { id, own }),
                over: r.get(9)?,
            },
            r.get(5)?,
        ))
    }

    pub fn with_items((bout, items): (Self, String)) -> Result<Self> {
        Ok(Self {
            items: serde_json::from_str(&items)?,
            ..bout
        })
    }

    pub fn find(db: &Connection, learner: &str, id: &str) -> Result<Self> {
        let sql = format!(
            "SELECT {} FROM gym_bouts WHERE id=?1 AND learner_id=?2",
            Self::COLUMNS
        );
        db.query_row(&sql, [id, learner], Self::read)
            .optional()?
            .ok_or_else(|| missing("That bout could not be found."))
            .and_then(Self::with_items)
    }

    /// One that is still going on.
    pub fn open(db: &Connection, learner: &str, id: &str) -> Result<Self> {
        let bout = Self::find(db, learner, id)?;
        let left: bool = db.query_row(
            "SELECT ended_at IS NOT NULL FROM drill_sessions WHERE id=?1",
            [&bout.session],
            |r| r.get(0),
        )?;
        if bout.over || left {
            return Err(AppError::new(ErrorCode::Conflict, "That bout is over."));
        }
        Ok(bout)
    }

    /// The card that a recording of anything in it belongs to.
    pub fn card(&self) -> Result<&str> {
        let card = self.card.as_ref().map(|card| card.id.as_str());
        card.ok_or_else(|| missing("One of those cards is no longer there."))
    }

    /// Cards that were only made for it.
    pub fn own_cards(&self) -> impl Iterator<Item = &str> {
        let items = self.items.iter().filter(|item| item.own);
        let card = self.card.iter().filter(|card| card.own);
        let items = items.map(|item| item.item.as_str());
        items.chain(card.map(|card| card.id.as_str()))
    }

    /// The items that these numbers stand for.
    pub fn places(&self, numbers: &[u32]) -> Result<Vec<usize>> {
        let places: Vec<usize> = numbers.iter().map(|place| *place as usize).collect();
        if places.is_empty()
            || places.len() > MOST
            || places.iter().any(|place| *place >= self.items.len())
        {
            return Err(refuse("There is nothing at one of those numbers."));
        }
        Ok(places)
    }

    /// What there is to say at each place.
    pub fn texts(&self, db: &Connection) -> Result<Vec<String>> {
        self.items.iter().map(|item| item.text(db)).collect()
    }

    /// The things at these places have come up. Those that did for the first time get their cards.
    pub fn come_up(&mut self, db: &Connection, places: &[usize]) -> Result<()> {
        let mut new = false;
        for place in places {
            new |= self.items[*place].come_up(db, &self.language)?;
        }
        if new { self.keep_items(db) } else { Ok(()) }
    }

    /// Practice holds what is said next against this.
    pub fn expects<'t>(
        &self,
        db: &Connection,
        texts: impl IntoIterator<Item = &'t str>,
    ) -> Result<()> {
        if let Some(card) = self.card.as_ref().filter(|card| card.own) {
            db.execute(
                "UPDATE drill_items SET text=?2 WHERE id=?1",
                [&card.id, &all_of(texts)],
            )?;
        }
        Ok(())
    }

    /// Forgets everything that was ready and never came up.
    pub fn forget_the_rest(&mut self, db: &Connection) -> Result<()> {
        if self.items.iter().all(|item| item.waits.is_none()) {
            return Ok(());
        }
        for item in &mut self.items {
            item.waits = None;
        }
        self.keep_items(db)
    }

    fn keep_items(&self, db: &Connection) -> Result<()> {
        db.execute(
            "UPDATE gym_bouts SET items_json=?2 WHERE id=?1",
            [&self.id, &serde_json::to_string(&self.items)?],
        )?;
        Ok(())
    }
}

/// One to six, as somebody says it here who counts aloud.
fn numbers(config: &Registry, town: &standing::Town) -> Result<Vec<String>> {
    let book = config.phrasebook();
    NUMBERS
        .iter()
        .map(|number| book.line(&town.language, &town.variety, number))
        .map(|line| line.map(str::to_owned))
        .collect::<Option<_>>()
        .ok_or_else(|| refuse("Nobody can count in this language yet."))
}

/// So many of the last combinations say what can come now. There are other lines after about as many.
const LAST: u32 = 3;

/// The lines of the last combinations of a bout at the bag that is still going on, by the card that they are said into.
pub(super) fn called_last(db: &Connection, card: &str) -> Result<Option<Vec<String>>> {
    let sql = format!(
        "SELECT {} FROM gym_bouts WHERE drill_item_id=?1 AND station='bag' AND finished_at IS NULL",
        Bout::COLUMNS
    );
    let bout = db.query_row(&sql, [card], Bout::read).optional()?;
    let Some(bout) = bout.map(Bout::with_items).transpose()? else {
        return Ok(None);
    };
    let orders: Vec<String> = db
        .prepare("SELECT order_json FROM gym_combos WHERE bout_id=?1 ORDER BY nth DESC LIMIT ?2")?
        .query_map(params![bout.id, LAST], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    let texts = bout.texts(db)?;
    let mut lines: Vec<String> = Vec::new();
    for order in orders {
        let order: Vec<usize> = serde_json::from_str(&order)?;
        for text in order.iter().filter_map(|place| texts.get(*place)) {
            if !lines.contains(text) {
                lines.push(text.clone());
            }
        }
    }
    Ok(Some(lines))
}

/// So many combinations for a bout, easy ones first. Each is thrown from its own part of all there are, and as far as that is
/// possible every punch comes up in them. With fewer things than punches there is nothing on the last ones.
fn calls(policy: &GymPolicy, items: usize, many: usize, dice: &mut Dice) -> Vec<Vec<usize>> {
    let items = items.min(PUNCHES);
    let all: Vec<Vec<usize>> = policy
        .bag
        .combinations()
        .unwrap_or_default()
        .into_iter()
        .filter(|call| call.iter().all(|punch| *punch < items))
        .collect();
    if all.is_empty() {
        return Vec::new();
    }
    let mut best: (usize, Vec<Vec<usize>>) = (0, Vec::new());
    for _ in 0..THROWS {
        let mut calls: Vec<Vec<usize>> = Vec::with_capacity(many);
        for nth in 0..many {
            let (from, to) = (nth * all.len() / many, (nth + 1) * all.len() / many);
            let mut call = &all[from + dice.below(to.saturating_sub(from))];
            // Nobody is told the same twice in a row where there is something else.
            if calls.last() == Some(call) {
                call = &all[(from + 1) % all.len()];
            }
            calls.push(call.clone());
        }
        let there: BTreeSet<usize> = calls.iter().flatten().copied().collect();
        if best.1.is_empty() || there.len() > best.0 {
            best = (there.len(), calls);
        }
        if best.0 == items {
            break;
        }
    }
    best.1
}

/// Whether so many things can be boxed with at a station.
fn room(station: GymStation) -> Option<RangeInclusive<usize>> {
    match station {
        GymStation::Bar => None,
        GymStation::Bag => Some(2..=60),
        GymStation::SpeedBag => Some(4..=40),
    }
}

fn check(picks: &[GymPickInput], room: &RangeInclusive<usize>) -> Result<()> {
    if !room.contains(&picks.len()) {
        return Err(refuse(format!(
            "There is room for {} to {} here.",
            room.start(),
            room.end()
        )));
    }
    let mut seen = BTreeSet::new();
    for pick in picks {
        if !valid_text(&pick.text) || judge::parts(&pick.text).is_empty() {
            return Err(refuse("There is nothing to say in one of them."));
        }
        if !seen.insert(matching_view(&pick.text)) {
            return Err(refuse("One of them is there twice."));
        }
    }
    Ok(())
}

/// Everything that was picked, as the bout remembers it and as it is shown. Whoever has said one of them to the learner is still
/// known, and their voice as well.
fn ready(
    db: &Connection,
    config: &Registry,
    learner: &str,
    town: &standing::Town,
    input: &StartGymBoutInput,
) -> Result<Vec<(Item, GymLineView)>> {
    let messages = heard::told(db, learner, &town.language)?;
    let any = heard::Bounds {
        shortest: 1,
        longest: usize::MAX,
    };
    let names = heard::Names::of(db)?;
    let mut told = heard::lines_of(&messages, &names, any, BTreeSet::new());
    told.extend(heard::words_of(&messages));
    let spot = Spot {
        learner,
        language: &town.language,
        variety: &town.variety,
    };
    let hardness = Hardness::of(db, config, spot)?;
    let ready = input.picks.iter().map(|pick| {
        let found = told
            .iter()
            .find(|found| found.text == pick.text && found.variety == pick.variety_id);
        let context = config.resolve_pair(
            &town.language,
            Some(&pick.variety_id),
            &input.explanation,
            input.explanation_variety.as_deref(),
        )?;
        let source = found.map_or(DrillSource::Own, |found| found.source.clone());
        let hard = hardness.line(&pick.text).hardness;
        let item = Item::new(db, &context, &pick.text, source, hard)?;
        let mut line = Said {
            item: item.item.clone(),
            text: pick.text.clone(),
            variety: pick.variety_id.clone(),
            meaning: None,
            who: None,
            rested: false,
        };
        if let Some(found) = found {
            line.meaning = meanings::of(db, &input.explanation, found)?.text;
            if let Some(said) = &found.said {
                line.who = speaker(db, config, &said.npc)?;
            }
        }
        Ok((item, standing::line(db, config, line)?))
    });
    ready.collect()
}

pub(super) fn start(
    db: &Connection,
    config: &Registry,
    input: &StartGymBoutInput,
) -> Result<GymBoutView> {
    let learner = store::learner_id(db)?;
    let town = standing::stands(db, config, &learner, &input.village_id)?;
    let there = standing::equipment(db, Some(&input.village_id))?;
    let room = room(input.station)
        .filter(|_| there.contains(&input.station))
        .ok_or_else(|| refuse("That is not in this gym yet."))?;
    check(&input.picks, &room)?;
    challenge::check(input.challenge)?;
    let policy = &config.behavioral_shaping().gym;
    let many = input.combos.unwrap_or(policy.bag.combos);
    if !policy.bag.combos_to_choose.contains(&many) {
        return Err(refuse("A bout does not have that many combinations."));
    }
    let numbers = numbers(config, &town)?;
    // Whatever was going on ends with this, and pays before anything new begins.
    let session = sessions::begin(db, &town.language)?;
    earnings::settle(db, &learner, config)?;
    let id = uuid::Uuid::new_v4().to_string();
    let ready = ready(db, config, &learner, &town, input)?;
    let (items, views): (Vec<Item>, Vec<GymLineView>) = ready.into_iter().unzip();
    let context = config.resolve_pair(
        &town.language,
        Some(&input.picks[0].variety_id),
        &input.explanation,
        input.explanation_variety.as_deref(),
    )?;
    let all = card_of_all(db, &context, views.iter().map(|view| view.text.as_str()))?;
    let follows = challenge::follows(db, config, &learner, &town.language)?;
    let calls = match input.station {
        GymStation::Bag => calls(policy, items.len(), many as usize, &mut Dice::of(&id)),
        GymStation::Bar | GymStation::SpeedBag => Vec::new(),
    };
    let combos = match input.station {
        GymStation::SpeedBag => items.len(),
        GymStation::Bar | GymStation::Bag => calls.len(),
    };
    db.execute(
        "INSERT INTO gym_bouts(id,learner_id,village_id,language_id,session_id,station,kind,items_json,combos,drill_item_id,own_card,challenge,chosen)
         VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)",
        params![
            id,
            learner,
            input.village_id,
            town.language,
            session,
            input.station.key(),
            input.kind.key(),
            serde_json::to_string(&items)?,
            u32::try_from(combos).ok().filter(|combos| *combos > 0),
            all.id,
            all.own,
            input.challenge.unwrap_or(follows.at(input.station)),
            input.challenge.is_some(),
        ],
    )?;
    let place = |at: usize| u32::try_from(at).unwrap_or(u32::MAX);
    Ok(GymBoutView {
        id,
        session_id: session,
        item_id: all.id,
        station: input.station,
        kind: input.kind,
        items: views,
        numbers,
        calls: calls
            .into_iter()
            .map(|call| call.into_iter().map(place).collect())
            .collect(),
    })
}

impl GymKind {
    pub(super) fn key(self) -> &'static str {
        match self {
            Self::Words => "words",
            Self::Phrases => "phrases",
            Self::Sentences => "sentences",
            Self::Mixed => "mixed",
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn combinations_get_longer_and_everything_comes_up_in_them() {
        let config = Registry::bundled().unwrap();
        let policy = &config.behavioral_shaping().gym;
        for many in &policy.bag.combos_to_choose {
            for items in [2, 3, 4, 5, PUNCHES, 24, 60] {
                for seed in ["one bout", "another bout", "a third one"] {
                    let calls = calls(policy, items, *many as usize, &mut Dice::of(seed));
                    assert_eq!(calls.len(), *many as usize);
                    let there: BTreeSet<usize> = calls.iter().flatten().copied().collect();
                    let punches = (0..items.min(PUNCHES)).collect();
                    assert_eq!(there, punches, "{many} for {items} things, {seed}");
                    assert!(calls[0].len() <= 2 && calls.windows(2).all(|two| two[0] != two[1]));
                    assert!(calls[0].len() <= calls[calls.len() - 1].len());
                }
            }
        }
    }
}
