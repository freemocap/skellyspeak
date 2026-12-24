//! Add durable town-game persistence (villages, buildings, NPCs, append-only currency ledger,
//! inventory, and behavioral-shaping state) without altering existing learner history.
use super::*;

pub(super) fn apply(db: &Connection) -> Result<()> {
    v76_standard_model_default::validate(db)?;
    db.execute_batch(include_str!("v77_world_game.sql"))?;
    Ok(())
}

pub(super) fn validate(db: &Connection) -> Result<()> {
    v76_standard_model_default::validate(db)?;
    let reference = Connection::open_in_memory()?;
    reference.execute_batch(include_str!("v77_world_game.sql"))?;
    schema::validate_objects(db, &reference, false)
}
