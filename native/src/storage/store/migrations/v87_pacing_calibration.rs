//! Extends `pacing_moves` with `message_units` and distinct `all_words`, `heavy_lookup` and `ready_used`
//! causes for bidirectional adaptive difficulty calibration. Existing pacing rows are preserved unchanged
//! with `message_units = 0`.
use super::*;

pub(super) fn apply(db: &Connection) -> Result<()> {
    v86_engines::validate(db)?;
    db.execute_batch(include_str!("v87_pacing_calibration.sql"))?;
    Ok(())
}

pub(super) fn validate(db: &Connection) -> Result<()> {
    v82_ring_pace::validate(db)?;
    let reference = Connection::open_in_memory()?;
    reference.execute_batch(include_str!("../../schemas/pacing.sql"))?;
    schema::validate_objects(db, &reference, false)
}
