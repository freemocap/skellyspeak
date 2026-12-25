//! Overland world state, place resolution, `enter_place`, and conversation place tips.
//! Ring geometry and sight rules come strictly from `super::ring`.
use super::{earnings, ring, snapshot, store, villagers, visits};
use crate::configuration::{
    Registry,
    places::{LandKind, PlaceKind},
    world::{VILLAGE_NAME_MAX, WorldRegion},
    world_look::RegionLook,
};
use crate::model::{AppError, ErrorCode, Result};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet, HashMap};
use ts_rs::TS;
use uuid::Uuid;

const RAD: f64 = std::f64::consts::PI / 180.0;
const TIP_RANGE_KM: f64 = 900.0;
const DEFAULT_PACE_DAYS: u32 = 7;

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
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct EnterPlaceResult {
    pub snapshot: super::WorldSnapshot,
    pub village_id: String,
}

/// Unified metadata for a place resolved from `places.yaml`, `places-by-chance.yaml`, or
/// legacy `world-regions.yaml`.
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

fn chance_flavor(seed: u32, land: LandKind, icon: Option<&str>) -> PlaceFlavor {
    const DRY_KNOWN: &[&str] = &[
        "clay ovens that stay warm all night",
        "painted gourds dried on the rooftops",
        "honey from wild hillside hives",
        "sun-dried fruit sold by the basket",
        "tall wind chimes woven from reeds",
        "roasted squash seeds seasoned with salt",
        "hand-shaped straw hats for the noon sun",
        "a dawn cart market where everyone swaps news",
    ];
    const GREEN_KNOWN: &[&str] = &[
        "wild mushrooms gathered right after rain",
        "herbal tea hung to dry under the eaves",
        "carved wooden spoons and bowls",
        "smoked cheese aged in cool stone cellars",
        "hand-bound notebooks stitched with twine",
        "cider pressed in a shaded courtyard",
        "bright woven blankets hung out to air",
        "sweet spiced bread baked before sunrise",
    ];
    const HIGH_KNOWN: &[&str] = &[
        "thick wool blankets dyed with mountain berries",
        "steep stone stairways warmed by lanterns",
        "hot broth ladled from a giant copper pot",
        "slate roofs that sing when the wind rises",
        "pine-resin candles that smell of forest",
        "cured cheeses carried down from the ridge",
    ];
    const DESERT_KNOWN: &[&str] = &[
        "cool shaded courtyards tucked behind high walls",
        "sweet dates packed in woven palm baskets",
        "pierced brass lanterns lit at dusk",
        "spiced flatbread baked on hot stones",
        "mint tea poured high into small glasses",
        "indigo and ochre pigments ground by hand",
    ];
    const WHO_POOL: &[&str] = &[
        "a baker who talks to the rising dough",
        "a potter with clay forever under their fingernails",
        "a lantern keeper who hates the dark",
        "a tea-seller who remembers everyone's favorite cup",
        "a mapmaker who refuses to use a ruler",
        "a clock-mender whose own watch is always slow",
        "a weaver who trades gossip for thread",
        "a bird-watcher who names every sparrow on the roof",
        "a gardener who argues loudly with the weeds",
        "a cook who tastes the soup ten times before serving",
        "a tailor with extra pins tucked into their sleeve",
        "a carpenter who keeps stray nails in every pocket",
        "a storyteller who leaves endings unfinished on purpose",
        "a cobbler who whistles the same tune all morning",
        "a bell-ringer who is always two minutes early",
        "a jam-maker who guards a secret jar in the back",
    ];

    let icon_known = match icon {
        Some("spring") => Some("a warm mineral spring that steams at sunrise"),
        Some("cave") => Some("echoing limestone caves just beyond the last houses"),
        Some("lighthouse") => Some("an old coastal lighthouse whose lamp turns every evening"),
        Some("bus") => Some("a brightly painted hillside bus that arrives whenever it pleases"),
        Some("pools") => Some("terraced rock pools that catch the color of the sky"),
        Some("volcano") => Some("rich volcanic soil and a distant smoking peak"),
        Some("canoe") => Some("hand-hollowed river canoes tied along the bank"),
        Some("radio") => Some("a hilltop radio mast that plays music for the whole valley"),
        Some("turtle") => Some("sea turtles that come ashore on quiet nights"),
        _ => None,
    };

    let h1 = mix_flavor(seed.wrapping_add(0x9e37_79b9));
    let h2 = mix_flavor(h1.wrapping_add(0x517c_c1b7));
    let known_for = icon_known.unwrap_or_else(|| {
        let list = match land {
            LandKind::Savanna | LandKind::Steppe => DRY_KNOWN,
            LandKind::Desert => DESERT_KNOWN,
            LandKind::Rock
            | LandKind::Snowcap
            | LandKind::Taiga
            | LandKind::Tundra
            | LandKind::Ice => HIGH_KNOWN,
            _ => GREEN_KNOWN,
        };
        list[(h1 as usize) % list.len()]
    });
    let who = WHO_POOL[(h2 as usize) % WHO_POOL.len()];
    PlaceFlavor {
        known_for: known_for.to_owned(),
        who: who.to_owned(),
        gives: String::new(),
    }
}

