//! Pure ring geometry and rules: reach, sight, connected rings, and which outermost
//! hold falls first when brambles reclaim a ring. Numbers in, numbers out, no database.

use std::collections::VecDeque;

/// Mean Earth radius in kilometers, shared with the TypeScript land model.
pub const EARTH_KM: f64 = 6371.0;
const RAD: f64 = std::f64::consts::PI / 180.0;

/// Distance inside the nominal reach edge at which a tangled place comes into sight
/// (0.9 tiles * 15 km/tile).
pub const SEEN_MARGIN_KM: f64 = 13.5;

/// Two active holds belong to the same ring when their distance is below
/// `(a.reach_km + b.reach_km) * TOUCH_FACTOR`.
pub const TOUCH_FACTOR: f64 = 0.96;

/// Nominal holds in kilometers. A village with a higher rank on SkellyNet holds more: see `board::network::rank_radius_mult`.
pub const REACH_VILLAGE_KM: f64 = 180.0;
pub const REACH_SIGHT_KM: f64 = 135.0;
pub const REACH_LANDING_KM: f64 = 75.0;
pub const REACH_FLAG_KM: [f64; 4] = [0.0, 105.0, 135.0, 165.0];

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Hold {
    pub lat: f64,
    pub lon: f64,
    pub reach_km: f64,
    pub order: u32,
    pub heart: bool,
}

impl Hold {
    /// Reach for a wilderness flag given how many people there were freed (0..=3).
    pub fn flag_reach(understood: u32) -> f64 {
        REACH_FLAG_KM[understood.min(3) as usize]
    }

    /// Reach for a wilderness camp given total bramble patches cleared across its travelers (0..=9),
    /// so every understood reply visibly pushes back the glowing border on the map.
    pub fn flag_reach_for_patches(cleared_patches: u32) -> f64 {
        const BY_PATCH: [f64; 10] = [
            0.0, 45.0, 75.0, 105.0, 115.0, 125.0, 135.0, 145.0, 155.0, 165.0,
        ];
        BY_PATCH[cleared_patches.min(9) as usize]
    }
}

/// Great-circle distance in kilometers on a sphere of radius 6,371 km.
pub fn km(a: (f64, f64), b: (f64, f64)) -> f64 {
    let dlat = (a.0 - b.0) * RAD * 0.5;
    let dlon = (a.1 - b.1) * RAD * 0.5;
    let s = dlat.sin().powi(2) + (a.0 * RAD).cos() * (b.0 * RAD).cos() * dlon.sin().powi(2);
    2.0 * EARTH_KM * s.sqrt().min(1.0).asin()
}

/// How far inside the free-land reach field a point lies, in kilometers.
/// Negative values lie outside every active hold.
pub fn inside_km(holds: &[Hold], at: (f64, f64)) -> f64 {
    let mut best = f64::NEG_INFINITY;
    for hold in holds {
        if hold.reach_km <= 0.0 {
            continue;
        }
        let margin = hold.reach_km - km((hold.lat, hold.lon), at);
        if margin > best {
            best = margin;
        }
    }
    best
}

/// Whether any active hold brings `at` into sight (`km < reach_km - 13.5`).
pub fn sees(holds: &[Hold], at: (f64, f64)) -> bool {
    holds.iter().any(|h| {
        let edge = h.reach_km - SEEN_MARGIN_KM;
        // No way is shorter than the difference in latitude, which rules out nearly all of the world at once.
        (h.lat - at.0).abs() * RAD * EARTH_KM < edge && km((h.lat, h.lon), at) < edge
    })
}

fn touches(a: &Hold, b: &Hold) -> bool {
    a.reach_km > 0.0
        && b.reach_km > 0.0
        && km((a.lat, a.lon), (b.lat, b.lon)) < (a.reach_km + b.reach_km) * TOUCH_FACTOR
}

/// Connected components of active holds (`reach_km > 0.0`).
/// Two holds touch when `km(a, b) < (a.reach_km + b.reach_km) * 0.96`.
pub fn rings(holds: &[Hold]) -> Vec<Vec<usize>> {
    let mut visited = vec![false; holds.len()];
    let mut components = Vec::new();

    for start in 0..holds.len() {
        if visited[start] || holds[start].reach_km <= 0.0 {
            continue;
        }
        visited[start] = true;
        let mut members = Vec::new();
        let mut queue = VecDeque::new();
        queue.push_back(start);

        while let Some(cur) = queue.pop_front() {
            members.push(cur);
            for (other, flag) in visited.iter_mut().enumerate() {
                if *flag || holds[other].reach_km <= 0.0 {
                    continue;
                }
                if touches(&holds[cur], &holds[other]) {
                    *flag = true;
                    queue.push_back(other);
                }
            }
        }
        components.push(members);
    }

    components
}

