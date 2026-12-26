//! Adds `ring_pace_days` to `behavioral_state` so each learner can choose how fast idle rings
//! fade and lose their outermost holds (0 = off, 1/2/4/7/14 days; default 7).
use super::*;

pub(super) fn apply(db: &Connection) -> Result<()> {
    v81_overland::validate(db)?;
    db.execute_batch(include_str!("v82_ring_pace.sql"))?;
    Ok(())
}

pub(super) fn validate(db: &Connection) -> Result<()> {
    v76_standard_model_default::validate(db)?;
    let reference = Connection::open_in_memory()?;
    for sql in [
        include_str!("v77_world_game.sql"),
        include_str!("v78_dewdrops.sql"),
        include_str!("v79_deeds.sql"),
        include_str!("v80_heard.sql"),
        include_str!("v81_overland.sql"),
        include_str!("v82_ring_pace.sql"),
    ] {
        reference.execute_batch(sql)?;
    }
    schema::validate_objects(db, &reference, false)
}
