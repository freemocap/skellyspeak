//! How each region is drawn and who lives there. This is presentation and naming:
//! nothing here changes prices, unlocks, language content or learner evidence.
use super::{Result, SPEECH_VOICE, SPEECH_VOICES, error};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use ts_rs::TS;

/// A named six-tone colour, shared by walls, roofs, cloth and hair.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
pub enum WorldPaint {
    Stone,
    Limestone,
    Wood,
    Teak,
    Brick,
    Plaster,
    White,
    Ochre,
    Rose,
    Sky,
    Mint,
    Cobalt,
    Clay,
    Slate,
    Charcoal,
    Thatch,
    Tin,
    Shingle,
    Red,
    Orange,
    Gold,
    Leaf,
    Teal,
    Indigo,
    Violet,
    Pink,
    Cream,
    Grey,
    Black,
    Silver,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
pub enum GrassTone {
    Meadow,
    Lush,
    Alpine,
    Dry,
    Sand,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
pub enum PavingStyle {
    Dirt,
    Cobble,
    Flagstone,
    Brick,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
pub enum WallStyle {
    Stucco,
    Stone,
    Timber,
    Boards,
    Logs,
    Lattice,
    Brick,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
pub enum RoofStyle {
    Gable,
    Chalet,
    Steep,
    Flat,
    Dome,
    Eaves,
    Thatch,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
pub enum WorldPlant {
    Oak,
    Maple,
    Blossom,
    Olive,
    Citrus,
    Pine,
    Birch,
    Cypress,
    Palm,
    Bamboo,
    Banana,
    Agave,
    Cactus,
    Bush,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
pub enum LampStyle {
    Iron,
    Paper,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
pub enum VillageLandmark {
    Windmill,
    Lighthouse,
    Pines,
    None,
}

/// Everything a region decides about how a village there is drawn.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct RegionLook {
    pub grass: GrassTone,
    pub paving: PavingStyle,
    /// Paths, square and quay.
    pub stone: WorldPaint,
    pub cliff: WorldPaint,
    pub wall: WallStyle,
    /// Wall colours, handed out to buildings in turn.
    pub paints: Vec<WorldPaint>,
    pub roof: RoofStyle,
    pub roof_paint: WorldPaint,
    /// Beams, doors and window frames.
    pub frame: WorldPaint,
    /// Awnings, shutters, flags and flowers.
    pub accents: Vec<WorldPaint>,
    pub arched: bool,
    /// Whether houses here are heated by a hearth.
    pub chimneys: bool,
    pub trees: Vec<WorldPlant>,
    pub shrubs: Vec<WorldPlant>,
    pub lamp: LampStyle,
    pub landmark: VillageLandmark,
    /// Whether snow normally lies here in the local winter.
    pub snowy_winter: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
pub enum SkinTone {
    Porcelain,
    Fair,
    Tan,
    Brown,
    Deep,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
pub enum HairCut {
    Short,
    Long,
    Bob,
    Bun,
    Curly,
    Braids,
    Shaved,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
pub enum Headwear {
    #[default]
    None,
    Straw,
    Cap,
    Scarf,
    Beret,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct PersonLook {
    pub skin: SkinTone,
    pub hair: WorldPaint,
    pub cut: HairCut,
    #[serde(default)]
    pub headwear: Headwear,
    pub top: WorldPaint,
    pub bottom: WorldPaint,
    #[serde(default)]
    pub skirt: bool,
    #[serde(default)]
    pub apron: Option<WorldPaint>,
    #[serde(default)]
    pub beard: bool,
    #[serde(default)]
    pub glasses: bool,
}

/// Someone who lives in a region, playing one of the shared villager roles.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct Resident {
    pub villager: String,
    /// Written as their own language writes it.
    pub name: String,
    /// Present exactly when that language is shown with a romanization.
    #[serde(default)]
    pub romanized_name: Option<String>,
    /// How they sound: one of the app's speech voices.
    #[serde(default)]
    pub voice: Option<String>,
    pub look: PersonLook,
}

impl RegionLook {
    pub(super) fn validate(&self, path: &str) -> Result<()> {
        for (count, field) in [
            (self.paints.len(), "paints"),
            (self.accents.len(), "accents"),
            (self.trees.len(), "trees"),
            (self.shrubs.len(), "shrubs"),
        ] {
            if count == 0 {
                return Err(error(
                    path,
                    "empty_look_choice",
                    format!("look.{field} needs at least one entry."),
                ));
            }
        }
        Ok(())
    }
}

/// Every villager role needs exactly one named resident, so no village can be
/// populated by placeholders. In a language that is open to settle in, each also has a
/// voice of their own.
pub(super) fn validate_residents(
    path: &str,
    residents: &[Resident],
    villagers: &BTreeSet<&str>,
    romanized: bool,
    open: bool,
) -> Result<()> {
    let mut roles = BTreeSet::new();
    let mut names = BTreeSet::new();
    for resident in residents {
        let path = format!("{path}.residents.{}", resident.villager);
        if !villagers.contains(resident.villager.as_str()) {
            return Err(error(
                &path,
                "unknown_villager",
                format!("Unknown villager role '{}'.", resident.villager),
            ));
        }
        if !roles.insert(resident.villager.as_str()) {
            return Err(error(
                &path,
                "duplicate_resident",
                "Name one resident per villager role.",
            ));
        }
        if resident.name.trim().is_empty() || !names.insert(resident.name.as_str()) {
            return Err(error(
                &path,
                "invalid_resident_name",
                "Residents of a region need distinct, nonempty names.",
            ));
        }
        let has_romanization = resident
            .romanized_name
            .as_deref()
            .is_some_and(|name| !name.trim().is_empty());
        if has_romanization != romanized || (!romanized && resident.romanized_name.is_some()) {
            return Err(error(
                &path,
                "resident_romanization",
                "Give a romanized name exactly when the region's language is shown with one.",
            ));
        }
        // The voice of reading requests is nobody's own: the hosted service has no person for it.
        if !resident.voice.as_deref().map_or(!open, |voice| {
            voice != SPEECH_VOICE && SPEECH_VOICES.contains(&voice)
        }) {
            return Err(error(
                &path,
                "resident_voice",
                "Give every resident of an open language a voice of their own.",
            ));
        }
    }
    if let Some(missing) = villagers.iter().find(|role| !roles.contains(*role)) {
        return Err(error(
            path,
            "missing_resident",
            format!("No resident is named for villager role '{missing}'."),
        ));
    }
    Ok(())
}
