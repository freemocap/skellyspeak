//! The gym: its lines, its rounds and every lift. Nobody has been in one before, so there is nothing to carry over.
use super::*;

pub(super) fn apply(db: &Connection) -> Result<()> {
    v91_board_living::validate(db)?;
    db.execute_batch(include_str!("v92_gym.sql"))?;
    Ok(())
}

pub(super) fn validate(db: &Connection) -> Result<()> {
    v91_board_living::validate(db)?;
    let reference = Connection::open_in_memory()?;
    reference.execute_batch(include_str!("v92_gym.sql"))?;
    schema::validate_objects(db, &reference, false)
}
