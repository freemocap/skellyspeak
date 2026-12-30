//! The garden: words that grow, rounds with them and what was found in those. And one card in Practice for everything that is
//! said in a bout at one of the bags. Bouts from before have none and keep those of their combinations.
use super::*;

pub(super) fn apply(db: &Connection) -> Result<()> {
    v95_sync::validate(db)?;
    db.execute_batch(include_str!("v96_garden.sql"))?;
    db.execute_batch(include_str!("v96_gym_challenge.sql"))?;
    Ok(())
}

/// Bouts stand there with more columns now, so the steps since the gym are looked at together.
pub(super) fn validate(db: &Connection) -> Result<()> {
    v91_board_living::validate(db)?;
    let reference = Connection::open_in_memory()?;
    for sql in [
        include_str!("../../schemas/schema.sql"),
        include_str!("../../schemas/settings.sql"),
        include_str!("../../schemas/world_game.sql"),
        include_str!("../../schemas/overland.sql"),
        include_str!("../../schemas/ring_pace.sql"),
        include_str!("../../schemas/pacing.sql"),
        include_str!("../../schemas/board.sql"),
        include_str!("../../schemas/board_living.sql"),
        include_str!("../../schemas/gym.sql"),
        include_str!("../../schemas/cafe.sql"),
        include_str!("../../schemas/gym_boxing.sql"),
        include_str!("../../schemas/sync.sql"),
        include_str!("../../schemas/garden.sql"),
        include_str!("../../schemas/gym_challenge.sql"),
    ] {
        reference.execute_batch(sql)?;
    }
    schema::validate_objects(db, &reference, false)
}