/// Returns local place flavor for overland places (`places.yaml` or `places-by-chance.yaml`).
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
    if let Some(p) = config
        .chance_places()
        .places
        .iter()
        .find(|p| p.id == region_id)
    {
        let effective_seed = if seed > 0 { seed } else { place_seed(&p.id) };
        let fallback = chance_flavor(effective_seed, p.land, p.icon.as_deref());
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
    if let Some(exact) = regions.iter().find(|r| r.id == region_id) {
        return exact.look.clone();
    }
    let land = resolve_place(config, region_id).and_then(|p| p.land);
    if let Some(land) = land {
        let preferred_id = match land {
            LandKind::Desert => Some("maghreb-oasis"),
            LandKind::Ice | LandKind::Tundra | LandKind::Taiga | LandKind::Snowcap => {
                Some("bavaria-alpine")
            }
            _ => None,
        };
        if let Some(region) = preferred_id.and_then(|id| regions.iter().find(|r| r.id == id)) {
            return region.look.clone();
        }
    }
    nearest_region(regions, lat, lon)
        .map(|r| r.look.clone())
        .unwrap_or_else(|| regions[0].look.clone())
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
        "uk" => Some("ukrainian"),
        "ru" => Some("russian"),
        "en" => Some("english"),
        _ => None,
    }
}

