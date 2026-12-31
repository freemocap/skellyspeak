//! Somebody from a village, as they are shown and heard outside of it.
use crate::configuration::world_look::PersonLook;
use crate::configuration::{Registry, SPEECH_VOICE};
use crate::model::Result;
use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// Whoever says something, and where they are from.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Speaker {
    pub npc_id: String,
    pub name: String,
    pub romanized_name: Option<String>,
    pub look: PersonLook,
    pub town: String,
    /// The voice they have in their talks.
    pub voice: String,
}

/// So many people can come by, those the learner has talked with last first.
const KNOWN_PEOPLE: u32 = 24;

/// Who comes by in a game: people of this language that the learner has talked with, and those who live in the town.
pub(super) fn passing_by(
    db: &Connection,
    learner: &str,
    language: &str,
    village: &str,
) -> Result<Vec<String>> {
    Ok(db
        .prepare(
            "SELECT n.id FROM village_npcs n JOIN villages v ON v.id=n.village_id
             WHERE v.learner_id=?1 AND v.language_id=?2 AND (n.last_visited_at IS NOT NULL OR v.id=?3)
             ORDER BY n.last_visited_at IS NULL,n.last_visited_at DESC,n.rowid LIMIT ?4",
        )?
        .query_map(params![learner, language, village, KNOWN_PEOPLE], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?)
}

/// Whether brambles still hold on to somebody, who then goes nowhere.
pub(super) fn is_stuck(db: &Connection, npc: &str) -> Result<bool> {
    Ok(db.query_row(
        "SELECT EXISTS(SELECT 1 FROM village_npcs n JOIN village_buildings b ON b.village_id=n.village_id AND b.slot_id=n.slot_id
           WHERE n.id=?1 AND n.role<>'guest' AND b.tier=0)",
        [npc],
        |r| r.get(0),
    )?)
}

/// How somebody looks and sounds in their village. Nothing for a person that nobody has given a look.
pub(super) fn speaker(db: &Connection, config: &Registry, npc: &str) -> Result<Option<Speaker>> {
    struct Stored {
        name: String,
        romanized: String,
        look: String,
        voice: String,
        villager: String,
        town: String,
        region: String,
        language: String,
        variety: String,
    }
    let stored = db.query_row(
        "SELECT n.display_name,n.romanized_name,n.look_json,n.voice,n.template_npc_id,v.name,v.region_id,v.language_id,v.variety_id
         FROM village_npcs n JOIN villages v ON v.id=n.village_id WHERE n.id=?1",
        [npc],
        |r| {
            Ok(Stored {
                name: r.get(0)?,
                romanized: r.get(1)?,
                look: r.get(2)?,
                voice: r.get(3)?,
                villager: r.get(4)?,
                town: r.get(5)?,
                region: r.get(6)?,
                language: r.get(7)?,
                variety: r.get(8)?,
            })
        },
    )?;
    let resident = config.world_regions().resident(
        &stored.region,
        &stored.language,
        &stored.variety,
        &stored.villager,
    );
    let look = if stored.look.is_empty() {
        resident.map(|resident| resident.look.clone())
    } else {
        Some(serde_json::from_str(&stored.look)?)
    };
    let voice = Some(stored.voice)
        .filter(|voice| !voice.is_empty())
        .or_else(|| resident.and_then(|resident| resident.voice.clone()))
        .unwrap_or_else(|| SPEECH_VOICE.to_owned());
    Ok(look.map(|look| Speaker {
        npc_id: npc.to_owned(),
        name: stored.name,
        romanized_name: (!stored.romanized.is_empty()).then_some(stored.romanized),
        look,
        town: stored.town,
        voice,
    }))
}
