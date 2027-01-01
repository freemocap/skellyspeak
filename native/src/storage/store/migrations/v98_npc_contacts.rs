//! Per-language contacts for multilingual villagers and café guests.
//! Backfills every existing `village_npcs.contact_id` using its persona's language
//! (falling back to the village's language) so zero conversation history is lost.
use super::*;

pub(super) fn apply(db: &Connection) -> Result<()> {
    v97_square::validate(db)?;
    db.execute_batch(include_str!("v98_npc_contacts.sql"))?;
    db.execute(
        "INSERT OR IGNORE INTO village_npc_contacts(npc_id, language_id, contact_id)
         SELECT n.id,
                COALESCE(
                    (SELECT p.language_id FROM contacts c JOIN personas p ON p.id=c.persona_id WHERE c.id=n.contact_id),
                    v.language_id
                ),
                n.contact_id
         FROM village_npcs n
         JOIN villages v ON v.id=n.village_id
         WHERE n.contact_id IS NOT NULL
           AND EXISTS(SELECT 1 FROM contacts c WHERE c.id=n.contact_id)",
        [],
    )?;
    Ok(())
}

pub(super) fn validate(db: &Connection) -> Result<()> {
    v97_square::validate(db)?;
    let reference = Connection::open_in_memory()?;
    reference.execute_batch(include_str!("../../schemas/npc_contacts.sql"))?;
    schema::validate_objects(db, &reference, false)
}
