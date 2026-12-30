//! What the learner decides by before they pay for a rank: how far a town holds the brambles back now, what its next rank
//! brings, and which town it just does not reach. All of it is worked out with the rules that apply once the rank is paid
//! for, so that what is promised is what happens.
use super::network::{
    SkellyNetNearMissView, SkellyNetRankGain, SkellyNetSnapshot, bridged_pairs, haversine_km,
    match_city_people_k,
};
use super::towns::{Size, Town, Towns};
use super::translators::canonical_pair;
use super::upgrades::MAX_NODE_RANK;
use crate::configuration::{Registry, places::PlaceKind};
use crate::model::Result;
use crate::world::{
    overland::{choose_open_language, holds::Land, in_outskirts, resolve_place},
    ring::{self, Hold},
};
use rusqlite::Connection;
use std::collections::BTreeSet;

fn whole_km(km: f64) -> u32 {
    km.round().max(0.0) as u32
}

/// A town in sight whose square nobody has cleared yet, so that it is not online.
struct Waiting<'a> {
    id: &'a str,
    name: &'a str,
    at: (f64, f64),
}

/// All of them that have a name.
fn waiting<'a>(
    config: &'a Registry,
    land: &Land,
    holds: &[Hold],
    towns: &Towns,
) -> Vec<Waiting<'a>> {
    let online: BTreeSet<&str> = towns
        .list
        .iter()
        .map(|town| town.place_id.as_str())
        .collect();
    let cities = config.cities().cities.iter();
    let cities = cities.filter(|city| city.icon.is_none());
    let written = config.written_places().places.iter();
    let written = written.filter(|place| place.kind == PlaceKind::Village);
    let chance = config.chance_places().places.iter();
    let chance = chance.filter(|place| place.icon.is_none());
    let regions = config.world_regions();
    let villages = regions.regions.iter();
    let villages = villages.filter(|region| regions.open(&region.default_language));
    cities
        .map(|city| (&city.id, Some(&city.name), (city.lat, city.lon)))
        .chain(written.map(|place| (&place.id, Some(&place.name), (place.lat, place.lon))))
        .chain(villages.map(|region| {
            let at = &region.coordinates;
            (&region.id, Some(&region.label), (at.lat, at.lon))
        }))
        .chain(chance.map(|place| {
            let known = config.place_gazetteer().get(&place.id);
            (
                &place.id,
                known.map(|known| &known.name),
                (place.lat, place.lon),
            )
        }))
        .filter(|(id, _, at)| {
            (ring::sees(holds, *at) || land.seen(id)) && !online.contains(id.as_str())
        })
        .filter_map(|(id, name, at)| {
            let name = name.filter(|name| !name.is_empty())?;
            Some(Waiting { id, name, at })
        })
        .collect()
}

