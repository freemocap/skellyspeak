//! The record of what every message showed, and of the step that every talk was held at. Where somebody stands is
//! worked out from that: the step of the last talk, and how the talks have gone since they came to it.
use super::evidence::Cause;
use super::rule::{Enough, Place, Side, Tally};
use crate::model::Result;
use rusqlite::{Connection, OptionalExtension, Row, params, types::Type};

/// Whose place, and where: every variety of a language has its own.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Spot<'a> {
    pub learner: &'a str,
    pub language: &'a str,
    pub variety: &'a str,
}

/// What a line comes from. The same source never counts twice on the same side.
#[derive(Clone, Copy, Debug)]
pub(crate) enum Source<'a> {
    Talk(&'a str),
    Turn { id: &'a str, talk: &'a str },
    Choice(&'a str),
}

impl<'a> Source<'a> {
    fn parts(self) -> (&'static str, &'a str, Option<&'a str>) {
        match self {
            Self::Talk(id) => ("talk", id, Some(id)),
            Self::Turn { id, talk } => ("turn", id, Some(talk)),
            Self::Choice(id) => ("choice", id, None),
        }
    }
}

/// The numbers that are in force.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Numbers<'a> {
    /// Talks in a row that are worth a step.
    pub enough: Enough,
    /// How far below the variety they are best at a new one begins.
    pub lent: u8,
    /// Where they begin in a language that nothing is known of, on both sides.
    pub start: [u8; 2],
    pub policy: &'a str,
}

impl Numbers<'_> {
    fn first(&self, side: Side) -> u8 {
        match side {
            Side::Understanding => self.start[0],
            Side::Speaking => self.start[1],
        }
        .min(side.top())
    }
}

/// What one message showed on one side.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Said<'a> {
    pub talk: &'a str,
    pub turn: &'a str,
    pub cause: Cause,
    /// Words looked up in what had just been said.
    pub looked_up: u32,
    /// Total interactive lexical units in that villager message.
    pub units: u32,
}

/// The step in each other variety of the language, the highest of them.
fn best_elsewhere(
    db: &Connection,
    spot: Spot<'_>,
    side: Side,
    numbers: &Numbers<'_>,
) -> Result<Option<u8>> {
    let others: Vec<String> = db
        .prepare(
            "SELECT DISTINCT variety_id FROM pacing_moves
             WHERE learner_id=?1 AND language_id=?2 AND variety_id<>?3 AND side=?4",
        )?
        .query_map(
            params![spot.learner, spot.language, spot.variety, side.key()],
            |r| r.get(0),
        )?
        .collect::<rusqlite::Result<_>>()?;
    let mut best = None;
    for variety in &others {
        let there = Spot { variety, ..spot };
        // Whether it is still a guess there makes no difference here.
        let own = own(db, there, side, numbers, |_| false)?;
        best = best.max(own.map(|place| place.step));
    }
    Ok(best)
}

