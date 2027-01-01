//! When the next level is worth a try. The level belongs to the learner, not to a chat:
//! the one used last goes along to everybody who speaks the language. Nobody is moved up
//! without asking for it, so all this does is say when to offer.
use super::visits;
use crate::configuration::{Registry, difficulty::LEVELS};
use crate::model::{Difficulty, Result};
use rusqlite::{Connection, params};

/// The level after this one, once enough visits at it were finished with most of the
/// learner's lines understood. There is none after the highest.
pub(super) fn next(
    db: &Connection,
    config: &Registry,
    learner: &str,
    language: &str,
    level: &Difficulty,
) -> Result<Option<Difficulty>> {
    let Some(next) = LEVELS.iter().skip_while(|known| *known != level).nth(1) else {
        return Ok(None);
    };
    let had = db
        .prepare(&format!(
            "SELECT c.id,n.role,
                    (SELECT COUNT(*) FROM turns t WHERE t.conversation_id=c.id AND {}),
                    (SELECT COUNT(*) FROM effort_awards a
                     WHERE a.conversation_id=c.id AND a.dimension='partner_understood')
             FROM conversations c
             JOIN village_npcs n ON n.id={}
             JOIN villages v ON v.id=n.village_id AND v.learner_id=?1
             JOIN conversation_settings s ON s.conversation_id=c.id
             WHERE c.language_id=?2 AND json_extract(s.settings,'$.difficulty')=json_extract(?3,'$')",
            visits::ANSWERED,
            super::NPC_OF_CONTACT
        ))?
        .query_map(
            params![learner, language, serde_json::to_string(level)?],
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, u32>(2)?,
                    r.get::<_, u32>(3)?,
                ))
            },
        )?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut well = 0;
    for (conversation, role, replies, understood) in &had {
        let mostly = understood * 2 > visits::length(config, role, None).min(*replies);
        if mostly && visits::finished(db, config, conversation, role, *replies)? {
            well += 1;
        }
    }
    let enough = config.behavioral_shaping().visits.next_level_after;
    Ok((well >= enough).then(|| next.clone()))
}
