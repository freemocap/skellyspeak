//! What was heard in a message is kept with it: it is asked once, and everything that depends on what
//! the learner has said reads it from here.
use super::super::deeds;
use super::{Decided, Heard, Turn};
use crate::model::{AppError, ErrorCode, Result};
use rusqlite::{Connection, OptionalExtension, params};

/// What is kept of a message, beside what it does.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(in crate::world) struct Kept {
    pub turn: Turn,
    pub decided: Option<Decided>,
}

/// Writes down what was heard in the message of this turn. Belongs into the transaction in which the
/// finding is accepted.
pub(crate) fn keep(db: &Connection, turn: &str, heard: &Heard) -> Result<()> {
    let (contact, conversation, replaces): (String, String, Option<String>) = db.query_row(
        "SELECT c.contact_id,c.id,t.replaces_turn_id FROM turns t
         JOIN conversations c ON c.id=t.conversation_id WHERE t.id=?1",
        [turn],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;
    let decided = heard.decided.as_ref();
    db.execute(
        "INSERT INTO village_heard(turn_id,turn,wish_id,option_id,several,model) VALUES(?1,?2,?3,?4,?5,?6)",
        params![
            turn,
            heard.turn.as_str(),
            decided.map(|decided| &decided.wish),
            decided.map(|decided| &decided.option),
            decided.is_some_and(|decided| decided.several),
            heard.model,
        ],
    )?;
    deeds::remember(
        db,
        &contact,
        &conversation,
        turn,
        replaces.as_deref(),
        &heard.deeds,
    )
}

/// What was heard in a message. One from before this was asked counts as an answer.
pub(in crate::world) fn of(db: &Connection, turn: &str) -> Result<Kept> {
    type Row = (String, Option<String>, Option<String>, bool);
    let row: Option<Row> = db
        .query_row(
            "SELECT turn,wish_id,option_id,several FROM village_heard WHERE turn_id=?1",
            [turn],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .optional()?;
    let Some((raw, wish, option, several)) = row else {
        return Ok(Kept {
            turn: Turn::Answered,
            decided: None,
        });
    };
    let turn = Turn::parse(&raw).ok_or_else(|| {
        AppError::new(
            ErrorCode::Storage,
            format!("Nobody knows how a talk goes on after '{raw}'."),
        )
    })?;
    Ok(Kept {
        turn,
        decided: wish.zip(option).map(|(wish, option)| Decided {
            wish,
            option,
            several,
        }),
    })
}
