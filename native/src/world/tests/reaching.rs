//! How far a town holds the brambles back, and what the next rank on SkellyNet brings it.
use super::overland::enter;
use super::*;
use crate::world::board::{
    self, SkellyNetNodeInput,
    network::{SkellyNetNodeView, SkellyNetSnapshot},
};
use crate::world::overland::{OverlandPlaceView, set_ring_pace, settle_at};
use std::collections::BTreeSet;

/// A town whose square is cleared, so that it is online.
pub(super) fn online(workspace: &Store, place: &str) -> String {
    let village = enter(workspace, place, None, None).village_id;
    thorns::clear(&workspace.connection, &village, &["plaza"]);
    look_around(workspace);
    village
}

pub(super) fn network(workspace: &Store) -> SkellyNetSnapshot {
    board::read_skellynet_snapshot(&workspace.connection, &workspace.config).unwrap()
}

/// Pays for the next rank of a town.
pub(super) fn raise(workspace: &Store, village: &str) -> SkellyNetSnapshot {
    save_up(workspace, 1_000);
    let input = SkellyNetNodeInput {
        village_id: village.into(),
    };
    board::upgrade_skellynet_node(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        input,
    )
    .unwrap()
    .network
}

pub(super) fn node<'a>(network: &'a SkellyNetSnapshot, village: &str) -> &'a SkellyNetNodeView {
    let mut nodes = network.nodes.iter();
    nodes.find(|node| node.village_id == village).unwrap()
}

pub(super) fn spot<'a>(world: &'a WorldSnapshot, place: &str) -> &'a OverlandPlaceView {
    let mut places = world.overland.places.iter();
    places.find(|spot| spot.id == place).unwrap()
}

/// The places that are in sight on the map, whether anybody is held in them or not.
pub(super) fn in_sight(world: &WorldSnapshot) -> BTreeSet<String> {
    let places = world.overland.places.iter();
    let known = places.filter(|spot| spot.status != "unknown");
    known.map(|spot| spot.id.clone()).collect()
}

/// The names of the towns that a town is linked with. A border that nobody has bridged is no link.
pub(super) fn linked(network: &SkellyNetSnapshot, village: &str) -> BTreeSet<String> {
    let edges = network.edges.iter().filter(|edge| edge.kind != "border");
    edges
        .filter_map(|edge| match village {
            _ if edge.village_a == village => Some(&edge.village_b),
            _ if edge.village_b == village => Some(&edge.village_a),
            _ => None,
        })
        .map(|other| node(network, other).name.clone())
        .collect()
}

/// Every mark on the map, but for what has only come into sight.
fn marks(workspace: &Store) -> Vec<(String, String, bool)> {
    workspace
        .connection
        .prepare(
            "SELECT place_id, kind, heart FROM place_marks WHERE kind<>'seen' ORDER BY sequence",
        )
        .unwrap()
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap()
}

#[test]
fn a_town_holds_more_land_with_every_rank() {
    let (_dir, workspace) = world();
    let copan = online(&workspace, "copan");
    let mut nearby = in_sight(&look_around(&workspace)).len();
    for (rank, reach) in [(1, 180), (2, 243), (3, 315), (4, 396)] {
        let world = look_around(&workspace);
        assert_eq!(spot(&world, "copan").reach_km.round() as u32, reach);
        let network = network(&workspace);
        let town = node(&network, &copan);
        assert_eq!((town.rank, town.reach_km), (rank, reach));
        assert_eq!(town.next.is_some(), rank < 4);
        if rank < 4 {
            raise(&workspace, &copan);
            let more = in_sight(&look_around(&workspace)).len();
            assert!(more > nearby, "rank {rank} uncovers nothing");
            nearby = more;
        }
    }
    // It has nothing to do with who feeds whom, which changes with every town around.
    online(&workspace, "suchitoto");
    assert_eq!(node(&network(&workspace), &copan).reach_km, 396);
}

