//! Adds where a learner stands in each variety of each language. Whoever has talked already goes on at
//! the level they were at; nothing they said earlier is judged again. Learner preferences gain the
//! numbers they have changed themselves, which are absent until then.
use super::*;

pub(super) fn apply(db: &Connection) -> Result<()> {
    v82_ring_pace::validate(db)?;
    db.execute_batch(include_str!("v84_pacing.sql"))?;
    db.execute_batch(include_str!("v84_pacing_carry.sql"))?;
    Ok(())
}

pub(super) fn validate(db: &Connection) -> Result<()> {
    v82_ring_pace::validate(db)?;
    let reference = Connection::open_in_memory()?;
    reference.execute_batch(include_str!("v84_pacing.sql"))?;
    schema::validate_objects(db, &reference, false)
}
