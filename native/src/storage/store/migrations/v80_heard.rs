//! What a message does is found out by asking a model, once, and what was heard is kept with the
//! message. One table is new, and nothing that was there changes.
use super::*;

pub(super) fn apply(db: &Connection) -> Result<()> {
    v79_deeds::validate(db)?;
    db.execute_batch(include_str!("v80_heard.sql"))?;
    Ok(())
}

pub(super) fn validate(db: &Connection) -> Result<()> {
    v79_deeds::validate(db)?;
    let reference = Connection::open_in_memory()?;
    reference.execute_batch(include_str!("v80_heard.sql"))?;
    schema::validate_objects(db, &reference, false)
}
