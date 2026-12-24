//! Declarative world-map regions and curated village templates.
//! Domain rules (upgrade costs, features, shop items) stay separate from renderer code.
//! What the loader refuses is in `world_validation`.
use super::world_look::{RegionLook, Resident};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
pub enum ClimateBiome {
    Coastal,
    Highland,
    Valley,
    Woodland,
    Oasis,
    Island,
    Riverfront,
    Meadow,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct GlobeCoordinates {
    pub lat: f64,
    pub lon: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct WorldRegion {
    pub id: String,
    pub label: String,
    pub coordinates: GlobeCoordinates,
    /// IANA name of the zone people there set their clocks by.
    pub time_zone: String,
    pub default_language: String,
    pub default_variety: String,
    pub default_template: String,
    pub climate_biome: ClimateBiome,
    pub architecture_seed: String,
    pub local_flavor_tags: Vec<String>,
    pub look: RegionLook,
    pub residents: Vec<Resident>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct WorldRegions {
    pub schema_version: u32,
    pub revision: String,
    /// The languages whose villages are finished enough to settle in. Every other
    /// place is on the globe too, and says that it is coming.
    pub open_languages: Vec<String>,
    pub regions: Vec<WorldRegion>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
pub enum LocationRole {
    Welcome,
    Plaza,
    Shop,
    Home,
    Cafe,
    Workshop,
    Garden,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct BuildingTier {
    pub tier: u32,
    pub name: String,
    pub upgrade_cost: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct LocationArchetype {
    pub id: String,
    pub role: LocationRole,
    pub label: String,
    pub conversation_focus: String,
    pub unlock_town_level: u32,
    pub tiers: Vec<BuildingTier>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
pub enum ShopItemCategory {
    Food,
    Craft,
    Decor,
    Tool,
    Gift,
    KeyItem,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct ShopItemArchetype {
    pub id: String,
    pub category: ShopItemCategory,
    pub label: String,
    pub base_cost: u32,
    pub required_shop_tier: u32,
    pub npc_gift_bonus: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct LayoutSlot {
    pub slot_id: String,
    pub archetype_id: String,
    pub x: f64,
    pub y: f64,
    pub initial_tier: u32,
    pub unlocked_by_default: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct StarterNpcTemplate {
    /// The villager role this person fills.
    pub id: String,
    /// The building they spend the day at, and move in with.
    pub slot_id: String,
    pub personality_seed: String,
}

/// A kind of person every village has, whoever fills the role there.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct Villager {
    pub id: String,
    pub role: String,
    pub occupation: String,
    /// What is going on at the first visit; may name {village} and {stock}.
    pub scene: String,
    /// What is going on at the visits after it, in turn.
    pub later_scenes: Vec<String>,
    pub vibe: Vec<String>,
}

/// The lie of the land a layout is drawn on.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
pub enum TownSetting {
    Crossroads,
    Harbor,
    Hillside,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct VillageTemplate {
    pub id: String,
    pub label: String,
    pub setting: TownSetting,
    pub summary: String,
    pub ai_flavor_prompt_seed: String,
    pub starting_shop_items: Vec<String>,
    pub layout_slots: Vec<LayoutSlot>,
    pub starter_npcs: Vec<StarterNpcTemplate>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct VillageTemplates {
    pub schema_version: u32,
    pub revision: String,
    pub location_archetypes: Vec<LocationArchetype>,
    pub shop_items: Vec<ShopItemArchetype>,
    pub villagers: Vec<Villager>,
    pub templates: Vec<VillageTemplate>,
}

/// Village names are learner text; this is the only place their length is set.
pub const VILLAGE_NAME_MAX: usize = 80;

impl VillageTemplates {
    /// What is happening as the learner walks up to this villager, having visited
    /// them `earlier` times before.
    pub fn scene(
        &self,
        villager: &Villager,
        village: &str,
        shop_tier: u32,
        earlier: usize,
    ) -> String {
        let scene = match earlier.checked_sub(1) {
            Some(turn) if !villager.later_scenes.is_empty() => {
                &villager.later_scenes[turn % villager.later_scenes.len()]
            }
            _ => &villager.scene,
        };
        let stock = self
            .shop_items
            .iter()
            .filter(|item| item.required_shop_tier <= shop_tier)
            .map(|item| format!("{} ({})", item.label, item.base_cost))
            .collect::<Vec<_>>()
            .join(", ");
        scene
            .replace("{stock}", &stock)
            .replace("{village}", village)
    }

    pub fn villager(&self, id: &str) -> Option<&Villager> {
        self.villagers.iter().find(|v| v.id == id)
    }

    pub fn template(&self, id: &str) -> Option<&VillageTemplate> {
        self.templates.iter().find(|t| t.id == id)
    }

    pub fn archetype(&self, id: &str) -> Option<&LocationArchetype> {
        self.location_archetypes.iter().find(|a| a.id == id)
    }

    pub fn shop_item(&self, id: &str) -> Option<&ShopItemArchetype> {
        self.shop_items.iter().find(|i| i.id == id)
    }
}

impl WorldRegions {
    pub fn region(&self, id: &str) -> Option<&WorldRegion> {
        self.regions.iter().find(|r| r.id == id)
    }

    /// Whether villages speaking this language can be settled in yet.
    pub fn open(&self, language_id: &str) -> bool {
        self.open_languages.iter().any(|open| open == language_id)
    }

    /// Who fills a role in one village. Any language can be spoken anywhere on this
    /// map, and people should be named in the one they speak, so a region whose own
    /// language was replaced borrows residents from a place that speaks it.
    pub fn resident(
        &self,
        region_id: &str,
        language_id: &str,
        variety_id: &str,
        villager_id: &str,
    ) -> Option<&Resident> {
        let speaks = |region: &&WorldRegion| region.default_language == language_id;
        self.region(region_id)
            .filter(speaks)
            .or_else(|| {
                self.regions
                    .iter()
                    .find(|region| speaks(region) && region.default_variety == variety_id)
            })
            .or_else(|| self.regions.iter().find(speaks))
            .and_then(|region| region.residents.iter().find(|r| r.villager == villager_id))
    }
}
