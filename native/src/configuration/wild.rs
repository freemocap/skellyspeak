//! Wilderness traveler stories (`content/world/wild.yaml`): who can be met when planting a flag
//! anywhere on the overland map, their terrain affinity, their visible prop, and their beats.
use super::first_words::FirstWords;
use super::local_stories::{self, OutdoorScenes};
use super::phrasebook::Phrasebook;
use super::stories::Beat;
use super::{Result, error};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, HashMap};

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct WildCatalog {
    pub schema_version: u32,
    pub revision: String,
    pub travelers: Vec<WildTraveler>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct WildTraveler {
    pub id: String,
    /// Terrain tags: `coast`, `plain`, `forest`, `mountain`, `desert`, `snow`, `river`, or `any`.
    pub land: Vec<String>,
    /// What is going on, for whoever is about to walk up. Interface text; {name} is the traveler.
    pub title: String,
    /// Name the flag takes once this traveler is freed (e.g., "The kite tree").
    pub flag: String,
    /// Short clause describing them (e.g., "whose kite is stuck in a tree").
    pub who: String,
    /// Prop key drawn beside them in `ui/src/features/world/art/things.ts`.
    pub prop: String,
    /// Concrete visual fact injected into the AI visit prompt.
    pub seen: String,
    /// Words besides those of `first-words.yaml` that they need with somebody who knows almost nothing.
    #[serde(default)]
    pub words: Vec<String>,
    /// Beats while clearing the Babel brambles around them.
    pub beats: Vec<Beat>,
    /// What they do as the brambles let go of them.
    pub free: String,
    /// The same to somebody who knows almost nothing of the language.
    pub free_short: String,
    /// Beats for return visits once free.
    pub later: Vec<Beat>,
    #[serde(skip)]
    #[schemars(skip)]
    scenes: Option<OutdoorScenes>,
}

impl WildTraveler {
    /// What they have to say, for `world::scenes::Telling`.
    pub fn scenes(&self) -> Option<&OutdoorScenes> {
        self.scenes.as_ref()
    }
}

impl WildCatalog {
    pub fn get(&self, id: &str) -> Option<&WildTraveler> {
        self.travelers.iter().find(|t| t.id == id)
    }

    /// Maps an overland biome + coast/river hint to terrain tags used in `wild.yaml`.
    pub fn tags_for(land: &str, coastal: bool, river: u32) -> Vec<&'static str> {
        let mut tags = Vec::new();
        if coastal {
            tags.push("coast");
        }
        if river > 0 {
            tags.push("river");
        }
        match land {
            "jungle" | "taiga" => tags.push("forest"),
            "temperate" => {
                tags.push("forest");
                tags.push("plain");
            }
            "savanna" | "steppe" => tags.push("plain"),
            "desert" => tags.push("desert"),
            "rock" => tags.push("mountain"),
            "snowcap" | "ice" | "tundra" => tags.push("snow"),
            _ => tags.push("plain"),
        }
        tags
    }

    /// Picks up to `count` distinct travelers suited to the terrain, preferring those met least
    /// across all wilderness flags, breaking ties deterministically with `seed`.
    pub fn pick(
        &self,
        land: &str,
        coastal: bool,
        river: u32,
        seed: u32,
        met_counts: &HashMap<String, usize>,
        count: usize,
    ) -> Vec<&WildTraveler> {
        let tags = Self::tags_for(land, coastal, river);
        let fits = |t: &&WildTraveler| {
            t.land
                .iter()
                .any(|tag| tag == "any" || tags.iter().any(|wanted| wanted == tag))
        };
        let mut pool: Vec<&WildTraveler> = self.travelers.iter().filter(fits).collect();
        if pool.len() < count {
            for t in &self.travelers {
                if !pool.iter().any(|existing| existing.id == t.id) {
                    pool.push(t);
                }
            }
        }
        pool.sort_by_key(|t| {
            let stuck_id = format!("{}-stuck", t.id);
            let count_met = met_counts
                .get(&t.id)
                .copied()
                .unwrap_or(0)
                .saturating_add(met_counts.get(&stuck_id).copied().unwrap_or(0));
            let hash =
                t.id.bytes()
                    .fold(seed, |acc, b| acc.wrapping_mul(16_777_619) ^ u32::from(b));
            (count_met, hash)
        });
        pool.into_iter().take(count).collect()
    }

    pub fn validate(&mut self, phrasebook: &Phrasebook, first: &FirstWords) -> Result<()> {
        let base = "world/wild.yaml";
        if self.schema_version != 1 {
            return Err(error(base, "schema_version", "Expected schema_version 1."));
        }
        if self.revision.trim().is_empty() {
            return Err(error(
                base,
                "empty_revision",
                "Expected non-empty revision.",
            ));
        }
        if self.travelers.is_empty() {
            return Err(error(
                base,
                "empty_travelers",
                "Define at least one wilderness traveler.",
            ));
        }
        let valid_tags = [
            "any", "coast", "plain", "forest", "mountain", "desert", "snow", "river",
        ];
        let mut ids = BTreeSet::new();
        for t in &self.travelers {
            let path = format!("{base}#travelers.{}", t.id);
            if t.id.trim().is_empty() || !ids.insert(t.id.as_str()) {
                return Err(error(
                    &path,
                    "invalid_id",
                    "Traveler id must be non-empty and unique.",
                ));
            }
            if t.flag.trim().is_empty()
                || t.who.trim().is_empty()
                || t.prop.trim().is_empty()
                || t.seen.trim().is_empty()
            {
                return Err(error(
                    &path,
                    "empty_field",
                    "Traveler flag, who, prop, and seen must be non-empty.",
                ));
            }
            if t.land.is_empty() || t.land.iter().any(|tag| !valid_tags.contains(&tag.as_str())) {
                return Err(error(&path, "invalid_land", "Unknown terrain tag."));
            }
            if t.beats.len() < 3 || t.later.len() < 3 {
                return Err(error(
                    &path,
                    "invalid_beats",
                    "Each wilderness traveler needs at least 3 stuck beats and 3 return beats.",
                ));
            }
            if !t.title.contains("{name}")
                || t.free.trim().is_empty()
                || t.free.contains(['{', '}'])
            {
                return Err(error(
                    &path,
                    "empty_field",
                    "Say what is going on with {name}, and what they do once they are free.",
                ));
            }
            local_stories::first_words(
                first,
                &path,
                &t.words,
                [&t.beats, &t.later],
                &t.free_short,
            )?;
            local_stories::beats(&path, &t.beats, phrasebook)?;
            local_stories::beats(&format!("{path}.later"), &t.later, phrasebook)?;
        }
        for t in &mut self.travelers {
            t.scenes = Some(OutdoorScenes::new(
                &t.id, &t.title, &t.seen, &t.beats, &t.later,
            ));
        }
        Ok(())
    }
}
