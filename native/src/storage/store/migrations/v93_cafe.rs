//! The café: shifts behind its counter, and whoever was served in them. Nobody has worked there before, so there is nothing
//! to carry over.
use super::*;

pub(super) fn apply(db: &Connection) -> Result<()> {
    v92_gym::validate(db)?;
    db.execute_batch(include_str!("v93_cafe.sql"))?;
    Ok(())
}

pub(super) fn validate(db: &Connection) -> Result<()> {
    v92_gym::validate(db)?;
    let reference = Connection::open_in_memory()?;
    reference.execute_batch(include_str!("../../schemas/cafe.sql"))?;
    schema::validate_objects(db, &reference, false)
}
