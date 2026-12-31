//! The square: rounds on it, and whoever was looking for somebody in those. Nobody has played there before, so there is nothing to
//! carry over.
use super::*;

pub(super) fn apply(db: &Connection) -> Result<()> {
    v96_garden::validate(db)?;
    db.execute_batch(include_str!("v97_square.sql"))?;
    Ok(())
}

pub(super) fn validate(db: &Connection) -> Result<()> {
    v96_garden::validate(db)?;
    let reference = Connection::open_in_memory()?;
    reference.execute_batch(include_str!("../../schemas/square.sql"))?;
    schema::validate_objects(db, &reference, false)
}
