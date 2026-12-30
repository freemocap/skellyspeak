//! Which land the brambles have let go of, from when to when: what the map shows now, what it showed
//! before, and what is left of it if nobody is talked with from today on.
use super::{
    overland::{
        self, ResolvedPlace,
        holds::{Land, MarkRow, PlaceRecord},
    },
    range::{self, Change, Standing},
    ring, store,
};
use crate::{configuration::Registry, model::Result};
use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};
use ts_rs::TS;

/// One circle of cleared land, for as long as it was that large.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct HeldLand {
    pub place_id: String,
    pub lat: f64,
    pub lon: f64,
    pub reach_km: f64,
    pub from: String,
    /// When the brambles took it back or it grew, or when they will take it back if nobody is talked with
    /// until then. Null where they never do.
    pub until: Option<String>,
}

/// What makes the land around a place larger without a mark: a higher rank of its town on SkellyNet, or something that was
/// cleared or built there. In a camp it is the patches at each of its tents that count.
enum Grew {
    Rank(u32),
    Changed(Change),
}

/// The place that it happened at, when that was, and what it was.
type Growth = (String, String, Grew);

fn read_grown(db: &Connection, learner: &str) -> Result<Vec<Growth>> {
    let rows: Vec<(String, Option<String>, Option<String>, String)> = db
        .prepare(
            "SELECT v.region_id,d.slot_id,NULL,d.created_at AS at,d.sequence FROM village_dewdrops d
             JOIN villages v ON v.id=d.village_id
             WHERE v.learner_id=?1 AND v.archived=0 AND v.kind<>'sight' AND d.slot_id IS NOT NULL
             UNION ALL
             SELECT v.region_id,NULL,l.metadata_json,l.created_at,l.sequence FROM currency_ledger l
             JOIN villages v ON v.id=l.village_id
             WHERE l.learner_id=?1 AND v.archived=0 AND (l.reason='building_upgrade'
               OR (l.source_kind='transaction' AND json_extract(l.metadata_json,'$.kind')='skellynet_node'))
             ORDER BY at,5",
        )?
        .query_map([learner], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
        })?
        .collect::<rusqlite::Result<_>>()?;
    let mut grown = Vec::with_capacity(rows.len());
    for (place, slot, paid, at) in rows {
        let grew = match (slot, paid) {
            (Some(slot), _) => Some(Grew::Changed(Change::Cleared(slot))),
            (None, paid) => {
                let paid: serde_json::Value = serde_json::from_str(&paid.unwrap_or_default())?;
                paid_for(&paid)
            }
        };
        grown.extend(grew.map(|grew| (place, at, grew)));
    }
    Ok(grown)
}

/// What was bought for a town, by its line in the ledger.
fn paid_for(paid: &serde_json::Value) -> Option<Grew> {
    let text = |key: &str| paid[key].as_str().map(str::to_owned);
    let number = |key: &str| u32::try_from(paid[key].as_u64()?).ok();
    match paid["kind"].as_str() {
        Some("skellynet_node") => Some(Grew::Rank(number("rank")?)),
        Some("gymEquipment") => Some(Grew::Changed(Change::Added)),
        Some(_) => None,
        None if paid["fromArchetype"].is_string() => Some(Grew::Changed(Change::Built {
            slot: text("slotId")?,
            archetype: text("archetypeId")?,
        })),
        None => Some(Grew::Changed(Change::Improved {
            slot: text("slotId")?,
            tier: number("toTier")?,
        })),
    }
}

/// What is known about one place up to a moment.
#[derive(Default)]
struct Until<'a> {
    record: PlaceRecord,
    /// How many patches are cleared at each tent of a camp.
    cleared: BTreeMap<&'a str, u32>,
    rank: u32,
    /// What stands in it, if it is a town.
    standing: Option<Standing>,
}

impl Until<'_> {
    fn reach(&self, config: &Registry, place: &ResolvedPlace) -> f64 {
        let patches = self.cleared.values().map(|&count| count.min(3)).sum();
        let standing = self.standing.as_ref();
        let times = standing.map_or(1.0, |standing| standing.range(config).times());
        self.record
            .reach(place, (patches / 3, patches), self.rank, times)
    }
}

