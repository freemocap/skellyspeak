//! How much farther a town reaches by what is cleared and built in it.
use super::lifting::named;
use super::reaching::{in_sight, linked, network, node, online, raise, spot};
use super::*;
use crate::configuration::world::LocationRole;
use crate::world::board::network::{MOST_LINK_KM, MOST_RADIUS_KM, SkellyNetSnapshot};
use crate::world::gym::{AddGymEquipmentInput, GymStation};
use crate::world::range::{RangePlaceState, TownRange};
use std::collections::{BTreeMap, BTreeSet};

fn range(workspace: &Store, place: &str) -> TownRange {
    let world = look_around(workspace);
    spot(&world, place).range.clone().unwrap()
}

/// One more patch of brambles is gone at a place of a town, as after a reply that was understood there.
fn patch(workspace: &Store, village: &str, archetype: &str) {
    let db = &workspace.connection;
    let nth: u32 = db
        .query_row("SELECT COUNT(*) FROM village_dewdrops", [], |r| r.get(0))
        .unwrap();
    db.execute(
        "INSERT INTO village_dewdrops(learner_id,village_id,npc_id,conversation_id,source_kind,source_id,slot_id,policy_id)
         SELECT v.learner_id,v.id,(SELECT id FROM village_npcs n WHERE n.village_id=v.id LIMIT 1),'talk','understood',?3,b.slot_id,'test'
         FROM villages v JOIN village_buildings b ON b.village_id=v.id WHERE v.id=?1 AND b.archetype_id=?2",
        params![village, archetype, format!("patch-{nth}")],
    )
    .unwrap();
}

pub(super) fn hang(workspace: &Store, village: &str, station: GymStation) {
    let input = AddGymEquipmentInput {
        village_id: village.into(),
        station,
    };
    gym::add(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        &input,
    )
    .unwrap();
}

/// Something stands on an empty lot of a town now, if there is one for it.
pub(super) fn put_up(workspace: &Store, village: &str, kind: &str) -> Option<BuildOnLotResult> {
    let town = named(workspace, village);
    let lot = town
        .buildings
        .iter()
        .find(|one| one.archetype_id == "lot")?;
    if town.buildings.iter().any(|one| one.archetype_id == kind) {
        return None;
    }
    let input = BuildOnLotInput {
        village_id: village.into(),
        slot_id: lot.slot_id.clone(),
        archetype_id: kind.into(),
        action_id: format!("{village}-{kind}"),
    };
    let (db, session) = (&workspace.connection, &workspace.session_id);
    Some(economy::build_on_lot(db, session, &workspace.config, input).unwrap())
}

/// How each of the places that a town can be without stands in it.
fn states(range: &TownRange) -> Vec<(LocationRole, RangePlaceState, Option<u32>)> {
    let places = range.places.iter();
    places
        .map(|place| (place.role, place.state, place.price))
        .collect()
}

