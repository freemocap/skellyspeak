//! Rounds at the bar: which lines are in one, and every lift. What a round comes to is in `endings.rs`.
use super::super::people::speaker;
use super::super::{earnings, store};
use super::choice::Around;
use super::lines::{self, For, Picked};
use super::standing::{self, Said, today};
use super::takes::{Take, heard, lamps};
use super::{
    GymLength, GymLiftView, GymLineInput, GymLineView, GymOutcome, GymRoundView, LiftGymLineInput,
    StartGymRoundInput, challenge, judge, meanings, missing, peeks, refuse,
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
    /// How hard it was for the learner when the round began. Rounds from before format 96 do not know that.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hardness: Option<u8>,
}

impl From<Picked> for Carried {
    fn from(picked: Picked) -> Self {
        Self {
            line: picked.line,
            rested: picked.rested,
            hardness: Some(picked.hardness),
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
    /// How hard they were to be. Nothing is known of that in rounds from before.
    challenge: Option<u8>,
    over: bool,
}

impl Round {
    pub const COLUMNS: &'static str = "id,village_id,language_id,session_id,lines_json,lifts_per_line,challenge,finished_at IS NOT NULL";

    pub fn read(r: &rusqlite::Row<'_>) -> rusqlite::Result<(Self, String)> {
        Ok((
            Self {
                id: r.get(0)?,
                village: r.get(1)?,
                language: r.get(2)?,
                session: r.get(3)?,
                lines: Vec::new(),
                lifts: r.get(5)?,
                challenge: r.get(6)?,
                over: r.get(7)?,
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
    pub fn open(db: &Connection, learner: &str, id: &str) -> Result<Self> {
        let round = Self::find(db, learner, id)?;
        if !round.goes_on(db)? {
            return Err(AppError::new(ErrorCode::Conflict, "That round is over."));
        }
        Ok(round)
    }

    /// Whether a line has so many turns in it.
    pub fn has_a_turn(&self, nth: u32) -> Result<()> {
        if nth < self.lifts {
            Ok(())
        } else {
            Err(refuse("A line is not lifted that often in a round."))
        }
    }

    /// The line that a card of Practice belongs to.
    pub fn line(&self, db: &Connection, item: &str) -> Result<&Carried> {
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

    /// `explanation` is the language that things are explained in now.
    fn view(&self, db: &Connection, config: &Registry, explanation: &str) -> Result<GymRoundView> {
        let lines = self.lines.iter();
        let lines = lines.map(|carried| view(db, config, explanation, carried));
        Ok(GymRoundView {
            id: self.id.clone(),
            session_id: self.session.clone(),
            lines: lines.collect::<Result<Vec<_>>>()?,
            challenge: self.challenge.unwrap_or(0),
            purse: peeks::left(db, &self.id)?,
        })
    }
}

fn view(
    db: &Connection,
    config: &Registry,
    explanation: &str,
    carried: &Carried,
) -> Result<GymLineView> {
    let (mut said, npc, source): (Said, Option<String>, String) = db.query_row(
        "SELECT i.id,i.text,i.variety_id,l.npc_id,i.source FROM gym_lines l JOIN drill_items i ON i.id=l.drill_item_id WHERE l.id=?1",
        [carried.line],
        |r| {
            let said = Said {
                item: r.get(0)?,
                text: r.get(1)?,
                variety: r.get(2)?,
                meaning: None,
                who: None,
                rested: carried.rested,
            };
            Ok((said, r.get(3)?, r.get(4)?))
        },
    )?;
    if let Some(npc) = npc {
        said.who = speaker(db, config, &npc)?;
    }
    said.meaning = meanings::of_line(db, explanation, &serde_json::from_str(&source)?)?.text;
    standing::line(db, config, said)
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
    challenge::check(input.challenge)?;
    let context = config.resolve_pair(
        &town.language,
        Some(&town.variety),
        &input.explanation,
        input.explanation_variety.as_deref(),
    )?;
    // Whatever was going on ends with this, and pays before its lines are looked at.
    let session = sessions::begin(db, &town.language)?;
    earnings::settle(db, &learner, config)?;
    let follows = challenge::follows(db, config, &learner, &town.language)?;
    let wanted = input.challenge.unwrap_or(follows.bar);
    let many = input.lines as usize;
    let round = For {
        learner: &learner,
        context: &context,
        today: today(db)?,
        around: Around::new(&policy.challenge, wanted, 0),
        // About one of six is, which is none of two.
        easier: many * 2 >= policy.challenge.one_easier_in as usize,
    };
    let picked = lines::pick(db, config, &round, input.length, many, &[])?;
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
        challenge: Some(wanted),
        over: false,
    };
    db.execute(
        "INSERT INTO gym_rounds(id,learner_id,village_id,language_id,session_id,lines_json,lifts_per_line,challenge,chosen,purse)
         VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)",
        params![
            round.id,
            learner,
            round.village,
            round.language,
            round.session,
            serde_json::to_string(&round.lines)?,
            round.lifts,
            round.challenge,
            input.challenge.is_some(),
            peeks::filled(db, config, &round.lines, today(db)?)?,
        ],
    )?;
    round.view(db, config, &input.explanation)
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
    round.has_a_turn(input.nth)?;
    let policy = &config.behavioral_shaping().gym;
    let take = Take::of(db, &input.recording_id, &input.item_id, &round.session)?;
    let judged = take.judged();
    let words = u32::try_from(judged.parts.len()).unwrap_or(u32::MAX);
    if input.covered > words {
        return Err(refuse("There are not that many words to cover."));
    }
    // What was opened could be read, and whoever has just heard the line did not have to remember any of it.
    let opened = peeks::opened(db, &round.id, carried.line, input.nth)?;
    let covered = opened.map_or(0, |opened| input.covered.saturating_sub(opened));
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
        .is_none_or(|before| (score, covered) > (before.score, before.covered));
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
            covered,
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
    let explained_in = meanings::explained_in(db)?;
    // What a round came to stays as it was.
    if !round.goes_on(db)? {
        return round.view(db, config, &explained_in);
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
        let policy = &config.behavioral_shaping().gym;
        let wanted = round.challenge.unwrap_or(policy.challenge.begins_at.bar);
        let instead = For {
            learner: &learner,
            context: &context,
            today: today(db)?,
            around: Around::new(&policy.challenge, wanted, 0),
            easier: false,
        };
        // About as long as the one that has gone.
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
    round.view(db, config, &explained_in)
}
