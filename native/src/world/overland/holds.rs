//! What holds the brambles back: the places and camps where somebody has been understood, and how far around each of them
//! the land is free. It follows from what is marked on the map, from the rank a town has on SkellyNet, and from what is
//! cleared and built in it. How far a place holds never depends on another one, so nothing that is freed can take land away
//! again.
use super::{ResolvedPlace, resolve_place};
use crate::configuration::Registry;
use crate::model::Result;
use crate::world::{
    board::network,
    range::{self, TownRange},
    ring,
};
use rusqlite::Connection;
use std::collections::{BTreeMap, HashMap};

/// One line of what the learner has marked on the map, in the order it came about.
#[derive(Debug, Clone)]
pub(in crate::world) struct MarkRow {
    pub place_id: String,
    pub kind: String,
    pub heart: bool,
    pub told_by: String,
    pub told_where: String,
    pub told_turn_id: Option<String>,
    pub told_text: String,
    pub created_at: String,
}

pub(super) fn read_marks(db: &Connection, learner: &str) -> Result<Vec<MarkRow>> {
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

#[derive(Debug, Clone, Default)]
pub(in crate::world) struct PlaceRecord {
    pub seen: bool,
    pub freed: bool,
    pub planted: bool,
    pub heart: bool,
    pub order: u32,
    pub lost_at: Option<String>,
    pub told: Option<(String, String, Option<String>, String, String)>,
}

impl PlaceRecord {
    /// What becomes of a place with one more mark on it.
    pub fn mark(&mut self, mark: &MarkRow) {
        if mark.heart {
            self.heart = true;
        }
        match mark.kind.as_str() {
            "seen" => {
                self.seen = true;
            }
            "planted" => {
                self.seen = true;
                self.planted = true;
            }
            "freed" => {
                self.seen = true;
                self.freed = true;
                self.lost_at = None;
            }
            "lost" => {
                self.freed = false;
                self.lost_at = Some(mark.created_at.clone());
            }
            "told" => {
                self.told = Some((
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

    /// How far around a place with these marks the brambles are held back, in kilometers. `cleared` is how many people of a
    /// camp have been got out, and how many patches are cleared there, and `rank` is the one of a town on SkellyNet, which
    /// reaches so many `times` farther by what is in it. A town that the brambles have taken back holds nothing, whatever it
    /// has, and all of it again once somebody there has been understood anew.
    pub fn reach(&self, place: &ResolvedPlace, cleared: (u32, u32), rank: u32, times: f64) -> f64 {
        let landed = if self.heart {
            ring::REACH_LANDING_KM
        } else {
            0.0
        };
        if place.kind == "flag" {
            if self.lost_at.is_some() && !self.freed {
                return landed;
            }
            return ring::Hold::flag_reach(cleared.0)
                .max(ring::Hold::flag_reach_for_patches(cleared.1))
                .max(landed);
        }
        if !self.freed {
            landed
        } else if place.kind == "village" {
            ring::REACH_VILLAGE_KM * network::rank_radius_mult(rank) * times
        } else {
            ring::REACH_SIGHT_KM
        }
    }
}

pub(super) fn replay_marks(marks: &[MarkRow]) -> BTreeMap<String, PlaceRecord> {
    let mut map: BTreeMap<String, PlaceRecord> = BTreeMap::new();
    let mut next_order = 0u32;
    for mark in marks {
        let rec = map.entry(mark.place_id.clone()).or_insert_with(|| {
            next_order += 1;
            PlaceRecord {
                order: next_order,
                ..PlaceRecord::default()
            }
        });
        rec.mark(mark);
    }
    map
}

#[derive(Debug, Clone, Default)]
pub(in crate::world) struct FlagInfo {
    pub name: String,
    pub lat: f64,
    pub lon: f64,
    pub known_for: String,
    pub done: u32,
    pub cast_total: u32,
    pub cleared_patches: u32,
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

/// The rank of every town that has been raised above the first one, by its place on the map. Only a town whose square is
/// cleared is on SkellyNet.
fn read_ranks(db: &Connection, learner: &str) -> Result<HashMap<String, u32>> {
    Ok(db
        .prepare(
            "SELECT v.region_id, MAX(n.rank)
             FROM skellynet_nodes n JOIN villages v ON v.id=n.village_id
             WHERE n.learner_id=?1 AND v.learner_id=?1 AND v.archived=0
               AND EXISTS(SELECT 1 FROM village_buildings b
                          WHERE b.village_id=v.id AND b.archetype_id='plaza' AND b.tier>=1)
             GROUP BY v.region_id",
        )?
        .query_map([learner], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<_>>()?)
}

/// Everything that decides where the land is free.
pub(in crate::world) struct Land {
    pub marks: Vec<MarkRow>,
    pub records: BTreeMap<String, PlaceRecord>,
    pub flags: HashMap<String, FlagInfo>,
    ranks: HashMap<String, u32>,
    /// What each town reaches farther by, by its place on the map.
    ranges: HashMap<String, TownRange>,
}

impl Land {
    pub fn read(db: &Connection, learner: &str, config: &Registry) -> Result<Self> {
        let marks = read_marks(db, learner)?;
        let mut ranges: HashMap<String, TownRange> = HashMap::new();
        for town in range::towns(db, learner, config)? {
            let range = town.standing.range(config);
            let known = ranges.get(&town.place);
            if known.is_none_or(|known| known.percent < range.percent) {
                ranges.insert(town.place, range);
            }
        }
        Ok(Self {
            records: replay_marks(&marks),
            marks,
            flags: read_flag_info(db, learner, config)?,
            ranks: read_ranks(db, learner)?,
            ranges,
        })
    }

    /// What the range of a town is made of, once the learner has been there.
    pub fn range(&self, id: &str) -> Option<&TownRange> {
        self.ranges.get(id)
    }

    /// How many times farther a town reaches by what is in it.
    pub fn times(&self, id: &str) -> f64 {
        self.range(id).map_or(1.0, TownRange::times)
    }

    /// A place of the map, or a camp of the learner's.
    pub fn place(&self, config: &Registry, id: &str) -> Option<ResolvedPlace> {
        if let Some(place) = resolve_place(config, id) {
            return Some(place);
        }
        self.flags.get(id).map(|flag| ResolvedPlace {
            id: id.to_owned(),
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

    /// How far around a place the brambles are held back, in kilometers.
    pub fn reach(&self, place: &ResolvedPlace) -> f64 {
        self.reach_with(place, self.ranks.get(&place.id).copied().unwrap_or(1))
    }

    /// The same if its town had this rank on SkellyNet.
    pub fn reach_with(&self, place: &ResolvedPlace, rank: u32) -> f64 {
        let Some(rec) = self.records.get(&place.id) else {
            return 0.0;
        };
        let flag = self.flags.get(&place.id);
        let cleared = flag.map_or((0, 0), |flag| (flag.done, flag.cleared_patches));
        rec.reach(place, cleared, rank, self.times(&place.id))
    }

    /// Whatever holds the brambles back anywhere.
    pub fn holds(&self, config: &Registry) -> Vec<(String, ResolvedPlace, ring::Hold)> {
        let mut holds = Vec::new();
        for (id, rec) in &self.records {
            // Most of them have only been seen, and there are thousands of places to look through for each.
            if !rec.freed && !rec.heart && !self.flags.contains_key(id) {
                continue;
            }
            let Some(place) = self.place(config, id) else {
                continue;
            };
            let reach_km = self.reach(&place);
            if reach_km > 0.0 {
                let hold = ring::Hold {
                    lat: place.lat,
                    lon: place.lon,
                    reach_km,
                    order: rec.order,
                    heart: rec.heart,
                };
                holds.push((id.clone(), place, hold));
            }
        }
        holds
    }

    /// The places of the map that lie in this land and that nobody has brought into sight before.
    pub fn uncovered<'a>(&self, config: &'a Registry, holds: &[ring::Hold]) -> Vec<&'a str> {
        let written = config.written_places().places.iter();
        let cities = config.cities().cities.iter();
        let chance = config.chance_places().places.iter();
        written
            .map(|p| (&p.id, p.lat, p.lon))
            .chain(cities.map(|c| (&c.id, c.lat, c.lon)))
            .chain(chance.map(|p| (&p.id, p.lat, p.lon)))
            .filter(|(id, lat, lon)| ring::sees(holds, (*lat, *lon)) && !self.seen(id))
            .map(|(id, _, _)| id.as_str())
            .collect()
    }

    /// Whether a place has come into sight at any time.
    pub fn seen(&self, id: &str) -> bool {
        self.records.get(id).is_some_and(|rec| rec.seen)
    }
}