/// Every circle there has been since the beginning, oldest first. Marks, dewdrops and what was paid are never changed, so
/// that nothing of it has to be written down.
pub(super) fn held_land(db: &Connection, config: &Registry) -> Result<Vec<HeldLand>> {
    let learner = store::learner_id(db)?;
    let land = Land::read(db, &learner, config)?;
    let grown = read_grown(db, &learner)?;

    let mut held = Vec::new();
    let mut open: BTreeMap<String, HeldLand> = BTreeMap::new();
    let towns = range::towns(db, &learner, config)?;
    // Every town as it was before anybody had cleared or built anything in it.
    let mut known: HashMap<&str, Until<'_>> = towns
        .iter()
        .map(|town| {
            let changes: Vec<&Change> = grown
                .iter()
                .filter(|(place, ..)| *place == town.place)
                .filter_map(|(_, _, grew)| match grew {
                    Grew::Changed(change) => Some(change),
                    Grew::Rank(_) => None,
                })
                .collect();
            let until = Until {
                standing: Some(town.standing.before(&changes)),
                ..Until::default()
            };
            (town.place.as_str(), until)
        })
        .collect();
    let mut step = |id: &str, at: &str, now: &Until<'_>| {
        let Some(place) = land.place(config, id) else {
            return;
        };
        let reach_km = now.reach(config, &place);
        if open.get(id).map_or(0.0, |before| before.reach_km) == reach_km {
            return;
        }
        if let Some(before) = open.remove(id) {
            held.push(HeldLand {
                until: Some(at.to_owned()),
                ..before
            });
        }
        if reach_km > 0.0 {
            let circle = HeldLand {
                place_id: id.to_owned(),
                lat: place.lat,
                lon: place.lon,
                reach_km,
                from: at.to_owned(),
                until: None,
            };
            open.insert(id.to_owned(), circle);
        }
    };
    let mut grown = grown.iter().peekable();
    for mark in land.marks.iter().map(Some).chain([None]) {
        while let Some((place, at, grew)) =
            grown.next_if(|(_, at, _)| mark.is_none_or(|mark| *at < mark.created_at))
        {
            let now = known.entry(place.as_str()).or_default();
            match (grew, &mut now.standing) {
                (Grew::Rank(rank), _) => now.rank = *rank,
                (Grew::Changed(change), Some(standing)) => standing.change(config, change),
                (Grew::Changed(Change::Cleared(slot)), None) => {
                    *now.cleared.entry(slot.as_str()).or_default() += 1;
                }
                (Grew::Changed(_), None) => {}
            }
            step(place, at, now);
        }
        if let Some(mark) = mark {
            let now = known.entry(mark.place_id.as_str()).or_default();
            now.record.mark(mark);
            step(&mark.place_id, &mark.created_at, now);
        }
    }

    // What there is now is what the map shows now.
    let active = land.holds(config);
    let falls = falls(db, &learner, &land.marks, &active)?;
    for (id, _, hold) in &active {
        if let Some(mut now) = open.remove(id) {
            now.reach_km = hold.reach_km;
            now.until = falls.get(id).cloned();
            held.push(now);
        }
    }
    held.sort_by(|a, b| (&a.from, &a.place_id).cmp(&(&b.from, &b.place_id)));
    Ok(held)
}

/// When each place falls if nobody is talked with any more, by the rule of `settle_ring_decay_at`: a day of
/// grace, and then one place of every ring after each so many days.
fn falls(
    db: &Connection,
    learner: &str,
    marks: &[MarkRow],
    active: &[(String, ResolvedPlace, ring::Hold)],
) -> Result<HashMap<String, String>> {
    let pace_days = overland::read_ring_pace(db, learner)?;
    let mut falls = HashMap::new();
    if pace_days == 0 {
        return Ok(falls);
    }
    let last_talks = overland::last_talks(db, learner, marks)?;
    let mut holds: Vec<ring::Hold> = active.iter().map(|(_, _, hold)| *hold).collect();
    for group in ring::rings(&holds) {
        let talks = group
            .iter()
            .filter_map(|&nth| last_talks.get(&active[nth].0));
        let Some(last_talk) = talks.max() else {
            continue;
        };
        let already: u32 = db.query_row(
            "SELECT COUNT(*) FROM place_marks WHERE learner_id=?1 AND kind='lost' AND created_at>?2",
            params![learner, last_talk],
            |r| r.get(0),
        )?;
        for nth in already + 1.. {
            let Some(next) = ring::next_to_fall(&holds, &group) else {
                break;
            };
            let when = db.query_row(
                "SELECT strftime('%Y-%m-%dT%H:%M:%fZ',?1,?2)",
                params![last_talk, format!("+{} days", 1 + nth * pace_days)],
                |r| r.get(0),
            )?;
            falls.insert(active[next].0.clone(), when);
            holds[next].reach_km = 0.0;
        }
    }
    Ok(falls)
}
