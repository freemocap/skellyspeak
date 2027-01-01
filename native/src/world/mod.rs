//! Durable world-map, localized village, currency ledger, inventory, and
//! behavioral-shaping domain state. Rust owns all persistent world state;
//! frontend views project snapshots from these contracts.
pub(crate) mod around;
pub mod atlas;
pub mod board;
pub mod cafe;
mod cards;
mod closed_set;
pub(crate) mod clouds;
pub(crate) mod commands;
mod conversation_sparks;
pub(crate) mod deeds;
mod details;
mod dice;
mod earnings;
pub mod economy;
mod facts;
mod games;
pub mod garden;
mod guests;
pub mod gym;
mod hardness;
pub(crate) mod hearing;
pub mod held;
mod here;
mod last_said;
mod levels;
mod named;
pub mod overland;
pub(crate) mod pace;
pub mod people;
pub mod range;
mod repeats;
pub mod ring;
mod said;
mod scenes;
pub mod snapshot;
pub mod square;
pub mod store;
#[cfg(test)]
mod tests;
pub(crate) mod thorns;
pub mod villagers;
pub(crate) mod visits;
pub(crate) mod weather;
mod wishes;

use crate::configuration::difficulty::Asks;
use crate::configuration::{
    behavioral_shaping::BehavioralShapingPolicy,
    phrasebook::Phrasebook,
    stories::SceneProp,
    world::{VillageTemplates, WorldRegions},
    world_look::{PersonLook, RegionLook},
};
use crate::model::Difficulty;
use deeds::{DeedView, Ware};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum PurchaseMode {
    TargetLanguage,
    GestureAssisted,
    RewardDrop,
    Gift,
}

