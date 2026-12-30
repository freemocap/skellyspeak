//! Cross-device save joining and sync metadata tables and triggers.
use super::*;

pub(super) fn apply(db: &Connection) -> Result<()> {
    v94_gym::validate(db)?;
    db.execute_batch(include_str!("v95_sync.sql"))?;
    Ok(())
}

pub(super) fn validate(db: &Connection) -> Result<()> {
    v94_gym::validate(db)?;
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
        include_str!("../../schemas/sync.sql"),
    ] {
        reference.execute_batch(sql)?;
    }
    schema::validate_objects(db, &reference, false)
}
