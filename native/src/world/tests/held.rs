use super::lifting::named;
use super::ranging::{hang, put_up};
use super::*;
use crate::world::{
    held::{HeldLand, held_land},
    overland::{EnterPlaceInput, PlantFlagInput, enter_place, plant_flag},
};

fn day(nth: u32) -> String {
    format!("2026-03-{nth:02}T12:00:00.000Z")
}

fn enter(workspace: &Store, place: &str) -> String {
    let input = serde_json::json!({ "placeId": place });
    let input: EnterPlaceInput = serde_json::from_value(input).unwrap();
    let db = &workspace.connection;
    let entered = enter_place(db, &workspace.session_id, &workspace.config, input).unwrap();
    entered.village_id
}

/// What happened to places, by days, in place of whatever the test has done to them itself.
fn history(workspace: &Store, marks: &[(&str, &str, bool, u32)]) {
    let db = &workspace.connection;
    db.execute("DELETE FROM place_marks", []).unwrap();
    for (place, kind, heart, at) in marks {
        db.execute(
            "INSERT INTO place_marks(learner_id,place_id,kind,heart,created_at)
             SELECT id,?1,?2,?3,?4 FROM learner",
            params![place, kind, i64::from(*heart), day(*at)],
        )
        .unwrap();
    }
}

/// After how many days without a talk the brambles take a place back. A new learner has asked for that never to happen.
fn fall_after(workspace: &Store, days: u32) {
    let db = &workspace.connection;
    db.execute("UPDATE behavioral_state SET ring_pace_days=?1", [days])
        .unwrap();
}

fn told(held: &[HeldLand], place: &str) -> Vec<(f64, String, Option<String>)> {
    let of_it = held.iter().filter(|land| land.place_id == place);
    of_it
        .map(|land| (land.reach_km, land.from.clone(), land.until.clone()))
        .collect()
}

#[test]
fn cleared_land_is_told_from_the_first_day_on_to_the_day_it_would_be_lost() {
    let (_dir, workspace) = world();
    for place in ["copan", "suchitoto"] {
        let village = enter(&workspace, place);
        thorns::clear(&workspace.connection, &village, &["plaza"]);
    }
    history(
        &workspace,
        &[
            ("copan", "planted", true, 1),
            ("copan", "freed", true, 2),
            ("suchitoto", "planted", false, 3),
            ("suchitoto", "freed", false, 4),
            ("suchitoto", "lost", false, 12),
            ("suchitoto", "freed", false, 14),
        ],
    );
    let look = |pace: u32| {
        fall_after(&workspace, pace);
        held_land(&workspace.connection, &workspace.config).unwrap()
    };
    let held = look(7);
    // Where the ring began it never closes again.
    assert_eq!(
        told(&held, "copan"),
        [(75.0, day(1), Some(day(2))), (180.0, day(2), None)]
    );
    // A day of grace and then a week.
    assert_eq!(
        told(&held, "suchitoto"),
        [
            (180.0, day(4), Some(day(12))),
            (180.0, day(14), Some(day(22)))
        ]
    );
    assert_eq!(told(&look(4), "suchitoto")[1].2, Some(day(19)));
    assert_eq!(told(&look(0), "suchitoto")[1].2, None);
}

/// How far every place reaches on the map now, and at the end of what is told about it.
fn at_last(workspace: &Store, held: &[HeldLand]) -> [std::collections::BTreeMap<String, f64>; 2] {
    let (db, session) = (&workspace.connection, &workspace.session_id);
    let shown =
        crate::world::snapshot::read_world_snapshot(db, session, &workspace.config).unwrap();
    let places = shown.overland.places.into_iter();
    let told = held
        .iter()
        .map(|land| (land.place_id.clone(), land.reach_km));
    [
        places
            .filter(|place| place.reach_km > 0.0)
            .map(|place| (place.id, place.reach_km))
            .collect(),
        told.collect(),
    ]
}

#[test]
fn a_town_holds_more_from_the_day_on_that_its_rank_was_paid_for() {
    let (_dir, workspace) = world();
    let db = &workspace.connection;
    let copan = enter(&workspace, "copan");
    thorns::clear(db, &copan, &["plaza"]);
    db.execute_batch(
        "INSERT INTO currency_ledger(id,learner_id,delta,reason,source_kind,source_id,policy_id)
         SELECT 'coins',id,1000,'adjustment','transaction','coins','test' FROM learner;
         DROP TRIGGER currency_ledger_immutable;",
    )
    .unwrap();
    let learner = crate::world::store::learner_id(db).unwrap();
    for _ in 0..2 {
        crate::world::board::upgrades::upgrade_node(db, &learner, &workspace.config, &copan)
            .unwrap();
    }
    for (rank, at) in [(2, 5), (3, 9)] {
        let source = format!("skellynet_node:{copan}:r{rank}");
        db.execute(
            "UPDATE currency_ledger SET created_at=?2 WHERE source_id=?1",
            params![source, day(at)],
        )
        .unwrap();
    }
    history(
        &workspace,
        &[("copan", "freed", true, 2), ("copan", "told", false, 7)],
    );
    let held = held_land(db, &workspace.config).unwrap();
    assert_eq!(
        told(&held, "copan"),
        [
            (180.0, day(2), Some(day(5))),
            (180.0 * 1.35, day(5), Some(day(9))),
            (180.0 * 1.75, day(9), None)
        ]
    );
    let [shown, last] = at_last(&workspace, &held);
    assert_eq!(shown, last);
}