#[test]
fn a_town_reaches_farther_with_every_patch_and_with_everything_that_is_built() {
    let (_dir, workspace) = world();
    // Copán has the welcome center and the square, a shop and a workshop in the brambles, and three empty lots.
    let copan = online(&workspace, "copan");
    save_up(&workspace, 10_000);
    let fresh = range(&workspace, "copan");
    assert_eq!((fresh.percent, fresh.times()), (0, 1.0));
    use LocationRole::{Cafe, Garden, Gym, Home, Workshop};
    use RangePlaceState::{Lot, Open, Stuck};
    assert_eq!(
        states(&fresh),
        [
            (Cafe, Lot, Some(70)),
            (Gym, Lot, Some(90)),
            (Garden, Lot, Some(75)),
            (Workshop, Stuck, None),
            (Home, Lot, Some(60)),
        ]
    );
    let policy = workspace.config.behavioral_shaping().town_range.clone();
    let percent = |role: LocationRole| {
        let mut places = policy.places.iter();
        places.find(|place| place.role == role).unwrap().percent
    };
    // What it comes to after each step, on the map and for its links: so many patches of so many are gone, and so much was
    // built besides.
    let check = |(gone, all): (u32, u32), built: u32| {
        let expected = policy.cleared * gone / all + built;
        let now = range(&workspace, "copan");
        assert_eq!((now.cleared.done, now.cleared.all), (gone, all));
        assert_eq!(now.percent, expected);
        let times = 1.0 + f64::from(expected) / 100.0;
        let world = look_around(&workspace);
        assert!((spot(&world, "copan").reach_km - 180.0 * times).abs() < 1e-6);
        let net = network(&workspace);
        let town = node(&net, &copan);
        assert_eq!(town.reach_km, (180.0 * times).round() as u32);
        assert_eq!(town.max_link_km, (150.0 * times).round() as u32);
        assert_eq!(town.radius_km, (55.0 * times).round() as u32);
        assert_eq!(town.range.as_ref(), Some(&now));
        now
    };
    // The brambles around the shop, one patch after the other.
    for gone in 1..=3 {
        patch(&workspace, &copan, "shop");
        check((gone, 6), 0);
    }
    // Where something is built there are no brambles, so all of it counts as cleared.
    put_up(&workspace, &copan, "cafe").unwrap();
    let mut built = percent(Cafe);
    check((6, 9), built);
    put_up(&workspace, &copan, "gym").unwrap();
    built += percent(Gym);
    check((6, 9), built);
    for station in [GymStation::Bag, GymStation::SpeedBag] {
        hang(&workspace, &copan, station);
        built += policy.improvement;
        check((6, 9), built);
    }
    let town = named(&workspace, &copan);
    for (nth, place) in ["cafe", "cafe", "plaza"].iter().enumerate() {
        build(&workspace, &town, place, &format!("improved-{nth}")).unwrap();
        built += policy.improvement;
        check((6, 9), built);
    }
    let now = check((6, 9), built);
    assert_eq!(now.improvements.done, 5);
    // One lot is left, so there is room for either of the two that are not there yet.
    let left = [
        (Garden, Lot, Some(75)),
        (Workshop, Stuck, None),
        (Home, Lot, Some(60)),
    ];
    assert_eq!(states(&now)[..2], [(Cafe, Open, None), (Gym, Open, None)]);
    assert_eq!(states(&now)[2..], left);
    put_up(&workspace, &copan, "garden").unwrap();
    built += percent(Garden);
    let now = check((9, 12), built);
    // Without a lot there is no house to look forward to.
    let roles: Vec<LocationRole> = now.places.iter().map(|one| one.role).collect();
    assert_eq!(roles, [Cafe, Gym, Garden, Workshop]);
}

#[test]
fn a_place_in_the_brambles_adds_nothing_until_one_can_go_in() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    let state = |range: &TownRange, role: LocationRole| {
        let mut places = range.places.iter();
        places
            .find(|place| place.role == role)
            .map(|place| place.state)
    };
    let before = range(&workspace, "oaxaca-valley");
    assert_eq!(
        state(&before, LocationRole::Cafe),
        Some(RangePlaceState::Stuck)
    );
    // Every plot has a house on it here, so nobody can build a gym.
    assert_eq!(state(&before, LocationRole::Gym), None);
    // Six places had brambles, and those on the square are not counted.
    assert_eq!(
        (before.cleared.done, before.cleared.all, before.percent),
        (0, 15, 0)
    );
    for _ in 0..3 {
        patch(&workspace, &village.id, "cafe");
    }
    let after = range(&workspace, "oaxaca-valley");
    assert_eq!(
        state(&after, LocationRole::Cafe),
        Some(RangePlaceState::Open)
    );
    let policy = &workspace.config.behavioral_shaping().town_range;
    assert_eq!(
        (after.cleared.done, after.percent),
        (3, policy.cleared / 5 + 10)
    );
}

/// Everything that can be measured of the land and of the net.
struct Measured {
    reach: BTreeMap<String, f64>,
    seen: BTreeSet<String>,
    net: SkellyNetSnapshot,
}

