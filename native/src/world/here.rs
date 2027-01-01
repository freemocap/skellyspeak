//! How things stand in a village at one moment, as far as what its people say depends on it.
use super::details;
use super::facts;
use super::guests::{self, Guest};
use super::overland::{self, PlaceFlavor};
use super::thorns::{self, Place};
use super::visits;
use super::wishes::{self, Decision};
use crate::configuration::Registry;
use crate::configuration::local_stories::Played;
use crate::model::Result;
use rusqlite::{Connection, OptionalExtension, params};
use std::collections::HashMap;

/// Somebody at another place who has told the learner about this one.
pub(super) struct Sent {
    pub by: String,
    pub from: String,
    /// What connects them with whoever is met here first.
    pub tie: String,
}

#[derive(Default)]
pub(super) struct Here {
    pub village: String,
    pub region: String,
    pub kind: String,
    pub language: String,
    pub variety: String,
    pub seed: u32,
    /// True when the learner has already had an answered turn with a villager in another village.
    pub met_elsewhere: bool,
    /// What is known about a place of the map, and what people call whoever is met there first.
    pub flavor: Option<PlaceFlavor>,
    /// The picture that a sight has on the map.
    pub icon: Option<String>,
    /// What it is like there now, in the words of `local-stories.yaml`.
    pub tags: Vec<&'static str>,
    pub sent: Option<Sent>,
    /// Where its people belong, in order, and what those of them have talked about who were talked with.
    pub homes: Vec<String>,
    pub told: Vec<(String, String)>,
    /// Which of the villagers those are, by their number.
    pub people: Vec<usize>,
    /// So many places the learner had come to before this one, counted from a number of their own.
    pub round: usize,
    /// True when this village belongs to a handcrafted `world-regions.yaml` region.
    pub authored_region: bool,
    /// For `kind == "flag"`, maps `slot_id -> wild_traveler_id` from `villages.flavor_json`.
    pub wild_slots: HashMap<String, String>,
    /// How often each scene id has been played (with at least one answered turn) across all villages.
    pub scene_counts: Played,
    pub places: Vec<Place>,
    pub decided: Vec<Decision>,
    /// Everybody from somewhere else whom the village knows, whether they are there now or not.
    pub guests: Vec<Guest>,
}

impl Here {
    pub fn look(db: &Connection, config: &Registry, village: &str) -> Result<Self> {
        let (
            language,
            variety,
            region_id,
            seed,
            kind,
            flavor_json,
            latitude,
            longitude,
            hour,
            month,
            learner,
            before,
        ): (
            String,
            String,
            String,
            u32,
            String,
            String,
            f64,
            f64,
            f64,
            u32,
            String,
            u32,
        ) = db.query_row(
            "SELECT language_id,variety_id,region_id,seed,kind,flavor_json,globe_lat,globe_lon,
                    CAST(strftime('%H','now') AS REAL)+CAST(strftime('%M','now') AS REAL)/60.0,
                    CAST(strftime('%m','now') AS INTEGER),learner_id,
                    (SELECT COUNT(*) FROM villages other
                     WHERE other.learner_id=villages.learner_id AND other.rowid<villages.rowid)
             FROM villages WHERE id=?1",
            [village],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                    r.get(6)?,
                    r.get(7)?,
                    r.get(8)?,
                    r.get(9)?,
                    r.get(10)?,
                    r.get(11)?,
                ))
            },
        )?;
        let saved: serde_json::Value = serde_json::from_str(&flavor_json).unwrap_or_default();
        let met_elsewhere: bool = db.query_row(
            &format!(
                "SELECT EXISTS(
                    SELECT 1 FROM turns t
                    JOIN conversations c ON c.id=t.conversation_id
                    JOIN village_npcs n ON n.id={}
                    WHERE n.village_id<>?1 AND {}
                )",
                super::NPC_OF_CONTACT,
                visits::ANSWERED
            ),
            [village],
            |r| r.get(0),
        )?;
        let flavor = overland::place_flavor(config, &region_id, seed);
        let icon = overland::resolve_place(config, &region_id).and_then(|place| place.icon);
        let sent = db
            .query_row(
                "SELECT m.told_by,m.told_where FROM place_marks m JOIN villages v ON v.id=?1
                 WHERE m.learner_id=v.learner_id AND m.place_id=?2 AND m.kind='told' AND m.told_by<>''
                 ORDER BY m.sequence DESC LIMIT 1",
                params![village, region_id],
                |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)),
            )
            .optional()?
            .map(|(by, from)| Sent {
                by,
                from,
                tie: config
                    .local_stories()
                    .tie(overland::place_seed(&region_id))
                    .to_owned(),
            });
        let mut tags = overland::tags(
            config,
            &region_id,
            &saved,
            latitude,
            facts::moment(latitude, longitude, hour, month),
        );
        if sent.is_some() {
            tags.push("told");
        }
        let live = db
            .prepare(
                "SELECT slot_id,template_npc_id FROM village_npcs WHERE village_id=?1 AND role<>?2
                 ORDER BY slot_id,id",
            )?
            .query_map([village, guests::GUEST], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<Vec<(String, String)>>>()?;
        let people = live.iter().map(|(_, id)| details::number(config, id));
        let told = db
            .prepare(&format!(
                "SELECT n.slot_id,vv.scene_id FROM village_visits vv
                 JOIN conversations c ON c.id=vv.conversation_id
                 JOIN village_npcs n ON n.id={}
                 WHERE n.village_id=?1 AND n.role<>?2 AND vv.scene_id IS NOT NULL ORDER BY c.last_used DESC,c.id",
                super::NPC_OF_CONTACT
            ))?
            .query_map([village, guests::GUEST], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<Vec<(String, String)>>>()?;
        let authored_region = config.world_regions().region(&region_id).is_some();
        let wild_slots: HashMap<String, String> = saved
            .get("wildSlots")
            .and_then(|slots| slots.as_object())
            .map(|slots| {
                slots
                    .iter()
                    .filter_map(|(slot, id)| Some((slot.clone(), id.as_str()?.to_owned())))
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
        let mut here = Self {
            village: village.to_owned(),
            region: region_id.clone(),
            kind,
            language,
            variety,
            seed,
            met_elsewhere,
            flavor,
            icon,
            tags,
            sent,
            people: people.collect(),
            homes: live.into_iter().map(|(home, _)| home).collect(),
            round: overland::place_seed(&learner) as usize % 1_000 + before as usize,
            told,
            authored_region,
            wild_slots,
            scene_counts,
            places: thorns::places(db, config, village)?,
            decided: wishes::decided(db, village)?,
            guests: Vec::new(),
        };
        here.guests = guests::known(db, config, &here, &region_id, (latitude, longitude), month)?;
        Ok(here)
    }

    pub fn place(&self, slot: &str) -> Option<&Place> {
        self.places.iter().find(|place| place.slot == slot)
    }

    /// Whoever goes by this among the people of the village, if they are from somewhere else.
    pub fn guest(&self, villager: &str) -> Option<&Guest> {
        self.guests.iter().find(|guest| guest.person == villager)
    }

    /// The option chosen for a wish, once there is one.
    pub fn decision(&self, wish: &str) -> Option<&Decision> {
        self.decided.iter().find(|decision| decision.wish == wish)
    }

    /// Returns a view of this village spoken in a specific `(language_id, variety_id)`, used when a
    /// multilingual villager or café guest converses in a language other than `village.language_id`.
    pub fn set_language(&mut self, language_id: &str, variety_id: &str) {
        self.language = language_id.to_owned();
        self.variety = variety_id.to_owned();
    }
}