/// The step that was written down last, as a talk began or somebody chose it, and the talks held at it since. Nothing
/// where there is no line of this variety yet.
fn own(
    db: &Connection,
    spot: Spot<'_>,
    side: Side,
    numbers: &Numbers<'_>,
    further_elsewhere: impl Fn(u8) -> bool,
) -> Result<Option<Place>> {
    type Settled = (u32, String, u8, bool, String);
    let settled: Vec<Settled> = db
        .prepare(
            "SELECT sequence,source_kind,step,found,policy_id FROM pacing_moves
             WHERE learner_id=?1 AND language_id=?2 AND variety_id=?3 AND side=?4 AND source_kind<>'turn'
             ORDER BY sequence DESC LIMIT 200",
        )?
        .query_map(
            params![spot.learner, spot.language, spot.variety, side.key()],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )?
        .collect::<rusqlite::Result<_>>()?;
    let Some((last, kind, step, found, policy)) = settled.first() else {
        return Ok(None);
    };
    let chosen = |kind: &str| kind == "choice";
    if policy != numbers.policy {
        // Under the rule before, a single message could take a step back, and most often one that had only asked for
        // help. Nobody stays where that has put them: they are at the highest step since they last chose one.
        let since = settled.iter().find(|line| chosen(&line.1));
        let step: u8 = db.query_row(
            "SELECT MAX(step) FROM pacing_moves
             WHERE learner_id=?1 AND language_id=?2 AND variety_id=?3 AND side=?4 AND sequence>=?5",
            params![
                spot.learner,
                spot.language,
                spot.variety,
                side.key(),
                since.map_or(0, |line| line.0)
            ],
            |r| r.get(0),
        )?;
        return Ok(Some(Place {
            found: since.is_some(),
            ..Place::at(step)
        }));
    }
    // From where on this has been their step: since they chose it, or since the first talk that was held at it.
    let mut from = *last;
    if !chosen(kind) {
        for (sequence, kind, at, _, by) in &settled[1..] {
            if at != step || by != numbers.policy {
                break;
            }
            from = *sequence;
            if chosen(kind) {
                break;
            }
        }
    }
    let messages: Vec<(Option<String>, String)> = db
        .prepare(
            "SELECT conversation_id,cause FROM pacing_moves
             WHERE learner_id=?1 AND language_id=?2 AND variety_id=?3 AND side=?4 AND source_kind='turn'
               AND sequence>?5 AND step=?6 AND below=0 AND policy_id=?7
             ORDER BY sequence",
        )?
        .query_map(
            params![
                spot.learner,
                spot.language,
                spot.variety,
                side.key(),
                from,
                step,
                numbers.policy
            ],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?
        .collect::<rusqlite::Result<_>>()?;
    let mut talks: Vec<(Option<String>, Tally)> = Vec::new();
    for (talk, cause) in messages {
        let Some(cause) = Cause::parse(&cause) else {
            continue;
        };
        let Some(shown) = cause.shown() else { continue };
        let known = talks.iter().position(|(known, _)| *known == talk);
        let at = known.unwrap_or_else(|| {
            talks.push((talk, Tally::default()));
            talks.len() - 1
        });
        talks[at].1.add(
            shown,
            cause == Cause::WholeSentence,
            cause == Cause::ReadyUsed,
        );
    }
    let place = Place {
        found: *found,
        ..Place::at(*step)
    };
    let guess = !found || further_elsewhere(*step);
    let talks = talks.into_iter().map(|(_, talk)| talk);
    Ok(Some(place.after(side, talks, numbers.enough, guess)))
}

/// Where somebody stands: what a talk that begins now is held at. In a variety that is new to them that is somewhat below
/// the one they are best at.
pub(crate) fn place(
    db: &Connection,
    spot: Spot<'_>,
    side: Side,
    numbers: &Numbers<'_>,
) -> Result<Place> {
    let best = best_elsewhere(db, spot, side, numbers)?;
    let further = |step| best.is_some_and(|best| best > step);
    if let Some(own) = own(db, spot, side, numbers, further)? {
        return Ok(own);
    }
    let lent = best.map(|best| best.saturating_sub(numbers.lent));
    Ok(Place::at(lent.unwrap_or_else(|| numbers.first(side))))
}

/// What a talk is held at, from its beginning to its end: where they stood as it began. Only whoever puts themselves
/// somewhere is there at once, in every talk that is going on.
pub(crate) fn in_talk(
    db: &Connection,
    spot: Spot<'_>,
    side: Side,
    numbers: &Numbers<'_>,
    talk: &str,
) -> Result<Place> {
    let held = db
        .query_row(
            "SELECT step,found,below FROM pacing_moves
             WHERE side=?2 AND ((conversation_id=?1 AND source_kind='talk') OR (source_kind='choice'
               AND learner_id=?3 AND language_id=?4 AND variety_id=?5))
             ORDER BY sequence DESC LIMIT 1",
            params![talk, side.key(), spot.learner, spot.language, spot.variety],
            |r| {
                Ok(Place {
                    step: r.get(0)?,
                    well: 0,
                    found: r.get(1)?,
                    below: r.get(2)?,
                })
            },
        )
        .optional()?;
    match held {
        Some(held) => Ok(held),
        None => place(db, spot, side, numbers),
    }
}

/// Writes a line down, unless this source has one on this side already.
pub(crate) fn write(
    db: &Connection,
    spot: Spot<'_>,
    side: Side,
    source: Source<'_>,
    (cause, looked_up, units): (Cause, u32, u32),
    place: Place,
    policy: &str,
) -> Result<bool> {
    let (kind, id, talk) = source.parts();
    let written = db.execute(
        "INSERT INTO pacing_moves(learner_id,language_id,variety_id,side,conversation_id,source_kind,
                                  source_id,cause,looked_up,message_units,step,in_a_row,found,below,policy_id)
         VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15)
         ON CONFLICT(learner_id,side,source_kind,source_id) DO NOTHING",
        params![
            spot.learner,
            spot.language,
            spot.variety,
            side.key(),
            talk,
            kind,
            id,
            cause.key(),
            looked_up,
            units,
            place.step,
            place.well,
            place.found,
            place.below,
            policy,
        ],
    )?;
    Ok(written == 1)
}

/// Whether their place is still a guess: no talk has shown it yet, or they have come further in another variety of
/// the language.
pub(crate) fn guessed(
    db: &Connection,
    spot: Spot<'_>,
    side: Side,
    place: Place,
    numbers: &Numbers<'_>,
) -> Result<bool> {
    Ok(!place.found
        || best_elsewhere(db, spot, side, numbers)?.is_some_and(|best| best > place.step))
}

/// One message on one side. It is written down with the step that its talk is held at, and moves nothing.
pub(crate) fn count(
    db: &Connection,
    spot: Spot<'_>,
    side: Side,
    said: &Said<'_>,
    numbers: &Numbers<'_>,
) -> Result<bool> {
    let held = in_talk(db, spot, side, numbers, said.talk)?;
    write(
        db,
        spot,
        side,
        Source::Turn {
            id: said.turn,
            talk: said.talk,
        },
        (said.cause, said.looked_up, said.units),
        held,
        numbers.policy,
    )
}

