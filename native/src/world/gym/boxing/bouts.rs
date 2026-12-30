//! Bouts at the bags: what is boxed with, and which combinations are called out. What a bout comes to is in `results.rs`.
use super::super::{heard, judge, missing, refuse, standing};
use super::{GymBoutView, GymKind, GymPickInput, GymStation, StartGymBoutInput};
use crate::configuration::Registry;
use crate::configuration::gym::{GymPolicy, PUNCHES};
use crate::drill::comparison::matching_view;
use crate::drill::previews::{DrillSource, valid_text};
use crate::drill::sessions;
use crate::model::{AppError, ErrorCode, Result};
use crate::world::cards::card;
use crate::world::dice::Dice;
use crate::world::people::speaker;
use crate::world::{earnings, store};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use std::ops::RangeInclusive;

/// What one to six is called stands in the phrasebook, under these names.
const NUMBERS: [&str; PUNCHES] = ["one", "two", "three", "four", "five", "six"];
/// So often the dice are thrown for the combinations of a bout, until everything comes up in them.
const THROWS: usize = 40;

/// Something that is boxed with, as a bout remembers it.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub(super) struct Item {
    /// Its card in Practice, and whether that was only made for this.
    pub item: String,
    pub own: bool,
}

pub(super) struct Bout {
    pub id: String,
    pub village: Option<String>,
    pub language: String,
    pub session: String,
    pub station: GymStation,
    pub items: Vec<Item>,
    /// So many combinations make all of it, where there is an end to it.
    pub combos: Option<u32>,
    over: bool,
}

impl Bout {
    pub const COLUMNS: &'static str =
        "id,village_id,language_id,session_id,station,items_json,combos,finished_at IS NOT NULL";

    pub fn read(r: &rusqlite::Row<'_>) -> rusqlite::Result<(Self, String)> {
        let station: String = r.get(4)?;
        Ok((
            Self {
                id: r.get(0)?,
                village: r.get(1)?,
                language: r.get(2)?,
                session: r.get(3)?,
                station: GymStation::parse(&station).unwrap_or(GymStation::Bag),
                items: Vec::new(),
                combos: r.get(6)?,
                over: r.get(7)?,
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

    /// What there is to say at each place.
    pub fn texts(&self, db: &Connection) -> Result<Vec<String>> {
        let mut text = db.prepare("SELECT text FROM drill_items WHERE id=?1")?;
        self.items
            .iter()
            .map(|item| {
                text.query_row([&item.item], |r| r.get(0))
                    .optional()?
                    .ok_or_else(|| missing("One of those cards is no longer there."))
            })
            .collect()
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

/// The combinations of a bout for so many items, easy ones first. Each is thrown from its own part of all there are, and as
/// far as that is possible everything comes up in them.
fn calls(policy: &GymPolicy, items: usize, dice: &mut Dice) -> Vec<Vec<usize>> {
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
    let many = policy.bag.combos as usize;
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
        GymStation::Bag => Some(2..=PUNCHES),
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
    let numbers = numbers(config, &town)?;
    // Whatever was going on ends with this, and pays before anything new begins.
    let session = sessions::begin(db, &town.language)?;
    earnings::settle(db, &learner, config)?;
    let id = uuid::Uuid::new_v4().to_string();

    // Whoever has said one of them to the learner is still known, and their voice as well.
    let told = match input.kind {
        GymKind::Words => heard::words(db, &learner, &town.language)?,
        GymKind::Phrases | GymKind::Sentences => {
            let any = heard::Bounds {
                shortest: 1,
                longest: usize::MAX,
            };
            heard::lines(db, &learner, &town.language, any, BTreeSet::new())?
        }
    };
    let (mut items, mut views) = (Vec::new(), Vec::new());
    for pick in &input.picks {
        let said = told
            .iter()
            .find(|found| found.text == pick.text && found.variety == pick.variety_id);
        let context = config.resolve_pair(
            &town.language,
            Some(&pick.variety_id),
            &input.explanation,
            input.explanation_variety.as_deref(),
        )?;
        let source = said.map_or(DrillSource::Own, |found| found.source.clone());
        let card = card(db, &context, &pick.text, &source)?;
        let who = said
            .and_then(|found| found.said.as_ref())
            .map(|said| speaker(db, config, &said.npc))
            .transpose()?
            .flatten();
        views.push(standing::line(db, config, &card.id, who, false)?);
        items.push(Item {
            item: card.id,
            own: card.own,
        });
    }
    let policy = &config.behavioral_shaping().gym;
    let calls = match input.station {
        GymStation::Bag => calls(policy, items.len(), &mut Dice::of(&id)),
        GymStation::Bar | GymStation::SpeedBag => Vec::new(),
    };
    db.execute(
        "INSERT INTO gym_bouts(id,learner_id,village_id,language_id,session_id,station,kind,items_json,combos)
         VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)",
        params![
            id,
            learner,
            input.village_id,
            town.language,
            session,
            input.station.key(),
            input.kind.key(),
            serde_json::to_string(&items)?,
            u32::try_from(calls.len()).ok().filter(|calls| *calls > 0),
        ],
    )?;
    let place = |at: usize| u32::try_from(at).unwrap_or(u32::MAX);
    Ok(GymBoutView {
        id,
        session_id: session,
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
        for items in 2..=PUNCHES {
            for seed in ["one bout", "another bout", "a third one"] {
                let calls = calls(policy, items, &mut Dice::of(seed));
                assert_eq!(calls.len(), policy.bag.combos as usize);
                let there: BTreeSet<usize> = calls.iter().flatten().copied().collect();
                assert_eq!(there, (0..items).collect(), "{items} things, {seed}");
                assert!(calls[0].len() <= 2 && calls.windows(2).all(|two| two[0] != two[1]));
                assert!(calls[0].len() <= calls[calls.len() - 1].len());
            }
        }
    }
}
