//! The towns on SkellyNet: how large each is with its people, its rank and what is in it, how far it is from one to the other,
//! and who feeds whom. The network and what a next rank would bring are both worked out from this.
use super::network::{
    MOST_LINK_KM, MOST_RADIUS_KM, base_link_km, base_radius_km, haversine_km, match_city_people_k,
    rank_link_mult, rank_radius_mult,
};
use crate::configuration::Registry;
use crate::model::Result;
use crate::world::range;
use rusqlite::Connection;
use std::collections::BTreeMap;

/// A town whose square is cleared, before anything is known about its neighbors.
#[derive(Clone)]
pub(super) struct Town {
    pub village_id: String,
    pub place_id: String,
    pub name: String,
    pub lat: f64,
    pub lon: f64,
    pub language_id: String,
    pub variety_id: String,
    /// How many thousand people live there, as far as anybody has counted them.
    pub people_k: Option<u32>,
    pub rank: u32,
    /// How many times farther it reaches by what is cleared and built in it.
    pub times: f64,
}

/// What a town has with nobody who feeds it.
#[derive(Clone, Copy)]
pub(super) struct Size {
    /// How large it is by its people and its rank alone. Who feeds whom goes by that: whatever is built in a small town makes
    /// it reach farther, and takes nothing from the large one beside it.
    pub weight: f64,
    pub radius: f64,
    pub link: f64,
}

impl Size {
    pub fn of(people_k: Option<u32>, rank: u32, times: f64) -> Self {
        let weight = base_radius_km(people_k) * rank_radius_mult(rank);
        Self {
            weight,
            radius: weight * times,
            link: base_link_km(people_k) * rank_link_mult(rank) * times,
        }
    }

    /// How far it reaches with so many smaller towns that feed it.
    pub fn radius_with(self, feeders: u32) -> f64 {
        (self.radius * (1.0 + (f64::from(feeders) * 0.08).min(0.50))).min(MOST_RADIUS_KM)
    }

    /// The longest link it has with so many of them.
    pub fn link_with(self, feeders: u32) -> f64 {
        (self.link * (1.0 + (f64::from(feeders) * 0.10).min(0.50))).min(MOST_LINK_KM)
    }
}

/// The towns online, how far it is from each to each other, and what follows from both.
#[derive(Clone)]
pub(super) struct Towns {
    pub list: Vec<Town>,
    pub dist: Vec<Vec<f64>>,
}

impl Towns {
    pub fn read(db: &Connection, learner: &str, config: &Registry) -> Result<Self> {
        let ranks: BTreeMap<String, u32> = db
            .prepare("SELECT village_id, rank FROM skellynet_nodes WHERE learner_id=?1")?
            .query_map([learner], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?;
        let times: BTreeMap<String, f64> = range::towns(db, learner, config)?
            .into_iter()
            .map(|town| (town.village, town.standing.range(config).times()))
            .collect();
        let rows = db
            .prepare(
                "SELECT v.id, v.region_id, v.name, v.globe_lat, v.globe_lon, v.language_id, v.variety_id
                 FROM villages v
                 WHERE v.learner_id=?1 AND v.archived=0
                   AND EXISTS(
                       SELECT 1 FROM village_buildings b
                       WHERE b.village_id=v.id AND b.archetype_id='plaza' AND b.tier>=1
                   )
                 ORDER BY v.created_at ASC, v.rowid ASC",
            )?
            .query_map([learner], |r| {
                Ok(Town {
                    village_id: r.get(0)?,
                    place_id: r.get(1)?,
                    name: r.get(2)?,
                    lat: r.get(3)?,
                    lon: r.get(4)?,
                    language_id: r.get(5)?,
                    variety_id: r.get(6)?,
                    people_k: None,
                    rank: 1,
                    times: 1.0,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let mut towns = Self {
            list: Vec::with_capacity(rows.len()),
            dist: Vec::with_capacity(rows.len()),
        };
        for mut town in rows {
            town.people_k =
                match_city_people_k(config, &town.place_id, &town.name, town.lat, town.lon);
            town.rank = ranks
                .get(&town.village_id)
                .map_or(1, |rank| *rank)
                .clamp(1, 4);
            town.times = times.get(&town.village_id).copied().unwrap_or(1.0);
            towns.add(town);
        }
        Ok(towns)
    }

    /// One more town, as if its square had just been cleared.
    pub fn add(&mut self, town: Town) {
        let mut away: Vec<f64> = self
            .list
            .iter()
            .map(|other| haversine_km(other.lat, other.lon, town.lat, town.lon))
            .collect();
        for (row, far) in self.dist.iter_mut().zip(&away) {
            row.push(*far);
        }
        away.push(0.0);
        self.dist.push(away);
        self.list.push(town);
    }

    /// What a town has at the rank it has now.
    pub fn size(&self, i: usize) -> Size {
        self.at_rank(i, self.list[i].rank)
    }

    pub fn at_rank(&self, i: usize, rank: u32) -> Size {
        let town = &self.list[i];
        Size::of(town.people_k, rank, town.times)
    }

    /// Whether two towns are neighbors: no other one stands between them (Gabriel graph).
    pub fn neighbors(&self, i: usize, j: usize) -> bool {
        let apart = self.dist[i][j] * self.dist[i][j] * 0.96;
        (0..self.list.len()).all(|k| {
            let (a, b) = (self.dist[i][k], self.dist[j][k]);
            k == i || k == j || a * a + b * b >= apart
        })
    }

    /// The same for a place that is not online, so many kilometers from a town.
    pub fn nobody_between(&self, i: usize, at: (f64, f64), far: f64) -> bool {
        let apart = far * far * 0.96;
        self.list.iter().enumerate().all(|(k, town)| {
            let a = self.dist[i][k];
            k == i || a * a >= apart || {
                let b = haversine_km(town.lat, town.lon, at.0, at.1);
                a * a + b * b >= apart
            }
        })
    }

    /// The larger one of two towns that are close enough for the other to feed it.
    fn fed(&self, (i, a): (usize, Size), (j, b): (usize, Size)) -> Option<usize> {
        if self.list[i].language_id != self.list[j].language_id
            || self.dist[i][j] > a.link.max(b.link)
            || !self.neighbors(i, j)
        {
            None
        } else if a.weight > b.weight * 1.05 {
            Some(i)
        } else if b.weight > a.weight * 1.05 {
            Some(j)
        } else {
            None
        }
    }

    /// How many smaller towns feed each of them.
    pub fn feeders(&self) -> Vec<u32> {
        let mut feeders = vec![0_u32; self.list.len()];
        for i in 0..self.list.len() {
            for j in (i + 1)..self.list.len() {
                if let Some(larger) = self.fed((i, self.size(i)), (j, self.size(j))) {
                    feeders[larger] += 1;
                }
            }
        }
        feeders
    }

    /// The longest link of every town if this one had another rank. That changes who feeds whom around it as well.
    pub fn links_with(&self, feeders: &[u32], i: usize, rank: u32) -> Vec<f64> {
        let (now, raised) = (self.size(i), self.at_rank(i, rank));
        let mut feeders = feeders.to_vec();
        feeders[i] = 0;
        for j in (0..self.list.len()).filter(|j| *j != i) {
            let other = (j, self.size(j));
            if self.fed((i, now), other) == Some(j) {
                feeders[j] -= 1;
            }
            if let Some(larger) = self.fed((i, raised), other) {
                feeders[larger] += 1;
            }
        }
        (0..self.list.len())
            .map(|j| if j == i { raised } else { self.size(j) }.link_with(feeders[j]))
            .collect()
    }
}
