//! Understanding and coins part ways. A reply that was understood is a dewdrop now, which lets
//! thorns go and is worth no coins; every other kind of practice pays them. Coins that were earned
//! stay as they are, and so does what they built. No table changes; three are new.
use super::*;

pub(super) fn apply(db: &Connection) -> Result<()> {
    v77_world_game::validate(db)?;
    db.execute_batch(include_str!("v78_dewdrops.sql"))?;
    db.execute_batch(
        "-- What was done before this moment has been paid for.
        INSERT INTO practice_coins(learner_id,counted_from)
        SELECT DISTINCT learner_id,strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM villages;
        -- The arrival no longer ends with a first building.
        UPDATE behavioral_state SET onboarding_step='completed',onboarding_completed=1
        WHERE onboarding_step='complete_first_upgrade';",
    )?;
    Ok(())
}

pub(super) fn validate(db: &Connection) -> Result<()> {
    v77_world_game::validate(db)?;
    let reference = Connection::open_in_memory()?;
    reference.execute_batch(include_str!("v78_dewdrops.sql"))?;
    schema::validate_objects(db, &reference, false)
}
