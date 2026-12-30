//! How much farther a town reaches than its people and its rank alone would have it, on the map and on SkellyNet: by how much
//! of it is cleared, by the places in it that not every town has, and by whatever was improved. All of it follows from what
//! stands in the town. Each part only ever adds, and none looks at another town, so nobody loses land by it. The numbers are
//! in `behavioral-shaping.yaml`.
use super::economy;
use crate::configuration::Registry;
use crate::configuration::world::LocationRole;
use crate::model::Result;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};
use ts_rs::TS;

/// Whether one can go into a place that adds to the range of a town.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum RangePlaceState {
    Open,
    /// Brambles still have it.
    Stuck,
    /// It is not there, and there is an empty lot for it.
    Lot,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct RangePlace {
    pub role: LocationRole,
    pub state: RangePlaceState,
    /// What it adds, or would.
    pub percent: u32,
    /// What it costs on an empty lot.
    pub price: Option<u32>,
}

/// Something of which a town can have a part.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct RangePart {
    pub done: u32,
    pub all: u32,
    /// What that adds, and what all of it would.
    pub percent: u32,
    pub most: u32,
}

/// What the range of a town is made of.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct TownRange {
    /// So much farther it reaches, all in all.
    pub percent: u32,
    /// Patches of brambles that are gone, besides those on the square.
    pub cleared: RangePart,
    /// Only those that stand there or could.
    pub places: Vec<RangePlace>,
    pub improvements: RangePart,
}

impl TownRange {
    pub fn times(&self) -> f64 {
        1.0 + f64::from(self.percent) / 100.0
    }
}

/// One plot of a town, as far as its range goes by it.
#[derive(Debug, Clone)]
struct Plot {
    role: LocationRole,
    tier: u32,
    /// How often it can be improved.
    steps: u32,
    /// Patches of brambles that are gone, and how many there were.
    gone: u32,
    patches: u32,
}

impl Plot {
    fn of(config: &Registry, archetype: &str, tier: u32, gone: u32) -> Option<Self> {
        let archetype = config.village_templates().archetype(archetype)?;
        let highest = archetype.tiers.iter().map(|one| one.tier).max();
        Some(Self {
            role: archetype.role,
            tier,
            steps: highest.unwrap_or(1).saturating_sub(1),
            gone,
            patches: archetype.thorns,
        })
    }

    fn is_open(&self) -> bool {
        self.tier > 0
    }

    fn cleared(&self) -> u32 {
        if self.is_open() {
            self.patches
        } else {
            self.gone.min(self.patches)
        }
    }
}

/// Something that has made a town reach farther.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Change {
    /// One more patch of brambles is gone there.
    Cleared(String),
    /// Something stands on what was an empty lot.
    Built {
        slot: String,
        archetype: String,
    },
    Improved {
        slot: String,
        tier: u32,
    },
    /// One more thing hangs in the gym.
    Added,
}

/// What stands in a town.
#[derive(Debug, Clone, Default)]
pub(super) struct Standing {
    plots: BTreeMap<String, Plot>,
    /// What was put into its gym besides the bar.
    added: u32,
}

/// So many things can be put into a gym besides the bar.
const FOR_THE_GYM: u32 = 2;

impl Standing {
    pub fn range(&self, config: &Registry) -> TownRange {
        let policy = &config.behavioral_shaping().town_range;
        let templates = config.village_templates();
        let covered = self.plots.values().filter(|plot| {
            // The square is what brings a town online, and that is its first step.
            plot.role != LocationRole::Plaza
        });
        let (mut done, mut all) = (0, 0);
        for plot in covered {
            done += plot.cleared();
            all += plot.patches;
        }
        // Where nothing ever was in the way there is nothing left to clear.
        let share = (policy.cleared * done).checked_div(all);
        let cleared = RangePart {
            done,
            all,
            percent: share.unwrap_or(policy.cleared),
            most: policy.cleared,
        };

        let has = |role: LocationRole| self.plots.values().filter(move |plot| plot.role == role);
        let lot = has(LocationRole::Lot).next().is_some();
        let places: Vec<RangePlace> = policy
            .places
            .iter()
            .filter_map(|place| {
                let archetypes = templates.location_archetypes.iter();
                let mut archetypes = archetypes.filter(|archetype| archetype.role == place.role);
                let (state, price) = if has(place.role).any(Plot::is_open) {
                    (RangePlaceState::Open, None)
                } else if has(place.role).next().is_some() {
                    (RangePlaceState::Stuck, None)
                } else {
                    let price = archetypes.find_map(|one| economy::lot_build_cost(config, &one.id));
                    (RangePlaceState::Lot, Some(price.filter(|_| lot)?))
                };
                Some(RangePlace {
                    role: place.role,
                    state,
                    percent: place.percent,
                    price,
                })
            })
            .collect();
        let open: u32 = places
            .iter()
            .filter(|place| place.state == RangePlaceState::Open)
            .map(|place| place.percent)
            .sum();

        let gym = has(LocationRole::Gym).next().is_some();
        let steps: u32 = self.plots.values().map(|plot| plot.steps).sum();
        let improved: u32 = self
            .plots
            .values()
            .map(|plot| plot.tier.saturating_sub(1).min(plot.steps))
            .sum();
        let done = improved + self.added;
        let all = steps + if gym { FOR_THE_GYM } else { 0 };
        let improvements = RangePart {
            done,
            all: all.max(done),
            percent: policy.improvement * done,
            most: policy.improvement * all.max(done),
        };
        TownRange {
            percent: cleared.percent + open + improvements.percent,
            cleared,
            places,
            improvements,
        }
    }

