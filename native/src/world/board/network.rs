//! Multi-scale SkellyNet topology: population × node-rank × feeder-synergy power,
//! Gabriel/Delaunay golden roads, Babel Borders, permanent undersea cables, connected clusters,
//! BFS hop distances, purchasable cable offers, and `< 1 ms` Board → Live Talk memory lookup.
use super::translators;
use super::upgrades::{self, cable_spec, heartbeat_upgrade_cost, node_upgrade_cost};
use crate::configuration::Registry;
use crate::model::Result;
use rusqlite::{Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet, VecDeque};
use ts_rs::TS;

const RAD: f64 = std::f64::consts::PI / 180.0;
const EARTH_KM: f64 = 6371.0;

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct SkellyNetNodeView {
    pub village_id: String,
    pub place_id: String,
    pub name: String,
    pub lat: f64,
    pub lon: f64,
    pub language_id: String,
    pub variety_id: String,
    /// City population in thousands when grounded to `cities.yaml`.
    pub people_k: Option<u32>,
    pub rank: u32,
    pub upgrade_cost: u32,
    pub feeder_count: u32,
    pub synergy_pct: u32,
    pub radius_km: u32,
    pub max_link_km: u32,
    pub cluster_id: String,
    /// BFS hop distance from the learner's active village (`None` when unlinked / across unbridged border).
    pub hops: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct SkellyNetEdgeView {
    pub id: String,
    pub village_a: String,
    pub village_b: String,
    /// `"road"`, `"border"`, `"bridge"`, or `"cable"`.
    pub kind: String,
    pub distance_km: u32,
    /// True when a smaller village feeds a larger regional hub (rendered as capillary road at close zoom).
    pub feeder: bool,
    pub cable_kind: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct SkellyNetClusterView {
    pub id: String,
    pub label: String,
    pub village_ids: Vec<String>,
    pub languages: Vec<String>,
    pub has_border: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct SkellyNetCableOfferView {
    pub village_a: String,
    pub village_a_name: String,
    pub village_b: String,
    pub village_b_name: String,
    pub cable_kind: String,
    pub distance_km: u32,
    pub cost_coins: u32,
    pub required_rank: u32,
    pub eligible: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct SkellyNetSnapshot {
    pub heartbeat_level: u32,
    pub heartbeat_upgrade_cost: u32,
    pub active_village_id: Option<String>,
    pub component_count: u32,
    pub nodes: Vec<SkellyNetNodeView>,
    pub edges: Vec<SkellyNetEdgeView>,
    pub clusters: Vec<SkellyNetClusterView>,
    pub cable_offers: Vec<SkellyNetCableOfferView>,
}

pub fn haversine_km(lat1: f64, lon1: f64, lat2: f64, lon2: f64) -> f64 {
    let d_lat = (lat2 - lat1) * RAD * 0.5;
    let d_lon = (lon2 - lon1) * RAD * 0.5;
    let a = d_lat.sin().powi(2) + (lat1 * RAD).cos() * (lat2 * RAD).cos() * d_lon.sin().powi(2);
    2.0 * EARTH_KM * a.sqrt().min(1.0).asin()
}

pub fn base_radius_km(people_k: Option<u32>) -> f64 {
    let p = f64::from(people_k.unwrap_or(0));
    (55.0 + 32.0 * (1.0 + p / 20.0).ln()).clamp(55.0, 310.0)
}

pub fn base_link_km(people_k: Option<u32>) -> f64 {
    let p = f64::from(people_k.unwrap_or(0));
    (150.0 + 95.0 * (1.0 + p / 20.0).ln()).clamp(150.0, 720.0)
}

pub fn rank_radius_mult(rank: u32) -> f64 {
    match rank {
        0 | 1 => 1.0,
        2 => 1.35,
        3 => 1.75,
        _ => 2.20,
    }
}

pub fn rank_link_mult(rank: u32) -> f64 {
    match rank {
        0 | 1 => 1.0,
        2 => 1.55,
        3 => 2.20,
        _ => 3.00,
    }
}

pub(crate) fn match_city_people_k(
    config: &Registry,
    place_id: &str,
    name: &str,
    lat: f64,
    lon: f64,
) -> Option<u32> {
    if let Some(city) = config.cities().cities.iter().find(|c| {
        c.id == place_id
            || c.name.eq_ignore_ascii_case(name)
            || (!c.own.is_empty() && c.own.eq_ignore_ascii_case(name))
    }) {
        return (city.people > 0).then_some(city.people);
    }
    if let Some(gaz) = config.place_gazetteer().get(place_id)
        && let Some(people) = gaz.people.filter(|&p| p > 0)
    {
        return Some(people);
    }
    if let Some((_, people)) = config
        .cities()
        .cities
        .iter()
        .filter(|c| c.people > 0)
        .filter_map(|c| {
            let d = haversine_km(lat, lon, c.lat, c.lon);
            (d <= 45.0).then_some((d, c.people))
        })
        .min_by(|a, b| a.0.total_cmp(&b.0))
    {
        return Some(people);
    }
    // Fall back to nearest populated gazetteer town within 25 km (covers world-regions & written places).
    let gazetteer = config.place_gazetteer();
    config
        .chance_places()
        .places
        .iter()
        .filter(|p| (p.lat - lat).abs() <= 0.3 && (p.lon - lon).abs() <= 0.4)
        .filter_map(|p| {
            let people = gazetteer.get(&p.id)?.people.filter(|&n| n > 0)?;
            let d = haversine_km(lat, lon, p.lat, p.lon);
            (d <= 25.0).then_some((d, people))
        })
        .min_by(|a, b| a.0.total_cmp(&b.0))
        .map(|(_, people)| people)
}

struct RawNode {
    village_id: String,
    place_id: String,
    name: String,
    lat: f64,
    lon: f64,
    language_id: String,
    variety_id: String,
    people_k: Option<u32>,
    rank: u32,
    base_rad: f64,
    base_link: f64,
}

/// Deterministic `< 1 ms` computation of the full multi-scale SkellyNet graph.
pub fn compute_network(
    db: &Connection,
    learner: &str,
    config: &Registry,
) -> Result<SkellyNetSnapshot> {
    let heartbeat_level = upgrades::read_heartbeat_level(db, learner)?;
    let active_village_id: Option<String> = db
        .query_row(
            "SELECT active_village_id FROM behavioral_state WHERE learner_id=?1",
            [learner],
            |r| r.get(0),
        )
        .optional()?
        .flatten();

    let node_ranks: BTreeMap<String, u32> = db
        .prepare("SELECT village_id, rank FROM skellynet_nodes WHERE learner_id=?1")?
        .query_map([learner], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, u32>(1)?))
        })?
        .collect::<rusqlite::Result<_>>()?;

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
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, f64>(3)?,
                r.get::<_, f64>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, String>(6)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let raw_nodes: Vec<RawNode> = rows
        .into_iter()
        .map(|(vid, pid, name, lat, lon, lang, var)| {
            let people_k = match_city_people_k(config, &pid, &name, lat, lon);
            let rank = node_ranks.get(&vid).copied().unwrap_or(1).clamp(1, 4);
            RawNode {
                village_id: vid,
                place_id: pid,
                name,
                lat,
                lon,
                language_id: lang,
                variety_id: var,
                people_k,
                rank,
                base_rad: base_radius_km(people_k) * rank_radius_mult(rank),
                base_link: base_link_km(people_k) * rank_link_mult(rank),
            }
        })
        .collect();

    if raw_nodes.is_empty() {
        return Ok(SkellyNetSnapshot {
            heartbeat_level,
            heartbeat_upgrade_cost: heartbeat_upgrade_cost(heartbeat_level),
            active_village_id,
            component_count: 0,
            nodes: Vec::new(),
            edges: Vec::new(),
            clusters: Vec::new(),
            cable_offers: Vec::new(),
        });
    }

    let n = raw_nodes.len();
    let mut dist = vec![vec![0.0_f64; n]; n];
    for i in 0..n {
        for j in (i + 1)..n {
            let d = haversine_km(
                raw_nodes[i].lat,
                raw_nodes[i].lon,
                raw_nodes[j].lat,
                raw_nodes[j].lon,
            );
            dist[i][j] = d;
            dist[j][i] = d;
        }
    }

    let is_gabriel = |i: usize, j: usize| -> bool {
        let d2 = dist[i][j] * dist[i][j] * 0.96;
        for (k, _) in raw_nodes.iter().enumerate() {
            if k == i || k == j {
                continue;
            }
            if dist[i][k] * dist[i][k] + dist[j][k] * dist[j][k] < d2 {
                return false;
            }
        }
        true
    };

    // Pass 1: count feeder towns attached to each larger hub for multi-scale feeder synergy.
    let mut feeders = vec![0_u32; n];
    for i in 0..n {
        for j in (i + 1)..n {
            if raw_nodes[i].language_id != raw_nodes[j].language_id {
                continue;
            }
            let reach = raw_nodes[i].base_link.max(raw_nodes[j].base_link);
            if dist[i][j] > reach || !is_gabriel(i, j) {
                continue;
            }
            let power_i = raw_nodes[i].base_rad;
            let power_j = raw_nodes[j].base_rad;
            if power_i > power_j * 1.05 {
                feeders[i] += 1;
            } else if power_j > power_i * 1.05 {
                feeders[j] += 1;
            }
        }
    }

    let eff_rad: Vec<f64> = (0..n)
        .map(|i| raw_nodes[i].base_rad * (1.0 + (f64::from(feeders[i]) * 0.08).min(0.50)))
        .collect();
    let eff_link: Vec<f64> = (0..n)
        .map(|i| raw_nodes[i].base_link * (1.0 + (f64::from(feeders[i]) * 0.10).min(0.50)))
        .collect();

    // Language pairs bridged either by hired translators or by accepted learner/translator mediations.
    let hired = translators::list_translators(db, learner)?;
    let translator_bridges = translators::compute_bridges(&hired);
    let mut bridged_pairs: BTreeSet<(String, String)> = translator_bridges
        .iter()
        .map(|b| translators::canonical_pair(&b.lang_a, &b.lang_b))
        .collect();
    let med_pairs = db
        .prepare(
            "SELECT DISTINCT t.language_id, m.target_language_id
             FROM board_mediations m JOIN board_threads t ON t.id=m.thread_id
             WHERE t.learner_id=?1",
        )?
        .query_map([learner], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for (a, b) in med_pairs {
        if a != b {
            bridged_pairs.insert(translators::canonical_pair(&a, &b));
        }
    }

    // Pass 2: build synergy-boosted Gabriel/Delaunay edges + permanent purchased undersea cables.
    let mut edges = Vec::new();
    let mut edge_pairs: BTreeSet<(String, String)> = BTreeSet::new();
    for i in 0..n {
        for j in (i + 1)..n {
            let reach = eff_link[i].max(eff_link[j]);
            if dist[i][j] > reach || !is_gabriel(i, j) {
                continue;
            }
            let a = &raw_nodes[i];
            let b = &raw_nodes[j];
            let pair = translators::canonical_pair(&a.village_id, &b.village_id);
            edge_pairs.insert(pair.clone());
            let same_lang = a.language_id == b.language_id;
            let bridged = same_lang
                || bridged_pairs
                    .contains(&translators::canonical_pair(&a.language_id, &b.language_id));
            let kind = if same_lang {
                "road"
            } else if bridged {
                "bridge"
            } else {
                "border"
            };
            let feeder =
                same_lang && (a.base_rad > b.base_rad * 1.15 || b.base_rad > a.base_rad * 1.15);
            edges.push(SkellyNetEdgeView {
                id: format!("{}:{}:{}", kind, pair.0, pair.1),
                village_a: a.village_id.clone(),
                village_b: b.village_id.clone(),
                kind: kind.to_owned(),
                distance_km: dist[i][j].round() as u32,
                feeder,
                cable_kind: None,
            });
        }
    }

    let idx_by_vid: BTreeMap<&str, usize> = raw_nodes
        .iter()
        .enumerate()
        .map(|(i, node)| (node.village_id.as_str(), i))
        .collect();
    let saved_cables = db
        .prepare(
            "SELECT id, village_a, village_b, cable_kind, distance_km
             FROM skellynet_cables WHERE learner_id=?1 ORDER BY created_at ASC",
        )?
        .query_map([learner], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, u32>(4)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    for (cid, va, vb, ckind, dkm) in saved_cables {
        if !idx_by_vid.contains_key(va.as_str()) || !idx_by_vid.contains_key(vb.as_str()) {
            continue;
        }
        let pair = translators::canonical_pair(&va, &vb);
        edge_pairs.insert(pair);
        edges.push(SkellyNetEdgeView {
            id: cid,
            village_a: va,
            village_b: vb,
            kind: "cable".to_owned(),
            distance_km: dkm,
            feeder: false,
            cable_kind: Some(ckind),
        });
    }

    // Traversable adjacency (golden roads, bridged language borders, and undersea cables — NOT unbridged borders).
    let mut adj: Vec<Vec<usize>> = vec![Vec::new(); n];
    let mut border_touch = vec![false; n];
    for e in &edges {
        let (Some(&ia), Some(&ib)) = (
            idx_by_vid.get(e.village_a.as_str()),
            idx_by_vid.get(e.village_b.as_str()),
        ) else {
            continue;
        };
        if e.kind == "border" {
            border_touch[ia] = true;
            border_touch[ib] = true;
        } else {
            adj[ia].push(ib);
            adj[ib].push(ia);
        }
    }

    // Connected components -> regional clusters.
    let mut comp_of = vec![usize::MAX; n];
    let mut clusters = Vec::new();
    for start in 0..n {
        if comp_of[start] != usize::MAX {
            continue;
        }
        let cid_num = clusters.len();
        let mut members = Vec::new();
        let mut q = VecDeque::from([start]);
        comp_of[start] = cid_num;
        while let Some(u) = q.pop_front() {
            members.push(u);
            for &v in &adj[u] {
                if comp_of[v] == usize::MAX {
                    comp_of[v] = cid_num;
                    q.push_back(v);
                }
            }
        }
        // Label cluster by its highest-power hub(s).
        members.sort_by(|&a, &b| {
            eff_rad[b]
                .total_cmp(&eff_rad[a])
                .then_with(|| raw_nodes[a].name.cmp(&raw_nodes[b].name))
        });
        let label = members
            .iter()
            .take(2)
            .map(|&i| raw_nodes[i].name.as_str())
            .collect::<Vec<_>>()
            .join(" · ");
        let langs: Vec<String> = members
            .iter()
            .map(|&i| raw_nodes[i].language_id.clone())
            .collect::<BTreeSet<_>>()
            .into_iter()
            .collect();
        let has_border = members.iter().any(|&i| border_touch[i]);
        let village_ids = members
            .iter()
            .map(|&i| raw_nodes[i].village_id.clone())
            .collect();
        clusters.push(SkellyNetClusterView {
            id: format!("cluster-{}", cid_num + 1),
            label,
            village_ids,
            languages: langs,
            has_border,
        });
    }

    // BFS hop distances from active village (or first online village).
    let origin_idx = active_village_id
        .as_deref()
        .and_then(|id| idx_by_vid.get(id).copied())
        .unwrap_or(0);
    let hops = bfs_hops(&adj, origin_idx);

    // Build purchasable undersea cable offers: at most one shortest genuine sea/ocean crossing
    // (>= 450 km) per pair of disconnected clusters, so nearby inland land gaps are bridged by
    // upgrading hub rank or clearing a town in between rather than mislabeled as sea cables.
    const MIN_SEA_CABLE_KM: u32 = 450;
    let mut best_per_comp_pair: BTreeMap<(usize, usize), SkellyNetCableOfferView> = BTreeMap::new();
    for i in 0..n {
        for j in (i + 1)..n {
            if comp_of[i] == comp_of[j] {
                continue;
            }
            let a = &raw_nodes[i];
            let b = &raw_nodes[j];
            let pair = translators::canonical_pair(&a.village_id, &b.village_id);
            if edge_pairs.contains(&pair) {
                continue;
            }
            let dkm = dist[i][j].round() as u32;
            if dkm < MIN_SEA_CABLE_KM {
                continue;
            }
            let (kind, cost, req_rank) = cable_spec(dkm);
            let eligible = a.rank >= req_rank && b.rank >= req_rank;
            let comp_key = if comp_of[i] < comp_of[j] {
                (comp_of[i], comp_of[j])
            } else {
                (comp_of[j], comp_of[i])
            };
            let offer = SkellyNetCableOfferView {
                village_a: a.village_id.clone(),
                village_a_name: a.name.clone(),
                village_b: b.village_id.clone(),
                village_b_name: b.name.clone(),
                cable_kind: kind.to_owned(),
                distance_km: dkm,
                cost_coins: cost,
                required_rank: req_rank,
                eligible,
            };
            let replace = match best_per_comp_pair.get(&comp_key) {
                None => true,
                Some(prev) => {
                    (offer.eligible && !prev.eligible)
                        || (offer.eligible == prev.eligible && offer.distance_km < prev.distance_km)
                }
            };
            if replace {
                best_per_comp_pair.insert(comp_key, offer);
            }
        }
    }
    let mut cable_offers: Vec<SkellyNetCableOfferView> = best_per_comp_pair.into_values().collect();
    cable_offers.sort_by(|a, b| {
        b.eligible
            .cmp(&a.eligible)
            .then_with(|| a.distance_km.cmp(&b.distance_km))
    });
    cable_offers.truncate(6);

    let nodes = (0..n)
        .map(|i| {
            let rn = &raw_nodes[i];
            SkellyNetNodeView {
                village_id: rn.village_id.clone(),
                place_id: rn.place_id.clone(),
                name: rn.name.clone(),
                lat: rn.lat,
                lon: rn.lon,
                language_id: rn.language_id.clone(),
                variety_id: rn.variety_id.clone(),
                people_k: rn.people_k,
                rank: rn.rank,
                upgrade_cost: node_upgrade_cost(rn.rank),
                feeder_count: feeders[i],
                synergy_pct: (feeders[i] * 8).min(50),
                radius_km: eff_rad[i].round() as u32,
                max_link_km: eff_link[i].round() as u32,
                cluster_id: clusters[comp_of[i]].id.clone(),
                hops: hops[i],
            }
        })
        .collect();

    Ok(SkellyNetSnapshot {
        heartbeat_level,
        heartbeat_upgrade_cost: heartbeat_upgrade_cost(heartbeat_level),
        active_village_id,
        component_count: u32::try_from(clusters.len()).unwrap_or(0),
        nodes,
        edges,
        clusters,
        cable_offers,
    })
}

fn bfs_hops(adj: &[Vec<usize>], start: usize) -> Vec<Option<u32>> {
    let mut dist = vec![None; adj.len()];
    if start >= adj.len() {
        return dist;
    }
    let mut q = VecDeque::from([start]);
    dist[start] = Some(0);
    while let Some(u) = q.pop_front() {
        let next_d = dist[u].unwrap_or(0) + 1;
        for &v in &adj[u] {
            if dist[v].is_none() {
                dist[v] = Some(next_d);
                q.push_back(v);
            }
        }
    }
    dist
}

fn clip(text: &str, max: usize) -> String {
    let compact = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if compact.chars().count() <= max {
        compact
    } else {
        let mut s: String = compact.chars().take(max.saturating_sub(1)).collect();
        s.push('…');
        s
    }
}

/// Pure `< 1 ms` SQLite + graph-hop lookup returning at most 2 grounding lines for live village talk:
/// - `0 hops`: recalls this villager's own recent board post or Skelly's direct board reply.
/// - `1–2 hops`: preceding neighbor rumor / cross-town board banter along connected SkellyNet roads.
/// - `3+ hops`: distant sea-cable legend.
/// - `∞ hops` (unconnected / across an unbridged Babel Border): returns empty so first contact stays fresh.
pub fn board_memory_for_village(
    db: &Connection,
    config: &Registry,
    learner: &str,
    village_id: &str,
    contact_id: &str,
) -> Result<Vec<String>> {
    let net = compute_network(db, learner, config)?;
    if net.nodes.is_empty() {
        return Ok(Vec::new());
    }
    let idx_by_vid: BTreeMap<&str, usize> = net
        .nodes
        .iter()
        .enumerate()
        .map(|(i, n)| (n.village_id.as_str(), i))
        .collect();
    let Some(&here_idx) = idx_by_vid.get(village_id) else {
        return Ok(Vec::new());
    };

    let mut adj: Vec<Vec<usize>> = vec![Vec::new(); net.nodes.len()];
    for e in &net.edges {
        if e.kind == "border" {
            continue;
        }
        if let (Some(&a), Some(&b)) = (
            idx_by_vid.get(e.village_a.as_str()),
            idx_by_vid.get(e.village_b.as_str()),
        ) {
            adj[a].push(b);
            adj[b].push(a);
        }
    }
    let hops = bfs_hops(&adj, here_idx);
    let npc_id: Option<String> = db
        .query_row(
            "SELECT id FROM village_npcs WHERE contact_id=?1 LIMIT 1",
            [contact_id],
            |r| r.get(0),
        )
        .optional()?;

    let mut lines = Vec::new();

    // 0-hop self-memory: speaker's own recent board post or reply.
    if let Some(ref nid) = npc_id {
        let own: Option<(String, String)> = db
            .query_row(
                "SELECT topic_tag, body FROM board_threads
                 WHERE learner_id=?1 AND archived=0 AND author_npc_id=?2
                 ORDER BY created_at DESC LIMIT 1",
                rusqlite::params![learner, nid],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        if let Some((tag, body)) = own {
            lines.push(format!(
                "You recently posted on the SkellyNet town board ({tag}): \"{}\"",
                clip(&body, 110)
            ));
        }
    }

    // 1–2 hop neighbor gossip or 3+ hop distant cable legend from connected villages,
    // prioritizing threads Skelly upvoted or popular community discussions.
    let recent_posts = db
        .prepare(
            "SELECT t.author_name, t.village_id, t.village_name, t.body
             FROM board_threads t
             LEFT JOIN board_thread_meta m ON m.thread_id=t.id
             WHERE t.learner_id=?1 AND t.archived=0 AND t.village_id IS NOT NULL AND t.village_id<>?2
             ORDER BY COALESCE(m.learner_upvoted, 0) DESC,
                      (COALESCE(m.npc_upvotes, 1) + COALESCE(m.learner_upvoted, 0)) DESC,
                      t.created_at DESC LIMIT 12",
        )?
        .query_map(rusqlite::params![learner, village_id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    for (author, vid, vname, body) in recent_posts {
        if lines.len() >= 2 {
            break;
        }
        let Some(&other_idx) = idx_by_vid.get(vid.as_str()) else {
            continue;
        };
        let Some(h) = hops[other_idx] else {
            continue; // ∞ hops: disconnected / unbridged border -> zero leakage!
        };
        if h == 0 {
            continue;
        }
        let note = if h <= 2 {
            format!(
                "Word arrived down the SkellyNet road from {vname}: {author} wrote on the board, \"{}\"",
                clip(&body, 100)
            )
        } else {
            format!(
                "A distant SkellyNet dispatch from {vname} says {author} talked about: \"{}\"",
                clip(&body, 90)
            )
        };
        lines.push(note);
    }

    // Also include a recent connected reply about Skelly if we still have room.
    if lines.len() < 2 {
        let recent_replies = db
            .prepare(
                "SELECT r.author_name, r.village_id, r.village_name, r.body
                 FROM board_replies r JOIN board_threads t ON t.id=r.thread_id
                 WHERE t.learner_id=?1 AND t.archived=0 AND r.village_id IS NOT NULL AND r.village_id<>?2
                 ORDER BY r.created_at DESC LIMIT 8",
            )?
            .query_map(rusqlite::params![learner, village_id], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                ))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;

        for (author, vid, vname, body) in recent_replies {
            if lines.len() >= 2 {
                break;
            }
            let Some(&other_idx) = idx_by_vid.get(vid.as_str()) else {
                continue;
            };
            let Some(h) = hops[other_idx] else {
                continue;
            };
            if (1..=2).contains(&h) {
                lines.push(format!(
                    "On the SkellyNet board, {author} in {vname} recently remarked: \"{}\"",
                    clip(&body, 100)
                ));
            }
        }
    }

    lines.truncate(2);
    Ok(lines)
}
