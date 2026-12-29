//! How a town lies that nobody has written about: around a harbor, at a ford, up on a slope. It is decided once, when
//! somebody comes there for the first time, from what the map knows about the place, and the village keeps it.
use super::mix_flavor;
use crate::configuration::world::TownSetting;

/// What the map knows about a place, as far as it decides how people build there.
#[derive(Debug, Clone, Copy)]
pub(super) struct Ground<'a> {
    /// What grows there.
    pub land: &'a str,
    /// How much the land goes up and down, from 0 to 1.
    pub high: f64,
    /// The size of the largest river, from 1 to 9.
    pub river: u32,
    /// How far away the nearest water is that is no river, from 0 to 1.
    pub sea_near: Option<f64>,
    /// How much of everything around the place is water, from 0 to 1.
    pub sea_around: f64,
    /// How many thousand people live there.
    pub people_k: u32,
    pub seed: u32,
}

/// The water is in the next field of the map.
const BESIDE: f64 = 0.5;
/// So much water is only around small islands, and at the end of a cape.
const NEARLY_ALL: f64 = 0.7;
/// A river that somebody has to have a bridge or a ferry for, and one that is larger than anything else about a place.
const RIVER: u32 = 2;
const GREAT_RIVER: u32 = 3;

pub(super) fn setting(ground: &Ground<'_>) -> TownSetting {
    // Where one kind of land ends and the next begins is not the same everywhere, or whole countries would look alike.
    let luck = f64::from(mix_flavor(ground.seed.wrapping_add(0x51_ed27))) / f64::from(u32::MAX);
    let from = |low: f64, high: f64| low + (high - low) * luck;
    if ground.sea_around >= NEARLY_ALL {
        TownSetting::IslandFerry
    } else if ground.river >= GREAT_RIVER {
        TownSetting::RiverCrossing
    } else if ground.sea_near.is_some_and(|near| near <= BESIDE) {
        if ground.high >= from(0.3, 0.5) {
            TownSetting::Hillside
        } else {
            TownSetting::Harbor
        }
    } else if ground.river >= RIVER {
        TownSetting::RiverCrossing
    } else if ground.high >= from(0.4, 0.6) {
        TownSetting::MountainPass
    } else if ground.high >= from(0.18, 0.38) {
        TownSetting::Hillside
    } else if ground.land == "desert" {
        TownSetting::DesertOasis
    } else if f64::from(ground.people_k) >= from(20.0, 200.0) {
        TownSetting::PlazaCathedral
    } else {
        TownSetting::Crossroads
    }
}

/// One of eight ways to lay out the same town: the other way round, and with other people in each house.
pub(super) fn variant(seed: u32) -> u32 {
    mix_flavor(seed) % 8
}

/// The layout from `village-templates.yaml` whose houses can all be walked to in a town that lies like this. Those of the
/// others would stand in the water here, or halfway down a cliff.
pub(super) fn template(setting: TownSetting) -> &'static str {
    match setting {
        TownSetting::Harbor | TownSetting::IslandFerry => "harbor-market",
        TownSetting::Hillside => "hillside-hamlet",
        TownSetting::Crossroads
        | TownSetting::RiverCrossing
        | TownSetting::PlazaCathedral
        | TownSetting::DesertOasis
        | TownSetting::MountainPass => "cozy-crossroads",
    }
}

/// How a village lies that is there already: as somebody has written about its place, or as it was decided when the
/// learner first came there. One from before anything was decided lies as its layout says.
pub(in crate::world) fn of_village(
    written: Option<TownSetting>,
    template_id: &str,
    saved: &serde_json::Value,
) -> Option<TownSetting> {
    match written {
        // Some houses of this layout cannot be reached on a slope, and some towns could not be drawn at all.
        Some(TownSetting::Hillside) if template_id == "cozy-crossroads" => {
            Some(TownSetting::MountainPass)
        }
        Some(written) => Some(written),
        None => serde_json::from_value(saved["setting"].clone()).ok(),
    }
}

#[cfg(test)]
mod tests;