    /// What stood there before any of these things had happened.
    pub fn before(&self, changes: &[&Change]) -> Self {
        let mut before = self.clone();
        before.added = 0;
        for (slot, plot) in &mut before.plots {
            let built =
                |change: &&&Change| matches!(change, Change::Built { slot: at, .. } if at == slot);
            let gone = |change: &&&Change| matches!(change, Change::Cleared(at) if at == slot);
            let cleared = changes.iter().filter(gone).count();
            if changes.iter().any(|change| built(&change)) {
                plot.role = LocationRole::Lot;
                (plot.tier, plot.steps, plot.gone, plot.patches) = (1, 0, 0, 0);
            } else {
                plot.gone = 0;
                // Whatever is open without having been cleared has always been.
                let always = plot.is_open() && u32::try_from(cleared).unwrap_or(0) < plot.patches;
                plot.tier = u32::from(always || (plot.is_open() && plot.patches == 0));
            }
        }
        before
    }

    pub fn change(&mut self, config: &Registry, change: &Change) {
        match change {
            Change::Cleared(slot) => {
                if let Some(plot) = self.plots.get_mut(slot) {
                    plot.gone += 1;
                    if plot.gone >= plot.patches {
                        plot.tier = plot.tier.max(1);
                    }
                }
            }
            Change::Built { slot, archetype } => {
                if let Some(plot) = Plot::of(config, archetype, 1, 0) {
                    self.plots.insert(slot.clone(), plot);
                }
            }
            Change::Improved { slot, tier } => {
                if let Some(plot) = self.plots.get_mut(slot) {
                    plot.tier = plot.tier.max(*tier);
                }
            }
            Change::Added => self.added += 1,
        }
    }
}

/// A town of the learner's, and where it is on the map.
pub(super) struct Town {
    pub village: String,
    pub place: String,
    pub standing: Standing,
}

/// Every town of a learner with what stands in it, the oldest first. A camp, and something to see, is none.
pub(super) fn towns(db: &Connection, learner: &str, config: &Registry) -> Result<Vec<Town>> {
    let added: HashMap<String, u32> = db
        .prepare("SELECT village_id,COUNT(*) FROM gym_equipment GROUP BY village_id")?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<_>>()?;
    let mut towns: Vec<Town> = Vec::new();
    let mut plots = db.prepare(
        "SELECT v.id,v.region_id,b.slot_id,b.archetype_id,b.tier,
                (SELECT COUNT(*) FROM village_dewdrops d WHERE d.village_id=b.village_id AND d.slot_id=b.slot_id)
         FROM villages v JOIN village_buildings b ON b.village_id=v.id
         WHERE v.learner_id=?1 AND v.archived=0 AND v.kind='village'
         ORDER BY v.created_at,v.rowid,b.slot_id",
    )?;
    let mut rows = plots.query([learner])?;
    while let Some(row) = rows.next()? {
        let village: String = row.get(0)?;
        if towns.last().is_none_or(|town| town.village != village) {
            towns.push(Town {
                standing: Standing {
                    plots: BTreeMap::new(),
                    added: added.get(&village).copied().unwrap_or(0),
                },
                place: row.get(1)?,
                village,
            });
        }
        let archetype: String = row.get(3)?;
        if let Some(plot) = Plot::of(config, &archetype, row.get(4)?, row.get(5)?)
            && let Some(town) = towns.last_mut()
        {
            town.standing.plots.insert(row.get(2)?, plot);
        }
    }
    Ok(towns)
}
