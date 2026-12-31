//! Rounds on a square: who was pressed, and what it paid. What is said in one comes from `waiting.rs`.
use super::waiting::Ready;
use super::{PickSquarePersonInput, SquarePickedView, SquareResultView, SquareView, challenge};
use crate::configuration::Registry;
use crate::configuration::square::SquarePolicy;
use crate::configuration::world::LocationRole;
use crate::drill::sessions;
use crate::model::{AppError, ErrorCode, Result};
use crate::world::board::games::{self, Done, Played, Word};
use crate::world::games::{Town, missing, refuse, town_with};
use crate::world::{earnings, snapshot, store};
use rusqlite::{Connection, OptionalExtension, Row, params};

/// How hard the next one is only follows from a round in which so many people were looked for by ear.
const ENOUGH_BY_EAR: u32 = 4;

/// Whether one can go onto the square of a village of the learner's, and what is spoken there.
pub(super) fn stands(
    db: &Connection,
    config: &Registry,
    learner: &str,
    village: &str,
) -> Result<Town> {
    town_with(db, config, learner, village, LocationRole::Plaza)?
        .ok_or_else(|| refuse("Brambles still have this square."))
}

/// What each round has come to, with what it pays for finding everybody at once and without what a record pays.
const CAME_TO: &str = "SELECT r.rowid AS nth,(SELECT COALESCE(SUM(c.coins),0)+CASE WHEN COUNT(*)>0 AND COUNT(*)=COUNT(c.found_at) FILTER (WHERE c.misses=0) THEN ?3 ELSE 0 END
       FROM square_calls c WHERE c.round_id=r.id) AS coins
     FROM square_rounds r WHERE r.learner_id=?1 AND r.language_id=?2 AND r.finished_at IS NOT NULL";

fn all_at_once(config: &Registry) -> u32 {
    config.behavioral_shaping().square.coins.all_at_once
}