fn choose_open_language(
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

    let picked_lang = config
        .tongues()
        .heard_at(place.lat, place.lon)
        .into_iter()
        .filter_map(|t| tongue_code_to_language(&t.code))
        .find(|lang| regions.open(lang))
        .map(str::to_owned)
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

fn reach_for(place: &ResolvedPlace, rec: &PlaceRecord) -> f64 {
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
    records: &BTreeMap<String, PlaceRecord>,
) -> Vec<(String, ResolvedPlace, ring::Hold)> {
    let mut holds = Vec::new();
    for (id, rec) in records {
        let Some(place) = resolve_place(config, id) else {
            continue;
        };
        let reach_km = reach_for(&place, rec);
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
/// - Ensures every non-archived village is marked `seen` (with the first as heart).
/// - Marks any village whose square (`plaza`) is open as `freed`.
/// - Marks any place inside `ring::sees` of active holds as `seen`.
/// - Records a `told` mark from any newly finished villager visit.
pub(crate) fn settle(db: &Connection, learner: &str, config: &Registry) -> Result<()> {
    let villages: Vec<(String, String, String, bool, String)> = db
        .prepare(
            "SELECT v.id, v.region_id, v.name,
                    EXISTS(SELECT 1 FROM village_buildings b
                           WHERE b.village_id=v.id AND b.archetype_id='plaza' AND b.tier>0),
                    v.created_at
             FROM villages v
             WHERE v.learner_id=?1 AND v.archived=0
             ORDER BY v.created_at ASC, v.id ASC",
        )?
        .query_map([learner], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let marks = read_marks(db, learner)?;
    let mut records = replay_marks(&marks);
    let mut has_heart = records.values().any(|r| r.heart);

    for (village_id, place_id, stored_name, awake, created_at) in &villages {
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
        let already_freed = records.get(place_id).is_some_and(|r| r.freed);
        if *awake && !already_freed {
            let heart = records.get(place_id).map(|r| r.heart).unwrap_or(!has_heart);
            db.execute(
                "INSERT INTO place_marks(learner_id, place_id, kind, heart)
                 VALUES(?1, ?2, 'freed', ?3)",
                params![learner, place_id, i64::from(heart)],
            )?;
            has_heart |= heart;
        }
    }

    // Re-read after village sync and mark newly seen places via ring::sees.
    let marks = read_marks(db, learner)?;
    records = replay_marks(&marks);
    let active = active_holds(config, &records);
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
        for p in &config.chance_places().places {
            if records.get(&p.id).is_some_and(|r| r.seen) {
                continue;
            }
            if ring::sees(&holds, (p.lat, p.lon)) {
                newly_seen.push(p.id.as_str());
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

/// Picks the nearest unseen, untold place within 900 km of `from`.
pub(crate) fn next_place_to_tell(
    db: &Connection,
    config: &Registry,
    learner: &str,
    from: (f64, f64),
) -> Result<Option<(ResolvedPlace, f64)>> {
    let marks = read_marks(db, learner)?;
    let records = replay_marks(&marks);
    let active = active_holds(config, &records);
    let holds: Vec<ring::Hold> = active.iter().map(|(_, _, h)| *h).collect();
    Ok(find_untold_near(config, &records, &holds, from, None))
}

fn find_untold_near(
    config: &Registry,
    records: &BTreeMap<String, PlaceRecord>,
    holds: &[ring::Hold],
    from: (f64, f64),
    mentioned_in: Option<&str>,
) -> Option<(ResolvedPlace, f64)> {
    let text_lower = mentioned_in.map(|s| s.to_lowercase());
    let mut best_mentioned: Option<(ResolvedPlace, f64)> = None;
    let mut best_any: Option<(ResolvedPlace, f64)> = None;

    let is_excluded = |id: &str, lat: f64, lon: f64| {
        if let Some(rec) = records.get(id)
            && (rec.seen || rec.freed || rec.told.is_some())
        {
            return true;
        }
        ring::sees(holds, (lat, lon))
    };

    for p in &config.written_places().places {
        let dist = ring::km(from, (p.lat, p.lon));
        if dist > TIP_RANGE_KM || dist < 1.0 || is_excluded(&p.id, p.lat, p.lon) {
            continue;
        }
        let resolved = ResolvedPlace {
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
        };
        if let Some(ref lower) = text_lower
            && !p.name.is_empty()
            && lower.contains(&p.name.to_lowercase())
            && best_mentioned.as_ref().is_none_or(|(_, d)| dist < *d)
        {
            best_mentioned = Some((resolved.clone(), dist));
        }
        if best_any.as_ref().is_none_or(|(_, d)| dist < *d) {
            best_any = Some((resolved, dist));
        }
    }

    for p in &config.chance_places().places {
        let dist = ring::km(from, (p.lat, p.lon));
        if dist > TIP_RANGE_KM || dist < 1.0 || is_excluded(&p.id, p.lat, p.lon) {
            continue;
        }
        if best_any.as_ref().is_none_or(|(_, d)| dist < *d) {
            best_any = Some((
                ResolvedPlace {
                    id: p.id.clone(),
                    name: String::new(),
                    kind: if p.icon.is_some() { "sight" } else { "village" },
                    lat: p.lat,
                    lon: p.lon,
                    known_for: String::new(),
                    icon: p.icon.clone(),
                    who: String::new(),
                    gives: String::new(),
                    tale: None,
                    landing: false,
                    land: Some(p.land),
                },
                dist,
            ));
        }
    }

    best_mentioned.or(best_any)
}

/// One line given to a villager at the end of a talk so they mention the nearest unseen, untold
/// place.
pub(crate) fn tip_for_goodbye(
    db: &Connection,
    config: &Registry,
    learner: &str,
    village_id: &str,
) -> Result<Option<String>> {
    let at: Option<(f64, f64)> = db
        .query_row(
            "SELECT globe_lat, globe_lon FROM villages WHERE id=?1",
            [village_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let Some(from) = at else {
        return Ok(None);
    };
    let Some((place, dist)) = next_place_to_tell(db, config, learner, from)? else {
        return Ok(None);
    };
    let km_rounded = ((dist / 10.0).round() * 10.0).max(10.0) as u32;
    let way = way_to(from, (place.lat, place.lon));
    let line = if !place.name.is_empty() && !place.known_for.is_empty() {
        format!(
            "Also mention in one short line that you heard of {} ({}), about {} km to the {}.",
            place.name, place.known_for, km_rounded, way
        )
    } else if !place.name.is_empty() {
        format!(
            "Also mention in one short line that you heard of {}, about {} km to the {}.",
            place.name, km_rounded, way
        )
    } else {
        let what = if place.kind == "sight" {
            "place"
        } else {
            "village"
        };
        format!(
            "Also mention in one short line that you heard of a quiet {} about {} km to the {}.",
            what, km_rounded, way
        )
    };
    Ok(Some(line))
}

/// Records a `told` mark from the closing assistant turn of each newly finished villager visit.
fn settle_tips(db: &Connection, learner: &str, config: &Registry) -> Result<()> {
    let finished_visits = db
        .prepare(&format!(
            "SELECT c.id, n.role, n.display_name, v.name, v.globe_lat, v.globe_lon,
                    (SELECT COUNT(*) FROM turns t WHERE t.conversation_id=c.id AND {}),
                    (SELECT t.id FROM turns t WHERE t.conversation_id=c.id AND {}
                     ORDER BY t.rowid DESC LIMIT 1)
             FROM conversations c
             JOIN village_npcs n ON n.contact_id=c.contact_id
             JOIN villages v ON v.id=n.village_id AND v.learner_id=?1 AND v.archived=0
             ORDER BY c.rowid ASC",
            visits::ANSWERED,
            visits::ANSWERED
        ))?
        .query_map([learner], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, f64>(4)?,
                r.get::<_, f64>(5)?,
                r.get::<_, u32>(6)?,
                r.get::<_, Option<String>>(7)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    for (conversation, role, display_name, village_name, lat, lon, replies, last_turn) in
        finished_visits
    {
        let Some(turn_id) = last_turn else {
            continue;
        };
        if !visits::finished(db, config, &conversation, &role, replies)? {
            continue;
        }
        let already: bool = db.query_row(
            "SELECT EXISTS(SELECT 1 FROM place_marks
             WHERE learner_id=?1 AND kind='told' AND told_turn_id=?2)",
            params![learner, turn_id],
            |r| r.get(0),
        )?;
        if already {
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
        let marks = read_marks(db, learner)?;
        let records = replay_marks(&marks);
        let active = active_holds(config, &records);
        let holds: Vec<ring::Hold> = active.iter().map(|(_, _, h)| *h).collect();
        let Some((place, _)) = find_untold_near(config, &records, &holds, (lat, lon), Some(&said))
        else {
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

/// Enters an overland place: activates its existing village row, or creates one with today's
/// layouts chosen by land/coast (`harbor-market`, `hillside-hamlet`, or `cozy-crossroads`).
pub fn enter_place(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    input: EnterPlaceInput,
) -> Result<EnterPlaceResult> {
    let place = resolve_place(config, &input.place_id).ok_or_else(|| {
        AppError::new(
            ErrorCode::Validation,
            format!("Unknown place '{}'.", input.place_id),
        )
    })?;
    let learner = store::learner_id(db)?;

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
    let existing_holds = active_holds(config, &records);
    let touches_existing = existing_holds.iter().any(|(_, _, h)| {
        ring::km((h.lat, h.lon), (place.lat, place.lon))
            < (h.reach_km + ring::REACH_LANDING_KM) * ring::TOUCH_FACTOR
    });
    let heart = !touches_existing;

    let village_id = Uuid::new_v4().to_string();
    let seed = place_seed(&place.id);
    db.execute(
        "INSERT INTO villages(id,learner_id,region_id,template_id,name,language_id,variety_id,globe_lat,globe_lon,flavor_json,kind,seed)
         VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,'{}',?10,?11)",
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
            place.kind,
            seed,
        ],
    )?;
    db.execute(
        "INSERT INTO place_marks(learner_id, place_id, kind, heart)
         VALUES(?1, ?2, 'seen', ?3)",
        params![learner, place.id, i64::from(heart)],
    )?;

    villagers::settle_in(db, &learner, config)?;
    store::activate_village(db, &learner, config, &village_id)?;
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

    let active = active_holds(config, &records);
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

    // Collect every visible place id: all marked places + all landing places.
    let mut included = BTreeSet::new();
    for id in records.keys() {
        included.insert(id.clone());
    }
    for p in &config.written_places().places {
        if p.landing {
            included.insert(p.id.clone());
        }
    }

    let mut places = Vec::with_capacity(included.len());
    for id in included {
        let Some(place) = resolve_place(config, &id) else {
            continue;
        };
        let rec = records.get(&id);
        let reach_km = rec.map_or(0.0, |r| reach_for(&place, r));
        let free = rec.is_some_and(|r| r.freed);
        let seen = rec.is_some_and(|r| r.seen) || ring::sees(&holds, (place.lat, place.lon));
        let heart = rec.is_some_and(|r| r.heart);
        let order = rec.map_or(0, |r| r.order);
        let lost_at = rec.and_then(|r| r.lost_at.clone());
        let told = match rec.and_then(|r| r.told.as_ref()) {
            Some((by, where_name, turn_id, told_text, created_at)) => {
                // Read the villager's actual turn text if the turn is still in messages.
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
                let (from_lat, from_lon) = village_by_name
                    .get(where_name)
                    .copied()
                    .unwrap_or((place.lat, place.lon));
                Some(OverlandTold {
                    by: by.clone(),
                    where_name: where_name.clone(),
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
        } else if seen || reach_km > 0.0 {
            "caught"
        } else if told.is_some() || lost_at.is_some() {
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
            village_id: village_by_place.get(&id).map(|v| v.0.clone()),
            lost_at,
            told,
            languages,
        });
    }

    Ok(OverlandSnapshot {
        places,
        rings,
        pace_days: DEFAULT_PACE_DAYS,
    })
}