fn measure(workspace: &Store) -> Measured {
    let world = look_around(workspace);
    let places = world.overland.places.iter();
    Measured {
        reach: places
            .map(|place| (place.id.clone(), place.reach_km))
            .collect(),
        seen: in_sight(&world),
        net: network(workspace),
    }
}

#[test]
fn nothing_that_is_cleared_or_built_takes_anything_from_anybody() {
    let (_dir, workspace) = world();
    save_up(&workspace, 100_000);
    let places = [
        "copan",
        "suchitoto",
        "san-cristobal",
        "city-san-jose",
        "city-merida",
        "trujillo",
        "city-guatemala-city",
    ];
    let towns: Vec<(&str, String)> = places
        .iter()
        .filter(|place| crate::world::overland::resolve_place(&workspace.config, place).is_some())
        .map(|place| (*place, online(&workspace, place)))
        .collect();
    assert!(towns.len() > 5);
    // One of them has a higher rank, so that not everybody is fed by the same.
    raise(&workspace, &towns[1].1);
    let mut before = measure(&workspace);
    let mut dice = 0_u32;
    let (mut grew, mut linked_more) = (0, 0);
    for nth in 0..towns.len() * 14 {
        dice = dice
            .wrapping_mul(1_103_515_245)
            .wrapping_add(12_345 + nth as u32);
        let (place, village) = &towns[nth % towns.len()];
        let town = named(&workspace, village);
        let closed = town.buildings.iter().find(|one| one.tier == 0);
        let kinds = ["gym", "cafe", "garden", "home", "workshop"];
        match ((dice >> 16) % 3, closed) {
            (0, Some(closed)) => patch(&workspace, village, &closed.archetype_id),
            (1, _) => {
                put_up(
                    &workspace,
                    village,
                    kinds[(dice >> 8) as usize % kinds.len()],
                );
            }
            _ => {
                let kind = ["welcome", "plaza"][nth % 2];
                // By the end nothing is left to build there.
                let _ = build(&workspace, &town, kind, &format!("step-{nth}"));
            }
        }
        let after = measure(&workspace);
        for (id, old) in &before.reach {
            let new = after.reach[id];
            assert!(new >= *old, "step {nth}: {id} holds {new} km after {old}");
            assert!(
                new == *old || id == place,
                "step {nth}: {id} has nothing to do with {place}"
            );
        }
        assert!(after.seen.is_superset(&before.seen), "step {nth}");
        for old in &before.net.nodes {
            let new = node(&after.net, &old.village_id);
            assert!(
                new.radius_km >= old.radius_km && new.max_link_km >= old.max_link_km,
                "step {nth}"
            );
            let (then, now) = (
                linked(&before.net, &old.village_id),
                linked(&after.net, &old.village_id),
            );
            assert!(
                now.is_superset(&then),
                "step {nth}: {} has lost a link",
                old.name
            );
            linked_more += now.len() - then.len();
        }
        grew += usize::from(after.reach[*place] > before.reach[*place]);
        before = after;
    }
    // Otherwise nothing has been tried out above.
    assert!(grew > 40 && linked_more > 0, "{grew} {linked_more}");
}

#[test]
fn a_rank_still_brings_what_was_promised_once_a_town_is_built_up() {
    let (_dir, workspace) = world();
    save_up(&workspace, 100_000);
    let towns = ["copan", "suchitoto", "city-san-jose", "city-merida"];
    let villages = towns.map(|town| online(&workspace, town));
    for (nth, village) in villages.iter().enumerate() {
        for kind in &["cafe", "gym", "garden", "home"][..=nth] {
            put_up(&workspace, village, kind);
        }
    }
    for nth in 0..villages.len() * 3 {
        let village = &villages[nth % villages.len()];
        let before = network(&workspace);
        let seen = in_sight(&look_around(&workspace));
        let promised = node(&before, village).next.clone().unwrap();
        let after = raise(&workspace, village);
        let town = node(&after, village);
        assert_eq!(
            (town.rank, town.reach_km, town.max_link_km),
            (promised.rank, promised.reach_km, promised.max_link_km),
            "{}",
            town.name
        );
        let new = in_sight(&look_around(&workspace)).difference(&seen).count();
        assert_eq!(new as u32, promised.uncovers, "{}", town.name);
        // And something is built in between, which changes what the next rank brings.
        let _ = build(
            &workspace,
            &named(&workspace, village),
            "plaza",
            &format!("step-{nth}"),
        );
    }
}

