//! Large cities, authored places and chance-settled ones, loaded from `content/world/cities.yaml`,
//! `content/world/places.yaml` and `content/world/places-by-chance.yaml`.
use super::{Result, error};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::sync::OnceLock;

const EARTH_KM: f64 = 6371.0;
const RAD: f64 = std::f64::consts::PI / 180.0;

/// Minimum spacing enforced for chance-settled and gazetteer-expanded places against all places
/// (~2.3 overland tiles so dense regions fit major cities, small towns, and POIs without overlap).
pub const MIN_CHANCE_SPACING_KM: f64 = 35.0;

/// Minimum spacing between two authored real-world places (allows nearby authored
/// pairs such as Flores/Tikal at 64 km and Madaba/Nablus at 75 km while rejecting
/// accidental pileups).
pub const MIN_WRITTEN_SPACING_KM: f64 = 50.0;

/// Minimum spacing between two large cities: closer than this they would be one spot on the map.
/// Capitals are there however close they are: some look at each other across a river.
pub const MIN_CITY_SPACING_KM: f64 = 12.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum PlaceKind {
    Village,
    Sight,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum LandKind {
    Ice,
    Tundra,
    Taiga,
    Temperate,
    Steppe,
    Desert,
    Savanna,
    Jungle,
    Rock,
    Snowcap,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct WrittenPlace {
    pub id: String,
    pub name: String,
    pub kind: PlaceKind,
    pub lat: f64,
    pub lon: f64,
    pub known_for: String,
    pub icon: Option<String>,
    #[serde(default)]
    pub landing: bool,
    #[serde(default)]
    pub who: String,
    #[serde(default)]
    pub gives: String,
    #[serde(default)]
    pub tale: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct WrittenPlaces {
    pub schema_version: u32,
    pub revision: String,
    pub places: Vec<WrittenPlace>,
}

/// A real city, large enough to be seen from space, a capital, or a research station in Antarctica.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct City {
    pub id: String,
    pub name: String,
    /// What people there call it, where that is written differently.
    #[serde(default)]
    pub own: String,
    pub lat: f64,
    pub lon: f64,
    /// How many thousand people live in and around it. Nobody lives at a station for good.
    pub people: u32,
    /// The seat of a government. It is on the map from however far away one looks.
    #[serde(default)]
    pub capital: bool,
    pub land: LandKind,
    /// What stands there, where it is no city.
    #[serde(default)]
    pub icon: Option<String>,
    pub known_for: String,
    pub who: String,
}

/// The largest come first: where there is no room for all names, theirs are the ones to be read.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Cities {
    pub schema_version: u32,
    pub revision: String,
    pub cities: Vec<City>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ChancePlace {
    pub id: String,
    pub lat: f64,
    pub lon: f64,
    pub land: LandKind,
    pub icon: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ChancePlaces {
    pub schema_version: u32,
    pub places: Vec<ChancePlace>,
}

/// Real-world town or natural/cultural point of interest matched to a `places-by-chance.yaml` spot.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct GazetteerPlace {
    pub id: String,
    pub name: String,
    /// How many thousand people live there, for a town that is large enough to be counted.
    #[serde(default)]
    pub people: Option<u32>,
    #[serde(default)]
    pub known_for: String,
    #[serde(default)]
    pub who: String,
    #[serde(default)]
    pub source: String,
    #[serde(default)]
    pub wikipedia_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct PlaceGazetteer {
    pub schema_version: u32,
    pub revision: String,
    pub places: Vec<GazetteerPlace>,
    /// Where each of them is in the list: there are thousands.
    #[serde(skip)]
    #[schemars(skip)]
    order: OnceLock<HashMap<String, usize>>,
}

impl PlaceGazetteer {
    pub fn get(&self, id: &str) -> Option<&GazetteerPlace> {
        let order = self.order.get_or_init(|| {
            let ids = self.places.iter().enumerate();
            ids.map(|(nth, place)| (place.id.clone(), nth)).collect()
        });
        order.get(id).map(|nth| &self.places[*nth])
    }
}

pub(super) const KNOWN_ICONS: &[&str] = &[
    "abbey",
    "acacia",
    "arch",
    "ash",
    "balls",
    "bus",
    "canoe",
    "canyon",
    "castle",
    "cave",
    "ceiba",
    "cenote",
    "dunes",
    "forest",
    "glacier",
    "island",
    "lake",
    "lighthouse",
    "mosque",
    "mountain",
    "oasis",
    "observatory",
    "pagoda",
    "pole",
    "pools",
    "pyramid",
    "quetzal",
    "radio",
    "ruins",
    "salt",
    "shrine",
    "spring",
    "station",
    "stones",
    "temple",
    "turtle",
    "volcano",
    "waterfall",
];

fn km_between(a: (f64, f64), b: (f64, f64)) -> f64 {
    let dlat = (a.0 - b.0) * RAD * 0.5;
    let dlon = (a.1 - b.1) * RAD * 0.5;
    let s = dlat.sin().powi(2) + (a.0 * RAD).cos() * (b.0 * RAD).cos() * dlon.sin().powi(2);
    2.0 * EARTH_KM * s.sqrt().min(1.0).asin()
}

fn validate_coords(path: &str, lat: f64, lon: f64) -> Result<()> {
    if !lat.is_finite()
        || !lon.is_finite()
        || !(-90.0..=90.0).contains(&lat)
        || !(-180.0..=180.0).contains(&lon)
    {
        return Err(error(
            path,
            "invalid_coordinates",
            "Coordinates must be finite with lat in [-90, 90] and lon in [-180, 180].",
        ));
    }
    Ok(())
}

fn validate_icon(path: &str, icon: Option<&str>) -> Result<()> {
    if let Some(name) = icon
        && !KNOWN_ICONS.contains(&name)
    {
        return Err(error(
            path,
            "unknown_icon",
            format!("Unknown place icon '{name}'."),
        ));
    }
    Ok(())
}

struct Placed<'a> {
    id: &'a str,
    lat: f64,
    lon: f64,
    written: bool,
}

fn bucket_key(lat_bin: i32, lon_bin: i32) -> (i32, i32) {
    (lat_bin, lon_bin.rem_euclid(60))
}

fn insert_and_check<'a>(
    seen_ids: &mut BTreeSet<&'a str>,
    buckets: &mut BTreeMap<(i32, i32), Vec<Placed<'a>>>,
    path: &str,
    entry: Placed<'a>,
) -> Result<()> {
    if entry.id.trim().is_empty() {
        return Err(error(path, "empty_id", "Place id must not be empty."));
    }
    if !seen_ids.insert(entry.id) {
        return Err(error(path, "duplicate_id", "Duplicate place id."));
    }
    let a = ((entry.lat + 90.0) / 6.0).floor() as i32;
    let o = ((entry.lon + 180.0) / 6.0).floor() as i32;
    let wide = (1.0 / (entry.lat * RAD).cos().max(0.05)).ceil().min(29.0) as i32;
    for d in -1..=1 {
        for e in -wide..=wide {
            if let Some(cell) = buckets.get(&bucket_key(a + d, o + e)) {
                for other in cell {
                    let min_km = if entry.written && other.written {
                        MIN_WRITTEN_SPACING_KM
                    } else {
                        MIN_CHANCE_SPACING_KM
                    };
                    let dist = km_between((entry.lat, entry.lon), (other.lat, other.lon));
                    if dist < min_km {
                        return Err(error(
                            path,
                            "too_close",
                            format!(
                                "Place '{}' is {:.1} km from '{}' (minimum {:.0} km).",
                                entry.id, dist, other.id, min_km
                            ),
                        ));
                    }
                }
            }
        }
    }
    buckets.entry(bucket_key(a, o)).or_default().push(entry);
    Ok(())
}

/// Validates both written and chance-settled places together, rejecting duplicate IDs,
/// invalid coordinates/icons, and places closer than the spacing rules allow.
pub fn validate_places(written: &WrittenPlaces, chance: &ChancePlaces) -> Result<()> {
    let written_base = "world/places.yaml";
    let chance_base = "world/places-by-chance.yaml";
    if written.schema_version != 1 {
        return Err(error(
            written_base,
            "schema_version",
            "Expected schema_version 1.",
        ));
    }
    if written.revision.trim().is_empty() {
        return Err(error(
            written_base,
            "empty_revision",
            "Expected non-empty revision.",
        ));
    }
    if written.places.is_empty() {
        return Err(error(
            written_base,
            "empty_places",
            "Define at least one written place.",
        ));
    }
    if chance.schema_version != 1 {
        return Err(error(
            chance_base,
            "schema_version",
            "Expected schema_version 1.",
        ));
    }

    let mut seen_ids = BTreeSet::new();
    let mut buckets: BTreeMap<(i32, i32), Vec<Placed<'_>>> = BTreeMap::new();

    for place in &written.places {
        let path = format!("{written_base}#places.{}", place.id);
        if place.name.trim().is_empty() {
            return Err(error(&path, "empty_name", "Written place needs a name."));
        }
        if place.known_for.trim().is_empty() {
            return Err(error(
                &path,
                "empty_known_for",
                "Written place needs known_for.",
            ));
        }
        validate_coords(&path, place.lat, place.lon)?;
        validate_icon(&path, place.icon.as_deref())?;
        if place.kind == PlaceKind::Sight && place.icon.is_none() {
            return Err(error(&path, "missing_icon", "A sight requires an icon."));
        }
        insert_and_check(
            &mut seen_ids,
            &mut buckets,
            &path,
            Placed {
                id: &place.id,
                lat: place.lat,
                lon: place.lon,
                written: true,
            },
        )?;
    }

    for place in &chance.places {
        let path = format!("{chance_base}#places.{}", place.id);
        validate_coords(&path, place.lat, place.lon)?;
        validate_icon(&path, place.icon.as_deref())?;
        insert_and_check(
            &mut seen_ids,
            &mut buckets,
            &path,
            Placed {
                id: &place.id,
                lat: place.lat,
                lon: place.lon,
                written: false,
            },
        )?;
    }

    Ok(())
}

/// Validates `content/world/cities.yaml`: every city has a name, something it is known for and
/// somebody who lives there, stands apart from the others, and is in no other list.
pub fn validate_cities(
    cities: &Cities,
    written: &WrittenPlaces,
    chance: &ChancePlaces,
) -> Result<()> {
    let base = "world/cities.yaml";
    if cities.schema_version != 1 {
        return Err(error(base, "schema_version", "Expected schema_version 1."));
    }
    if cities.revision.trim().is_empty() {
        return Err(error(
            base,
            "empty_revision",
            "Expected non-empty revision.",
        ));
    }
    let mut seen: BTreeSet<&str> = written
        .places
        .iter()
        .map(|place| place.id.as_str())
        .chain(chance.places.iter().map(|place| place.id.as_str()))
        .collect();
    for (nth, city) in cities.cities.iter().enumerate() {
        let path = format!("{base}#cities.{}", city.id);
        if city.id.trim().is_empty() || !seen.insert(city.id.as_str()) {
            return Err(error(&path, "duplicate_id", "Duplicate place id."));
        }
        if [&city.name, &city.known_for, &city.who]
            .iter()
            .any(|text| text.trim().is_empty())
        {
            return Err(error(
                &path,
                "empty_text",
                "A city needs a name, known_for and who.",
            ));
        }
        validate_coords(&path, city.lat, city.lon)?;
        validate_icon(&path, city.icon.as_deref())?;
        if let Some(other) = cities.cities[..nth].iter().find(|other| {
            let least = if city.capital || other.capital {
                1.0
            } else {
                MIN_CITY_SPACING_KM
            };
            km_between((city.lat, city.lon), (other.lat, other.lon)) < least
        }) {
            return Err(error(
                &path,
                "too_close",
                format!("City '{}' stands on top of '{}'.", city.id, other.id),
            ));
        }
    }
    Ok(())
}

/// Validates `content/world/place-gazetteer.yaml` against `places-by-chance.yaml`.
pub fn validate_gazetteer(gazetteer: &PlaceGazetteer, chance: &ChancePlaces) -> Result<()> {
    let base = "world/place-gazetteer.yaml";
    if gazetteer.schema_version != 1 {
        return Err(error(base, "schema_version", "Expected schema_version 1."));
    }
    if gazetteer.revision.trim().is_empty() {
        return Err(error(
            base,
            "empty_revision",
            "Expected non-empty revision.",
        ));
    }
    let valid_ids: BTreeSet<&str> = chance.places.iter().map(|p| p.id.as_str()).collect();
    let mut seen = BTreeSet::new();
    for place in &gazetteer.places {
        let path = format!("{base}#places.{}", place.id);
        if place.id.trim().is_empty() || !valid_ids.contains(place.id.as_str()) {
            return Err(error(
                &path,
                "unknown_chance_place",
                format!(
                    "Gazetteer place '{}' does not exist in places-by-chance.yaml.",
                    place.id
                ),
            ));
        }
        if !seen.insert(place.id.as_str()) {
            return Err(error(
                &path,
                "duplicate_id",
                "Duplicate gazetteer place id.",
            ));
        }
        if place.name.trim().is_empty() {
            return Err(error(&path, "empty_name", "Gazetteer place needs a name."));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::configuration::Registry;

    #[test]
    fn bundled_places_load_and_validate() {
        let registry = Registry::bundled().expect("bundled registry must validate");
        assert_eq!(registry.written_places().places.len(), 118);
        assert_eq!(registry.chance_places().places.len(), 6981);
        assert_eq!(registry.written_places().places[0].id, "copan");
        assert_eq!(registry.written_places().places[41].id, "balls");
        assert_eq!(registry.written_places().places[42].id, "barichara");
        assert!(registry.written_places().places[42].landing);
    }

    #[test]
    fn every_large_city_is_there_and_speaks_for_itself() {
        let registry = Registry::bundled().unwrap();
        let cities = &registry.cities().cities;
        assert!(cities.len() > 600, "{}", cities.len());
        for name in [
            "Tokyo",
            "Lagos",
            "London",
            "Moscow",
            "Cairo",
            "São Paulo",
            "Sydney",
            "Mexico City",
        ] {
            assert!(cities.iter().any(|city| city.name == name), "{name}");
        }
        // The largest are named first.
        let nth = |name: &str| cities.iter().position(|city| city.name == name).unwrap();
        assert!(nth("Tokyo") < nth("Paris") && nth("Paris") < nth("Reykjavík"));
    }

    #[test]
    fn every_capital_and_the_stations_of_antarctica_are_there() {
        let registry = Registry::bundled().unwrap();
        let cities = &registry.cities().cities;
        let find = |name: &str| cities.iter().find(|city| city.name == name).unwrap();
        assert!(cities.iter().filter(|city| city.capital).count() > 230);
        for name in [
            "Paris",
            "Delhi",
            "Canberra",
            "Brasília",
            "Funafuti",
            "Vatican City",
        ] {
            assert!(find(name).capital, "{name}");
        }
        assert!(!find("New York").capital && !find("Sydney").capital);
        let stations: Vec<_> = cities.iter().filter(|city| city.icon.is_some()).collect();
        assert!(stations.len() > 30);
        assert!(stations.iter().all(|city| city.lat < -60.0));
        assert_eq!(find("South Pole").icon.as_deref(), Some("pole"));
    }

    #[test]
    fn rejects_a_city_that_is_in_another_list_or_on_top_of_another_one() {
        let registry = Registry::bundled().unwrap();
        let (written, chance) = (registry.written_places(), registry.chance_places());
        let mut cities = registry.cities().clone();
        cities.cities[0].id = chance.places[0].id.clone();
        let twice = validate_cities(&cities, written, chance).unwrap_err();
        assert_eq!(twice.code, "duplicate_id");
        let mut cities = registry.cities().clone();
        (cities.cities[1].lat, cities.cities[1].lon) = (cities.cities[0].lat, cities.cities[0].lon);
        let on_top = validate_cities(&cities, written, chance).unwrap_err();
        assert_eq!(on_top.code, "too_close");
    }

    #[test]
    fn rejects_duplicate_ids_across_written_and_chance_places() {
        let registry = Registry::bundled().unwrap();
        let written = registry.written_places().clone();
        let mut chance = registry.chance_places().clone();
        chance.places[0].id = written.places[0].id.clone();
        let err = validate_places(&written, &chance).unwrap_err();
        assert_eq!(err.code, "duplicate_id");
    }

    #[test]
    fn rejects_chance_places_closer_than_min_spacing() {
        let registry = Registry::bundled().unwrap();
        let written = registry.written_places().clone();
        let mut chance = registry.chance_places().clone();
        // Put a chance place 10 km north of Copán.
        chance.places.push(ChancePlace {
            id: "too-near-copan".into(),
            lat: written.places[0].lat + 0.09,
            lon: written.places[0].lon,
            land: LandKind::Jungle,
            icon: None,
        });
        let err = validate_places(&written, &chance).unwrap_err();
        assert_eq!(err.code, "too_close");
    }
}
