//! How things stand in a village at one moment, as far as what its people say depends on it.
use super::thorns::{self, Place};
use super::visits;
use super::wishes::{self, Decision};
use crate::configuration::Registry;
use crate::model::Result;
use rusqlite::Connection;
use std::collections::HashMap;

pub(super) struct Here {
    pub village: String,
    pub kind: String,
    pub language: String,
    pub variety: String,
    pub seed: u32,
    /// True when the learner has already had an answered turn with a villager in another village.
    pub met_elsewhere: bool,
    /// True when this village comes from `places.yaml` with authored local identity (`known_for`).
    pub has_place_story: bool,
    /// True when this village belongs to a handcrafted `world-regions.yaml` region.
    pub authored_region: bool,
    /// For `kind == "flag"`, maps `slot_id -> wild_traveler_id` from `villages.flavor_json`.
    pub wild_slots: HashMap<String, String>,
    /// How often each scene id has been played (with at least one answered turn) across all villages.
    pub scene_counts: HashMap<String, usize>,
    pub places: Vec<Place>,
    pub decided: Vec<Decision>,
}

impl Here {
    pub fn look(db: &Connection, config: &Registry, village: &str) -> Result<Self> {
        let (language, variety, region_id, seed, kind, flavor_json): (
            String,
            String,
            String,
            u32,
            String,
            String,
        ) = db.query_row(
            "SELECT language_id,variety_id,region_id,seed,kind,flavor_json FROM villages WHERE id=?1",
            [village],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)),
        )?;
        let met_elsewhere: bool = db.query_row(
            &format!(
                "SELECT EXISTS(
                    SELECT 1 FROM turns t
                    JOIN conversations c ON c.id=t.conversation_id
                    JOIN village_npcs n ON n.contact_id=c.contact_id
                    WHERE n.village_id<>?1 AND {}
                )",
                visits::ANSWERED
            ),
            [village],
            |r| r.get(0),
        )?;
        let has_place_story = super::overland::place_flavor(config, &region_id, seed).is_some();
        let authored_region = config.world_regions().region(&region_id).is_some();
        let wild_slots: HashMap<String, String> =
            serde_json::from_str::<serde_json::Value>(&flavor_json)
                .ok()
                .and_then(|v| v.get("wildSlots")?.as_object().cloned())
                .map(|obj| {
                    obj.into_iter()
                        .filter_map(|(k, v)| Some((k, v.as_str()?.to_owned())))
                        .collect()
                })
                .unwrap_or_default();
        let scene_counts: HashMap<String, usize> = db
            .prepare(&format!(
                "SELECT vv.scene_id, COUNT(*)
                 FROM village_visits vv
                 JOIN conversations c ON c.id=vv.conversation_id
                 WHERE EXISTS(SELECT 1 FROM turns t WHERE t.conversation_id=c.id AND {})
                 GROUP BY vv.scene_id",
                visits::ANSWERED
            ))?
            .query_map([], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, u32>(1)? as usize))
            })?
            .collect::<rusqlite::Result<HashMap<_, _>>>()?;
        Ok(Self {
            village: village.to_owned(),
            kind,
            language,
            variety,
            seed,
            met_elsewhere,
            has_place_story,
            authored_region,
            wild_slots,
            scene_counts,
            places: thorns::places(db, config, village)?,
            decided: wishes::decided(db, village)?,
        })
    }

    pub fn place(&self, slot: &str) -> Option<&Place> {
        self.places.iter().find(|place| place.slot == slot)
    }

    /// The option chosen for a wish, once there is one.
    pub fn decision(&self, wish: &str) -> Option<&Decision> {
        self.decided.iter().find(|decision| decision.wish == wish)
    }
}