/// The heart of a ring: the oldest member marked `heart`, or else the oldest member.
pub fn heart_of(holds: &[Hold], ring: &[usize]) -> Option<usize> {
    ring.iter()
        .copied()
        .filter(|&i| holds[i].heart)
        .min_by_key(|&i| (holds[i].order, i))
        .or_else(|| ring.iter().copied().min_by_key(|&i| (holds[i].order, i)))
}

fn remains_connected(holds: &[Hold], ring: &[usize], dropped: usize) -> bool {
    let mut remaining = Vec::with_capacity(ring.len().saturating_sub(1));
    for &idx in ring {
        if idx != dropped && holds[idx].reach_km > 0.0 {
            remaining.push(idx);
        }
    }
    if remaining.len() <= 1 {
        return true;
    }
    let mut seen = vec![false; remaining.len()];
    let mut queue = VecDeque::new();
    seen[0] = true;
    queue.push_back(0usize);
    let mut reached = 1usize;

    while let Some(pos) = queue.pop_front() {
        let a = &holds[remaining[pos]];
        for (next_pos, &other_idx) in remaining.iter().enumerate() {
            if seen[next_pos] {
                continue;
            }
            if touches(a, &holds[other_idx]) {
                seen[next_pos] = true;
                reached += 1;
                queue.push_back(next_pos);
            }
        }
    }
    reached == remaining.len()
}