#[test]
fn a_rank_brings_what_was_promised() {
    let (_dir, workspace) = world();
    let towns = [
        "copan",
        "suchitoto",
        "san-cristobal",
        "placencia",
        "city-san-jose",
        "city-merida",
        "trujillo",
    ];
    let villages = towns.map(|town| online(&workspace, town));
    let (mut links, mut uncovered) = (0, 0);
    for nth in 0..villages.len() * 3 {
        let village = &villages[nth % villages.len()];
        let before = network(&workspace);
        let seen = in_sight(&look_around(&workspace));
        let promised = node(&before, village).next.clone().unwrap();

        let after = raise(&workspace, village);
        let town = node(&after, village);
        assert_eq!(town.rank, promised.rank);
        assert_eq!(town.reach_km, promised.reach_km);
        assert_eq!(town.max_link_km, promised.max_link_km, "{}", town.name);

        let new: BTreeSet<String> = linked(&after, village)
            .difference(&linked(&before, village))
            .cloned()
            .collect();
        assert_eq!(
            new,
            promised.links.iter().cloned().collect(),
            "{}",
            town.name
        );

        // What it uncovers is marked by then, and on the map as soon as anybody looks at it.
        let marked: BTreeSet<String> = workspace
            .connection
            .prepare("SELECT DISTINCT place_id FROM place_marks")
            .unwrap()
            .query_map([], |row| row.get(0))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap();
        let now = in_sight(&look_around(&workspace));
        let new: Vec<&String> = now.difference(&seen).collect();
        assert_eq!(new.len() as u32, promised.uncovers, "{}", town.name);
        assert!(new.iter().all(|place| marked.contains(*place)));
        assert!(now.is_superset(&seen));
        links += promised.links.len();
        uncovered += new.len();
    }
    // Otherwise nothing has been tried out above.
    assert!(links > 2 && uncovered > 30, "{links} {uncovered}");
    let highest = network(&workspace);
    assert!(highest.nodes.iter().all(|town| town.next.is_none()));
}

#[test]
fn a_rank_moves_nothing_but_the_land_around_its_town() {
    let (_dir, workspace) = world();
    let copan = online(&workspace, "copan");
    for town in ["suchitoto", "city-san-jose", "city-merida"] {
        online(&workspace, town);
    }
    // Somebody has arrived here, and nobody has been understood yet.
    enter(&workspace, "bilwi", None, None);
    let before = look_around(&workspace);
    let marked = marks(&workspace);

    raise(&workspace, &copan);
    let after = look_around(&workspace);
    // It is no talk: nothing is freed, begun or lost by it.
    assert_eq!(marks(&workspace), marked);
    for old in &before.overland.places {
        let new = spot(&after, &old.id);
        if old.id != "copan" {
            assert_eq!(new.reach_km, old.reach_km, "{}", old.id);
        }
        assert_eq!(
            (new.free, new.heart, &new.lost_at, &new.village_id),
            (old.free, old.heart, &old.lost_at, &old.village_id),
            "{}",
            old.id
        );
    }
    assert!(spot(&after, "copan").reach_km > spot(&before, "copan").reach_km);
    // Each ring still has everybody who was in it, and began where it began.
    for ring in &before.overland.rings {
        let same = after.overland.rings.iter();
        let mut same = same.filter(|other| other.heart_id == ring.heart_id);
        let same = same.next().unwrap();
        assert!(ring.members.iter().all(|id| same.members.contains(id)));
    }
}