fn view(db: &Connection, config: &Registry, learner: &str, town: &Town) -> Result<SquareView> {
    let (rounds, best): (u32, Option<u32>) = db.query_row(
        &format!("SELECT COUNT(*),MAX(coins) FROM ({CAME_TO}) WHERE coins>0"),
        params![learner, town.language, all_at_once(config)],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    Ok(SquareView {
        language_id: town.language.clone(),
        follows: challenge::follows(db, config, learner, town)?,
        rounds,
        best,
    })
}

pub(super) fn read(db: &Connection, config: &Registry, village: &str) -> Result<SquareView> {
    let learner = store::learner_id(db)?;
    let town = stands(db, config, &learner, village)?;
    view(db, config, &learner, &town)
}

pub(super) fn begin(db: &Connection, config: &Registry, ready: &Ready) -> Result<()> {
    let learner = store::learner_id(db)?;
    let town = stands(db, config, &learner, &ready.village)?;
    let view = &ready.view;
    if town.language != view.language_id {
        return Err(refuse("Something else is spoken there by now."));
    }
    // Whatever was going on ends with this, and pays before anything new begins.
    let session = sessions::begin(db, &town.language)?;
    earnings::settle(db, &learner, config)?;
    db.execute(
        "INSERT INTO square_rounds(id,learner_id,village_id,language_id,session_id,challenge,chosen) VALUES(?1,?2,?3,?4,?5,?6,?7)",
        params![
            view.id,
            learner,
            ready.village,
            town.language,
            session,
            view.challenge,
            ready.chosen,
        ],
    )?;
    let mut call = db.prepare(
        "INSERT INTO square_calls(round_id,nth,npc_id,text,person) VALUES(?1,?2,(SELECT id FROM village_npcs WHERE id=?3),?4,?5)",
    )?;
    for one in &view.calls {
        call.execute(params![
            view.id,
            one.nth,
            one.who.npc_id,
            one.text,
            one.person
        ])?;
    }
    Ok(())
}

struct Round {
    id: String,
    village: Option<String>,
    language: String,
    session: String,
    over: bool,
    challenge: u8,
}

impl Round {
    const COLUMNS: &'static str =
        "id,village_id,language_id,session_id,finished_at IS NOT NULL,challenge";

    fn read(r: &Row<'_>) -> rusqlite::Result<Self> {
        Ok(Self {
            id: r.get(0)?,
            village: r.get(1)?,
            language: r.get(2)?,
            session: r.get(3)?,
            over: r.get(4)?,
            challenge: r.get(5)?,
        })
    }

    fn find(db: &Connection, learner: &str, id: &str) -> Result<Self> {
        let sql = format!(
            "SELECT {} FROM square_rounds WHERE id=?1 AND learner_id=?2",
            Self::COLUMNS
        );
        db.query_row(&sql, [id, learner], Self::read)
            .optional()?
            .ok_or_else(|| missing("That round could not be found."))
    }

    /// One that is still going on.
    fn open(db: &Connection, learner: &str, id: &str) -> Result<Self> {
        let round = Self::find(db, learner, id)?;
        let left: bool = db.query_row(
            "SELECT ended_at IS NOT NULL FROM drill_sessions WHERE id=?1",
            [&round.session],
            |r| r.get(0),
        )?;
        if round.over || left {
            return Err(AppError::new(ErrorCode::Conflict, "That round is over."));
        }
        Ok(round)
    }
}

pub(super) fn pick(
    db: &Connection,
    config: &Registry,
    input: &PickSquarePersonInput,
) -> Result<SquarePickedView> {
    let learner = store::learner_id(db)?;
    let round = Round::open(db, &learner, &input.round_id)?;
    let call: Option<(u32, u32, u32, bool, bool)> = db
        .query_row(
            "SELECT person,misses,coins,read,found_at IS NOT NULL FROM square_calls WHERE round_id=?1 AND nth=?2",
            params![round.id, input.nth],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )
        .optional()?;
    let (person, misses, coins, read, found) =
        call.ok_or_else(|| missing("Nobody is looking for anybody by that number."))?;
    // Whoever was found stays so, however often that is said.
    if found {
        return Ok(SquarePickedView { right: true, coins });
    }
    let right = person == input.person;
    let policy = &config.behavioral_shaping().square;
    let pays = &policy.coins;
    let at_once = policy.steps[policy.step(round.challenge)].at_once;
    // Whoever reads knows all of it as soon as it begins, so being early only counts by ear.
    let early = right && misses == 0 && input.early && !input.read && !read;
    let coins = match (right, misses) {
        (false, _) => 0,
        (true, 0) => at_once + if early { pays.early } else { 0 },
        (true, _) => pays.later,
    };
    let seconds = input.seconds.is_finite().then(|| input.seconds.max(0.0));
    db.execute(
        "UPDATE square_calls SET misses=misses+?3,read=MAX(read,?4),early=?5,coins=?6,seconds=?7,
           found_at=CASE WHEN ?3=0 THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') END WHERE round_id=?1 AND nth=?2",
        params![
            round.id,
            input.nth,
            u32::from(!right),
            input.read,
            early,
            coins,
            seconds,
        ],
    )?;
    Ok(SquarePickedView { right, coins })
}

/// What the calls of a round add up to.
struct Sum {
    calls: u32,
    found: u32,
    at_once: u32,
    early: u32,
    coins: u32,
    /// Those that were answered with nothing there to read, and those of them that were right at once.
    by_ear: u32,
    by_ear_at_once: u32,
}

fn sum(db: &Connection, round: &str) -> Result<Sum> {
    Ok(db.query_row(
        "SELECT COUNT(*),COUNT(found_at),COUNT(found_at) FILTER (WHERE misses=0),COUNT(*) FILTER (WHERE early=1),COALESCE(SUM(coins),0),
                COUNT(*) FILTER (WHERE (misses>0 OR found_at IS NOT NULL) AND (misses>0 OR read=0)),
                COUNT(found_at) FILTER (WHERE misses=0 AND read=0)
         FROM square_calls WHERE round_id=?1",
        [round],
        |r| {
            Ok(Sum {
                calls: r.get(0)?,
                found: r.get(1)?,
                at_once: r.get(2)?,
                early: r.get(3)?,
                coins: r.get(4)?,
                by_ear: r.get(5)?,
                by_ear_at_once: r.get(6)?,
            })
        },
    )?)
}

/// What it pays on top, and whether some of that is for more than in any round before.
fn bonus(
    db: &Connection,
    learner: &str,
    policy: &SquarePolicy,
    round: &Round,
    sum: &Sum,
) -> Result<(u32, bool)> {
    let pays = &policy.coins;
    let best: u32 = db.query_row(
        &format!(
            "SELECT COALESCE(MAX(coins),0) FROM ({CAME_TO}) WHERE nth<(SELECT rowid FROM square_rounds WHERE id=?4)"
        ),
        params![learner, round.language, pays.all_at_once, round.id],
        |r| r.get(0),
    )?;
    let all = sum.calls > 0 && sum.at_once == sum.calls;
    let bonus = if all { pays.all_at_once } else { 0 };
    // The first round has nothing to be better than.
    let record = best > 0 && sum.coins + bonus > best;
    Ok((bonus + if record { pays.record } else { 0 }, record))
}

/// Pays for every round that is over and has not paid yet. One is over when its session of Practice is, whoever ended that: the
/// learner, another game, or the app that was closed.
pub(super) fn settle(db: &Connection, learner: &str, config: &Registry) -> Result<()> {
    let over = db
        .prepare(&format!(
            "SELECT {} FROM square_rounds WHERE learner_id=?1 AND finished_at IS NULL
               AND EXISTS(SELECT 1 FROM drill_sessions s WHERE s.id=session_id AND s.ended_at IS NOT NULL)
             ORDER BY rowid",
            Round::COLUMNS
        ))?
        .query_map([learner], Round::read)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for round in over {
        end(db, learner, config, &round)?;
    }
    Ok(())
}

fn end(db: &Connection, learner: &str, config: &Registry, round: &Round) -> Result<()> {
    let policy = &config.behavioral_shaping().square;
    let sum = sum(db, &round.id)?;
    let (bonus, _) = bonus(db, learner, policy, round, &sum)?;
    let coins = sum.coins + bonus;
    let came_off = (sum.by_ear >= ENOUGH_BY_EAR).then(|| sum.by_ear_at_once * 100 / sum.by_ear);
    db.execute(
        "UPDATE square_rounds SET coins=?2,came_off=?3,finished_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?1",
        params![round.id, coins, came_off],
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
                source: &format!("square:{}", round.id),
                details: serde_json::json!({ "kind": "squareRound", "found": sum.found }),
            },
        )?;
    }
    let played = Played {
        village: round.village.as_deref(),
        done: Done::Found {
            people: sum.found,
            at_once: sum.at_once,
        },
        // More people are more of a story, and among as many those that were found at once.
        worth: sum.found * 100 + sum.at_once,
        words: said(db, &round.id)?,
    };
    games::tell(db, learner, &played)
}

