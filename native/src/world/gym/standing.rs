//! What stands in the gym of a village, and how things are there.
use super::super::{guests, store};
use super::{
    GymLength, GymLineView, GymMedals, GymStation, GymView, GymWord, judge, lines, refuse,
};
use crate::configuration::Registry;
use crate::configuration::gym::LAMPS;
use crate::configuration::world::LocationRole;
use crate::model::Result;
use crate::world::people::Speaker;
use rusqlite::{Connection, params};

pub(super) struct Town {
    pub language: String,
    pub variety: String,
}

/// The learner's day, which is the same as everywhere else in a village.
pub(super) fn today(db: &Connection) -> Result<i64> {
    Ok(db.query_row(guests::DAY, [], |r| r.get(0))?)
}

/// Whether there is a gym in a village of the learner's, and which language is spoken there.
pub(super) fn stands(
    db: &Connection,
    config: &Registry,
    learner: &str,
    village: &str,
) -> Result<Town> {
    store::village_exists(db, learner, village)?;
    let built: Vec<String> = db
        .prepare("SELECT archetype_id FROM village_buildings WHERE village_id=?1 AND tier>0")?
        .query_map([village], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    let is_gym = |id: &String| {
        let place = config.village_templates().archetype(id);
        place.is_some_and(|place| place.role == LocationRole::Gym)
    };
    if !built.iter().any(is_gym) {
        return Err(refuse("There is no gym here yet."));
    }
    Ok(db.query_row(
        "SELECT language_id,variety_id FROM villages WHERE id=?1",
        [village],
        |r| {
            Ok(Town {
                language: r.get(0)?,
                variety: r.get(1)?,
            })
        },
    )?)
}

impl GymStation {
    pub(super) fn key(self) -> &'static str {
        match self {
            Self::Bar => "bar",
            Self::Bag => "bag",
            Self::SpeedBag => "speed_bag",
        }
    }

    pub(super) fn parse(key: &str) -> Option<Self> {
        [Self::Bar, Self::Bag, Self::SpeedBag]
            .into_iter()
            .find(|station| station.key() == key)
    }
}