#[test]
fn a_rank_makes_a_place_no_easier_and_no_harder_to_keep() {
    // When each place falls, day by day, with a town in the middle that has been raised or not.
    let falls = |rank: u32| {
        let (_dir, workspace) = world();
        let learner = store::learner_id(&workspace.connection).unwrap();
        let towns = ["copan", "suchitoto", "livingston", "la-esperanza"];
        let villages = towns.map(|town| online(&workspace, town));
        for _ in 1..rank {
            raise(&workspace, &villages[1]);
        }
        let db = &workspace.connection;
        set_ring_pace(db, &workspace.session_id, &workspace.config, 7).unwrap();
        let start = "2026-01-01T12:00:00.000Z";
        db.execute("UPDATE village_dewdrops SET created_at=?1", [start])
            .unwrap();
        // Nothing on the map is ever changed, so all of it is taken off and put back on that day.
        let freed = marks(&workspace);
        db.execute("DELETE FROM place_marks", []).unwrap();
        for (place, kind, heart) in freed {
            db.execute(
                "INSERT INTO place_marks(learner_id, place_id, kind, heart, created_at) VALUES(?1,?2,?3,?4,?5)",
                params![learner, place, kind, heart, start],
            )
            .unwrap();
        }
        for day in 1..=40 {
            let now: String = db
                .query_row(
                    "SELECT strftime('%Y-%m-%dT%H:%M:%fZ', ?1, ?2)",
                    params![start, format!("+{day} days")],
                    |row| row.get(0),
                )
                .unwrap();
            settle_at(db, &learner, &workspace.config, Some(&now)).unwrap();
        }
        let lost: Vec<(String, String)> = db
            .prepare("SELECT place_id, created_at FROM place_marks WHERE kind='lost'")
            .unwrap()
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap();
        // The brambles took back the town as well, and its rank holds nothing while they have it.
        let world = look_around(&workspace);
        assert!(!spot(&world, "suchitoto").free);
        let there = node(&network(&workspace), &villages[1]).clone();
        assert_eq!((there.rank, there.reach_km), (rank, 0));
        assert!(
            there
                .next
                .iter()
                .all(|next| next.reach_km == 0 && next.uncovers == 0)
        );
        // Somebody there is understood again, and it holds as much as it did.
        db.execute(
            "INSERT INTO place_marks(learner_id, place_id, kind, heart) VALUES(?1,'suchitoto','freed',0)",
            [&learner],
        )
        .unwrap();
        let back = node(&network(&workspace), &villages[1]).reach_km;
        assert_eq!(back, [180, 243, 315, 396][rank as usize - 1]);
        lost
    };
    let without = falls(1);
    assert_eq!(
        without.len(),
        3,
        "all of them but the one where the ring began"
    );
    assert_eq!(falls(2), without);
    assert_eq!(falls(4), without);
}

#[test]
fn the_town_just_out_of_reach_is_named_with_what_is_missing() {
    let (_dir, workspace) = world();
    let miss = |village: &str| {
        let network = network(&workspace);
        let misses = network.nearest_miss.iter();
        let mut misses = misses.filter(|miss| miss.village_id == village);
        let first = misses.next().cloned();
        assert!(misses.next().is_none(), "one for each town");
        first.map(|miss| {
            let (other, rank) = (miss.other_id, miss.rank_that_reaches);
            (other, miss.other_name, miss.short_km, rank)
        })
    };
    // Whatever Copán has in sight is close enough: it would be linked as soon as its square is cleared.
    let copan = online(&workspace, "copan");
    assert_eq!(miss(&copan), None);
    // Around Flores there is more in sight. Placencia is 204 km away from Copán, which links as far as 150. But English is
    // spoken there, and as long as nobody translates it, nothing would get across at any rank.
    let flores = online(&workspace, "flores");
    let missed = |short, rank| Some((flores.clone(), "Flores".to_owned(), short, Some(rank)));
    assert_eq!(miss(&copan), missed(96, 3));
    workspace
        .connection
        .execute(
            "INSERT INTO board_translators(id,learner_id,npc_id,npc_name,village_id,village_name,lang_a,lang_b,tier)
             SELECT 'translator', learner_id, 'npc', 'Marcus', id, name, 'english', 'spanish', 1 FROM villages WHERE id=?1",
            [&copan],
        )
        .unwrap();
    let placencia = ("placencia".into(), "Placencia".into(), 55, Some(2));
    assert_eq!(miss(&copan), Some(placencia));
    raise(&workspace, &copan);
    // Now it would. Flores itself is online, and 246 km away.
    assert_eq!(miss(&copan), missed(14, 3));
    online(&workspace, "placencia");
    let linked_now = linked(&network(&workspace), &copan);
    assert_eq!(linked_now, BTreeSet::from(["Placencia".to_owned()]));
    raise(&workspace, &copan);
    let linked_now = linked(&network(&workspace), &copan);
    assert!(linked_now.contains("Flores"));

    // No rank reaches over the ocean, and in Paris they speak like nobody else who is online.
    let madrid = online(&workspace, "city-madrid");
    let (_, _, short, rank) = miss(&madrid).unwrap();
    assert!(short > 7_000);
    assert_eq!(rank, None);
    let paris = online(&workspace, "city-paris");
    assert_eq!(miss(&paris), None);
}
