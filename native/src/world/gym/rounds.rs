//! Rounds at the bar: which lines are in one, and every lift. What a round comes to is in `endings.rs`.
use super::super::people::speaker;
use super::super::{earnings, store};
use super::lines::{self, For, Picked};
use super::standing::{self, today};
use super::takes::{Take, heard, lamps};
use super::{
    GymLength, GymLiftView, GymLineInput, GymLineView, GymOutcome, GymRoundView, LiftGymLineInput,
    StartGymRoundInput, judge, missing, refuse,
};
use crate::configuration::Registry;
use crate::drill::sessions;
use crate::model::{AppError, ErrorCode, Result};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

/// A line as a round remembers it.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub(super) struct Carried {
    pub line: i64,
    pub rested: bool,
}

impl From<Picked> for Carried {
    fn from(picked: Picked) -> Self {
        Self {
            line: picked.line,
            rested: picked.rested,
        }
    }
}

pub(super) struct Round {
    pub id: String,
    pub village: Option<String>,
    pub language: String,
    pub session: String,
    pub lines: Vec<Carried>,
    /// How often each of them can be lifted.
    pub lifts: u32,
    over: bool,
}

impl Round {
    pub const COLUMNS: &'static str =
        "id,village_id,language_id,session_id,lines_json,lifts_per_line,finished_at IS NOT NULL";

    pub fn read(r: &rusqlite::Row<'_>) -> rusqlite::Result<(Self, String)> {
        Ok((
            Self {
                id: r.get(0)?,
                village: r.get(1)?,
                language: r.get(2)?,
                session: r.get(3)?,
                lines: Vec::new(),
                lifts: r.get(5)?,
                over: r.get(6)?,
            },
            r.get(4)?,
        ))
    }

    pub fn with_lines((round, lines): (Self, String)) -> Result<Self> {
        Ok(Self {
            lines: serde_json::from_str(&lines)?,
            ..round
        })
    }

    pub fn find(db: &Connection, learner: &str, id: &str) -> Result<Self> {
        let sql = format!(
            "SELECT {} FROM gym_rounds WHERE id=?1 AND learner_id=?2",
            Self::COLUMNS
        );
        db.query_row(&sql, [id, learner], Self::read)
            .optional()?
            .ok_or_else(|| missing("That round could not be found."))
            .and_then(Self::with_lines)
    }

    fn goes_on(&self, db: &Connection) -> Result<bool> {
        let left: bool = db.query_row(
            "SELECT ended_at IS NOT NULL FROM drill_sessions WHERE id=?1",
            [&self.session],
            |r| r.get(0),
        )?;
        Ok(!self.over && !left)
    }

    /// One that is still going on.
    fn open(db: &Connection, learner: &str, id: &str) -> Result<Self> {
        let round = Self::find(db, learner, id)?;
        if !round.goes_on(db)? {
            return Err(AppError::new(ErrorCode::Conflict, "That round is over."));
        }
        Ok(round)
    }

    /// The line that a card of Practice belongs to.
    fn line(&self, db: &Connection, item: &str) -> Result<&Carried> {
        let line: Option<i64> = db
            .query_row(
                "SELECT id FROM gym_lines WHERE drill_item_id=?1",
                [item],
                |r| r.get(0),
            )
            .optional()?;
        self.lines
            .iter()
            .find(|carried| Some(carried.line) == line)
            .ok_or_else(|| missing("That line is not part of this round."))
    }

    fn view(&self, db: &Connection, config: &Registry) -> Result<GymRoundView> {
        let lines = self.lines.iter().map(|carried| view(db, config, carried));
        Ok(GymRoundView {
            id: self.id.clone(),
            session_id: self.session.clone(),
            lines: lines.collect::<Result<Vec<_>>>()?,
        })
    }
}