impl PurchaseMode {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::TargetLanguage => "target_language",
            Self::GestureAssisted => "gesture_assisted",
            Self::RewardDrop => "reward_drop",
            Self::Gift => "gift",
        }
    }

    pub fn parse(raw: &str) -> Option<Self> {
        match raw {
            "target_language" => Some(Self::TargetLanguage),
            "gesture_assisted" => Some(Self::GestureAssisted),
            "reward_drop" => Some(Self::RewardDrop),
            "gift" => Some(Self::Gift),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct WorldCatalog {
    pub regions: WorldRegions,
    pub templates: VillageTemplates,
    pub phrasebook: Phrasebook,
    pub behavioral_shaping: BehavioralShapingPolicy,
    pub policy_hash: String,
    /// Everywhere there is somebody to talk with, whether the learner has been there or not. Large
    /// cities come first, the largest of them at the very beginning.
    pub places: Vec<WorldPlace>,
}

/// Somewhere on the globe that can be gone into.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct WorldPlace {
    pub id: String,
    /// Empty for a small place that nobody has written about.
    pub name: String,
    /// What people there call it, where that is written differently.
    pub own: String,
    pub lat: f64,
    pub lon: f64,
    pub kind: WorldPlaceKind,
    pub icon: Option<String>,
    pub known_for: String,
    pub who: String,
    /// Written by hand and a good place to begin, so that it shows from space like a city.
    pub landing: bool,
    /// How many thousand people live there, as far as anybody has counted them.
    pub people: Option<u32>,
    /// The seat of a government, which shows from however far away.
    pub capital: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum WorldPlaceKind {
    City,
    Village,
    Sight,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct VillageBuildingView {
    pub slot_id: String,
    pub archetype_id: String,
    /// 0 while thorns have it.
    pub tier: u32,
    /// Patches of thorns that have let go, and how many it had.
    pub cleared: u32,
    pub thorns: u32,
    pub custom_name: Option<String>,
    pub updated_at: String,
}

/// A talk that can be had with somebody, in front of their place or inside it.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct TalkView {
    /// What is going on with them. Interface text; {name} is what they are called.
    pub scene: String,
    /// It is held inside, with these things in front of them.
    pub inside: bool,
    pub shows: Vec<SceneProp>,
    /// What they are about to say first, where that is written already and no AI is asked for it.
    pub first_line: Option<String>,
    /// Phrases of the phrasebook that answer what they said last, or are about to say first.
    pub answers: Vec<String>,
    /// The same for a visit that is a whole one already, and goes on for as long as the learner stays: everything else
    /// here is about the next one then.
    pub onward: Vec<String>,
    /// What can be had from them by asking for it, and whether they have just asked what the
    /// learner would like.
    pub wares: Vec<Ware>,
    pub asks_for_wares: bool,
    /// Something was said and the visit is not over: talking with them carries on with it.
    pub open: bool,
    /// How hard the next message of this talk may be, and how much it asks for.
    pub level: Difficulty,
    pub asks: Asks,
    /// After how many replies it is a whole one, and the learner can leave any time. Nothing as long as they are
    /// stuck: that takes until they are free.
    pub replies: Option<u32>,
    /// Replies understood at it so far.
    pub understood: u32,
}

/// Somebody who does not live in the village and sits at a table of its café for a day.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GuestView {
    /// Which chair they have, counted from the table by the counter.
    pub seat: u32,
    /// The region they are at home in.
    pub region_id: String,
}

/// Resolves any contact of a villager (primary or secondary language) back to `village_npcs.id`
/// for queries joining from `conversations c`.
pub(super) const NPC_OF_CONTACT: &str = "COALESCE(\
    (SELECT nc.npc_id FROM village_npc_contacts nc WHERE nc.contact_id=c.contact_id),\
    (SELECT vn.id FROM village_npcs vn WHERE vn.contact_id=c.contact_id)\
)";

/// One language a villager or café guest can converse in, with that language's current pacing and
/// open-conversation state.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct NpcLanguageView {
    pub language_id: String,
    pub variety_id: String,
    /// The conversation partner record for this villager in this language, once met in it.
    pub contact_id: Option<String>,
    /// Something was said and the outdoor visit in this language is not over.
    pub open: bool,
    /// Something was said and the indoor visit in this language is not over.
    pub room_open: bool,
    /// Difficulty level for the next or ongoing outdoor talk in this language.
    pub level: Difficulty,
    pub asks: Asks,
    /// Difficulty level for the next or ongoing indoor talk in this language, when they have a room.
    pub room_level: Option<Difficulty>,
    pub room_asks: Option<Asks>,
    /// Written first line for an unstarted outdoor visit in this language, if any.
    pub first_line: Option<String>,
    /// Written first line for an unstarted indoor visit in this language, if any.
    pub room_first_line: Option<String>,
    /// Where the learner stands in this language and variety.
    pub pace: pace::PaceView,
    /// Conversations with this villager in this language that got as far as a reply.
    pub visits: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct VillageNpcView {
    pub id: String,
    pub slot_id: String,
    pub template_npc_id: String,
    pub role: String,
    /// Set for whoever is here only for the day. Everybody else lives here.
    pub guest: Option<GuestView>,
    pub display_name: String,
    pub romanized_name: Option<String>,
    pub look: PersonLook,
    pub personality_seed: String,
    pub contact_id: Option<String>,
    pub friendship_xp: u32,
    /// Whole hearts this friendship has filled; somebody new has none.
    pub hearts: u32,
    /// Brambles do not have their place, so they can come and go.
    pub free: bool,
    /// The talk there is to have with them for whoever walks up outside. One that is held inside
    /// begins with being asked in.
    pub talk: TalkView,
    /// The one for whoever is inside their place already. Nothing where nobody can be.
    pub room: Option<TalkView>,
    /// They want the learner to decide something, and nobody else will.
    pub asks: bool,
    /// The place where thorns let go next when they understand something. None are left without one.
    pub clears: Option<String>,
    pub story_hooks: Vec<String>,
    pub last_visited_at: Option<String>,
    /// Conversations with them that got as far as a reply.
    pub visits: u32,
    /// Languages this villager or café guest can converse in (village language first).
    pub spoken_languages: Vec<NpcLanguageView>,
    /// The language most recently used with this villager, if any.
    pub last_language_id: Option<String>,
}

/// One thing that was decided, and that can be seen in the village.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct WishView {
    pub id: String,
    /// A phrase of the phrasebook.
    pub option: String,
}

