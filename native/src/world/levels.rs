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
    let went_well = db
        .prepare(&format!(
            "SELECT n.role,
                    (SELECT COUNT(*) FROM turns t WHERE t.conversation_id=c.id AND {}),
                    (SELECT COUNT(*) FROM turns t
                     JOIN currency_ledger l ON l.source_id=t.id AND l.source_kind='turn'
                       AND l.reason='turn_understood' AND l.learner_id=?1
                     WHERE t.conversation_id=c.id)
             FROM village_npcs n
             JOIN villages v ON v.id=n.village_id AND v.learner_id=?1
             JOIN conversations c ON c.contact_id=n.contact_id
             JOIN conversation_settings s ON s.conversation_id=c.id
             WHERE c.language_id=?2 AND json_extract(s.settings,'$.difficulty')=json_extract(?3,'$')",
            visits::ANSWERED
        ))?
        .query_map(
            params![learner, language, serde_json::to_string(level)?],
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, u32>(1)?,
                    r.get::<_, u32>(2)?,
                ))
            },
        )?
        .collect::<rusqlite::Result<Vec<_>>>()?
        .into_iter()
        .filter(|(role, replies, understood)| {
            let length = visits::length(config, role);
            *replies >= length && understood * 2 > length
        })
        .count();
    let enough = config.behavioral_shaping().visits.next_level_after as usize;
    Ok((went_well >= enough).then(|| next.clone()))
}