/// What one can train at in the gym of a village, the bar first and the rest in the order in which it is offered.
pub(super) fn equipment(db: &Connection, village: Option<&str>) -> Result<Vec<GymStation>> {
    let added: Vec<String> = db
        .prepare("SELECT station FROM gym_equipment WHERE village_id=?1")?
        .query_map([village], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    let mut stations: Vec<GymStation> = std::iter::once(GymStation::Bar)
        .chain(added.iter().filter_map(|key| GymStation::parse(key)))
        .collect();
    stations.sort();
    Ok(stations)
}

/// How things are for a language, and what stands in the gym of this village.
pub(super) fn view(
    db: &Connection,
    config: &Registry,
    learner: &str,
    village: Option<&str>,
    language: &str,
) -> Result<GymView> {
    let today = today(db)?;
    let (rested, resting, next): (u32, u32, Option<i64>) = db.query_row(
        "SELECT COUNT(*) FILTER (WHERE l.rested_on<=?3),COUNT(*) FILTER (WHERE l.rested_on>?3),
                MIN(l.rested_on) FILTER (WHERE l.rested_on>?3)
         FROM gym_lines l JOIN drill_items i ON i.id=l.drill_item_id AND i.archived=0
         WHERE l.learner_id=?1 AND l.language_id=?2 AND l.left_out=0",
        params![learner, language, today],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;
    let from_memory = db.query_row(
        "SELECT COUNT(DISTINCT f.line_id) FROM gym_lifts f JOIN gym_lines l ON l.id=f.line_id
         WHERE l.learner_id=?1 AND l.language_id=?2 AND f.covered=f.words AND f.lamps=?3",
        params![learner, language, LAMPS],
        |r| r.get(0),
    )?;
    let (rounds, bronze, silver, gold, best_round) = db.query_row(
        "SELECT COUNT(*),COUNT(*) FILTER (WHERE medal='bronze'),COUNT(*) FILTER (WHERE medal='silver'),
                COUNT(*) FILTER (WHERE medal='gold'),MAX(score) FILTER (WHERE score>0)
         FROM gym_rounds WHERE learner_id=?1 AND language_id=?2 AND finished_at IS NOT NULL",
        [learner, language],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
    )?;
    let (bouts, best_bag, best_speed) = db.query_row(
        "SELECT COUNT(*) FILTER (WHERE score>0),MAX(score) FILTER (WHERE score>0 AND station='bag'),
                MAX(words_per_minute) FILTER (WHERE words_per_minute>0 AND station='speed_bag')
         FROM gym_bouts WHERE learner_id=?1 AND language_id=?2 AND finished_at IS NOT NULL",
        [learner, language],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;
    // Lines that were put into a round and never lifted there are as new as those that nobody has looked at.
    let waiting: u32 = db.query_row(
        "SELECT COUNT(*) FROM gym_lines l JOIN drill_items i ON i.id=l.drill_item_id AND i.archived=0
         WHERE l.learner_id=?1 AND l.language_id=?2 AND l.left_out=0 AND l.rested_on IS NULL",
        [learner, language],
        |r| r.get(0),
    )?;
    let fresh = lines::never_lifted(db, config, learner, language, GymLength::Any)?.len();
    Ok(GymView {
        language_id: language.to_owned(),
        rested,
        resting,
        fresh: waiting.saturating_add(u32::try_from(fresh).unwrap_or(u32::MAX)),
        rested_in_days: next
            .filter(|_| rested == 0)
            .and_then(|day| u32::try_from(day - today).ok()),
        from_memory,
        rounds,
        medals: GymMedals {
            bronze,
            silver,
            gold,
        },
        equipment: equipment(db, village)?,
        best_round,
        bouts,
        best_bag,
        best_speed,
    })
}

pub(super) fn read(db: &Connection, config: &Registry, village: &str) -> Result<GymView> {
    let learner = store::learner_id(db)?;
    let town = stands(db, config, &learner, village)?;
    view(db, config, &learner, Some(village), &town.language)
}

/// Where the parts of a text stand in it.
pub(super) fn words(text: &str) -> Vec<GymWord> {
    let units = |bytes: usize| u32::try_from(text[..bytes].encode_utf16().count()).unwrap_or(0);
    judge::parts(text)
        .iter()
        .map(|part| GymWord {
            start: units(part.start),
            end: units(part.end),
        })
        .collect()
}

/// How well a line was lifted at its best, and with how many words covered at most when it held.
pub(super) fn best(db: &Connection, config: &Registry, line: i64) -> Result<(Option<u32>, u32)> {
    let holds = config.behavioral_shaping().gym.holds_from_percent;
    Ok(db.query_row(
        "SELECT MAX(score),COALESCE(MAX(covered) FILTER (WHERE score>=?2),0) FROM gym_lifts WHERE line_id=?1",
        params![line, holds],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?)
}

/// A card of Practice as it is said in the gym.
pub(super) fn line(
    db: &Connection,
    config: &Registry,
    item: &str,
    who: Option<Speaker>,
    rested: bool,
) -> Result<GymLineView> {
    let (text, variety_id): (String, String) = db.query_row(
        "SELECT text,variety_id FROM drill_items WHERE id=?1",
        [item],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let known: Option<(i64, bool)> = {
        let mut lines =
            db.prepare("SELECT id,rested_on IS NULL FROM gym_lines WHERE drill_item_id=?1")?;
        let mut rows = lines.query([item])?;
        rows.next()?
            .map(|r| Ok::<_, rusqlite::Error>((r.get(0)?, r.get(1)?)))
            .transpose()?
    };
    let (best, held) = match known {
        Some((line, _)) => best(db, config, line)?,
        None => (None, 0),
    };
    Ok(GymLineView {
        item_id: item.to_owned(),
        words: words(&text),
        variety_id,
        who,
        rested,
        fresh: known.is_some_and(|(_, never)| never),
        best,
        held,
        text,
    })
}
