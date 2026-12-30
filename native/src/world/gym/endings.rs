//! What a round at the bar comes to: its score and its medal, what it pays, and how long its lines rest after it.
use super::super::{earnings, snapshot, store};
use super::peeks;
use super::rounds::{Carried, Round};
use super::standing::{self, WHOLE_ROUND, today};
use super::{GymLineResult, GymMedal, GymResultView};
use crate::configuration::Registry;
use crate::configuration::gym::{GymPolicy, LAMPS};
use crate::drill::sessions;
use crate::model::Result;
use crate::world::board::games::{self, Done, Played, Word};
use rusqlite::{Connection, params};
use std::collections::BTreeMap;

impl GymMedal {
    fn key(self) -> &'static str {
        match self {
            Self::Bronze => "bronze",
            Self::Silver => "silver",
            Self::Gold => "gold",
        }
    }

    fn parse(key: &str) -> Option<Self> {
        [Self::Bronze, Self::Silver, Self::Gold]
            .into_iter()
            .find(|medal| medal.key() == key)
    }
}

/// The medal for a score, and what it pays.
fn medal(policy: &GymPolicy, score: u32) -> Option<(GymMedal, u32)> {
    let medals = &policy.medals;
    [
        (GymMedal::Gold, &medals.gold),
        (GymMedal::Silver, &medals.silver),
        (GymMedal::Bronze, &medals.bronze),
    ]
    .into_iter()
    .find(|(_, medal)| score >= medal.from_percent)
    .map(|(kind, medal)| (kind, medal.coins))
}

/// What the lifts of one line in one round add up to.
#[derive(Default)]
struct Sum {
    score: u32,
    lamps: u32,
    lifts: u32,
    coins: u32,
}

impl Sum {
    /// The middle of all times it could have been lifted.
    fn middle(&self, lifts: u32) -> u32 {
        middle(self.score, lifts)
    }
}

/// The middle of so many, to the nearest whole one.
pub(super) fn middle(sum: u32, of: u32) -> u32 {
    (sum + of / 2).checked_div(of).unwrap_or(0)
}

fn sums(db: &Connection, round: &str) -> Result<BTreeMap<i64, Sum>> {
    Ok(db
        .prepare(
            "SELECT line_id,SUM(score),SUM(lamps),COUNT(*),SUM(coins) FROM gym_lifts WHERE round_id=?1 GROUP BY line_id",
        )?
        .query_map([round], |r| {
            Ok((
                r.get(0)?,
                Sum {
                    score: r.get(1)?,
                    lamps: r.get(2)?,
                    lifts: r.get(3)?,
                    coins: r.get(4)?,
                },
            ))
        })?
        .collect::<rusqlite::Result<_>>()?)
}

/// Pays for every round that is over and has not paid yet, and lets its lines rest. One is over when its session of
/// Practice is, whoever ended that: the learner, another round, or the app that was closed.
pub(super) fn settle(db: &Connection, learner: &str, config: &Registry) -> Result<()> {
    let over = db
        .prepare(&format!(
            "SELECT {} FROM gym_rounds WHERE learner_id=?1 AND finished_at IS NULL
               AND EXISTS(SELECT 1 FROM drill_sessions s WHERE s.id=session_id AND s.ended_at IS NOT NULL)
             ORDER BY rowid",
            Round::COLUMNS
        ))?
        .query_map([learner], Round::read)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for round in over {
        end(db, learner, config, &Round::with_lines(round)?)?;
    }
    Ok(())
}

fn end(db: &Connection, learner: &str, config: &Registry, round: &Round) -> Result<()> {
    let policy = &config.behavioral_shaping().gym;
    let sums = sums(db, &round.id)?;
    let lifted: Vec<(&Carried, &Sum)> = round
        .lines
        .iter()
        .filter_map(|carried| Some((carried, sums.get(&carried.line)?)))
        .collect();
    let lamps: u32 = lifted.iter().map(|(_, sum)| sum.lamps).sum();
    let most = u32::try_from(round.lines.len()).unwrap_or(0) * round.lifts;
    let score = middle(lifted.iter().map(|(_, sum)| sum.score).sum(), most);
    let medal = medal(policy, score);
    let purse = peeks::paid(db, &round.id)?;
    // A line that was thrown out has still been lifted.
    let coins = sums.values().map(|sum| sum.coins).sum::<u32>()
        + medal.as_ref().map_or(0, |(_, coins)| *coins)
        + purse;
    let today = today(db)?;
    for (carried, sum) in lifted {
        rest(db, policy, round.lifts, carried, sum, today)?;
    }
    let medal = medal.map(|(medal, _)| medal);
    db.execute(
        "UPDATE gym_rounds SET score=?2,lamps=?3,medal=?4,coins=?5,purse_paid=?6,
           finished_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?1",
        params![
            round.id,
            score,
            lamps,
            medal.map(GymMedal::key),
            coins,
            purse
        ],
    )?;
    if coins > 0 {
        earnings::record(
            db,
            learner,
            config,
            earnings::Entry {
                village: round.village.as_deref(),
                delta: i64::from(coins),
                reason: "favor_completed",
                source_kind: "bonus_drop",
                source: &format!("gym:{}", round.id),
                details: serde_json::json!({ "kind": "gymRound", "medal": medal, "score": score, "purse": purse }),
            },
        )?;
    }
    let words = lifted_lines(db, policy, round, &sums)?;
    let played = Played {
        village: round.village.as_deref(),
        done: Done::Lifted {
            lines: u32::try_from(words.len()).unwrap_or(u32::MAX),
        },
        worth: score,
        words,
    };
    games::tell(db, learner, &played)
}