/// One clickable outdoor prop anchored to a grounded place dossier fact.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct DossierPropView {
    pub kind: crate::configuration::dossiers::IndexicalPropKind,
    pub slot_affinity: crate::configuration::dossiers::PropSlotAffinity,
    pub label: String,
    pub local_label: String,
    pub fact_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct VillageView {
    pub id: String,
    pub region_id: String,
    pub template_id: String,
    pub name: String,
    /// `"village"`, `"sight"`, or `"flag"`.
    pub kind: String,
    pub seed: u32,
    pub language_id: String,
    pub variety_id: String,
    pub globe_lat: f64,
    pub globe_lon: f64,
    pub look: RegionLook,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub setting: Option<crate::configuration::dossiers::TownSetting>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub indexical_props: Option<Vec<DossierPropView>>,
    pub time_zone: String,
    /// The level somebody met here now would talk at.
    pub difficulty: Difficulty,
    /// The one after it, once visits at a level that the learner has chosen have gone well enough to offer it.
    pub next_difficulty: Option<Difficulty>,
    /// Where the learner stands in what is spoken here, and what moved them last.
    pub pace: pace::PaceView,
    #[ts(type = "Record<string, unknown>")]
    pub flavor: serde_json::Value,
    pub created_at: String,
    pub last_visited_at: String,
    pub revision: i32,
    /// Its square is open. Until then everything but the welcome center lies behind thorns.
    pub awake: bool,
    /// Lines the learner has picked here that have loosened a patch of thorns and not yet let it go.
    pub loosened: u32,
    /// What the learner has decided for people here by saying it.
    pub wishes: Vec<WishView>,
    pub buildings: Vec<VillageBuildingView>,
    pub npcs: Vec<VillageNpcView>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct InventoryItemView {
    pub id: String,
    pub village_id: Option<String>,
    pub item_id: String,
    pub quantity: u32,
    pub purchase_mode: PurchaseMode,
    pub ledger_entry_id: Option<String>,
    pub acquired_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct CurrencyLedgerEntry {
    pub sequence: u32,
    pub id: String,
    pub village_id: Option<String>,
    pub currency_kind: String,
    pub delta: i32,
    pub reason: String,
    pub source_kind: String,
    pub source_id: String,
    pub policy_id: String,
    #[ts(type = "Record<string, unknown>")]
    pub metadata: serde_json::Value,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct BehavioralStateView {
    pub policy_id: String,
    pub active_village_id: Option<String>,
    pub quiet_mode_enabled: bool,
    pub onboarding_step: String,
    pub onboarding_completed: bool,
    pub consecutive_struggle_turns: u32,
    pub consecutive_independent_turns: u32,
    pub recent_friction_sessions: u32,
    pub last_active_at: Option<String>,
    pub last_repaired_construct_id: Option<String>,
    pub repair_payoff_turns_remaining: u32,
    pub ring_pace_days: u32,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct WorldSnapshot {
    pub session_id: String,
    #[ts(type = "number")]
    pub coin_balance: i64,
    pub active_village_id: Option<String>,
    pub villages: Vec<VillageView>,
    pub inventory: Vec<InventoryItemView>,
    pub recent_ledger: Vec<CurrencyLedgerEntry>,
    /// The last things the learner did by saying them, newest first.
    pub recent_deeds: Vec<DeedView>,
    pub behavioral_state: BehavioralStateView,
    pub overland: overland::OverlandSnapshot,
}

#[cfg(test)]
#[derive(Debug, Clone)]
pub struct CreateVillageInput {
    pub region_id: String,
    pub template_id: Option<String>,
    pub name: Option<String>,
    pub language_id: Option<String>,
    pub variety_id: Option<String>,
    pub flavor: Option<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PurchaseShopItemInput {
    pub village_id: String,
    pub item_id: String,
    pub purchase_mode: PurchaseMode,
    pub action_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct PurchaseShopItemResult {
    pub snapshot: WorldSnapshot,
    pub item_id: String,
    pub coins_spent: u32,
    pub friendship_gained: u32,
    pub purchase_mode: PurchaseMode,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UpgradeBuildingInput {
    pub village_id: String,
    pub slot_id: String,
    pub action_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct UpgradeBuildingResult {
    pub snapshot: WorldSnapshot,
    pub slot_id: String,
    pub new_tier: u32,
    pub coins_spent: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BuildOnLotInput {
    pub village_id: String,
    pub slot_id: String,
    pub archetype_id: String,
    pub action_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct BuildOnLotResult {
    pub snapshot: WorldSnapshot,
    pub slot_id: String,
    pub archetype_id: String,
    pub coins_spent: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct OpenNpcConversationResult {
    pub snapshot: WorldSnapshot,
    pub conversation_id: String,
    pub contact_id: String,
    pub npc_id: String,
    pub language_id: String,
    pub variety_id: String,
    /// It is held inside the villager's place.
    pub inside: bool,
    /// Whether anything has been said yet; an unstarted one opens on its scene.
    pub started: bool,
}
