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
    Camp,
    Lot,
    Gym,
}

impl LocationRole {
    /// Somebody can walk into it. Open-air places (square, garden, camp, empty lot) have no walls, and in the gym one
    /// lifts instead of walking about.
    pub fn has_room(self) -> bool {
        !matches!(
            self,
            Self::Plaza | Self::Garden | Self::Camp | Self::Lot | Self::Gym
        )
    }

    /// No brambles ever have it: what is built on a lot is built there because it is free.
    pub fn stands_open(self) -> bool {
        matches!(self, Self::Welcome | Self::Lot | Self::Gym)
    }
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
    /// Patches of brambles that have to let go before the place is open.
    pub thorns: u32,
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

/// Something the café serves.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct MenuItem {
    /// The phrase of the phrasebook that names it.
    pub phrase: String,
    pub price: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct LayoutSlot {
    pub slot_id: String,
    pub archetype_id: String,
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct StarterNpcTemplate {
    /// The villager role this person fills.
    pub id: String,
    /// The place they belong to, and are stuck in until it is open.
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
    pub vibe: Vec<String>,
}

/// The lie of the land a layout is drawn on.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "kebab-case")]
pub enum TownSetting {
    Crossroads,
    Harbor,
    Hillside,
    RiverCrossing,
    PlazaCathedral,
    DesertOasis,
    MountainPass,
    IslandFerry,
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
    pub menu: Vec<MenuItem>,
    pub villagers: Vec<Villager>,
    pub templates: Vec<VillageTemplate>,
}

/// Village names are learner text; this is the only place their length is set.
pub const VILLAGE_NAME_MAX: usize = 80;

impl VillageTemplates {
    pub fn villager(&self, id: &str) -> Option<&Villager> {
        self.villagers.iter().find(|v| v.id == id)
    }

    pub fn template(&self, id: &str) -> Option<&VillageTemplate> {
        self.templates.iter().find(|t| t.id == id)
    }

    pub fn archetype(&self, id: &str) -> Option<&LocationArchetype> {
        self.location_archetypes.iter().find(|a| a.id == id)
    }

    /// Whether somebody has a room to be visited in, in every village layout that includes them.
    pub fn rooms(&self, villager: &str) -> bool {
        let mut included = self
            .templates
            .iter()
            .filter(|template| {
                template.layout_slots.iter().any(|slot| {
                    self.archetype(&slot.archetype_id)
                        .is_some_and(|a| a.role == LocationRole::Welcome)
                })
            })
            .filter(|template| template.starter_npcs.iter().any(|npc| npc.id == villager))
            .peekable();
        if included.peek().is_none() {
            return false;
        }
        included.all(|template| {
            let npc = template.starter_npcs.iter().find(|npc| npc.id == villager);
            npc.and_then(|npc| {
                let slots = &template.layout_slots;
                slots.iter().find(|slot| slot.slot_id == npc.slot_id)
            })
            .and_then(|slot| self.archetype(&slot.archetype_id))
            .is_some_and(|place| place.role.has_room())
        })
    }

    pub fn shop_item(&self, id: &str) -> Option<&ShopItemArchetype> {
        self.shop_items.iter().find(|i| i.id == id)
    }

    /// What can be had from somebody by asking for it, which goes by their place: the shop's goods,
    /// or what the café serves.
    pub fn sells(&self, villager: &str) -> Option<LocationRole> {
        let template = self.templates.first()?;
        let npc = template
            .starter_npcs
            .iter()
            .find(|npc| npc.id == villager)?;
        let slot = template
            .layout_slots
            .iter()
            .find(|slot| slot.slot_id == npc.slot_id)?;
        let role = self.archetype(&slot.archetype_id)?.role;
        matches!(role, LocationRole::Shop | LocationRole::Cafe).then_some(role)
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
