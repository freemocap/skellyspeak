//! Adds the Town Message Board / Postman Network tables (`world_news_ledger`, `board_state`,
//! `board_threads`, `board_replies`, `board_mediations`, and `board_translators`). Existing
//! workspaces start with empty board tables and unlock lazily once any village plaza is cleared.
use super::*;

pub(super) fn apply(db: &Connection) -> Result<()> {
    v88_atlas_and_leads::validate(db)?;
    db.execute_batch(include_str!("v89_town_message_board.sql"))?;
    Ok(())
}

pub(super) fn validate(db: &Connection) -> Result<()> {
    v88_atlas_and_leads::validate(db)?;
    let reference = Connection::open_in_memory()?;
    reference.execute_batch(include_str!("../../schemas/board.sql"))?;
    schema::validate_objects(db, &reference, false)
}