/// The most recent talk on one side since the last explicit choice, including warmup talks (`below > 0`).
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct LatestTalk {
    pub conversation_id: String,
    pub step: u8,
    pub below: u8,
    pub tally: Tally,
}

pub(crate) fn latest_talk(
    db: &Connection,
    spot: Spot<'_>,
    side: Side,
    policy: &str,
) -> Result<Option<LatestTalk>> {
    let choice_seq: u32 = db
        .query_row(
            "SELECT COALESCE(MAX(sequence),0) FROM pacing_moves
             WHERE learner_id=?1 AND language_id=?2 AND variety_id=?3 AND side=?4 AND source_kind='choice'",
            params![spot.learner, spot.language, spot.variety, side.key()],
            |r| r.get(0),
        )?;
    let last: Option<(String, u8, u8)> = db
        .query_row(
            "SELECT conversation_id,step,below FROM pacing_moves
             WHERE learner_id=?1 AND language_id=?2 AND variety_id=?3 AND side=?4
               AND source_kind='turn' AND sequence>?5 AND policy_id=?6 AND conversation_id IS NOT NULL
             ORDER BY sequence DESC LIMIT 1",
            params![spot.learner, spot.language, spot.variety, side.key(), choice_seq, policy],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;
    let Some((conversation_id, step, below)) = last else {
        return Ok(None);
    };
    let causes: Vec<String> = db
        .prepare(
            "SELECT cause FROM pacing_moves
             WHERE learner_id=?1 AND language_id=?2 AND variety_id=?3 AND side=?4
               AND source_kind='turn' AND sequence>?5 AND policy_id=?6 AND conversation_id=?7
             ORDER BY sequence",
        )?
        .query_map(
            params![
                spot.learner,
                spot.language,
                spot.variety,
                side.key(),
                choice_seq,
                policy,
                &conversation_id,
            ],
            |r| r.get(0),
        )?
        .collect::<rusqlite::Result<_>>()?;
    let mut tally = Tally::default();
    for raw in causes {
        let Some(cause) = Cause::parse(&raw) else {
            continue;
        };
        let Some(shown) = cause.shown() else {
            continue;
        };
        tally.add(
            shown,
            cause == Cause::WholeSentence,
            cause == Cause::ReadyUsed,
        );
    }
    Ok(Some(LatestTalk {
        conversation_id,
        step,
        below,
        tally,
    }))
}

/// Whole days since they last said something in this variety; `None` where they never have.
pub(crate) fn days_away(db: &Connection, spot: Spot<'_>) -> Result<Option<u32>> {
    Ok(db.query_row(
        "SELECT CAST(MAX(0,julianday('now')-julianday(MAX(m.created_at))) AS INTEGER)
         FROM messages m JOIN conversations c ON c.id=m.conversation_id
         JOIN conversation_settings s ON s.conversation_id=c.id
         WHERE m.role='user' AND c.language_id=?1 AND json_extract(s.settings,'$.varietyId')=?2",
        params![spot.language, spot.variety],
        |r| r.get(0),
    )?)
}

/// A line as it is read back.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Line {
    pub side: Side,
    pub cause: Cause,
    pub step: u8,
    /// They put themselves there.
    pub chosen: bool,
    /// It is about a message, and not about a talk that began.
    pub message: bool,
    pub talk: Option<String>,
    pub at: String,
}

fn line(r: &Row<'_>) -> rusqlite::Result<Line> {
    let unknown = |column: usize, raw: &str| {
        let reason =
            format!("Nobody knows what '{raw}' is on the record of where somebody stands.");
        rusqlite::Error::FromSqlConversionFailure(column, Type::Text, reason.into())
    };
    let (side, cause, kind): (String, String, String) = (r.get(0)?, r.get(1)?, r.get(3)?);
    let side = Side::BOTH
        .into_iter()
        .find(|known| known.key() == side)
        .ok_or_else(|| unknown(0, &side))?;
    Ok(Line {
        side,
        cause: Cause::parse(&cause).ok_or_else(|| unknown(1, &cause))?,
        step: r.get(2)?,
        chosen: kind == "choice",
        message: kind == "turn",
        talk: r.get(4)?,
        at: r.get(5)?,
    })
}

/// The last lines of a variety, the oldest of them first.
pub(crate) fn lines(db: &Connection, spot: Spot<'_>, limit: u32) -> Result<Vec<Line>> {
    let mut lines: Vec<Line> = db
        .prepare(
            "SELECT side,cause,step,source_kind,conversation_id,created_at FROM pacing_moves
             WHERE learner_id=?1 AND language_id=?2 AND variety_id=?3
             ORDER BY sequence DESC LIMIT ?4",
        )?
        .query_map(
            params![spot.learner, spot.language, spot.variety, limit],
            line,
        )?
        .collect::<rusqlite::Result<_>>()?;
    lines.reverse();
    Ok(lines)
}
