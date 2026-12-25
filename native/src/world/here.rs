//! How things stand in a village at one moment, as far as what its people say depends on it.
use super::thorns::{self, Place};
use super::visits;
use super::wishes::{self, Decision};
use crate::configuration::Registry;
use crate::model::Result;
use rusqlite::Connection;

pub(super) struct Here {
    pub village: String,
    pub language: String,
    pub variety: String,
    pub seed: u32,
    /// True when the learner has already had an answered turn with a villager in another village.
    pub met_elsewhere: bool,
    /// True when this village comes from `places.yaml` with authored local identity (`known_for`).
    pub has_place_story: bool,
    pub places: Vec<Place>,
    pub decided: Vec<Decision>,
}

impl Here {
    pub fn look(db: &Connection, config: &Registry, village: &str) -> Result<Self> {
        let (language, variety, region_id, seed): (String, String, String, u32) = db.query_row(
            "SELECT language_id,variety_id,region_id,seed FROM villages WHERE id=?1",
            [village],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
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
        Ok(Self {
            village: village.to_owned(),
            language,
            variety,
            seed,
            met_elsewhere,
            has_place_story,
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