#[test]
fn a_town_holds_more_from_the_day_on_that_something_was_cleared_or_built_there() {
    let (_dir, workspace) = world();
    let db = &workspace.connection;
    let copan = enter(&workspace, "copan");
    thorns::clear(db, &copan, &["plaza"]);
    save_up(&workspace, 1_000);
    // The shop is cleared in three days, and what is built comes after that.
    for nth in 0..3 {
        db.execute(
            "INSERT INTO village_dewdrops(learner_id,village_id,npc_id,conversation_id,source_kind,source_id,slot_id,policy_id,created_at)
             SELECT v.learner_id,v.id,(SELECT id FROM village_npcs n WHERE n.village_id=v.id LIMIT 1),'talk','understood',?2,b.slot_id,'test',?3
             FROM villages v JOIN village_buildings b ON b.village_id=v.id AND b.archetype_id='shop' WHERE v.id=?1",
            params![copan, format!("reply-{nth}"), day(3 + nth)],
        )
        .unwrap();
    }
    thorns::clear(db, &copan, &["shop"]);
    put_up(&workspace, &copan, "gym").unwrap();
    hang(&workspace, &copan, crate::world::gym::GymStation::Bag);
    build(&workspace, &named(&workspace, &copan), "plaza", "fountain").unwrap();
    db.execute_batch("DROP TRIGGER currency_ledger_immutable;")
        .unwrap();
    for (nth, reason) in ["$.fromArchetype", "$.station", "$.toTier"]
        .iter()
        .enumerate()
    {
        let paid = db
            .execute(
                "UPDATE currency_ledger SET created_at=?2 WHERE village_id=?3 AND json_extract(metadata_json,?1) IS NOT NULL
                   AND created_at NOT LIKE '2026-03%'",
                params![reason, day(6 + nth as u32), copan],
            )
            .unwrap();
        assert_eq!(paid, 1, "{reason}");
    }
    history(&workspace, &[("copan", "freed", true, 2)]);
    let held = held_land(db, &workspace.config).unwrap();
    let grown = told(&held, "copan").into_iter();
    let grown: Vec<(i64, String)> = grown
        .map(|(reach, from, _)| ((reach / 1.8).round() as i64, from))
        .collect();
    // Three patches of six, a gym, a bag in it, and something new on the square.
    assert_eq!(
        grown,
        [
            (100, day(2)),
            (103, day(3)),
            (106, day(4)),
            (110, day(5)),
            (120, day(6)),
            (122, day(7)),
            (124, day(8)),
        ]
    );
    let [shown, last] = at_last(&workspace, &held);
    assert_eq!(shown, last);
}

#[test]
fn around_a_camp_it_grows_with_every_patch_and_ends_as_the_map_has_it() {
    let (_dir, workspace) = world();
    let db = &workspace.connection;
    let copan = enter(&workspace, "copan");
    thorns::clear(db, &copan, &["plaza"]);
    let input =
        serde_json::json!({ "lat": 15.6, "lon": -88.6, "land": "jungle", "languageId": "spanish" });
    let input: PlantFlagInput = serde_json::from_value(input).unwrap();
    let planted = plant_flag(db, &workspace.session_id, &workspace.config, input).unwrap();
    let camp = planted
        .snapshot
        .villages
        .iter()
        .find(|one| one.id == planted.village_id);
    let camp = camp.unwrap().clone();
    history(
        &workspace,
        &[
            ("copan", "freed", true, 1),
            (camp.region_id.as_str(), "planted", false, 2),
        ],
    );
    for (nth, slot) in ["camp-a", "camp-a", "camp-b"].iter().enumerate() {
        db.execute(
            "INSERT INTO village_dewdrops(learner_id,village_id,npc_id,conversation_id,source_kind,source_id,slot_id,policy_id,created_at)
             SELECT id,?1,?2,'talk','understood',?3,?4,'test',?5 FROM learner",
            params![camp.id, camp.npcs[0].id, format!("reply-{nth}"), slot, day(3 + nth as u32)],
        )
        .unwrap();
    }
    fall_after(&workspace, 7);
    let held = held_land(db, &workspace.config).unwrap();
    let around = told(&held, &camp.region_id);
    let sizes: Vec<_> = around
        .iter()
        .map(|(reach, from, _)| (*reach, from.clone()))
        .collect();
    assert_eq!(sizes, [(45.0, day(3)), (75.0, day(4)), (105.0, day(5))]);
    assert_eq!(around[2].2, Some(day(13)));

    let [shown, last] = at_last(&workspace, &held);
    assert_eq!(shown, last);
}
