//! The gym: every lift with its score and with how many words were covered, and boxing. What was lifted before is carried
//! over with the score that it would have had.
use super::*;

pub(super) fn apply(db: &Connection) -> Result<()> {
    v93_cafe::validate(db)?;
    db.execute_batch(include_str!("v94_gym.sql"))?;
    Ok(())
}

/// The lines, rounds and lifts stand anew, so the steps before the gym and the café next to it are looked at by themselves.
pub(super) fn validate(db: &Connection) -> Result<()> {
    v91_board_living::validate(db)?;
    let reference = Connection::open_in_memory()?;
    for sql in [
        include_str!("../../schemas/gym.sql"),
        include_str!("../../schemas/cafe.sql"),
        include_str!("../../schemas/gym_boxing.sql"),
    ] {
        reference.execute_batch(sql)?;
    }
    schema::validate_objects(db, &reference, false)
}
