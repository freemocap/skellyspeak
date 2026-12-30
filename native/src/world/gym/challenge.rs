//! How hard it should be now at each station. That follows from the rounds and bouts that are over, and is worked out whenever
//! somebody asks. What counts is whether something came off without help. Where a word was opened or a line heard once more it says
//! nothing that it came off, and neither does it where it was far easier than what was wanted, or that something far harder did not.
use super::super::games::{Played, climb};
use super::rounds::Carried;
use super::{GymFollows, GymStation, refuse};
use crate::configuration::Registry;
use crate::model::Result;
use rusqlite::{Connection, params};
use serde::Deserialize;

/// So many rounds are looked at, the newest of them.
const ROUNDS: u32 = 60;
/// With fewer things than this a round says nothing.
const ENOUGH: u32 = 4;
/// What is so much easier or harder than what was wanted says nothing about that.
const FAR: u8 = 20;

/// Whether somebody can have wanted it that hard.
pub(super) fn check(wanted: Option<u8>) -> Result<()> {
    if wanted.is_some_and(|wanted| wanted > 100) {
        return Err(refuse("Nothing is harder than 100."));
    }
    Ok(())
}

/// What came of the things of one round.
struct Tally {
    challenge: u8,
    chosen: bool,
    came: u32,
    missed: u32,
}

impl Tally {
    fn new(challenge: u8, chosen: bool) -> Self {
        Self {
            challenge,
            chosen,
            came: 0,
            missed: 0,
        }
    }

    fn count(&mut self, came: bool, helped: bool, hardness: Option<u8>) {
        let hardness = hardness.unwrap_or(self.challenge);
        if came {
            let far_easier = hardness.saturating_add(FAR) < self.challenge;
            self.came += u32::from(!helped && !far_easier);
        } else {
            let far_harder = hardness > self.challenge.saturating_add(FAR);
            self.missed += u32::from(!far_harder);
        }
    }

    fn played(&self) -> Option<Played> {
        let all = self.came + self.missed;
        (all >= ENOUGH).then(|| Played {
            challenge: self.challenge,
            chosen: self.chosen,
            came_off: self.came * 100 / all,
        })
    }
}

fn rounds_at_the_bar(
    db: &Connection,
    learner: &str,
    language: &str,
    from_percent: u32,
) -> Result<Vec<Played>> {
    let rounds: Vec<(String, u8, bool, String)> = db
        .prepare(
            "SELECT id,challenge,chosen,lines_json FROM gym_rounds
             WHERE learner_id=?1 AND language_id=?2 AND finished_at IS NOT NULL AND challenge IS NOT NULL
             ORDER BY started_at DESC,id LIMIT ?3",
        )?
        .query_map(params![learner, language, ROUNDS], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
        })?
        .collect::<rusqlite::Result<_>>()?;
    let mut lifts = db.prepare(
        "SELECT f.line_id,f.score,EXISTS(SELECT 1 FROM gym_peeks p WHERE p.round_id=f.round_id AND p.line_id=f.line_id AND p.nth=f.nth
           AND p.peeked_at<=f.lifted_at) FROM gym_lifts f WHERE f.round_id=?1",
    )?;
    let mut played = Vec::with_capacity(rounds.len());
    for (id, challenge, chosen, lines) in rounds.into_iter().rev() {
        let lines: Vec<Carried> = serde_json::from_str(&lines)?;
        let mut tally = Tally::new(challenge, chosen);
        let mut lifts = lifts.query([&id])?;
        while let Some(r) = lifts.next()? {
            let (line, score, helped): (i64, u32, bool) = (r.get(0)?, r.get(1)?, r.get(2)?);
            let carried = lines.iter().find(|carried| carried.line == line);
            let hardness = carried.and_then(|carried| carried.hardness);
            tally.count(score >= from_percent, helped, hardness);
        }
        played.extend(tally.played());
    }
    Ok(played)
}

/// How hard something was that is boxed with.
#[derive(Deserialize)]
struct Boxed {
    hardness: Option<u8>,
}

fn bouts(
    db: &Connection,
    learner: &str,
    language: &str,
    station: GymStation,
    from_percent: u32,
) -> Result<Vec<Played>> {
    let bouts: Vec<(String, u8, bool, String)> = db
        .prepare(
            "SELECT id,challenge,chosen,items_json FROM gym_bouts
             WHERE learner_id=?1 AND language_id=?2 AND station=?3 AND finished_at IS NOT NULL AND challenge IS NOT NULL
             ORDER BY started_at DESC,id LIMIT ?4",
        )?
        .query_map(params![learner, language, station.key(), ROUNDS], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
        })?
        .collect::<rusqlite::Result<_>>()?;
    let mut combos = db.prepare(
        "SELECT order_json,hits_json,seconds IS NOT NULL FROM gym_combos WHERE bout_id=?1 ORDER BY nth",
    )?;
    let mut played = Vec::with_capacity(bouts.len());
    for (id, challenge, chosen, items) in bouts.into_iter().rev() {
        let items: Vec<Boxed> = serde_json::from_str(&items)?;
        let hardness = |place: usize| items.get(place).and_then(|item| item.hardness);
        let mut tally = Tally::new(challenge, chosen);
        let mut there = vec![false; items.len()];
        let mut combos = combos.query([&id])?;
        while let Some(r) = combos.next()? {
            let (order, hits, timed): (String, Option<String>, bool) =
                (r.get(0)?, r.get(1)?, r.get(2)?);
            let order: Vec<usize> = serde_json::from_str(&order)?;
            // What nobody could make out is no mistake. At the speed bag something else was said then, and that took its time.
            let hits: Vec<u32> = match hits {
                Some(hits) => serde_json::from_str(&hits)?,
                None if timed => vec![0; order.len()],
                None => continue,
            };
            for (place, hit) in order.into_iter().zip(hits) {
                tally.count(hit >= from_percent, false, hardness(place));
                if let Some(there) = there.get_mut(place) {
                    *there = true;
                }
            }
        }
        // One word comes after the other there, so whoever has said a later one had nothing to say to this one.
        if station == GymStation::SpeedBag {
            let last = there.iter().rposition(|there| *there).unwrap_or(0);
            for place in (0..last).filter(|place| !there[*place]) {
                tally.count(false, false, hardness(place));
            }
        }
        played.extend(tally.played());
    }
    Ok(played)
}

pub(super) fn follows(
    db: &Connection,
    config: &Registry,
    learner: &str,
    language: &str,
) -> Result<GymFollows> {
    let policy = &config.behavioral_shaping().gym;
    let (challenge, from) = (&policy.challenge, policy.holds_from_percent);
    let begins = &challenge.begins_at;
    let bag = |station, begins| -> Result<u8> {
        let bouts = bouts(db, learner, language, station, from)?;
        Ok(climb(challenge, begins, &bouts))
    };
    let bar = rounds_at_the_bar(db, learner, language, from)?;
    Ok(GymFollows {
        bar: climb(challenge, begins.bar, &bar),
        bag: bag(GymStation::Bag, begins.bag)?,
        speed_bag: bag(GymStation::SpeedBag, begins.speed_bag)?,
    })
}

impl GymFollows {
    pub(super) fn at(self, station: GymStation) -> u8 {
        match station {
            GymStation::Bar => self.bar,
            GymStation::Bag => self.bag,
            GymStation::SpeedBag => self.speed_bag,
        }
    }
}
