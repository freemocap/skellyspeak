use super::super::people_k;
use super::*;
use crate::configuration::{Registry, places::PlaceKind};
use crate::world::overland::land_name;
use std::collections::BTreeMap;
use std::io::Read;

/// The globe as the screen has it, 3 bytes for each of its fields; see `globe-grid.ts`.
struct Globe(Vec<u8>);

const ACROSS: usize = 2400;
const DOWN: usize = 1200;
const LANDS: [&str; 11] = [
    "sea",
    "ice",
    "tundra",
    "taiga",
    "temperate",
    "steppe",
    "desert",
    "savanna",
    "jungle",
    "rock",
    "snowcap",
];

impl Globe {
    fn read() -> Self {
        let path =
            std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../ui/public/world/land.png");
        let file = std::fs::read(path).unwrap();
        let mut packed = Vec::new();
        let mut at = 8;
        while at < file.len() {
            let length = u32::from_be_bytes(file[at..at + 4].try_into().unwrap()) as usize;
            if &file[at + 4..at + 8] == b"IDAT" {
                packed.extend_from_slice(&file[at + 8..at + 8 + length]);
            }
            at += length + 12;
        }
        let mut lines = Vec::new();
        let mut reader = flate2::read::ZlibDecoder::new(&packed[..]);
        reader.read_to_end(&mut lines).unwrap();
        let wide = ACROSS * 3;
        assert_eq!(lines.len(), (wide + 1) * DOWN);
        let mut out = vec![0u8; wide * DOWN];
        for (y, line) in lines.chunks(wide + 1).enumerate() {
            for x in 0..wide {
                let here = y * wide + x;
                let left = if x >= 3 { out[here - 3] } else { 0 };
                let above = if y > 0 { out[here - wide] } else { 0 };
                let corner = if x >= 3 && y > 0 {
                    out[here - wide - 3]
                } else {
                    0
                };
                let guess = match line[0] {
                    0 => 0,
                    1 => left,
                    2 => above,
                    3 => ((u16::from(left) + u16::from(above)) / 2) as u8,
                    _ => {
                        let [a, b, c] = [left, above, corner].map(i32::from);
                        let near = |v: i32| (a + b - c - v).abs();
                        if near(a) <= near(b) && near(a) <= near(c) {
                            left
                        } else if near(b) <= near(c) {
                            above
                        } else {
                            corner
                        }
                    }
                };
                out[here] = line[x + 1].wrapping_add(guess);
            }
        }
        Self(out)
    }

    fn land(&self, row: usize, column: usize) -> usize {
        usize::from(self.0[(row * ACROSS + column) * 3] & 15)
    }

    /// What the screen tells about a place when somebody comes there; see `overlandLandHint`.
    fn ground(&self, (lat, lon): (f64, f64)) -> Ground<'static> {
        let row = (((90.0 - lat) / 180.0 * DOWN as f64) as usize).min(DOWN - 1);
        let column = ((lon + 180.0) / 360.0 * ACROSS as f64) as usize % ACROSS;
        let cell = (row * ACROSS + column) * 3;
        let (mut water, mut nearest) = (0, f64::INFINITY);
        for dy in -3i32..=3 {
            for dx in -3i32..=3 {
                let y = row as i32 + dy;
                let x = (column as i32 + dx).rem_euclid(ACROSS as i32) as usize;
                let itself = dx == 0 && dy == 0;
                if !itself && (0..DOWN as i32).contains(&y) && self.land(y as usize, x) == 0 {
                    water += 1;
                    nearest = f64::min(nearest, f64::from(dx).hypot(f64::from(dy)));
                }
            }
        }
        Ground {
            land: LANDS[self.land(row, column)],
            high: f64::from(self.0[cell + 1] << 3 | self.0[cell + 1] >> 2) / 255.0,
            river: u32::from(self.0[cell] >> 4),
            sea_near: (water > 0).then(|| (nearest / 3.0).min(1.0)),
            sea_around: f64::from(water) / 48.0,
            people_k: 0,
            seed: 0,
        }
    }
}

/// All towns of the map that nobody has written about, and how each of them lies.
fn towns(config: &Registry) -> BTreeMap<String, TownSetting> {
    let globe = Globe::read();
    let cities = config.cities().cities.iter();
    let cities = cities.filter(|city| city.icon.is_none());
    let written = config.written_places().places.iter();
    let written = written.filter(|place| place.kind == PlaceKind::Village);
    let chance = config.chance_places().places.iter();
    let chance = chance.filter(|place| place.icon.is_none());
    cities
        .map(|city| (&city.id, (city.lat, city.lon), Some(city.land)))
        .chain(written.map(|place| (&place.id, (place.lat, place.lon), None)))
        .chain(chance.map(|place| (&place.id, (place.lat, place.lon), Some(place.land))))
        .filter(|(id, _, _)| config.dossier_for_place(id).is_none())
        .map(|(id, at, land)| {
            let seed = crate::world::overland::place_seed(id);
            let mut ground = globe.ground(at);
            if ground.land == "sea" {
                ground.land = land.map_or("temperate", land_name);
            }
            ground.people_k = people_k(config, id).unwrap_or(0);
            ground.seed = seed;
            (id.clone(), setting(&ground))
        })
        .collect()
}

