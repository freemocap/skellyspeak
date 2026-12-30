//! What stands in the gym of a village, and how things are there.
use super::super::games::town_with;
use super::super::store;
use super::{
    GymLength, GymLineView, GymMedals, GymStation, GymView, GymWord, challenge, judge, lines,
    refuse,
};
use crate::configuration::Registry;
use crate::configuration::gym::{GymPolicy, LAMPS};
use crate::configuration::world::LocationRole;
use crate::model::Result;
use crate::world::people::Speaker;
use rusqlite::{Connection, params};

pub(super) use super::super::games::{Town, today};

/// Whether there is a gym in a village of the learner's, and which language is spoken there.
pub(super) fn stands(
    db: &Connection,
    config: &Registry,
    learner: &str,
    village: &str,
) -> Result<Town> {
    town_with(db, config, learner, village, LocationRole::Gym)?
        .ok_or_else(|| refuse("There is no gym here yet."))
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

/// Rounds at the bar in which four fifths of everything had its turn, as a condition on `gym_rounds`. What somebody has broken off
/// is paid as well, but it is not the best that they can do.
pub(super) const WHOLE_ROUND: &str = "(SELECT COUNT(*) FROM gym_lifts f WHERE f.round_id=gym_rounds.id)*5>=json_array_length(lines_json)*lifts_per_line*4";

/// The same for bouts, on `gym_bouts`. One without an end is whole once it was as long as the shortest that has one.
pub(super) fn whole_bout(policy: &GymPolicy) -> String {
    format!(
        "(SELECT COUNT(*) FROM gym_combos c WHERE c.bout_id=gym_bouts.id)*5
           >=COALESCE(combos,CASE station WHEN 'bag' THEN {} ELSE {} END)*4",
        policy.bag.combos_to_choose[0], policy.speed_bag.words_to_choose[0]
    )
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
        &format!(
            "SELECT COUNT(*),COUNT(*) FILTER (WHERE medal='bronze'),COUNT(*) FILTER (WHERE medal='silver'),
                    COUNT(*) FILTER (WHERE medal='gold'),MAX(score) FILTER (WHERE score>0 AND {WHOLE_ROUND})
             FROM gym_rounds WHERE learner_id=?1 AND language_id=?2 AND finished_at IS NOT NULL"
        ),
        [learner, language],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
    )?;
    let whole = whole_bout(&config.behavioral_shaping().gym);
    let (bouts, best_bag, best_speed) = db.query_row(
        &format!(
            "SELECT COUNT(*) FILTER (WHERE score>0),
                    MAX(score) FILTER (WHERE score>0 AND station='bag' AND {whole}),
                    MAX(words_per_minute) FILTER (WHERE words_per_minute>0 AND station='speed_bag' AND {whole})
             FROM gym_bouts WHERE learner_id=?1 AND language_id=?2 AND finished_at IS NOT NULL"
        ),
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
        follows: challenge::follows(db, config, learner, language)?,
    })
}

pub(super) fn read(db: &Connection, config: &Registry, village: &str) -> Result<GymView> {
    let learner = store::learner_id(db)?;
    let town = stands(db, config, &learner, village)?;
    view(db, config, &learner, Some(village), &town.language)
}

/// Where the parts of a text stand in it.
pub(in crate::world) fn words(text: &str) -> Vec<GymWord> {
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

/// Something that is said in the gym.
pub(super) struct Said {
    /// Its card in Practice.
    pub item: String,
    pub text: String,
    pub variety: String,
    pub meaning: Option<String>,
    pub who: Option<Speaker>,
    pub rested: bool,
}

/// The same with all that is known of it from before.
pub(super) fn line(db: &Connection, config: &Registry, said: Said) -> Result<GymLineView> {
    let known: Option<(i64, bool)> = {
        let mut lines =
            db.prepare("SELECT id,rested_on IS NULL FROM gym_lines WHERE drill_item_id=?1")?;
        let mut rows = lines.query([&said.item])?;
        rows.next()?
            .map(|r| Ok::<_, rusqlite::Error>((r.get(0)?, r.get(1)?)))
            .transpose()?
    };
    let (best, held) = match known {
        Some((line, _)) => best(db, config, line)?,
        None => (None, 0),
    };
    Ok(GymLineView {
        item_id: said.item,
        words: words(&said.text),
        text: said.text,
        variety_id: said.variety,
        meaning: said.meaning,
        who: said.who,
        rested: said.rested,
        fresh: known.is_some_and(|(_, never)| never),
        best,
        held,
    })
}
