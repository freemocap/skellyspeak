//! Overland world state, place resolution, `enter_place`, and conversation place tips.
//! Ring geometry and sight rules come strictly from `super::ring`.
use super::{earnings, ring, snapshot, store, villagers, visits};
use crate::configuration::{
    Registry,
    places::{ChancePlace, LandKind, PlaceKind},
    world::{VILLAGE_NAME_MAX, WorldRegion},
    world_look::RegionLook,
};
use crate::conversations::visit_prompt::Line;
use crate::model::{AppError, ErrorCode, Result};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet, HashMap};
use ts_rs::TS;
use uuid::Uuid;

const RAD: f64 = std::f64::consts::PI / 180.0;
const TIP_RANGE_KM: f64 = 900.0;
const DEFAULT_PACE_DAYS: u32 = 0;

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct OverlandTongue {
    pub code: String,
    pub name: String,
    pub own: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct OverlandTold {
    pub by: String,
    pub where_name: String,
    pub turn_id: Option<String>,
    pub said: String,
    pub created_at: String,
    pub from_lat: f64,
    pub from_lon: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct OverlandPlaceView {
    pub id: String,
    pub name: String,
    /// `"village"`, `"sight"`, or `"flag"`.
    pub kind: String,
    pub lat: f64,
    pub lon: f64,
    pub known_for: String,
    pub icon: Option<String>,
    pub who: String,
    pub gives: String,
    pub tale: Option<String>,
    pub landing: bool,
    /// `"free"`, `"caught"`, `"told"`, or `"landing"`.
    pub status: String,
    pub free: bool,
    pub heart: bool,
    pub order: u32,
    pub reach_km: f64,
    /// For wilderness flags (`kind == "flag"`): how many travelers are understood out of `cast_total`.
    pub done: u32,
    pub cast_total: u32,
    pub village_id: Option<String>,
    pub lost_at: Option<String>,
    pub told: Option<OverlandTold>,
    pub languages: Vec<OverlandTongue>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct OverlandRingView {
    pub heart_id: String,
    pub members: Vec<String>,
    pub last_talked_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct OverlandSnapshot {
    pub places: Vec<OverlandPlaceView>,
    pub rings: Vec<OverlandRingView>,
    pub pace_days: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EnterPlaceInput {
    pub place_id: String,
    pub language_id: Option<String>,
    pub variety_id: Option<String>,
    pub template_id: Option<String>,
    pub name: Option<String>,
    /// Optional land hint from the map (`sea`, `mountains`, `rock`, `snowcap`, etc.).
    pub land: Option<String>,
    /// True when the place borders sea on the map.
    pub coastal: Option<bool>,
    /// Optional terrain details from the globe grid for scenic sight rendering.
    pub high: Option<f64>,
    pub sea_dx: Option<f64>,
    pub sea_dy: Option<f64>,
    pub sea_near: Option<f64>,
    pub river: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PlantFlagInput {
    pub lat: f64,
    pub lon: f64,
    pub land: Option<String>,
    pub high: Option<f64>,
    pub sea_dx: Option<f64>,
    pub sea_dy: Option<f64>,
    pub sea_near: Option<f64>,
    pub river: Option<u32>,
    pub language_id: Option<String>,
    pub variety_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct EnterPlaceResult {
    pub snapshot: super::WorldSnapshot,
    pub village_id: String,
}

/// How far around a large city no smaller place is offered: it would only stand in its way.
const OUTSKIRTS_KM: f64 = 26.0;

/// Everywhere there is somebody to talk with: the large cities, the capitals, the stations of
/// Antarctica, what has been written, and the smaller places between them.
pub(crate) fn everywhere(config: &Registry) -> Vec<super::WorldPlace> {
    use super::{WorldPlace, WorldPlaceKind};
    let cities = &config.cities().cities;
    let named: HashMap<&str, &crate::configuration::places::GazetteerPlace> = config
        .place_gazetteer()
        .places
        .iter()
        .map(|place| (place.id.as_str(), place))
        .collect();
    let mut all: Vec<WorldPlace> = cities
        .iter()
        .map(|city| WorldPlace {
            id: city.id.clone(),
            name: city.name.clone(),
            own: city.own.clone(),
            lat: city.lat,
            lon: city.lon,
            kind: if city.icon.is_some() {
                WorldPlaceKind::Sight
            } else {
                WorldPlaceKind::City
            },
            icon: city.icon.clone(),
            known_for: city.known_for.clone(),
            who: city.who.clone(),
            landing: false,
            people: Some(city.people).filter(|people| *people > 0),
            capital: city.capital,
        })
        .collect();
    // The villages that were written first, wherever people speak a language that is open.
    let regions = config.world_regions();
    all.extend(
        regions
            .regions
            .iter()
            .filter(|region| regions.open(&region.default_language))
            .map(|region| WorldPlace {
                id: region.id.clone(),
                name: region.label.clone(),
                own: String::new(),
                lat: region.coordinates.lat,
                lon: region.coordinates.lon,
                kind: WorldPlaceKind::Village,
                icon: None,
                known_for: region.architecture_seed.to_lowercase(),
                who: region
                    .residents
                    .iter()
                    .find(|resident| resident.villager == "guide")
                    .map(|guide| guide.romanized_name.clone().unwrap_or(guide.name.clone()))
                    .unwrap_or_default(),
                landing: true,
                people: super::board::network::match_city_people_k(
                    config,
                    &region.id,
                    &region.label,
                    region.coordinates.lat,
                    region.coordinates.lon,
                ),
                capital: false,
            }),
    );
    // Nothing that was settled by chance lies right on top of any of these.
    let towns: Vec<(f64, f64)> = all.iter().map(|place| (place.lat, place.lon)).collect();
    all.extend(config.written_places().places.iter().map(|p| {
        WorldPlace {
            id: p.id.clone(),
            name: p.name.clone(),
            own: String::new(),
            lat: p.lat,
            lon: p.lon,
            kind: match p.kind {
                PlaceKind::Village => WorldPlaceKind::Village,
                PlaceKind::Sight => WorldPlaceKind::Sight,
            },
            icon: p.icon.clone(),
            known_for: p.known_for.clone(),
            who: p.who.clone(),
            landing: p.landing,
            people: matches!(p.kind, PlaceKind::Village)
                .then(|| {
                    super::board::network::match_city_people_k(config, &p.id, &p.name, p.lat, p.lon)
                })
                .flatten(),
            capital: false,
        }
    }));
    all.extend(
        config
            .chance_places()
            .places
            .iter()
            .filter(|p| {
                !towns.iter().any(|town| {
                    (town.0 - p.lat).abs() < 0.3 && ring::km(*town, (p.lat, p.lon)) < OUTSKIRTS_KM
                })
            })
            .map(|p| {
                let text = named.get(p.id.as_str());
                WorldPlace {
                    id: p.id.clone(),
                    name: text.map(|t| t.name.clone()).unwrap_or_default(),
                    own: String::new(),
                    lat: p.lat,
                    lon: p.lon,
                    kind: if p.icon.is_some() {
                        WorldPlaceKind::Sight
                    } else {
                        WorldPlaceKind::Village
                    },
                    icon: p.icon.clone(),
                    known_for: text.map(|t| t.known_for.clone()).unwrap_or_default(),
                    who: text.map(|t| t.who.clone()).unwrap_or_default(),
                    landing: false,
                    people: text.and_then(|t| t.people),
                    capital: false,
                }
            }),
    );
    all
}

/// Unified metadata for a place resolved from `cities.yaml`, `places.yaml`,
/// `places-by-chance.yaml`, or legacy `world-regions.yaml`.
#[derive(Debug, Clone)]
pub(crate) struct ResolvedPlace {
    pub id: String,
    pub name: String,
    pub kind: &'static str,
    pub lat: f64,
    pub lon: f64,
    pub known_for: String,
    pub icon: Option<String>,
    pub who: String,
    pub gives: String,
    pub tale: Option<String>,
    pub landing: bool,
    pub land: Option<LandKind>,
}

pub(crate) fn resolve_place(config: &Registry, place_id: &str) -> Option<ResolvedPlace> {
    if let Some(p) = config
        .written_places()
        .places
        .iter()
        .find(|p| p.id == place_id)
    {
        return Some(ResolvedPlace {
            id: p.id.clone(),
            name: p.name.clone(),
            kind: match p.kind {
                PlaceKind::Village => "village",
                PlaceKind::Sight => "sight",
            },
            lat: p.lat,
            lon: p.lon,
            known_for: p.known_for.clone(),
            icon: p.icon.clone(),
            who: p.who.clone(),
            gives: p.gives.clone(),
            tale: p.tale.clone(),
            landing: p.landing,
            land: None,
        });
    }
    if let Some(city) = config.cities().cities.iter().find(|c| c.id == place_id) {
        return Some(ResolvedPlace {
            id: city.id.clone(),
            name: city.name.clone(),
            kind: if city.icon.is_some() {
                "sight"
            } else {
                "village"
            },
            lat: city.lat,
            lon: city.lon,
            known_for: city.known_for.clone(),
            icon: city.icon.clone(),
            who: city.who.clone(),
            gives: String::new(),
            tale: None,
            landing: false,
            land: Some(city.land),
        });
    }
    if let Some(p) = config
        .chance_places()
        .places
        .iter()
        .find(|p| p.id == place_id)
    {
        let gaz = config.place_gazetteer().get(&p.id);
        return Some(ResolvedPlace {
            id: p.id.clone(),
            name: gaz.map(|g| g.name.clone()).unwrap_or_default(),
            kind: if p.icon.is_some() { "sight" } else { "village" },
            lat: p.lat,
            lon: p.lon,
            known_for: gaz.map(|g| g.known_for.clone()).unwrap_or_default(),
            icon: p.icon.clone(),
            who: gaz.map(|g| g.who.clone()).unwrap_or_default(),
            gives: String::new(),
            tale: None,
            landing: false,
            land: Some(p.land),
        });
    }
    config
        .world_regions()
        .region(place_id)
        .map(|r| ResolvedPlace {
            id: r.id.clone(),
            name: r.label.clone(),
            kind: "village",
            lat: r.coordinates.lat,
            lon: r.coordinates.lon,
            known_for: r.architecture_seed.clone(),
            icon: None,
            who: String::new(),
            gives: String::new(),
            tale: None,
            landing: false,
            land: None,
        })
}

/// Deterministic non-zero FNV-1a seed from a place id.
pub(crate) fn place_seed(place_id: &str) -> u32 {
    let mut hash: u32 = 2_166_136_261;
    for byte in place_id.as_bytes() {
        hash ^= u32::from(*byte);
        hash = hash.wrapping_mul(16_777_619);
    }
    hash.max(1)
}

/// Concrete local identity for an overland place—authored directly from `places.yaml` when
/// available, or deterministically derived from terrain and seed for `places-by-chance.yaml`.
#[derive(Debug, Clone)]
pub(crate) struct PlaceFlavor {
    pub known_for: String,
    pub who: String,
    pub gives: String,
}

fn mix_flavor(mut x: u32) -> u32 {
    x ^= x >> 16;
    x = x.wrapping_mul(0x7feb_352d);
    x ^= x >> 15;
    x = x.wrapping_mul(0x846c_a68b);
    x ^ (x >> 16)
}

/// What people say of a sight that nobody has written about, by what it is.
fn known_sight(icon: &str) -> &'static [&'static str] {
    match icon {
        "abbey" => &[
            "quiet courtyards, and bells at every hour",
            "old books and a herb garden",
        ],
        "acacia" => &[
            "herds at the water hole at dawn",
            "long grass under a wide sky",
        ],
        "arch" => &[
            "a rock that wind and rain have shaped",
            "stone that looks different from every side",
        ],
        "ash" => &["a black slope that one can slide down"],
        "balls" => &["stone balls that nobody can explain"],
        "bus" => &["a painted bus that stopped here for good"],
        "canoe" => &[
            "a river that is the only road",
            "canoes tied along the bank",
        ],
        "canyon" => &[
            "walls of stone in more colors than one can count",
            "a river far down between two walls",
        ],
        "castle" => &[
            "walls as thick as a room, and a view over everything",
            "a tower that one can climb",
        ],
        "cave" => &[
            "cool air that streams out of the rock",
            "stone that has grown drop by drop",
        ],
        "ceiba" => &["one enormous tree, and everything that lives in it"],
        "cenote" => &["a round pool deep down in the rock"],
        "dunes" => &[
            "dunes that are somewhere else every year",
            "sand that sings when the wind is right",
        ],
        "forest" => &[
            "trees so old that they have names",
            "animals that come out at dusk",
            "paths that only the deer know",
        ],
        "glacier" => &["blue ice that creaks", "ice that moves a little every day"],
        "island" => &[
            "a path all the way around the shore",
            "one boat a day and a lot of time",
        ],
        "lake" => &[
            "the sky, twice, on still mornings",
            "a boat that anybody may borrow",
            "ice in winter and swimmers in summer",
        ],
        "lighthouse" => &[
            "a lamp that turns every night",
            "a stair with more steps than anybody remembers",
        ],
        "mosque" => &["blue tiles, and a courtyard that is cool at noon"],
        "mountain" => &[
            "a way to the top that takes a whole day",
            "clouds that get caught on the summit",
            "snow that stays longer than anywhere else",
        ],
        "oasis" => &[
            "palms, shade and a deep well in the middle of the sand",
            "dates, and stories from everybody who passes through",
        ],
        "observatory" => &[
            "a dome that opens at night",
            "a very dark sky and very strong coffee",
        ],
        "pools" => &["rock pools that have the color of the sky"],
        "pyramid" => &["stones that were here before any street"],
        "quetzal" => &["a green bird that shows itself only to the patient"],
        "radio" => &["a mast that sends music over the whole valley"],
        "ruins" => &[
            "streets of a city that nobody lives in any more",
            "columns in the grass",
            "walls that are older than anybody can say",
        ],
        "salt" => &[
            "salt as far as one can see",
            "hills of salt that glitter at noon",
        ],
        "shrine" => &[
            "incense, bells and a great many steps",
            "carvings that tell a whole story",
        ],
        "spring" => &[
            "warm water that steams in the morning",
            "a pool as hot as a bath",
        ],
        "stones" => &["standing stones, and many ideas about who put them there"],
        "temple" => &["a temple whose steps go up above the trees"],
        "turtle" => &["sea turtles, and coral in every color"],
        "volcano" => &[
            "warm ground and a mountain that smokes now and then",
            "black sand, and a mountain that rumbles at night",
        ],
        "waterfall" => &[
            "water that one hears long before one sees it",
            "a rainbow in the spray on sunny mornings",
        ],
        _ => &[],
    }
}

fn land_name(land: LandKind) -> &'static str {
    match land {
        LandKind::Jungle => "jungle",
        LandKind::Temperate => "temperate",
        LandKind::Taiga => "taiga",
        LandKind::Savanna => "savanna",
        LandKind::Steppe => "steppe",
        LandKind::Desert => "desert",
        LandKind::Tundra => "tundra",
        LandKind::Rock => "rock",
        LandKind::Snowcap => "snowcap",
        LandKind::Ice => "ice",
    }
}

/// What the land around a place is called in `local-stories.yaml`.
fn land_tags(land: &str) -> &'static [&'static str] {
    match land {
        "jungle" => &["jungle"],
        "savanna" | "steppe" => &["plain"],
        "desert" => &["desert"],
        "rock" => &["mountain"],
        "snowcap" => &["mountain", "cold"],
        "taiga" | "tundra" | "ice" => &["cold"],
        _ => &["green"],
    }
}

/// From this many thousand people on a place is a city, and from there on a metropolis.
const CITY: u32 = 300;
const METROPOLIS: u32 = 3000;
/// Higher up than this, by the relief of the map, one is among mountains.
const HIGH: f64 = 0.45;
/// Further from the equator than this there is snow in winter.
const SNOWY: f64 = 52.0;

/// What a place is like now, in the words of `local-stories.yaml`. `saved` is what the village keeps
/// about the land it stands on.
pub(super) fn tags(
    config: &Registry,
    region_id: &str,
    saved: &serde_json::Value,
    latitude: f64,
    (time, season): (&str, Option<&str>),
) -> Vec<&'static str> {
    let city = config.cities().cities.iter().find(|c| c.id == region_id);
    let land = saved["land"].as_str().unwrap_or("temperate");
    let people = city
        .map(|city| city.people)
        .or_else(|| {
            config
                .place_gazetteer()
                .get(region_id)
                .and_then(|gaz| gaz.people)
        })
        .unwrap_or(0);
    let mut tags = vec![
        "any",
        if people >= METROPOLIS {
            "metropolis"
        } else if people >= CITY {
            "city"
        } else {
            "town"
        },
    ];
    tags.extend(land_tags(land));
    let mut also = |tag: &'static str, holds: bool| {
        if holds && !tags.contains(&tag) {
            tags.push(tag);
        }
    };
    also("capital", city.is_some_and(|city| city.capital));
    also("coast", saved["sea"].is_object());
    also(
        "river",
        saved["river"].as_u64().is_some_and(|river| river > 0),
    );
    also(
        "mountain",
        saved["high"].as_f64().is_some_and(|high| high > HIGH),
    );
    let winter = season == Some("winter");
    let cold = matches!(land, "taiga" | "tundra") || latitude.abs() > SNOWY;
    also(
        "snow",
        matches!(land, "ice" | "snowcap") || (winter && cold),
    );
    also("night", time == "night");
    tags
}

/// A place that nobody has written about is known for what is typical of its part of the world.
fn chance_flavor(config: &Registry, place: &ChancePlace, seed: u32) -> PlaceFlavor {
    const ANYWHERE: &[&str] = &[
        "a great deal of sky",
        "wind from every side",
        "evenings on which one hears everything",
    ];
    let lot = mix_flavor(seed.wrapping_add(0x9e37_79b9)) as usize;
    let sights = place.icon.as_deref().map_or(&[][..], known_sight);
    let known_for = match sights.get(lot % sights.len().max(1)) {
        Some(sight) => (*sight).to_owned(),
        None => match config.areas().of(place.lat, place.lon) {
            Some(area) => area.typical[lot % area.typical.len()].clone(),
            None => ANYWHERE[lot % ANYWHERE.len()].to_owned(),
        },
    };
    PlaceFlavor {
        known_for,
        who: config
            .local_stories()
            .local(land_tags(land_name(place.land)), seed)
            .to_owned(),
        gives: String::new(),
    }
}

/// Returns local place flavor for overland places (`cities.yaml`, `places.yaml` or
/// `places-by-chance.yaml`).
/// Returns `None` for legacy `world-regions.yaml` regions.
pub(crate) fn place_flavor(config: &Registry, region_id: &str, seed: u32) -> Option<PlaceFlavor> {
    if let Some(p) = config
        .written_places()
        .places
        .iter()
        .find(|p| p.id == region_id)
    {
        if p.known_for.is_empty() && p.who.is_empty() {
            return None;
        }
        return Some(PlaceFlavor {
            known_for: p.known_for.clone(),
            who: p.who.clone(),
            gives: p.gives.clone(),
        });
    }
    if let Some(city) = config.cities().cities.iter().find(|c| c.id == region_id) {
        return Some(PlaceFlavor {
            known_for: city.known_for.clone(),
            who: city.who.clone(),
            gives: String::new(),
        });
    }
    if let Some(p) = config
        .chance_places()
        .places
        .iter()
        .find(|p| p.id == region_id)
    {
        let effective_seed = if seed > 0 { seed } else { place_seed(&p.id) };
        let fallback = chance_flavor(config, p, effective_seed);
        if let Some(gaz) = config.place_gazetteer().get(&p.id) {
            return Some(PlaceFlavor {
                known_for: if gaz.known_for.is_empty() {
                    fallback.known_for
                } else {
                    gaz.known_for.clone()
                },
                who: if gaz.who.is_empty() {
                    fallback.who
                } else {
                    gaz.who.clone()
                },
                gives: String::new(),
            });
        }
        return Some(fallback);
    }
    None
}

/// IANA `Etc/GMT` zone for a longitude when a place is not listed in `world-regions.yaml`.
pub(crate) fn approximate_time_zone(lon: f64) -> String {
    let hours = (lon / 15.0).round().clamp(-12.0, 12.0) as i32;
    if hours == 0 {
        "Etc/GMT".to_owned()
    } else if hours > 0 {
        format!("Etc/GMT-{hours}")
    } else {
        format!("Etc/GMT+{}", -hours)
    }
}

pub(crate) fn time_zone_for_place(config: &Registry, region_id: &str, lon: f64) -> String {
    config
        .world_regions()
        .region(region_id)
        .map(|r| r.time_zone.clone())
        .unwrap_or_else(|| approximate_time_zone(lon))
}

/// Derives a `RegionLook` for any village, whether it comes from `world-regions.yaml`
/// or from `places.yaml` / `places-by-chance.yaml`.
pub(crate) fn look_for_place(config: &Registry, region_id: &str, lat: f64, lon: f64) -> RegionLook {
    let regions = &config.world_regions().regions;
    let mut base = if let Some(exact) = regions.iter().find(|r| r.id == region_id) {
        exact.look.clone()
    } else if let Some(land) = resolve_place(config, region_id).and_then(|p| p.land) {
        let preferred_id = match land {
            LandKind::Desert => Some("maghreb-oasis"),
            LandKind::Ice | LandKind::Tundra | LandKind::Taiga | LandKind::Snowcap => {
                Some("bavaria-alpine")
            }
            _ => None,
        };
        preferred_id
            .and_then(|id| regions.iter().find(|r| r.id == id))
            .map(|r| r.look.clone())
            .unwrap_or_else(|| {
                nearest_region(regions, lat, lon)
                    .map(|r| r.look.clone())
                    .unwrap_or_else(|| regions[0].look.clone())
            })
    } else {
        nearest_region(regions, lat, lon)
            .map(|r| r.look.clone())
            .unwrap_or_else(|| regions[0].look.clone())
    };
    if let Some(dossier) = config.dossier_for_place(region_id)
        && let Some(profile) = config
            .architectural_profiles()
            .get(&dossier.architectural_profile)
    {
        // Compositional subtle-harmony override: preserve climate ground/flora, apply real architecture.
        base.paving = profile.paving;
        base.stone = profile.stone;
        base.cliff = profile.cliff;
        base.wall = profile.wall;
        base.paints = profile.paints.clone();
        base.roof = profile.roof;
        base.roof_paint = profile.roof_paint;
        base.frame = profile.frame;
        base.accents = profile.accents.clone();
        base.arched = profile.arched;
        base.chimneys = profile.chimneys;
        base.lamp = profile.lamp;
        base.landmark = profile.default_landmark;
    }
    base
}

fn nearest_region(regions: &[WorldRegion], lat: f64, lon: f64) -> Option<&WorldRegion> {
    regions.iter().min_by(|a, b| {
        let da = ring::km((lat, lon), (a.coordinates.lat, a.coordinates.lon));
        let db = ring::km((lat, lon), (b.coordinates.lat, b.coordinates.lon));
        da.total_cmp(&db)
    })
}

fn tongue_code_to_language(code: &str) -> Option<&'static str> {
    match code {
        "es" => Some("spanish"),
        "ar" => Some("arabic"),
        "fr" => Some("french"),
        "de" => Some("german"),
        "it" => Some("italian"),
        "pt" => Some("portuguese"),
        "ja" => Some("japanese"),
        "ko" => Some("korean"),
        "zh" => Some("mandarin"),
        "yue" => Some("cantonese"),
        "ga" => Some("irish"),
        "hi" => Some("hindi"),
        "ml" => Some("malayalam"),
        "id" => Some("indonesian"),
        "th" => Some("thai"),
        "tr" => Some("turkish"),
        "vi" => Some("vietnamese"),
        "bn" => Some("bengali"),
        "ur" => Some("urdu"),
        "uk" => Some("ukrainian"),
        "ru" => Some("russian"),
        "en" => Some("english"),
        "el" => Some("greek"),
        "pl" => Some("polish"),
        "cs" => Some("czech"),
        "sk" => Some("slovak"),
        "hr" => Some("bosnian-croatian-serbian"),
        "nl" => Some("dutch"),
        "sv" => Some("swedish"),
        "no" => Some("norwegian"),
        "da" => Some("danish"),
        "is" => Some("icelandic"),
        "ro" => Some("romanian"),
        "ca" => Some("catalan"),
        "gl" => Some("galician"),
        "ms" => Some("malay"),
        "hu" => Some("hungarian"),
        "fi" => Some("finnish"),
        "et" => Some("estonian"),
        "lv" => Some("latvian"),
        "bg" => Some("bulgarian"),
        "mk" => Some("macedonian"),
        "be" => Some("belarusian"),
        "kn" => Some("kannada"),
        _ => None,
    }
}

pub(crate) fn choose_open_language(
    config: &Registry,
    place: &ResolvedPlace,
    preferred: Option<&str>,
) -> (String, String) {
    let regions = config.world_regions();
    if let Some(region) = regions.region(&place.id)
        && regions.open(&region.default_language)
    {
        return (
            region.default_language.clone(),
            region.default_variety.clone(),
        );
    }

    // At the pole people of all countries work side by side, and somebody speaks what the visitor does.
    let everybody = place.icon.as_deref() == Some("pole");
    let own = preferred.filter(|lang| everybody && regions.open(lang));
    let picked_lang = own
        .map(str::to_owned)
        .or_else(|| {
            config
                .tongues()
                .heard_at(place.lat, place.lon)
                .into_iter()
                .filter_map(|t| tongue_code_to_language(&t.code))
                .find(|lang| regions.open(lang))
                .map(str::to_owned)
        })
        .or_else(|| {
            preferred
                .filter(|lang| regions.open(lang))
                .map(str::to_owned)
        })
        .or_else(|| {
            regions
                .regions
                .iter()
                .filter(|r| regions.open(&r.default_language))
                .min_by(|a, b| {
                    let da = ring::km(
                        (place.lat, place.lon),
                        (a.coordinates.lat, a.coordinates.lon),
                    );
                    let db = ring::km(
                        (place.lat, place.lon),
                        (b.coordinates.lat, b.coordinates.lon),
                    );
                    da.total_cmp(&db)
                })
                .map(|r| r.default_language.clone())
        })
        .or_else(|| regions.open_languages.first().cloned())
        .unwrap_or_else(|| "spanish".to_owned());

    let variety = choose_variety(config, &picked_lang, place.lat, place.lon);
    (picked_lang, variety)
}

fn choose_variety(config: &Registry, language_id: &str, lat: f64, lon: f64) -> String {
    let regions = config.world_regions();
    if let Some(nearest) = regions
        .regions
        .iter()
        .filter(|r| r.default_language == language_id)
        .min_by(|a, b| {
            let da = ring::km((lat, lon), (a.coordinates.lat, a.coordinates.lon));
            let db = ring::km((lat, lon), (b.coordinates.lat, b.coordinates.lon));
            da.total_cmp(&db)
        })
    {
        return nearest.default_variety.clone();
    }
    config
        .language(language_id)
        .map(|l| l.default_variety.clone())
        .unwrap_or_default()
}

fn choose_template(
    config: &Registry,
    place: &ResolvedPlace,
    land_hint: Option<&str>,
    coastal: Option<bool>,
) -> String {
    if let Some(region) = config.world_regions().region(&place.id) {
        return region.default_template.clone();
    }
    let coastal_icon = matches!(
        place.icon.as_deref(),
        Some("lighthouse" | "turtle" | "canoe")
    );
    let mountain_icon = matches!(place.icon.as_deref(), Some("volcano"));
    let hint = land_hint.unwrap_or("").trim().to_ascii_lowercase();
    if coastal == Some(true) || hint == "sea" || hint == "coast" || coastal_icon {
        "harbor-market".to_owned()
    } else if matches!(place.land, Some(LandKind::Rock | LandKind::Snowcap))
        || matches!(hint.as_str(), "mountains" | "rock" | "snowcap" | "alpine")
        || mountain_icon
    {
        "hillside-hamlet".to_owned()
    } else {
        "cozy-crossroads".to_owned()
    }
}

#[derive(Debug, Clone)]
struct MarkRow {
    place_id: String,
    kind: String,
    heart: bool,
    told_by: String,
    told_where: String,
    told_turn_id: Option<String>,
    told_text: String,
    created_at: String,
}

fn read_marks(db: &Connection, learner: &str) -> Result<Vec<MarkRow>> {
    Ok(db
        .prepare(
            "SELECT place_id, kind, heart, told_by, told_where, told_turn_id, told_text, created_at
             FROM place_marks WHERE learner_id=?1 ORDER BY sequence ASC",
        )?
        .query_map([learner], |r| {
            Ok(MarkRow {
                place_id: r.get(0)?,
                kind: r.get(1)?,
                heart: r.get::<_, i64>(2)? != 0,
                told_by: r.get(3)?,
                told_where: r.get(4)?,
                told_turn_id: r.get(5)?,
                told_text: r.get(6)?,
                created_at: r.get(7)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?)
}

#[derive(Debug, Clone)]
struct PlaceRecord {
    seen: bool,
    freed: bool,
    planted: bool,
    heart: bool,
    order: u32,
    lost_at: Option<String>,
    told: Option<(String, String, Option<String>, String, String)>,
}

fn replay_marks(marks: &[MarkRow]) -> BTreeMap<String, PlaceRecord> {
    let mut map: BTreeMap<String, PlaceRecord> = BTreeMap::new();
    let mut next_order = 0u32;
    for mark in marks {
        let rec = map.entry(mark.place_id.clone()).or_insert_with(|| {
            next_order += 1;
            PlaceRecord {
                seen: false,
                freed: false,
                planted: false,
                heart: false,
                order: next_order,
                lost_at: None,
                told: None,
            }
        });
        if mark.heart {
            rec.heart = true;
        }
        match mark.kind.as_str() {
            "seen" => {
                rec.seen = true;
            }
            "planted" => {
                rec.seen = true;
                rec.planted = true;
            }
            "freed" => {
                rec.seen = true;
                rec.freed = true;
                rec.lost_at = None;
            }
            "lost" => {
                rec.freed = false;
                rec.lost_at = Some(mark.created_at.clone());
            }
            "told" => {
                rec.told = Some((
                    mark.told_by.clone(),
                    mark.told_where.clone(),
                    mark.told_turn_id.clone(),
                    mark.told_text.clone(),
                    mark.created_at.clone(),
                ));
            }
            _ => {}
        }
    }
    map
}

#[derive(Debug, Clone, Default)]
struct FlagInfo {
    name: String,
    lat: f64,
    lon: f64,
    known_for: String,
    done: u32,
    cast_total: u32,
    cleared_patches: u32,
}

fn read_flag_info(
    db: &Connection,
    learner: &str,
    config: &Registry,
) -> Result<HashMap<String, FlagInfo>> {
    struct FlagRow {
        place_id: String,
        name: String,
        lat: f64,
        lon: f64,
        flavor_json: String,
        done: u32,
        cast_total: u32,
        cleared_patches: u32,
    }
    let rows: Vec<FlagRow> = db
        .prepare(
            "SELECT v.region_id, v.name, v.globe_lat, v.globe_lon, v.flavor_json,
                    (SELECT COUNT(*) FROM village_buildings b
                     WHERE b.village_id=v.id AND b.archetype_id='camp' AND b.tier>0),
                    (SELECT COUNT(*) FROM village_buildings b
                     WHERE b.village_id=v.id AND b.archetype_id='camp'),
                    (SELECT COALESCE(SUM(
                        CASE WHEN b.tier>0 THEN 3
                        ELSE MIN(3, (SELECT COUNT(*) FROM village_dewdrops d
                                     WHERE d.village_id=v.id AND d.slot_id=b.slot_id))
                        END
                     ), 0)
                     FROM village_buildings b
                     WHERE b.village_id=v.id AND b.archetype_id='camp')
             FROM villages v
             WHERE v.learner_id=?1 AND v.archived=0 AND v.kind='flag'",
        )?
        .query_map([learner], |r| {
            Ok(FlagRow {
                place_id: r.get(0)?,
                name: r.get(1)?,
                lat: r.get(2)?,
                lon: r.get(3)?,
                flavor_json: r.get(4)?,
                done: r.get(5)?,
                cast_total: r.get(6)?,
                cleared_patches: r.get(7)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut map = HashMap::with_capacity(rows.len());
    for row in rows {
        let known_for = serde_json::from_str::<serde_json::Value>(&row.flavor_json)
            .ok()
            .and_then(|v| {
                let slots = v.get("wildSlots")?.as_object()?;
                let first_id = slots
                    .get("camp-a")
                    .or_else(|| slots.values().next())?
                    .as_str()?;
                config.wild_catalog().get(first_id).map(|t| t.who.clone())
            })
            .unwrap_or_default();
        map.insert(
            row.place_id,
            FlagInfo {
                name: row.name,
                lat: row.lat,
                lon: row.lon,
                known_for,
                done: row.done,
                cast_total: row.cast_total.max(1),
                cleared_patches: row.cleared_patches,
            },
        );
    }
    Ok(map)
}

fn resolve_place_or_flag(
    config: &Registry,
    flags: &HashMap<String, FlagInfo>,
    place_id: &str,
) -> Option<ResolvedPlace> {
    if let Some(place) = resolve_place(config, place_id) {
        return Some(place);
    }
    flags.get(place_id).map(|flag| ResolvedPlace {
        id: place_id.to_owned(),
        name: flag.name.clone(),
        kind: "flag",
        lat: flag.lat,
        lon: flag.lon,
        known_for: flag.known_for.clone(),
        icon: Some("flag".to_owned()),
        who: String::new(),
        gives: String::new(),
        tale: None,
        landing: false,
        land: None,
    })
}

fn reach_for(place: &ResolvedPlace, rec: &PlaceRecord, flag_done: u32, flag_patches: u32) -> f64 {
    if place.kind == "flag" {
        if rec.lost_at.is_some() && !rec.freed {
            return if rec.heart {
                ring::REACH_LANDING_KM
            } else {
                0.0
            };
        }
        let by_progress =
            ring::Hold::flag_reach(flag_done).max(ring::Hold::flag_reach_for_patches(flag_patches));
        let floor = if rec.heart {
            ring::REACH_LANDING_KM
        } else {
            0.0
        };
        return by_progress.max(floor);
    }
    if rec.freed {
        if place.kind == "village" {
            ring::REACH_VILLAGE_KM
        } else {
            ring::REACH_SIGHT_KM
        }
    } else if rec.heart {
        ring::REACH_LANDING_KM
    } else {
        0.0
    }
}

fn active_holds(
    config: &Registry,
    flags: &HashMap<String, FlagInfo>,
    records: &BTreeMap<String, PlaceRecord>,
) -> Vec<(String, ResolvedPlace, ring::Hold)> {
    let mut holds = Vec::new();
    for (id, rec) in records {
        let Some(place) = resolve_place_or_flag(config, flags, id) else {
            continue;
        };
        let (done, patches) = flags
            .get(id)
            .map_or((0, 0), |f| (f.done, f.cleared_patches));
        let reach_km = reach_for(&place, rec, done, patches);
        if reach_km > 0.0 {
            holds.push((
                id.clone(),
                place.clone(),
                ring::Hold {
                    lat: place.lat,
                    lon: place.lon,
                    reach_km,
                    order: rec.order,
                    heart: rec.heart,
                },
            ));
        }
    }
    holds
}

pub(crate) fn read_ring_pace(db: &Connection, learner: &str) -> Result<u32> {
    Ok(db
        .query_row(
            "SELECT ring_pace_days FROM behavioral_state WHERE learner_id=?1",
            [learner],
            |r| r.get::<_, u32>(0),
        )
        .optional()?
        .unwrap_or(DEFAULT_PACE_DAYS))
}

/// Updates the learner's living-ring decay pace (`0` = off, or `1`, `2`, `4`, `7`, `14` days).
pub fn set_ring_pace(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    pace_days: u32,
) -> Result<super::WorldSnapshot> {
    if !matches!(pace_days, 0 | 1 | 2 | 4 | 7 | 14) {
        return Err(AppError::new(
            ErrorCode::Validation,
            "Ring pace must be 0 (off), 1, 2, 4, 7, or 14 days.",
        ));
    }
    let learner = store::learner_id(db)?;
    db.execute(
        "INSERT INTO behavioral_state(learner_id, policy_id, onboarding_step, ring_pace_days)
         VALUES(?1, ?2, ?3, ?4)
         ON CONFLICT(learner_id) DO UPDATE SET
            ring_pace_days = excluded.ring_pace_days,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')",
        params![
            learner,
            config.behavioral_shaping().policy_id,
            snapshot::first_onboarding_step(config),
            pace_days,
        ],
    )?;
    settle(db, &learner, config)?;
    snapshot::read_world_snapshot(db, session_id, config)
}

fn turned(lon: f64) -> f64 {
    ((lon + 540.0) % 360.0 + 360.0) % 360.0 - 180.0
}

fn way_to(from: (f64, f64), to: (f64, f64)) -> &'static str {
    let dy = to.0 - from.0;
    let dx = turned(to.1 - from.1) * (from.0 * RAD).cos();
    let ns = if dy.abs() > dx.abs() * 0.42 {
        if dy > 0.0 { "north" } else { "south" }
    } else {
        ""
    };
    let ew = if dx.abs() > dy.abs() * 0.42 {
        if dx > 0.0 { "east" } else { "west" }
    } else {
        ""
    };
    match (ns, ew) {
        ("north", "east") => "northeast",
        ("north", "west") => "northwest",
        ("south", "east") => "southeast",
        ("south", "west") => "southwest",
        ("north", "") => "north",
        ("south", "") => "south",
        ("", "east") => "east",
        ("", "west") => "west",
        _ => "nearby",
    }
}

/// Settles overland `place_marks` during `store::open_world`:
/// - Ensures every non-archived village/sight/flag is marked `seen` (with the first as heart).
/// - Marks any village where somebody has been got out—or sight/flag with an open clearing—as `freed`
///   (and recovers a previously `lost` place once the learner gets a new understood reply there).
/// - Runs living-ring decay (`settle_ring_decay_at`) when idle past the learner's pace setting.
/// - Marks any place inside `ring::sees` of active holds as `seen`.
/// - Records a `told` mark from any newly finished villager visit.
pub(crate) fn settle(db: &Connection, learner: &str, config: &Registry) -> Result<()> {
    settle_at(db, learner, config, None)
}

/// Time-injectable version of `settle` so tests can verify ring decay over days, weeks, and a year.
pub(crate) fn settle_at(
    db: &Connection,
    learner: &str,
    config: &Registry,
    now_iso: Option<&str>,
) -> Result<()> {
    struct SettledVillage {
        id: String,
        place_id: String,
        stored_name: String,
        kind: String,
        awake: bool,
        last_drop: Option<String>,
        created_at: String,
        flavor_json: String,
    }
    let villages: Vec<SettledVillage> = db
        .prepare(
            "SELECT v.id, v.region_id, v.name, v.kind,
                    CASE WHEN v.kind='village' THEN
                        EXISTS(SELECT 1 FROM village_buildings b
                               WHERE b.village_id=v.id AND b.tier>0
                                 AND (b.archetype_id='plaza'
                                      OR EXISTS(SELECT 1 FROM village_dewdrops d
                                                WHERE d.village_id=b.village_id AND d.slot_id=b.slot_id)))
                    ELSE
                        EXISTS(SELECT 1 FROM village_buildings b
                               WHERE b.village_id=v.id AND b.archetype_id='camp' AND b.tier>0)
                    END,
                    (SELECT MAX(d.created_at) FROM village_dewdrops d WHERE d.village_id=v.id),
                    v.created_at,
                    v.flavor_json
             FROM villages v
             WHERE v.learner_id=?1 AND v.archived=0
             ORDER BY v.created_at ASC, v.id ASC",
        )?
        .query_map([learner], |r| {
            Ok(SettledVillage {
                id: r.get(0)?,
                place_id: r.get(1)?,
                stored_name: r.get(2)?,
                kind: r.get(3)?,
                awake: r.get(4)?,
                last_drop: r.get(5)?,
                created_at: r.get(6)?,
                flavor_json: r.get(7)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let marks = read_marks(db, learner)?;
    let mut records = replay_marks(&marks);
    let mut has_heart = records.values().any(|r| r.heart);

    for SettledVillage {
        id: village_id,
        place_id,
        stored_name,
        kind,
        awake,
        last_drop,
        created_at,
        flavor_json,
    } in &villages
    {
        // Upgrade villages still carrying generic fallback names when a real gazetteer name exists.
        if matches!(stored_name.as_str(), "Village" | "Sight")
            && let Some(place) = resolve_place(config, place_id)
            && !place.name.is_empty()
            && place.name != *stored_name
        {
            db.execute(
                "UPDATE villages SET name=?1,revision=revision+1 WHERE id=?2 AND name=?3",
                params![place.name, village_id, stored_name],
            )?;
        }
        // Once a wilderness flag frees its first traveler, name the flag after that traveler's scene.
        if kind == "flag" && *awake && stored_name == "Wilderness" {
            let open_slot: Option<String> = db
                .query_row(
                    "SELECT slot_id FROM village_buildings
                     WHERE village_id=?1 AND archetype_id='camp' AND tier>0
                     ORDER BY updated_at ASC, slot_id ASC LIMIT 1",
                    [village_id],
                    |r| r.get(0),
                )
                .optional()?;
            if let Some(slot_id) = open_slot
                && let Some(flag_name) = serde_json::from_str::<serde_json::Value>(flavor_json)
                    .ok()
                    .and_then(|v| {
                        v.get("wildSlots")?
                            .get(&slot_id)?
                            .as_str()
                            .map(str::to_owned)
                    })
                    .and_then(|wid| config.wild_catalog().get(&wid).map(|t| t.flag.clone()))
            {
                db.execute(
                    "UPDATE villages SET name=?1,revision=revision+1 WHERE id=?2 AND name='Wilderness'",
                    params![flag_name, village_id],
                )?;
            }
        }
        let already_seen = records.get(place_id).is_some_and(|r| r.seen);
        if !already_seen {
            let heart = !has_heart;
            db.execute(
                "INSERT INTO place_marks(learner_id, place_id, kind, heart, created_at)
                 VALUES(?1, ?2, 'seen', ?3, ?4)",
                params![learner, place_id, i64::from(heart), created_at],
            )?;
            has_heart |= heart;
        }
        let rec = records.get(place_id);
        let already_freed = rec.is_some_and(|r| r.freed);
        let lost_at = rec.and_then(|r| r.lost_at.as_deref());
        // A place lost to bramble decay stays lost until the learner earns a new dewdrop after `lost_at`.
        let recovered_after_loss = match lost_at {
            None => true,
            Some(lost) => last_drop.as_deref().is_some_and(|drop| drop > lost),
        };
        if *awake && !already_freed && recovered_after_loss {
            let heart = rec.map(|r| r.heart).unwrap_or(!has_heart);
            db.execute(
                "INSERT INTO place_marks(learner_id, place_id, kind, heart)
                 VALUES(?1, ?2, 'freed', ?3)",
                params![learner, place_id, i64::from(heart)],
            )?;
            has_heart |= heart;
        }
    }

    // Living rings: fade and lose outermost non-heart holds when idle past `ring_pace_days`.
    settle_ring_decay_at(db, learner, config, now_iso)?;

    // Re-read after village sync and decay, and mark newly seen places via ring::sees.
    let marks = read_marks(db, learner)?;
    records = replay_marks(&marks);
    let flags = read_flag_info(db, learner, config)?;
    let active = active_holds(config, &flags, &records);
    if !active.is_empty() {
        let holds: Vec<ring::Hold> = active.iter().map(|(_, _, h)| *h).collect();
        let mut newly_seen = Vec::new();
        for p in &config.written_places().places {
            if records.get(&p.id).is_some_and(|r| r.seen) {
                continue;
            }
            if ring::sees(&holds, (p.lat, p.lon)) {
                newly_seen.push(p.id.as_str());
            }
        }
        for (id, lat, lon) in config
            .cities()
            .cities
            .iter()
            .map(|c| (&c.id, c.lat, c.lon))
            .chain(
                config
                    .chance_places()
                    .places
                    .iter()
                    .map(|p| (&p.id, p.lat, p.lon)),
            )
        {
            if records.get(id).is_some_and(|r| r.seen) {
                continue;
            }
            if ring::sees(&holds, (lat, lon)) {
                newly_seen.push(id.as_str());
            }
        }
        for place_id in newly_seen {
            db.execute(
                "INSERT INTO place_marks(learner_id, place_id, kind, heart)
                 VALUES(?1, ?2, 'seen', 0)",
                params![learner, place_id],
            )?;
        }
    }

    settle_tips(db, learner, config)?;
    Ok(())
}

/// Applies day-based living-ring decay: after 1 full 24h day of grace plus `pace_days` idle days,
/// each missed `pace_days` interval drops the outermost non-heart hold whose removal does not
/// split the ring (`ring::next_to_fall`). Hearts, buildings, friends, and coins are never lost.
fn settle_ring_decay_at(
    db: &Connection,
    learner: &str,
    config: &Registry,
    now_iso: Option<&str>,
) -> Result<()> {
    let pace_days = read_ring_pace(db, learner)?;
    if pace_days == 0 {
        return Ok(());
    }
    let now_jd: f64 = match now_iso {
        Some(iso) => db.query_row("SELECT julianday(?1)", [iso], |r| r.get(0))?,
        None => db.query_row("SELECT julianday('now')", [], |r| r.get(0))?,
    };
    let marks = read_marks(db, learner)?;
    let records = replay_marks(&marks);
    let flags = read_flag_info(db, learner, config)?;
    let mut active = active_holds(config, &flags, &records);
    if active.is_empty() {
        return Ok(());
    }

    // Latest activity timestamp per place (newest dewdrop or newest freed/planted mark).
    let mut last_talk_by_place: HashMap<String, String> = HashMap::new();
    let mut stmt = db.prepare(
        "SELECT v.region_id, MAX(d.created_at)
         FROM village_dewdrops d
         JOIN villages v ON v.id=d.village_id
         WHERE v.learner_id=?1 AND v.archived=0
         GROUP BY v.region_id",
    )?;
    for row in stmt.query_map([learner], |r| {
        Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?))
    })? {
        let (pid, ts) = row?;
        if let Some(ts) = ts {
            last_talk_by_place.insert(pid, ts);
        }
    }
    for mark in &marks {
        if matches!(mark.kind.as_str(), "freed" | "planted") {
            let entry = last_talk_by_place
                .entry(mark.place_id.clone())
                .or_insert_with(|| mark.created_at.clone());
            if mark.created_at > *entry {
                *entry = mark.created_at.clone();
            }
        }
    }

    let mut holds: Vec<ring::Hold> = active.iter().map(|(_, _, h)| *h).collect();
    let groups = ring::rings(&holds);
    for group in groups {
        let Some(last_talk) = group
            .iter()
            .filter_map(|&idx| last_talk_by_place.get(&active[idx].0))
            .max()
            .cloned()
        else {
            continue;
        };
        let last_jd: f64 = db.query_row("SELECT julianday(?1)", [&last_talk], |r| r.get(0))?;
        let elapsed_days = (now_jd - last_jd).floor().max(0.0) as u32;
        // 1 day of grace before the first loss, per design table.
        let overdue = elapsed_days.saturating_sub(1);
        let expected_losses = overdue / pace_days;
        if expected_losses == 0 {
            continue;
        }
        // Count losses already recorded after `last_talk` across any place of this learner that
        // touched this ring (so repeated opens on the same day never double-drop).
        let already_lost: u32 = db.query_row(
            "SELECT COUNT(*) FROM place_marks
             WHERE learner_id=?1 AND kind='lost' AND created_at > ?2",
            params![learner, last_talk],
            |r| r.get(0),
        )?;
        let to_drop = expected_losses.saturating_sub(already_lost);
        for _ in 0..to_drop {
            let Some(victim) = ring::next_to_fall(&holds, &group) else {
                break;
            };
            let victim_id = active[victim].0.clone();
            match now_iso {
                Some(iso) => {
                    db.execute(
                        "INSERT INTO place_marks(learner_id, place_id, kind, heart, created_at)
                         VALUES(?1, ?2, 'lost', 0, ?3)",
                        params![learner, victim_id, iso],
                    )?;
                }
                None => {
                    db.execute(
                        "INSERT INTO place_marks(learner_id, place_id, kind, heart)
                         VALUES(?1, ?2, 'lost', 0)",
                        params![learner, victim_id],
                    )?;
                }
            }
            holds[victim].reach_km = 0.0;
            active[victim].2.reach_km = 0.0;
        }
    }
    Ok(())
}

/// As many places as are near enough to be told about.
const NEAR_ENOUGH: usize = 12;

/// A place of the map that somebody could tell about.
struct Spot<'a> {
    id: &'a str,
    name: &'a str,
    at: (f64, f64),
    /// Something to see, and no town.
    sight: bool,
}

fn spots(config: &Registry) -> impl Iterator<Item = Spot<'_>> {
    let cities = config.cities().cities.iter().map(|city| Spot {
        id: &city.id,
        name: &city.name,
        at: (city.lat, city.lon),
        sight: city.icon.is_some(),
    });
    let written = config.written_places().places.iter();
    let written = written.filter(|place| !place.landing).map(|place| Spot {
        id: &place.id,
        name: &place.name,
        at: (place.lat, place.lon),
        sight: place.kind == PlaceKind::Sight,
    });
    let chance = config.chance_places().places.iter().filter_map(|place| {
        Some(Spot {
            id: &place.id,
            name: &config.place_gazetteer().get(&place.id)?.name,
            at: (place.lat, place.lon),
            sight: place.icon.is_some(),
        })
    });
    cities.chain(written).chain(chance)
}

/// Those with a name that the learner has not been to, heard about or freed the land around, the
/// nearest first.
fn unknown_near<'a>(
    config: &'a Registry,
    records: &BTreeMap<String, PlaceRecord>,
    holds: &[ring::Hold],
    from: (f64, f64),
) -> Vec<(f64, Spot<'a>)> {
    let mut near: Vec<(f64, Spot<'a>)> = spots(config)
        .filter(|spot| !spot.name.is_empty())
        .map(|spot| (ring::km(from, spot.at), spot))
        .filter(|(far, spot)| {
            let known = records
                .get(spot.id)
                .is_some_and(|rec| rec.seen || rec.freed || rec.told.is_some());
            (1.0..=TIP_RANGE_KM).contains(far) && !known && !ring::sees(holds, spot.at)
        })
        .collect();
    near.sort_by(|a, b| a.0.total_cmp(&b.0));
    near
}

/// Whether a small place is left out of the map because a city is right beside it.
fn in_outskirts(config: &Registry, place: &ResolvedPlace) -> bool {
    let small = config
        .chance_places()
        .places
        .iter()
        .any(|p| p.id == place.id);
    small
        && config.cities().cities.iter().any(|city| {
            (city.lat - place.lat).abs() < 0.3
                && ring::km((city.lat, city.lon), (place.lat, place.lon)) < OUTSKIRTS_KM
        })
}

/// A place that somebody here has a friend at: something to see for whoever lives in a town, and a
/// town for whoever is met out in the open. It has a name, and it is not further than people go.
fn friend_at(
    config: &Registry,
    records: &BTreeMap<String, PlaceRecord>,
    holds: &[ring::Hold],
    from: (f64, f64),
    here: &str,
) -> Option<(ResolvedPlace, f64)> {
    let near = unknown_near(config, records, holds, from);
    let mut near = near.into_iter().filter_map(|(far, spot)| {
        let mut place = resolve_place(config, spot.id)?;
        if in_outskirts(config, &place) {
            return None;
        }
        place.known_for = place_flavor(config, spot.id, place_seed(spot.id))?.known_for;
        Some((place, far, spot.sight))
    });
    let mut first = None;
    for (place, far, sight) in near.by_ref().take(NEAR_ENOUGH) {
        if sight != (here == "sight") {
            return Some((place, far));
        }
        first.get_or_insert((place, far));
    }
    first
}

/// Whether anybody at a place has told the learner about another one.
fn has_told(db: &Connection, village: &str) -> Result<bool> {
    Ok(db.query_row(
        "SELECT EXISTS(
            SELECT 1 FROM place_marks m
            JOIN turns t ON t.id=m.told_turn_id
            JOIN conversations c ON c.id=t.conversation_id
            JOIN village_npcs n ON n.contact_id=c.contact_id
            WHERE m.kind='told' AND n.village_id=?1)",
        [village],
        |r| r.get(0),
    )?)
}

fn mentions_place(said_words: &[String], place_name: &str) -> bool {
    let needle = super::said::words(place_name);
    if needle.is_empty() || needle.len() > said_words.len() {
        return false;
    }
    said_words
        .windows(needle.len())
        .any(|window| window == needle.as_slice())
}

/// The nearest place that somebody has just named, and that the learner has not been to or heard about.
fn named_in(
    config: &Registry,
    records: &BTreeMap<String, PlaceRecord>,
    holds: &[ring::Hold],
    from: (f64, f64),
    said: &str,
) -> Option<ResolvedPlace> {
    let words = super::said::words(said);
    let near = unknown_near(config, records, holds, from);
    near.into_iter()
        .filter(|(_, spot)| mentions_place(&words, spot.name))
        .filter_map(|(_, spot)| resolve_place(config, spot.id))
        .find(|place| !in_outskirts(config, place))
}

/// Somebody whom a villager knows at another place, as they tell it.
pub(super) struct Friend {
    /// Once they are free, with the question whether the learner can go there.
    pub tells: Line,
    /// To a learner who takes leave at that very moment.
    pub greets: Line,
}

/// Whoever is the first to be freed at a place knows somebody elsewhere, and says so at once: who that is and where
/// they are. Nobody else there does.
pub(super) fn friend_elsewhere(
    db: &Connection,
    config: &Registry,
    learner: &str,
    village_id: &str,
) -> Result<Option<Friend>> {
    if has_told(db, village_id)? {
        return Ok(None);
    }
    let (lat, lon, kind): (f64, f64, String) = db.query_row(
        "SELECT globe_lat,globe_lon,kind FROM villages WHERE id=?1",
        [village_id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;
    let from = (lat, lon);
    let records = replay_marks(&read_marks(db, learner)?);
    let flags = read_flag_info(db, learner, config)?;
    let active = active_holds(config, &flags, &records);
    let holds: Vec<ring::Hold> = active.iter().map(|(_, _, hold)| *hold).collect();
    Ok(friend_at(config, &records, &holds, from, &kind).map(|(place, far)| {
        let km = ((far / 10.0).round() * 10.0).max(10.0) as u32;
        let way = way_to(from, (place.lat, place.lon));
        let tie = config.local_stories().tie(place_seed(&place.id));
        let ResolvedPlace {
            name, known_for, ..
        } = &place;
        let who = format!("{tie}, who is at {name}, about {km} km to the {way}");
        Friend {
            tells: Line {
                say: format!(
                    "Then tell the learner about somebody you know elsewhere: {who}. Say in a few words what one finds there: {known_for}. Ask whether they can go there one day."
                ),
                short: format!("My friend is at {name}. Can you go there?"),
            },
            greets: Line {
                say: format!("Ask the learner to greet somebody for you: {who}."),
                short: format!("Say hello to my friend at {name}, please!"),
            },
        }
    }))
}

/// Records at most one `told` mark per finished conversation: of the place that somebody asked the
/// learner to greet a friend at as they were freed, or of one that they named by themselves.
fn settle_tips(db: &Connection, learner: &str, config: &Registry) -> Result<()> {
    let finished_visits = db
        .prepare(&format!(
            "SELECT c.id, n.role, n.display_name, v.name, v.globe_lat, v.globe_lon, v.id, v.kind,
                    (SELECT COUNT(*) FROM turns t WHERE t.conversation_id=c.id AND {ans}),
                    (SELECT t.id FROM turns t WHERE t.conversation_id=c.id AND {ans}
                     ORDER BY t.rowid DESC LIMIT 1),
                    (SELECT MAX(d.created_at) FROM village_dewdrops d
                     WHERE d.village_id=n.village_id AND d.slot_id=n.slot_id),
                    (SELECT b.tier FROM village_buildings b
                     WHERE b.village_id=n.village_id AND b.slot_id=n.slot_id),
                    (SELECT MIN(m.created_at) FROM messages m WHERE m.conversation_id=c.id)
             FROM conversations c
             JOIN village_npcs n ON n.contact_id=c.contact_id
             JOIN villages v ON v.id=n.village_id AND v.learner_id=?1 AND v.archived=0
             -- What was said before has been looked through already, and a guest is no neighbor of anybody around here.
             WHERE n.role<>'guest' AND EXISTS(SELECT 1 FROM turns t WHERE t.conversation_id=c.id
                            AND julianday('now')-julianday(t.created_at)<0.5)
             ORDER BY c.rowid ASC",
            ans = visits::ANSWERED
        ))?
        .query_map([learner], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, f64>(4)?,
                r.get::<_, f64>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, String>(7)?,
                r.get::<_, u32>(8)?,
                r.get::<_, Option<String>>(9)?,
                r.get::<_, Option<String>>(10)?,
                r.get::<_, Option<u32>>(11)?,
                r.get::<_, Option<String>>(12)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    for (
        conversation,
        role,
        display_name,
        village_name,
        lat,
        lon,
        village,
        kind,
        replies,
        last_turn,
        opened_at,
        building_tier,
        begun_at,
    ) in finished_visits
    {
        let Some(turn_id) = last_turn else {
            continue;
        };
        if !visits::finished(db, config, &conversation, &role, replies)? {
            continue;
        }
        // At most one `told` mark per conversation (not one per subsequent Staying reply).
        let already_in_conversation: bool = db.query_row(
            "SELECT EXISTS(
                SELECT 1 FROM place_marks pm
                JOIN turns t ON t.id=pm.told_turn_id
                WHERE pm.learner_id=?1 AND pm.kind='told' AND t.conversation_id=?2
             )",
            params![learner, conversation],
            |r| r.get(0),
        )?;
        if already_in_conversation {
            continue;
        }
        let assistant: Option<(String, String)> = db
            .query_row(
                "SELECT text, created_at FROM messages
                 WHERE turn_id=?1 AND role='assistant'
                 ORDER BY sequence DESC LIMIT 1",
                [&turn_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        let Some((said, created_at)) = assistant else {
            continue;
        };
        // They tell about their friend with the answer after the one that freed them.
        let is_rescue = building_tier.unwrap_or(1) > 0
            && opened_at
                .as_deref()
                .zip(begun_at.as_deref())
                .is_some_and(|(opened, begun)| begun <= opened);
        let greets = is_rescue && !has_told(db, &village)? && {
            let while_stuck: u32 = db.query_row(
                &format!(
                    "SELECT COUNT(*) FROM turns t
                     WHERE t.conversation_id=?1 AND {ans}
                       AND (SELECT MIN(m.created_at) FROM messages m
                            WHERE m.turn_id=t.id AND m.role='user') <= ?2",
                    ans = visits::ANSWERED
                ),
                params![conversation, opened_at],
                |r| r.get(0),
            )?;
            replies == while_stuck + 1
        };
        let marks = read_marks(db, learner)?;
        let records = replay_marks(&marks);
        let flags = read_flag_info(db, learner, config)?;
        let active = active_holds(config, &flags, &records);
        let holds: Vec<ring::Hold> = active.iter().map(|(_, _, h)| *h).collect();
        let from = (lat, lon);
        let friend = || friend_at(config, &records, &holds, from, &kind).map(|(place, _)| place);
        let told = if greets {
            friend()
        } else {
            named_in(config, &records, &holds, from, &said)
        };
        let Some(place) = told else {
            continue;
        };
        db.execute(
            "INSERT INTO place_marks(learner_id, place_id, kind, heart, told_by, told_where, told_turn_id, told_text, created_at)
             VALUES(?1, ?2, 'told', 0, ?3, ?4, ?5, ?6, ?7)",
            params![
                learner,
                place.id,
                display_name,
                village_name,
                turn_id,
                said,
                created_at,
            ],
        )?;
    }
    Ok(())
}

/// Plants (or re-enters) a wilderness flag at any land coordinates on the overland map.
/// Picks three least-met wilderness travelers suited to the terrain and saves their props and
/// terrain hints in `villages.flavor_json`.
pub fn plant_flag(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    input: PlantFlagInput,
) -> Result<EnterPlaceResult> {
    if !input.lat.is_finite()
        || !(-85.0..=85.0).contains(&input.lat)
        || !input.lon.is_finite()
        || !(-180.0..=180.0).contains(&input.lon)
    {
        return Err(AppError::new(
            ErrorCode::Validation,
            "Flag coordinates must be finite values on the map.",
        ));
    }
    let learner = store::learner_id(db)?;
    let place_id = format!("flag-{:.2}-{:.2}", input.lat, input.lon);

    if let Some(existing_id) = db
        .query_row(
            "SELECT id FROM villages WHERE learner_id=?1 AND region_id=?2 AND archived=0 LIMIT 1",
            params![learner, place_id],
            |r| r.get::<_, String>(0),
        )
        .optional()?
    {
        store::activate_village(db, &learner, config, &existing_id)?;
        settle(db, &learner, config)?;
        return Ok(EnterPlaceResult {
            snapshot: snapshot::read_world_snapshot(db, session_id, config)?,
            village_id: existing_id,
        });
    }

    let land = input
        .land
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty() && *s != "sea")
        .unwrap_or("temperate");
    let coastal = input.sea_dx.is_some() && input.sea_dy.is_some();
    let river = input.river.unwrap_or(0);
    let seed = place_seed(&place_id);

    // Count how often each wilderness traveler has been assigned or played across all flags.
    let mut met_counts: HashMap<String, usize> = HashMap::new();
    let mut stmt = db.prepare(
        "SELECT flavor_json FROM villages WHERE learner_id=?1 AND archived=0 AND kind='flag'",
    )?;
    for row in stmt.query_map([&learner], |r| r.get::<_, String>(0))? {
        let raw = row?;
        if let Some(slots) = serde_json::from_str::<serde_json::Value>(&raw)
            .ok()
            .and_then(|v| v.get("wildSlots")?.as_object().cloned())
        {
            for val in slots.values() {
                if let Some(wid) = val.as_str() {
                    *met_counts.entry(wid.to_owned()).or_insert(0) += 1;
                }
            }
        }
    }
    let picked = config
        .wild_catalog()
        .pick(land, coastal, river, seed, &met_counts, 3);
    let slot_names = ["camp-a", "camp-b", "camp-c"];
    let mut wild_slots = serde_json::Map::new();
    let mut props = serde_json::Map::new();
    for (slot_id, traveler) in slot_names.iter().zip(picked.iter()) {
        wild_slots.insert(
            (*slot_id).to_owned(),
            serde_json::Value::String(traveler.id.clone()),
        );
        props.insert(
            (*slot_id).to_owned(),
            serde_json::Value::String(traveler.prop.clone()),
        );
    }

    let synthetic = ResolvedPlace {
        id: place_id.clone(),
        name: "Wilderness".to_owned(),
        kind: "flag",
        lat: input.lat,
        lon: input.lon,
        known_for: String::new(),
        icon: Some("flag".to_owned()),
        who: String::new(),
        gives: String::new(),
        tale: None,
        landing: false,
        land: None,
    };
    let (default_lang, default_variety) =
        choose_open_language(config, &synthetic, input.language_id.as_deref());
    let language_id = input.language_id.as_deref().unwrap_or(&default_lang);
    if !config.world_regions().open(language_id) {
        return Err(AppError::new(
            ErrorCode::Validation,
            "That language is not open for villages yet.",
        ));
    }
    let language = config.language(language_id)?;
    let variety_id = match input.variety_id.as_deref() {
        Some(v) => {
            if !language.varieties.iter().any(|item| item.id == v) {
                return Err(AppError::new(
                    ErrorCode::Validation,
                    format!("Variety '{v}' does not belong to language '{language_id}'."),
                ));
            }
            v.to_owned()
        }
        None if language_id == default_lang => default_variety,
        None => choose_variety(config, language_id, input.lat, input.lon),
    };

    let marks = read_marks(db, &learner)?;
    let records = replay_marks(&marks);
    let flags = read_flag_info(db, &learner, config)?;
    let existing_holds = active_holds(config, &flags, &records);
    let touches_existing = existing_holds.iter().any(|(_, _, h)| {
        ring::km((h.lat, h.lon), (input.lat, input.lon))
            < (h.reach_km + ring::REACH_FLAG_KM[1]) * ring::TOUCH_FACTOR
    });
    let heart = !touches_existing;

    let sea_json = match (input.sea_dx, input.sea_dy, input.sea_near) {
        (Some(dx), Some(dy), near) => serde_json::json!({
            "dx": dx,
            "dy": dy,
            "near": near.unwrap_or(0.5),
        }),
        _ => serde_json::Value::Null,
    };
    let flavor = serde_json::json!({
        "land": land,
        "high": input.high.unwrap_or(0.15),
        "sea": sea_json,
        "river": river,
        "west": input.lon < -30.0,
        "wildSlots": wild_slots,
        "props": props,
    });

    let village_id = Uuid::new_v4().to_string();
    db.execute(
        "INSERT INTO villages(id,learner_id,region_id,template_id,name,language_id,variety_id,globe_lat,globe_lon,flavor_json,kind,seed)
         VALUES(?1,?2,?3,'wilderness-camp','Wilderness',?4,?5,?6,?7,?8,'flag',?9)",
        params![
            village_id,
            learner,
            place_id,
            language_id,
            variety_id,
            input.lat,
            input.lon,
            flavor.to_string(),
            seed,
        ],
    )?;
    db.execute(
        "INSERT INTO place_marks(learner_id, place_id, kind, heart)
         VALUES(?1, ?2, 'planted', ?3)",
        params![learner, place_id, i64::from(heart)],
    )?;

    villagers::settle_in(db, &learner, config)?;
    store::activate_village(db, &learner, config, &village_id)?;
    super::atlas::mark_leads_visited(db, &place_id)?;
    db.execute(
        "INSERT INTO practice_coins(learner_id,counted_from) VALUES(?1,strftime('%Y-%m-%dT%H:%M:%fZ','now'))
         ON CONFLICT(learner_id) DO NOTHING",
        [&learner],
    )?;
    settle(db, &learner, config)?;
    Ok(EnterPlaceResult {
        snapshot: snapshot::read_world_snapshot(db, session_id, config)?,
        village_id,
    })
}

/// Enters an overland place: activates its existing village row, or creates one.
/// - Sights use `sight-clearing` (open-air landmark with centerpiece prop).
/// - Overland villages use terrain-matched layouts (`harbor-market`, `hillside-hamlet`, or
///   `cozy-crossroads`) and start as small villages with 3–4 starter buildings + empty buildable
///   `lot` slots.
pub fn enter_place(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    input: EnterPlaceInput,
) -> Result<EnterPlaceResult> {
    let learner = store::learner_id(db)?;
    let flags = read_flag_info(db, &learner, config)?;
    let place = resolve_place_or_flag(config, &flags, &input.place_id).ok_or_else(|| {
        AppError::new(
            ErrorCode::Validation,
            format!("Unknown place '{}'.", input.place_id),
        )
    })?;

    if let Some(existing_id) = db
        .query_row(
            "SELECT id FROM villages WHERE learner_id=?1 AND region_id=?2 AND archived=0 LIMIT 1",
            params![learner, place.id],
            |r| r.get::<_, String>(0),
        )
        .optional()?
    {
        store::activate_village(db, &learner, config, &existing_id)?;
        settle(db, &learner, config)?;
        return Ok(EnterPlaceResult {
            snapshot: snapshot::read_world_snapshot(db, session_id, config)?,
            village_id: existing_id,
        });
    }

    let template_id = match input.template_id.as_deref() {
        Some(t) => t.to_owned(),
        None if place.kind == "sight" => "sight-clearing".to_owned(),
        None => choose_template(config, &place, input.land.as_deref(), input.coastal),
    };
    let template = config
        .village_templates()
        .template(&template_id)
        .ok_or_else(|| {
            AppError::new(
                ErrorCode::Validation,
                format!("Unknown village template '{template_id}'."),
            )
        })?;

    let (default_lang, default_variety) =
        choose_open_language(config, &place, input.language_id.as_deref());
    let language_id = input.language_id.as_deref().unwrap_or(&default_lang);
    if !config.world_regions().open(language_id) {
        return Err(AppError::new(
            ErrorCode::Validation,
            "That language is not open for villages yet.",
        ));
    }
    let language = config.language(language_id)?;
    let variety_id = match input.variety_id.as_deref() {
        Some(v) => {
            if !language.varieties.iter().any(|item| item.id == v) {
                return Err(AppError::new(
                    ErrorCode::Validation,
                    format!("Variety '{v}' does not belong to language '{language_id}'."),
                ));
            }
            v.to_owned()
        }
        None if language_id == default_lang => default_variety,
        None => choose_variety(config, language_id, place.lat, place.lon),
    };

    let fallback_name = if place.name.is_empty() {
        if place.kind == "sight" {
            "Sight"
        } else {
            "Village"
        }
    } else {
        place.name.as_str()
    };
    let name = input
        .name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(fallback_name);
    if name.chars().count() > VILLAGE_NAME_MAX || name.chars().any(char::is_control) {
        return Err(AppError::new(
            ErrorCode::Validation,
            format!("A village name can be at most {VILLAGE_NAME_MAX} characters."),
        ));
    }

    // Determine whether this landing starts a new ring (heart) because it touches no existing hold.
    let marks = read_marks(db, &learner)?;
    let records = replay_marks(&marks);
    let existing_holds = active_holds(config, &flags, &records);
    let touches_existing = existing_holds.iter().any(|(_, _, h)| {
        ring::km((h.lat, h.lon), (place.lat, place.lon))
            < (h.reach_km + ring::REACH_LANDING_KM) * ring::TOUCH_FACTOR
    });
    let heart = !touches_existing;

    let village_id = Uuid::new_v4().to_string();
    let seed = place_seed(&place.id);
    let land_str = input
        .land
        .as_deref()
        .filter(|s| !s.is_empty() && *s != "sea")
        .or_else(|| place.land.map(land_name))
        .unwrap_or("temperate");
    let sea_json = match (input.sea_dx, input.sea_dy, input.sea_near) {
        (Some(dx), Some(dy), near) => serde_json::json!({
            "dx": dx,
            "dy": dy,
            "near": near.unwrap_or(0.5),
        }),
        _ if input.coastal == Some(true) => {
            serde_json::json!({ "dx": 0.0, "dy": 1.0, "near": 0.35 })
        }
        _ => serde_json::Value::Null,
    };
    let resolved_flavor = place_flavor(config, &place.id, seed);
    let known_for = resolved_flavor
        .as_ref()
        .map(|f| f.known_for.clone())
        .unwrap_or_else(|| place.known_for.clone());
    let who = resolved_flavor
        .as_ref()
        .map(|f| f.who.clone())
        .unwrap_or_else(|| place.who.clone());
    let flavor = serde_json::json!({
        "land": land_str,
        "high": input.high.unwrap_or(if land_str == "rock" || land_str == "snowcap" { 0.6 } else { 0.15 }),
        "sea": sea_json,
        "river": input.river.unwrap_or(0),
        "west": place.lon < -30.0,
        "icon": place.icon,
        "knownFor": known_for,
        "who": who,
        "gives": place.gives,
        "tale": place.tale,
    });
    db.execute(
        "INSERT INTO villages(id,learner_id,region_id,template_id,name,language_id,variety_id,globe_lat,globe_lon,flavor_json,kind,seed)
         VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)",
        params![
            village_id,
            learner,
            place.id,
            template.id,
            name,
            language_id,
            variety_id,
            place.lat,
            place.lon,
            flavor.to_string(),
            place.kind,
            seed,
        ],
    )?;
    // Overland villages (outside authored `world-regions.yaml`) start as small 3-4 building
    // settlements with the remaining optional lots left empty (`lot`) for coin-funded expansion.
    if place.kind == "village" && config.world_regions().region(&place.id).is_none() {
        let optional: Vec<&str> = template
            .layout_slots
            .iter()
            .filter(|s| !matches!(s.archetype_id.as_str(), "welcome" | "plaza" | "shop"))
            .map(|s| s.slot_id.as_str())
            .collect();
        let keep_one = if optional.is_empty() || seed.is_multiple_of(3) {
            None
        } else {
            Some(optional[(seed as usize) % optional.len()])
        };
        for slot in &template.layout_slots {
            let is_core = matches!(slot.archetype_id.as_str(), "welcome" | "plaza" | "shop");
            let kept = is_core || keep_one == Some(slot.slot_id.as_str());
            let (arch, tier) = if kept {
                let open = u32::from(slot.archetype_id == "welcome");
                (slot.archetype_id.as_str(), open)
            } else {
                ("lot", 1)
            };
            db.execute(
                "INSERT INTO village_buildings(village_id,slot_id,archetype_id,tier)
                 VALUES(?1,?2,?3,?4) ON CONFLICT(village_id,slot_id) DO NOTHING",
                params![village_id, slot.slot_id, arch, tier],
            )?;
        }
    }
    db.execute(
        "INSERT INTO place_marks(learner_id, place_id, kind, heart)
         VALUES(?1, ?2, 'seen', ?3)",
        params![learner, place.id, i64::from(heart)],
    )?;

    villagers::settle_in(db, &learner, config)?;
    store::activate_village(db, &learner, config, &village_id)?;
    super::atlas::mark_leads_visited(db, &place.id)?;
    db.execute(
        "INSERT INTO practice_coins(learner_id,counted_from) VALUES(?1,strftime('%Y-%m-%dT%H:%M:%fZ','now'))
         ON CONFLICT(learner_id) DO NOTHING",
        [&learner],
    )?;
    let onboarding = &config.behavioral_shaping().onboarding;
    if onboarding.scripted_arrival_enabled && onboarding.starting_coins > 0 {
        earnings::record(
            db,
            &learner,
            config,
            earnings::Entry {
                village: Some(&village_id),
                delta: i64::from(onboarding.starting_coins),
                reason: "onboarding_stipend",
                source_kind: "village_arrival",
                source: "initial_arrival",
                details: serde_json::json!({ "regionId": place.id, "templateId": template.id }),
            },
        )?;
    }

    settle(db, &learner, config)?;
    Ok(EnterPlaceResult {
        snapshot: snapshot::read_world_snapshot(db, session_id, config)?,
        village_id,
    })
}

/// Reads the overland snapshot for `WorldSnapshot`: every place that is free, seen/caught,
/// told/lost, or a landing place, along with connected rings and spoken languages.
pub(crate) fn read_overland_snapshot(
    db: &Connection,
    learner: &str,
    config: &Registry,
) -> Result<OverlandSnapshot> {
    let marks = read_marks(db, learner)?;
    let records = replay_marks(&marks);
    let flags = read_flag_info(db, learner, config)?;
    let pace_days = read_ring_pace(db, learner)?;

    // Map place_id -> (village_id, last_talked_at, lat, lon) for existing non-archived villages.
    let mut village_by_place: HashMap<String, (String, Option<String>, f64, f64, String)> =
        HashMap::new();
    let mut village_by_name: HashMap<String, (f64, f64)> = HashMap::new();
    let mut stmt = db.prepare(
        "SELECT v.id, v.region_id, v.name, v.globe_lat, v.globe_lon,
                COALESCE(
                    (SELECT MAX(d.created_at) FROM village_dewdrops d WHERE d.village_id=v.id),
                    v.last_visited_at
                )
         FROM villages v
         WHERE v.learner_id=?1 AND v.archived=0",
    )?;
    for row in stmt.query_map([learner], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, f64>(3)?,
            r.get::<_, f64>(4)?,
            r.get::<_, Option<String>>(5)?,
        ))
    })? {
        let (vid, region_id, name, lat, lon, last_talked) = row?;
        village_by_name.insert(name.clone(), (lat, lon));
        village_by_place.insert(region_id, (vid, last_talked, lat, lon, name));
    }

    let active = active_holds(config, &flags, &records);
    let holds: Vec<ring::Hold> = active.iter().map(|(_, _, h)| *h).collect();
    let groups = ring::rings(&holds);
    let rings: Vec<OverlandRingView> = groups
        .iter()
        .filter_map(|group| {
            let heart_idx = ring::heart_of(&holds, group)?;
            let heart_id = active[heart_idx].0.clone();
            let members: Vec<String> = group.iter().map(|&i| active[i].0.clone()).collect();
            let last_talked_at = members
                .iter()
                .filter_map(|id| village_by_place.get(id).and_then(|v| v.1.clone()))
                .max();
            Some(OverlandRingView {
                heart_id,
                members,
                last_talked_at,
            })
        })
        .collect();

    // Collect every visible place id: all marked places + all flags + all landing places.
    let mut included = BTreeSet::new();
    for id in records.keys() {
        included.insert(id.clone());
    }
    for id in flags.keys() {
        included.insert(id.clone());
    }
    for p in &config.written_places().places {
        if p.landing {
            included.insert(p.id.clone());
        }
    }

    let mut places = Vec::with_capacity(included.len());
    for id in included {
        let Some(place) = resolve_place_or_flag(config, &flags, &id) else {
            continue;
        };
        let rec = records.get(&id);
        let flag = flags.get(&id);
        let done = flag.map_or(0, |f| f.done);
        let patches = flag.map_or(0, |f| f.cleared_patches);
        let cast_total = flag.map_or(0, |f| f.cast_total);
        let reach_km = rec.map_or(0.0, |r| reach_for(&place, r, done, patches));
        let free = rec.is_some_and(|r| r.freed)
            || (place.kind == "flag" && done > 0 && rec.is_none_or(|r| r.lost_at.is_none()));
        let seen = rec.is_some_and(|r| r.seen) || ring::sees(&holds, (place.lat, place.lon));
        let heart = rec.is_some_and(|r| r.heart);
        let order = rec.map_or(0, |r| r.order);
        let lost_at = rec.and_then(|r| r.lost_at.clone());
        let told = match rec.and_then(|r| r.told.as_ref()) {
            Some((by, where_name, turn_id, told_text, created_at)) => {
                // Read the villager's actual turn text and current village identity/coordinates
                // directly from the turn when still in the workspace database.
                let said = match turn_id.as_deref() {
                    Some(tid) => db
                        .query_row(
                            "SELECT text FROM messages WHERE turn_id=?1 AND role='assistant' ORDER BY sequence DESC LIMIT 1",
                            [tid],
                            |r| r.get::<_, String>(0),
                        )
                        .optional()?
                        .unwrap_or_else(|| told_text.clone()),
                    None => told_text.clone(),
                };
                let origin = match turn_id.as_deref() {
                    Some(tid) => db
                        .query_row(
                            "SELECT v.name, v.globe_lat, v.globe_lon
                             FROM turns t
                             JOIN conversations c ON c.id=t.conversation_id
                             JOIN village_npcs n ON n.contact_id=c.contact_id
                             JOIN villages v ON v.id=n.village_id
                             WHERE t.id=?1
                             LIMIT 1",
                            [tid],
                            |r| {
                                Ok((
                                    r.get::<_, String>(0)?,
                                    r.get::<_, f64>(1)?,
                                    r.get::<_, f64>(2)?,
                                ))
                            },
                        )
                        .optional()?,
                    None => None,
                };
                let (resolved_where, from_lat, from_lon) = match origin {
                    Some((vname, lat, lon)) => (vname, lat, lon),
                    None => {
                        let (lat, lon) = village_by_name
                            .get(where_name)
                            .copied()
                            .unwrap_or((place.lat, place.lon));
                        (where_name.clone(), lat, lon)
                    }
                };
                Some(OverlandTold {
                    by: by.clone(),
                    where_name: resolved_where,
                    turn_id: turn_id.clone(),
                    said,
                    created_at: created_at.clone(),
                    from_lat,
                    from_lon,
                })
            }
            None => None,
        };

        let status = if free {
            "free"
        } else if lost_at.is_some() {
            "told"
        } else if seen || reach_km > 0.0 {
            "caught"
        } else if told.is_some() {
            "told"
        } else {
            "landing"
        };

        let languages = config
            .tongues()
            .heard_at(place.lat, place.lon)
            .into_iter()
            .map(|t| OverlandTongue {
                code: t.code.clone(),
                name: t.name.clone(),
                own: t.own.clone(),
            })
            .collect();

        places.push(OverlandPlaceView {
            id: place.id,
            name: place.name,
            kind: place.kind.to_owned(),
            lat: place.lat,
            lon: place.lon,
            known_for: place.known_for,
            icon: place.icon,
            who: place.who,
            gives: place.gives,
            tale: place.tale,
            landing: place.landing,
            status: status.to_owned(),
            free,
            heart,
            order,
            reach_km,
            done,
            cast_total,
            village_id: village_by_place.get(&id).map(|v| v.0.clone()),
            lost_at,
            told,
            languages,
        });
    }

    Ok(OverlandSnapshot {
        places,
        rings,
        pace_days,
    })
}
