//! Adds durable SkellyNet tables (`board_reply_links`, `skellynet_state`, `skellynet_nodes`,
//! `skellynet_cables`, and `skellynet_translator_ops`). Additive migration; existing board
//! threads, replies, mediations, and hired translators stay intact with sensible defaults.
use super::*;

pub(super) fn apply(db: &Connection) -> Result<()> {
    v89_town_message_board::validate(db)?;
    db.execute_batch(include_str!("v90_skellynet.sql"))?;
    Ok(())
}

pub(super) fn validate(db: &Connection) -> Result<()> {
    v89_town_message_board::validate(db)?;
    let reference = Connection::open_in_memory()?;
    reference.execute_batch(include_str!("../../schemas/skellynet.sql"))?;
    schema::validate_objects(db, &reference, false)
}
