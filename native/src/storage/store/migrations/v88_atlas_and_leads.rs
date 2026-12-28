//! Adds durable Traveler's Atlas discoveries (`atlas_discoveries`) and cross-town story leads
//! (`cross_town_leads`) for grounded real-world places. Additive migration; existing data stays intact.
use super::*;

pub(super) fn apply(db: &Connection) -> Result<()> {
    v87_pacing_calibration::validate(db)?;
    db.execute_batch(include_str!("v88_atlas_and_leads.sql"))?;
    Ok(())
}

pub(super) fn validate(db: &Connection) -> Result<()> {
    v87_pacing_calibration::validate(db)?;
    let reference = Connection::open_in_memory()?;
    reference.execute_batch(include_str!("../../schemas/atlas.sql"))?;
    schema::validate_objects(db, &reference, false)
}
