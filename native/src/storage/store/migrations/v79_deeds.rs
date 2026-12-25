//! What somebody does by saying it is kept with the message that said it, and a visit with what was
//! going on at it. Two tables are new, and nothing that was there changes.
use super::*;

pub(super) fn apply(db: &Connection) -> Result<()> {
    v78_dewdrops::validate(db)?;
    db.execute_batch(include_str!("v79_deeds.sql"))?;
    Ok(())
}

pub(super) fn validate(db: &Connection) -> Result<()> {
    v78_dewdrops::validate(db)?;
    let reference = Connection::open_in_memory()?;
    reference.execute_batch(include_str!("v79_deeds.sql"))?;
    schema::validate_objects(db, &reference, false)
}