/// What everybody said who has found whom they were looking for. Those who had to say it most often come first.
fn said(db: &Connection, round: &str) -> Result<Vec<Word>> {
    Ok(db
        .prepare(
            "SELECT text,npc_id,misses>0 FROM square_calls WHERE round_id=?1 AND found_at IS NOT NULL ORDER BY misses DESC,nth",
        )?
        .query_map([round], |r| {
            Ok(Word {
                text: r.get(0)?,
                npc: r.get(1)?,
                hard: r.get(2)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?)
}

pub(super) fn finish(
    db: &Connection,
    session: &str,
    config: &Registry,
    id: &str,
) -> Result<SquareResultView> {
    let learner = store::learner_id(db)?;
    let round = Round::find(db, &learner, id)?;
    sessions::close(db, &round.session, "left")?;
    earnings::settle(db, &learner, config)?;
    let policy = &config.behavioral_shaping().square;
    let sum = sum(db, id)?;
    let (bonus, record) = bonus(db, &learner, policy, &round, &sum)?;
    let coins: u32 = db.query_row("SELECT coins FROM square_rounds WHERE id=?1", [id], |r| {
        r.get(0)
    })?;
    let variety: String = db.query_row(
        "SELECT variety_id FROM villages WHERE id=?1",
        [&round.village],
        |r| r.get(0),
    )?;
    let town = Town {
        language: round.language.clone(),
        variety,
    };
    Ok(SquareResultView {
        snapshot: snapshot::read_world_snapshot(db, session, config)?,
        square: view(db, config, &learner, &town)?,
        calls: sum.calls,
        found: sum.found,
        at_once: sum.at_once,
        early: sum.early,
        coins,
        bonus,
        record,
    })
}