/// The outermost non-heart member of `ring` whose removal does not split the ring.
/// Returns `None` if only hearts remain or every non-heart is a bridge.
pub fn next_to_fall(holds: &[Hold], ring: &[usize]) -> Option<usize> {
    let heart = heart_of(holds, ring)?;
    let heart_at = (holds[heart].lat, holds[heart].lon);

    let mut candidates: Vec<usize> = ring
        .iter()
        .copied()
        .filter(|&i| i != heart && !holds[i].heart && holds[i].reach_km > 0.0)
        .collect();

    candidates.sort_by(|&a, &b| {
        let da = km((holds[a].lat, holds[a].lon), heart_at);
        let db = km((holds[b].lat, holds[b].lon), heart_at);
        db.total_cmp(&da)
            .then_with(|| holds[b].order.cmp(&holds[a].order))
            .then_with(|| b.cmp(&a))
    });

    candidates
        .into_iter()
        .find(|&candidate| remains_connected(holds, ring, candidate))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::configuration::{Registry, places::PlaceKind};

    struct Rng(u32);
    impl Rng {
        fn next_f64(&mut self) -> f64 {
            self.0 = self.0.wrapping_add(0x6d2b_79f5);
            let mut mixed = (self.0 ^ (self.0 >> 15)).wrapping_mul(1 | self.0);
            mixed = (mixed.wrapping_add((mixed ^ (mixed >> 7)).wrapping_mul(61 | mixed))) ^ mixed;
            ((mixed ^ (mixed >> 14)) as f64) / 4_294_967_296.0
        }
        fn pick(&mut self, len: usize) -> usize {
            (self.next_f64() * len as f64) as usize % len
        }
    }

    fn turned(lon: f64) -> f64 {
        ((lon + 540.0) % 360.0 + 360.0) % 360.0 - 180.0
    }

    fn toward(from: (f64, f64), to: (f64, f64), dist_km: f64) -> (f64, f64) {
        let all = km(from, to).max(1.0);
        let t = dist_km / all;
        (
            (from.0 + (to.0 - from.0) * t).clamp(-84.0, 84.0),
            turned(from.1 + turned(to.1 - from.1) * t),
        )
    }

    #[test]
    fn basic_distances_sight_and_ring_merging() {
        assert!((km((0.0, 0.0), (0.0, 0.0))).abs() < 1e-9);
        assert!(
            (km((0.0, 0.0), (90.0, 0.0)) - std::f64::consts::FRAC_PI_2 * EARTH_KM).abs() < 1e-3
        );
        // Across date line
        assert!((km((0.0, 179.0), (0.0, -179.0)) - 2.0 * RAD * EARTH_KM).abs() < 0.2);

        let a = Hold {
            lat: 14.84,
            lon: -89.14,
            reach_km: REACH_VILLAGE_KM,
            order: 1,
            heart: true,
        };
        // 160 km away is < 180 - 13.5 = 166.5 -> seen
        let near = toward((a.lat, a.lon), (14.84, -85.0), 160.0);
        assert!(sees(&[a], near));
        // 170 km away is > 166.5 -> not seen
        let far = toward((a.lat, a.lon), (14.84, -85.0), 170.0);
        assert!(!sees(&[a], far));

        // Chain A -- B -- C: C is farthest and can fall; B is a bridge if C stays,
        // once C falls B can fall; heart A never falls.
        let b = Hold {
            lat: 14.84,
            lon: -86.5,
            reach_km: REACH_VILLAGE_KM,
            order: 2,
            heart: false,
        };
        let c = Hold {
            lat: 14.84,
            lon: -83.86,
            reach_km: REACH_VILLAGE_KM,
            order: 3,
            heart: false,
        };
        let mut holds = vec![a, b, c];
        let mut groups = rings(&holds);
        assert_eq!(groups.len(), 1);
        assert_eq!(next_to_fall(&holds, &groups[0]), Some(2));
        holds[2].reach_km = 0.0;
        groups = rings(&holds);
        assert_eq!(groups.len(), 1);
        assert_eq!(next_to_fall(&holds, &groups[0]), Some(1));
        holds[1].reach_km = 0.0;
        groups = rings(&holds);
        assert_eq!(groups.len(), 1);
        assert_eq!(next_to_fall(&holds, &groups[0]), None);
    }

    #[test]
    fn randomized_play_never_takes_land_splits_a_ring_or_drops_a_heart() {
        // Port of checks/rules.ts across bundled places: 60 rounds, 34 steps each + decay.
        let registry = Registry::bundled().expect("bundled registry");
        struct Site {
            lat: f64,
            lon: f64,
            village: bool,
        }
        let mut sites: Vec<Site> = registry
            .written_places()
            .places
            .iter()
            .map(|p| Site {
                lat: p.lat,
                lon: p.lon,
                village: p.kind == PlaceKind::Village,
            })
            .collect();
        for c in &registry.cities().cities {
            sites.push(Site {
                lat: c.lat,
                lon: c.lon,
                village: true,
            });
        }
        for p in &registry.chance_places().places {
            sites.push(Site {
                lat: p.lat,
                lon: p.lon,
                village: p.icon.is_none(),
            });
        }

        let mut total_steps = 0usize;
        let mut total_losses = 0usize;
        let mut total_flags = 0usize;

        for round in 0..60u32 {
            let mut rng = Rng(round * 77 + 5);
            let first_idx = if (round as usize) < 42 {
                round as usize
            } else {
                42 + rng.pick(sites.len() - 42)
            };
            let first = &sites[first_idx];

            // Pre-filter local places within 1,500 km to keep the test fast and realistic.
            let local: Vec<&Site> = sites
                .iter()
                .filter(|s| km((first.lat, first.lon), (s.lat, s.lon)) <= 1500.0)
                .collect();

            // 260 probes around the starting spot.
            let probes: Vec<(f64, f64)> = (0..260)
                .map(|_| {
                    let angle = rng.next_f64() * 7.0;
                    let dist = rng.next_f64() * 1100.0;
                    let lat = (first.lat + angle.sin() * dist / 111.0).clamp(-80.0, 80.0);
                    let lon = turned(
                        first.lon + angle.cos() * dist / 111.0 / (first.lat * RAD).cos().max(0.2),
                    );
                    (lat, lon)
                })
                .collect();

            let mut holds: Vec<Hold> = Vec::new();
            let mut freed = vec![false; local.len()];
            let mut order = 0u32;

            let mut check_monotonic =
                |holds: &mut Vec<Hold>, action: &mut dyn FnMut(&mut Vec<Hold>)| {
                    let before_inside: Vec<f64> =
                        probes.iter().map(|&p| inside_km(holds, p)).collect();
                    let before_seen: Vec<bool> = probes.iter().map(|&p| sees(holds, p)).collect();
                    action(holds);
                    for (i, &probe) in probes.iter().enumerate() {
                        let after = inside_km(holds, probe);
                        assert!(
                            after >= before_inside[i] - 1e-9,
                            "round {round}: step shrank free-land field at probe {i} from {} to {}",
                            before_inside[i],
                            after
                        );
                        if before_seen[i] {
                            assert!(
                                sees(holds, probe),
                                "round {round}: step took away previously seen probe {i}"
                            );
                        }
                    }
                    total_steps += 1;
                };

            // Land at the first place, then free it.
            let first_local = local
                .iter()
                .position(|s| std::ptr::eq(*s, first))
                .expect("first site in local list");
            check_monotonic(&mut holds, &mut |h| {
                order += 1;
                h.push(Hold {
                    lat: first.lat,
                    lon: first.lon,
                    reach_km: REACH_LANDING_KM,
                    order,
                    heart: true,
                });
            });
            check_monotonic(&mut holds, &mut |h| {
                freed[first_local] = true;
                h[0].reach_km = if first.village {
                    REACH_VILLAGE_KM
                } else {
                    REACH_SIGHT_KM
                };
            });

            for _step in 0..34 {
                let tangled: Vec<usize> = local
                    .iter()
                    .enumerate()
                    .filter(|&(i, s)| !freed[i] && sees(&holds, (s.lat, s.lon)))
                    .map(|(i, _)| i)
                    .collect();

                if !tangled.is_empty() && rng.next_f64() < 0.62 {
                    let pick_i = tangled[rng.pick(tangled.len())];
                    let site = local[pick_i];
                    freed[pick_i] = true;
                    check_monotonic(&mut holds, &mut |h| {
                        order += 1;
                        h.push(Hold {
                            lat: site.lat,
                            lon: site.lon,
                            reach_km: if site.village {
                                REACH_VILLAGE_KM
                            } else {
                                REACH_SIGHT_KM
                            },
                            order,
                            heart: false,
                        });
                    });
                } else {
                    // Plant a wilderness flag at or beyond the edge and meet 1..=3 people there.
                    let from = holds[rng.pick(holds.len())];
                    let to = (
                        (from.lat + (rng.next_f64() - 0.5) * 8.0).clamp(-80.0, 80.0),
                        turned(from.lon + (rng.next_f64() - 0.5) * 8.0),
                    );
                    let at = toward(
                        (from.lat, from.lon),
                        to,
                        from.reach_km + rng.next_f64() * 105.0,
                    );
                    let touches_existing = holds.iter().any(|m| {
                        m.reach_km > 0.0
                            && km((m.lat, m.lon), at)
                                < (m.reach_km + REACH_FLAG_KM[1]) * TOUCH_FACTOR
                    });
                    order += 1;
                    let flag_idx = holds.len();
                    holds.push(Hold {
                        lat: at.0,
                        lon: at.1,
                        reach_km: 0.0,
                        order,
                        heart: !touches_existing,
                    });
                    let people = 1 + rng.pick(3) as u32;
                    for done in 1..=people {
                        check_monotonic(&mut holds, &mut |h| {
                            h[flag_idx].reach_km = Hold::flag_reach(done);
                        });
                    }
                    total_flags += 1;
                }
            }

            // Now decay: lose outermost holds one at a time until nothing else can fall.
            loop {
                let groups_before = rings(&holds);
                let active_before = holds.iter().filter(|h| h.reach_km > 0.0).count();
                let mut fell = Vec::new();
                for group in &groups_before {
                    if let Some(victim) = next_to_fall(&holds, group) {
                        assert!(
                            !holds[victim].heart,
                            "round {round}: heart hold {victim} fell"
                        );
                        fell.push(victim);
                    }
                }
                if fell.is_empty() {
                    break;
                }
                for victim in &fell {
                    holds[*victim].reach_km = 0.0;
                }
                let groups_after = rings(&holds);
                let active_after = holds.iter().filter(|h| h.reach_km > 0.0).count();
                assert_eq!(
                    active_after,
                    active_before - fell.len(),
                    "round {round}: unexpected hold count after loss"
                );
                assert!(
                    groups_after.len() <= groups_before.len(),
                    "round {round}: losing a hold split a ring ({} -> {})",
                    groups_before.len(),
                    groups_after.len()
                );
                total_losses += fell.len();
            }

            // Every ring's heart must survive.
            assert!(
                holds.iter().any(|h| h.heart && h.reach_km > 0.0),
                "round {round}: no heart survived"
            );
            for h in &holds {
                if h.heart {
                    assert!(h.reach_km > 0.0, "round {round}: a heart fell");
                }
            }
        }

        assert!(total_steps > 2000);
        assert!(total_flags > 200);
        assert!(total_losses > 500);
    }
}