/// The lines that were lifted in a round, those that went worst first.
fn lifted_lines(
    db: &Connection,
    policy: &GymPolicy,
    round: &Round,
    sums: &BTreeMap<i64, Sum>,
) -> Result<Vec<Word>> {
    let mut said = db.prepare(
        "SELECT i.text,l.npc_id FROM gym_lines l LEFT JOIN drill_items i ON i.id=l.drill_item_id WHERE l.id=?1",
    )?;
    let mut lines = Vec::with_capacity(sums.len());
    for (line, sum) in sums {
        let (text, npc): (Option<String>, Option<String>) =
            said.query_row([line], |r| Ok((r.get(0)?, r.get(1)?)))?;
        let score = sum.middle(round.lifts);
        let word = Word {
            text: text.unwrap_or_default(),
            npc,
            hard: score < policy.longer_rest_from_percent,
        };
        lines.push((score, word));
    }
    lines.sort_by_key(|(score, _)| *score);
    Ok(lines.into_iter().map(|(_, word)| word).collect())
}

/// Only a rested line moves on. One that was lifted every time around rests longer from time to time, as long as it goes
/// well. Any other is there again tomorrow.
fn rest(
    db: &Connection,
    policy: &GymPolicy,
    lifts: u32,
    carried: &Carried,
    sum: &Sum,
    today: i64,
) -> Result<()> {
    if !carried.rested {
        return Ok(());
    }
    let step: u32 = db.query_row(
        "SELECT step FROM gym_lines WHERE id=?1",
        [carried.line],
        |r| r.get(0),
    )?;
    let longest = u32::try_from(policy.rest_days.len()).unwrap_or(u32::MAX);
    let (step, days) = if sum.lifts < lifts {
        (step, policy.rest_days[0])
    } else {
        let score = sum.middle(lifts);
        let step = if score >= policy.longer_rest_from_percent {
            (step + 1).min(longest)
        } else if score >= policy.same_rest_from_percent {
            step.max(1)
        } else {
            0
        };
        let days = policy.rest_days[step.saturating_sub(1) as usize];
        (step, days)
    };
    db.execute(
        "UPDATE gym_lines SET step=?2,rested_on=?3 WHERE id=?1",
        params![carried.line, step, today + i64::from(days)],
    )?;
    Ok(())
}

pub(super) fn finish(
    db: &Connection,
    session: &str,
    config: &Registry,
    id: &str,
) -> Result<GymResultView> {
    let learner = store::learner_id(db)?;
    let round = Round::find(db, &learner, id)?;
    sessions::close(db, &round.session, "left")?;
    earnings::settle(db, &learner, config)?;
    let (score, kind, coins, purse): (u32, Option<String>, u32, u32) = db.query_row(
        "SELECT score,medal,coins,purse_paid FROM gym_rounds WHERE id=?1",
        [id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
    )?;
    // The first round has nothing to be better than.
    let before: Option<u32> = db.query_row(
        &format!(
            "SELECT MAX(score) FROM gym_rounds WHERE learner_id=?1 AND language_id=?2 AND score>0 AND {WHOLE_ROUND}
               AND rowid<(SELECT rowid FROM gym_rounds WHERE id=?3)"
        ),
        [&learner, &round.language, &round.id],
        |r| r.get(0),
    )?;
    let whole: bool = db.query_row(
        &format!("SELECT {WHOLE_ROUND} FROM gym_rounds WHERE id=?1"),
        [&round.id],
        |r| r.get(0),
    )?;
    let sums = sums(db, id)?;
    let lifts: u32 = sums.values().map(|sum| sum.coins).sum();
    let today = today(db)?;
    let mut lines = Vec::with_capacity(round.lines.len());
    for carried in &round.lines {
        let (item_id, rests, from_memory): (Option<String>, i64, bool) = db.query_row(
            "SELECT drill_item_id,MAX(COALESCE(rested_on,0)-?3,0),
                    EXISTS(SELECT 1 FROM gym_lifts f WHERE f.line_id=l.id AND f.round_id=?2 AND f.covered=f.words AND f.lamps=?4)
                    AND NOT EXISTS(SELECT 1 FROM gym_lifts f JOIN gym_rounds r ON r.id=f.round_id
                      WHERE f.line_id=l.id AND f.covered=f.words AND f.lamps=?4
                        AND r.rowid<(SELECT rowid FROM gym_rounds WHERE id=?2))
             FROM gym_lines l WHERE l.id=?1",
            params![carried.line, id, today, LAMPS],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )?;
        let Some(item_id) = item_id else {
            continue;
        };
        lines.push(GymLineResult {
            item_id,
            score: sums
                .get(&carried.line)
                .map_or(0, |sum| sum.middle(round.lifts)),
            best: standing::best(db, config, carried.line)?.0,
            rests_days: u32::try_from(rests).unwrap_or(0),
            from_memory,
        });
    }
    Ok(GymResultView {
        snapshot: snapshot::read_world_snapshot(db, session, config)?,
        gym: standing::view(
            db,
            config,
            &learner,
            round.village.as_deref(),
            &round.language,
        )?,
        score,
        medal: kind.as_deref().and_then(GymMedal::parse),
        coins,
        medal_coins: coins - lifts - purse,
        purse,
        record: whole && before.is_some_and(|before| score > before),
        lines,
    })
}