fn view(db: &Connection, config: &Registry, carried: &Carried) -> Result<GymLineView> {
    let (item, npc): (String, Option<String>) = db.query_row(
        "SELECT drill_item_id,npc_id FROM gym_lines WHERE id=?1",
        [carried.line],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let who = npc
        .map(|npc| speaker(db, config, &npc))
        .transpose()?
        .flatten();
    standing::line(db, config, &item, who, carried.rested)
}

pub(super) fn start(
    db: &Connection,
    config: &Registry,
    input: &StartGymRoundInput,
) -> Result<GymRoundView> {
    let learner = store::learner_id(db)?;
    let town = standing::stands(db, config, &learner, &input.village_id)?;
    let policy = &config.behavioral_shaping().gym;
    if !policy.lines_to_choose.contains(&input.lines) {
        return Err(refuse("A round does not have that many lines."));
    }
    let context = config.resolve_pair(
        &town.language,
        Some(&town.variety),
        &input.explanation,
        input.explanation_variety.as_deref(),
    )?;
    // Whatever was going on ends with this, and pays before its lines are looked at.
    let session = sessions::begin(db, &town.language)?;
    earnings::settle(db, &learner, config)?;
    let round = For {
        learner: &learner,
        context: &context,
        today: today(db)?,
    };
    let picked = lines::pick(db, config, &round, input.length, input.lines as usize, &[])?;
    if picked.is_empty() {
        return Err(refuse("There are no lines for the gym in this language."));
    }
    let round = Round {
        id: uuid::Uuid::new_v4().to_string(),
        village: Some(input.village_id.clone()),
        language: town.language,
        session,
        lines: picked.into_iter().map(Carried::from).collect(),
        lifts: policy.lifts_per_line,
        over: false,
    };
    db.execute(
        "INSERT INTO gym_rounds(id,learner_id,village_id,language_id,session_id,lines_json,lifts_per_line)
         VALUES(?1,?2,?3,?4,?5,?6,?7)",
        params![
            round.id,
            learner,
            round.village,
            round.language,
            round.session,
            serde_json::to_string(&round.lines)?,
            round.lifts,
        ],
    )?;
    round.view(db, config)
}

/// What a line has already come to in one of its turns.
struct Before {
    recording: String,
    score: u32,
    covered: u32,
    coins: u32,
}

pub(super) fn lift(
    db: &Connection,
    config: &Registry,
    input: &LiftGymLineInput,
) -> Result<GymLiftView> {
    let learner = store::learner_id(db)?;
    let round = Round::open(db, &learner, &input.round_id)?;
    let carried = round.line(db, &input.item_id)?;
    if input.nth >= round.lifts {
        return Err(refuse("A line is not lifted that often in a round."));
    }
    let policy = &config.behavioral_shaping().gym;
    let take = Take::of(db, &input.recording_id, &input.item_id, &round.session)?;
    let judged = take.judged();
    let words = u32::try_from(judged.parts.len()).unwrap_or(u32::MAX);
    if input.covered > words {
        return Err(refuse("There are not that many words to cover."));
    }
    let score = take.score(&judged);
    let best = db.query_row(
        "SELECT MAX(score) FROM gym_lifts WHERE line_id=?1 AND recording_id<>?2",
        params![carried.line, input.recording_id],
        |r| r.get(0),
    )?;
    let mut lift = GymLiftView {
        heard: heard(policy, take.reason.as_deref(), &judged),
        words: judged.outcomes(),
        lamps: lamps(policy, score),
        transcript: take.transcript,
        score,
        best,
        coins: 0,
    };
    if !lift.heard {
        lift.lamps = 0;
        return Ok(lift);
    }
    let before: Option<Before> = db
        .query_row(
            "SELECT recording_id,score,covered,coins FROM gym_lifts WHERE round_id=?1 AND line_id=?2 AND nth=?3",
            params![round.id, carried.line, input.nth],
            |r| {
                Ok(Before {
                    recording: r.get(0)?,
                    score: r.get(1)?,
                    covered: r.get(2)?,
                    coins: r.get(3)?,
                })
            },
        )
        .optional()?;
    // The same recording is the same lift, however often it is asked about.
    if let Some(before) = &before
        && before.recording == input.recording_id
    {
        lift.coins = before.coins;
        return Ok(lift);
    }
    let today = today(db)?;
    let paid: u32 = db.query_row(
        "SELECT COUNT(*) FROM gym_lifts WHERE line_id=?1 AND day=?2 AND coins>0 AND NOT(round_id=?3 AND nth=?4)",
        params![carried.line, today, round.id, input.nth],
        |r| r.get(0),
    )?;
    let earned = before.as_ref().map_or(0, |before| before.coins);
    let pays = &config.behavioral_shaping().economy_rewards;
    if lift.lamps > 0 && paid < pays.paid_takes_per_line_a_day {
        let coins = if carried.rested {
            policy.coins_per_rested_lift
        } else {
            policy.coins_per_lift
        };
        lift.coins = coins.saturating_sub(earned);
    }
    // Whoever says it once more keeps the better of both.
    let better = before
        .as_ref()
        .is_none_or(|before| (score, input.covered) > (before.score, before.covered));
    if !better {
        return Ok(lift);
    }
    db.execute(
        "INSERT INTO gym_lifts(round_id,line_id,nth,covered,recording_id,words,came,nearly,score,lamps,coins,day)
         VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)
         ON CONFLICT(round_id,line_id,nth) DO UPDATE SET covered=excluded.covered,recording_id=excluded.recording_id,
           words=excluded.words,came=excluded.came,nearly=excluded.nearly,score=excluded.score,lamps=excluded.lamps,
           coins=excluded.coins,day=excluded.day,lifted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')",
        params![
            round.id,
            carried.line,
            input.nth,
            input.covered,
            input.recording_id,
            words,
            judged.count(GymOutcome::Came),
            judged.count(GymOutcome::Nearly),
            score,
            lift.lamps,
            earned + lift.coins,
            today,
        ],
    )
    .map_err(|cause| match cause.sqlite_error_code() {
        Some(rusqlite::ErrorCode::ConstraintViolation) => {
            AppError::new(ErrorCode::Conflict, "That recording was a lift already.")
        }
        _ => cause.into(),
    })?;
    Ok(lift)
}