/// The closest town in sight that would be too far to link to if its square was cleared, and not further than `most`.
fn missed_in_sight(
    config: &Registry,
    land: &Land,
    towns: &Towns,
    waiting: &[Waiting<'_>],
    i: usize,
    (link, most): (f64, f64),
    understood: &dyn Fn(&str, &str) -> bool,
) -> Option<SkellyNetNearMissView> {
    let hub = &towns.list[i];
    let mut near: Vec<(f64, &Waiting<'_>)> = waiting
        .iter()
        .map(|town| (haversine_km(hub.lat, hub.lon, town.at.0, town.at.1), town))
        .filter(|(far, _)| *far > link && *far < most)
        .collect();
    near.sort_by(|a, b| a.0.total_cmp(&b.0));
    near.into_iter().find_map(|(far, town)| {
        if !towns.nobody_between(i, town.at, far) {
            return None;
        }
        let people_k = match_city_people_k(config, town.id, town.name, town.at.0, town.at.1);
        let times = land.times(town.id);
        if far <= Size::of(people_k, 1, times).link {
            return None;
        }
        let place = resolve_place(config, town.id).filter(|place| !in_outskirts(config, place))?;
        let (language_id, variety_id) = choose_open_language(config, &place, None);
        if !understood(&hub.language_id, &language_id) {
            return None;
        }
        let mut with = towns.clone();
        with.add(Town {
            village_id: String::new(),
            place_id: town.id.to_owned(),
            name: town.name.to_owned(),
            lat: town.at.0,
            lon: town.at.1,
            language_id,
            variety_id,
            people_k,
            rank: 1,
            times,
        });
        let mut miss = missed(&with, &with.feeders(), i, towns.list.len())?;
        town.id.clone_into(&mut miss.other_id);
        Some(miss)
    })
}

/// What keeps two towns from linking, where that is nothing but the way between them.
fn missed(towns: &Towns, feeders: &[u32], i: usize, j: usize) -> Option<SkellyNetNearMissView> {
    let (hub, other, far) = (&towns.list[i], &towns.list[j], towns.dist[i][j]);
    let longest = towns.size(i).link_with(feeders[i]);
    let longest = longest.max(towns.size(j).link_with(feeders[j]));
    if far <= longest || !towns.neighbors(i, j) {
        return None;
    }
    let reaches = |rank: &u32| {
        let links = towns.links_with(feeders, i, *rank);
        far <= links[i].max(links[j])
    };
    Some(SkellyNetNearMissView {
        village_id: hub.village_id.clone(),
        other_id: other.village_id.clone(),
        other_name: other.name.clone(),
        short_km: (far - longest).ceil() as u32,
        rank_that_reaches: (hub.rank + 1..=MAX_NODE_RANK).find(reaches),
    })
}

/// Fills in what only the panel shows.
pub(super) fn look_ahead(
    db: &Connection,
    learner: &str,
    config: &Registry,
    towns: &Towns,
    network: &mut SkellyNetSnapshot,
) -> Result<()> {
    if towns.list.is_empty() {
        return Ok(());
    }
    let land = Land::read(db, learner, config)?;
    let holds: Vec<Hold> = land
        .holds(config)
        .into_iter()
        .map(|(_, _, hold)| hold)
        .collect();
    let feeders = towns.feeders();
    // Between two languages that nobody translates there is a border, however near the towns are, and nothing gets across.
    let bridged = bridged_pairs(db, learner)?;
    let understood = |a: &str, b: &str| a == b || bridged.contains(&canonical_pair(a, b));
    let waiting = waiting(config, &land, &holds, towns);
    // Already in sight, and only not marked yet.
    let in_sight: BTreeSet<&str> = land.uncovered(config, &holds).into_iter().collect();
    let linked: BTreeSet<(&str, &str)> = network
        .edges
        .iter()
        .flat_map(|edge| {
            let (a, b) = (edge.village_a.as_str(), edge.village_b.as_str());
            [(a, b), (b, a)]
        })
        .collect();
    for (i, node) in network.nodes.iter_mut().enumerate() {
        let hub = &towns.list[i];
        let place = land.place(config, &hub.place_id);
        let reach = |rank| {
            place
                .as_ref()
                .map_or(0.0, |place| land.reach_with(place, rank))
        };
        node.reach_km = whole_km(reach(hub.rank));
        node.range = land.range(&hub.place_id).cloned();
        // Everybody it is not linked with and could be, the nearest first.
        let mut others: Vec<usize> = (0..towns.list.len())
            .filter(|j| {
                let other = &towns.list[*j];
                *j != i
                    && !linked.contains(&(hub.village_id.as_str(), other.village_id.as_str()))
                    && understood(&hub.language_id, &other.language_id)
            })
            .collect();
        others.sort_by(|a, b| towns.dist[i][*a].total_cmp(&towns.dist[i][*b]));
        if hub.rank < MAX_NODE_RANK {
            let rank = hub.rank + 1;
            let links = towns.links_with(&feeders, i, rank);
            let grown = Hold {
                lat: hub.lat,
                lon: hub.lon,
                reach_km: reach(rank),
                order: 0,
                heart: false,
            };
            let uncovered = land.uncovered(config, &[grown]);
            node.next = Some(SkellyNetRankGain {
                rank,
                max_link_km: whole_km(links[i]),
                reach_km: whole_km(reach(rank)),
                links: others
                    .iter()
                    .filter(|j| {
                        towns.dist[i][**j] <= links[i].max(links[**j]) && towns.neighbors(i, **j)
                    })
                    .map(|j| towns.list[*j].name.clone())
                    .collect(),
                uncovers: uncovered
                    .iter()
                    .filter(|id| !in_sight.contains(*id))
                    .count() as u32,
            });
        }
        let online = others
            .iter()
            .find_map(|j| Some((*j, missed(towns, &feeders, i, *j)?)));
        let most = online
            .as_ref()
            .map_or(f64::INFINITY, |(j, _)| towns.dist[i][*j]);
        let link = towns.size(i).link_with(feeders[i]);
        network.nearest_miss.extend(
            missed_in_sight(config, &land, towns, &waiting, i, (link, most), &understood)
                .or(online.map(|(_, miss)| miss)),
        );
    }
    Ok(())
}