#[test]
fn towns_all_over_the_world_lie_in_eight_ways_and_none_is_everywhere() {
    let config = Registry::bundled().unwrap();
    let towns = towns(&config);
    let mut shares: BTreeMap<String, usize> = BTreeMap::new();
    for setting in towns.values() {
        *shares.entry(format!("{setting:?}")).or_default() += 1;
    }
    println!("{} towns: {shares:?}", towns.len());
    assert_eq!(shares.len(), 8);
    for (setting, count) in &shares {
        assert!(
            count * 3 < towns.len(),
            "{setting} is {count} of {}",
            towns.len()
        );
        assert!(
            count * 100 > towns.len(),
            "{setting} is {count} of {}",
            towns.len()
        );
    }
    // As it really is there, whatever the seed says.
    for (place, lies) in [
        ("city-male", TownSetting::IslandFerry),
        ("city-valletta", TownSetting::IslandFerry),
        ("city-mumbai", TownSetting::Harbor),
        ("city-budapest", TownSetting::RiverCrossing),
        ("city-caracas", TownSetting::MountainPass),
        ("city-laayoune", TownSetting::DesertOasis),
        ("city-yangon", TownSetting::PlazaCathedral),
    ] {
        assert_eq!(towns.get(place), Some(&lies), "{place}");
    }
    let mut variants = [0; 8];
    for place in towns.keys() {
        variants[variant(crate::world::overland::place_seed(place)) as usize] += 1;
    }
    println!("variants {variants:?}");
    assert!(variants.iter().all(|count| count * 10 > towns.len()));
}

#[test]
fn a_town_never_lies_as_its_land_does_not() {
    let plain = Ground {
        land: "steppe",
        high: 0.1,
        river: 0,
        sea_near: None,
        sea_around: 0.0,
        people_k: 3,
        seed: 0,
    };
    for seed in 0..200 {
        let lies = |ground: Ground<'_>| setting(&Ground { seed, ..ground });
        assert_eq!(lies(plain), TownSetting::Crossroads);
        let desert = Ground {
            land: "desert",
            ..plain
        };
        assert_eq!(lies(desert), TownSetting::DesertOasis);
        let large = Ground {
            people_k: 900,
            ..plain
        };
        assert_eq!(lies(large), TownSetting::PlazaCathedral);
        let river = Ground { river: 2, ..plain };
        assert_eq!(lies(river), TownSetting::RiverCrossing);
        let mountains = Ground { high: 0.7, ..plain };
        assert_eq!(lies(mountains), TownSetting::MountainPass);
        let coast = Ground {
            sea_near: Some(0.33),
            sea_around: 0.4,
            ..plain
        };
        assert_eq!(lies(coast), TownSetting::Harbor);
        assert_eq!(lies(Ground { high: 0.6, ..coast }), TownSetting::Hillside);
        assert_eq!(
            lies(Ground {
                sea_around: 0.9,
                ..coast
            }),
            TownSetting::IslandFerry
        );
        // A lake two hours away is no harbor.
        assert_ne!(
            lies(Ground {
                sea_near: Some(0.9),
                ..plain
            }),
            TownSetting::Harbor
        );
        // In between it is one of two.
        let hills = lies(Ground {
            high: 0.45,
            ..plain
        });
        assert!(matches!(
            hills,
            TownSetting::MountainPass | TownSetting::Hillside
        ));
    }
}

#[test]
fn a_village_lies_as_it_was_decided_and_one_from_before_as_its_layout_says() {
    let saved = |json: serde_json::Value| of_village(None, "cozy-crossroads", &json);
    assert_eq!(saved(serde_json::json!({"land": "desert"})), None);
    assert_eq!(saved(serde_json::json!({"setting": "on-the-moon"})), None);
    let decided = saved(serde_json::json!({"setting": "river-crossing", "variant": 3}));
    assert_eq!(decided, Some(TownSetting::RiverCrossing));
    // What is written about a place comes first, as long as its houses can stand there.
    let slope = Some(TownSetting::Hillside);
    let saved = serde_json::json!({"setting": "harbor"});
    assert_eq!(of_village(slope, "hillside-hamlet", &saved), slope);
    let pass = Some(TownSetting::MountainPass);
    assert_eq!(of_village(slope, "cozy-crossroads", &saved), pass);
}