pub(super) fn leave_out(
    db: &Connection,
    config: &Registry,
    input: &GymLineInput,
) -> Result<GymRoundView> {
    let learner = store::learner_id(db)?;
    let mut round = Round::find(db, &learner, &input.round_id)?;
    let line = round.line(db, &input.item_id)?.line;
    db.execute("UPDATE gym_lines SET left_out=1 WHERE id=?1", [line])?;
    // What a round came to stays as it was.
    if !round.goes_on(db)? {
        return round.view(db, config);
    }
    let lifted: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM gym_lifts WHERE round_id=?1)",
        [&round.id],
        |r| r.get(0),
    )?;
    let place = round.lines.iter().position(|other| other.line == line);
    let without: Vec<i64> = round.lines.iter().map(|carried| carried.line).collect();
    round.lines.retain(|other| other.line != line);
    // Once the bar has moved, the others go on without it.
    if !lifted {
        let (explanation, variety, text): (String, String, String) = db.query_row(
            "SELECT explanation_language,explanation_variety_id,text FROM drill_items WHERE id=?1",
            [&input.item_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )?;
        let town: String = db.query_row(
            "SELECT variety_id FROM villages WHERE id=?1",
            [&round.village],
            |r| r.get(0),
        )?;
        let context =
            config.resolve_pair(&round.language, Some(&town), &explanation, Some(&variety))?;
        let instead = For {
            learner: &learner,
            context: &context,
            today: today(db)?,
        };
        // About as long as the one that has gone.
        let policy = &config.behavioral_shaping().gym;
        let length = GymLength::with(policy, judge::parts(&text).len());
        let picked = lines::pick(db, config, &instead, length, 1, &without)?;
        for (offset, picked) in picked.into_iter().enumerate() {
            let at = (place.unwrap_or(0) + offset).min(round.lines.len());
            round.lines.insert(at, picked.into());
        }
    }
    db.execute(
        "UPDATE gym_rounds SET lines_json=?2 WHERE id=?1",
        params![round.id, serde_json::to_string(&round.lines)?],
    )?;
    round.view(db, config)
}
