//! Adds durable Living Board tables (`board_thread_meta`, `board_reply_votes`, `board_seen_state`)
//! and backfills existing board threads/replies with activity timestamps and base votes.
use super::*;

pub(super) fn apply(db: &Connection) -> Result<()> {
    v90_skellynet::validate(db)?;
    db.execute_batch(include_str!("v91_board_living.sql"))?;
    Ok(())
}

pub(super) fn validate(db: &Connection) -> Result<()> {
    v90_skellynet::validate(db)?;
    let reference = Connection::open_in_memory()?;
    reference.execute_batch(include_str!("../../schemas/board_living.sql"))?;
    schema::validate_objects(db, &reference, false)
}