#[test]
fn what_a_building_uncovers_is_marked_at_once() {
    let (_dir, workspace) = world();
    let copan = online(&workspace, "copan");
    save_up(&workspace, 10_000);
    for _ in 0..3 {
        raise(&workspace, &copan);
    }
    let marked = || -> BTreeSet<String> {
        let db = &workspace.connection;
        let mut marks = db
            .prepare("SELECT DISTINCT place_id FROM place_marks")
            .unwrap();
        let marks = marks.query_map([], |row| row.get(0)).unwrap();
        marks.collect::<rusqlite::Result<_>>().unwrap()
    };
    let mut before = marked();
    let mut more = |what: &str| {
        let now = marked();
        assert!(now.len() > before.len(), "{what} uncovers nothing");
        before = now;
    };
    let gym = put_up(&workspace, &copan, "gym").unwrap();
    more("a gym");
    // Whoever has built it sees it on the map without looking again.
    let there = spot(&gym.snapshot, "copan");
    assert!((there.reach_km - 396.0 * 1.1).abs() < 1e-6);
    hang(&workspace, &copan, GymStation::Bag);
    build(&workspace, &named(&workspace, &copan), "plaza", "fountain").unwrap();
    more("a bag and a fountain");
}

/// The table of docs/notes/town-game-transition/47-what-a-town-can-do.md.
#[test]
fn no_town_gets_over_half_a_continent() {
    let (_dir, workspace) = world();
    save_up(&workspace, 100_000);
    let reach = |place: &str| {
        let world = look_around(&workspace);
        let net = network(&workspace);
        let town = net.nodes.iter().find(|town| town.place_id == place);
        let town = town.unwrap();
        (
            range(&workspace, place).percent,
            spot(&world, place).reach_km.round() as u32,
            town.max_link_km,
        )
    };
    let finish = |village: &str| {
        for kind in ["cafe", "gym", "garden", "home"] {
            put_up(&workspace, village, kind);
        }
        let town = named(&workspace, village);
        let open: Vec<&str> = town
            .buildings
            .iter()
            .map(|one| one.archetype_id.as_str())
            .collect();
        thorns::clear(&workspace.connection, village, &open);
        for station in [GymStation::Bag, GymStation::SpeedBag] {
            hang(&workspace, village, station);
        }
        for step in 0..2 {
            for kind in &open {
                let _ = build(&workspace, &town, kind, &format!("{village}-{kind}-{step}"));
            }
        }
    };
    // A small town, and one of the largest there are.
    let copan = online(&workspace, "copan");
    let tokyo = online(&workspace, "city-tokyo");
    assert_eq!(reach("copan"), (0, 180, 150));
    assert_eq!(reach("city-tokyo"), (0, 180, 720));
    for village in [&copan, &tokyo] {
        finish(village);
    }
    assert_eq!(reach("copan"), (81, 326, 272));
    assert_eq!(reach("city-tokyo"), (81, 326, 1_303));
    for village in [&copan, &tokyo] {
        for _ in 1..4 {
            raise(&workspace, village);
        }
    }
    // Paris to Marseille, and far less than half of the way across any continent.
    assert_eq!(reach("copan"), (81, 717, 815));
    let (_, land, link) = reach("city-tokyo");
    assert_eq!((land, f64::from(link)), (717, MOST_LINK_KM));
    let ground = network(&workspace)
        .nodes
        .iter()
        .map(|town| town.radius_km)
        .max();
    assert!(f64::from(ground.unwrap()) <= MOST_RADIUS_KM);
}
