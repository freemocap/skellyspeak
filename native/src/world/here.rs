//! How things stand in a village at one moment, as far as what its people say depends on it.
use super::thorns::{self, Place};
use super::wishes::{self, Decision};
use crate::configuration::Registry;
use crate::model::Result;
use rusqlite::Connection;

pub(super) struct Here {
    pub village: String,
    pub language: String,
    pub variety: String,
    pub places: Vec<Place>,
    pub decided: Vec<Decision>,
}

impl Here {
    pub fn look(db: &Connection, config: &Registry, village: &str) -> Result<Self> {
        let (language, variety) = db.query_row(
            "SELECT language_id,variety_id FROM villages WHERE id=?1",
            [village],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        Ok(Self {
            village: village.to_owned(),
            language,
            variety,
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
