use super::*;
use crate::world::{
    BuildOnLotInput, economy,
    overland::{
        EnterPlaceInput, EnterPlaceResult, PlantFlagInput, enter_place, plant_flag, set_ring_pace,
        settle_at,
    },
};

fn enter(
    workspace: &Store,
    place_id: &str,
    land: Option<&str>,
    coastal: Option<bool>,
) -> EnterPlaceResult {
    enter_place(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        EnterPlaceInput {
            place_id: place_id.into(),
            language_id: None,
            variety_id: None,
            template_id: None,
            name: None,
            land: land.map(str::to_owned),
            coastal,
            high: None,
            sea_dx: None,
            sea_dy: None,
            sea_near: None,
            river: None,
        },
    )
    .unwrap()
}

#[test]
fn enter_place_creates_village_with_layout_by_land_and_reuses_existing_row() {
    let (_dir, workspace) = world();

    let first = enter(&workspace, "copan", None, Some(false));
    let copan = first
        .snapshot
        .villages
        .iter()
        .find(|v| v.id == first.village_id)
        .unwrap();
    assert_eq!(copan.region_id, "copan");
    assert_eq!(copan.template_id, "cozy-crossroads");
    assert_eq!(copan.kind, "village");
    assert!(copan.seed > 0);
    assert_eq!(copan.language_id, "spanish");
    assert_eq!(copan.time_zone, "Etc/GMT+6");
    assert!(!copan.npcs.is_empty());

    let copan_spot = first
        .snapshot
        .overland
        .places
        .iter()
        .find(|p| p.id == "copan")
        .unwrap();
    assert!(copan_spot.heart);
    assert_eq!(copan_spot.status, "caught");
    assert_eq!(
        copan_spot.village_id.as_deref(),
        Some(first.village_id.as_str())
    );

    // Entering the same place again activates the existing row without duplicating.
    let again = enter(&workspace, "copan", None, Some(false));
    assert_eq!(again.village_id, first.village_id);
    assert_eq!(again.snapshot.villages.len(), 1);

    // Coastal place uses harbor-market.
    let coast = enter(&workspace, "livingston", None, Some(true));
    let livingston = coast
        .snapshot
        .villages
        .iter()
        .find(|v| v.id == coast.village_id)
        .unwrap();
    assert_eq!(livingston.template_id, "harbor-market");
    assert_eq!(livingston.language_id, "spanish");

    // Mountain sight uses sight-clearing and kind="sight".
    let peak = enter(&workspace, "bus", Some("mountains"), Some(false));
    let sight = peak
        .snapshot
        .villages
        .iter()
        .find(|v| v.id == peak.village_id)
        .unwrap();
    assert_eq!(sight.template_id, "sight-clearing");
    assert_eq!(sight.kind, "sight");
    assert_eq!(sight.npcs.len(), 2);
    assert!(sight.npcs.iter().all(|npc| npc.within_reach));

    // Chance-settled place also works cleanly.
    let chance_id = workspace.config.chance_places().places[0].id.clone();
    let chance = enter(&workspace, &chance_id, None, None);
    assert!(
        chance
            .snapshot
            .villages
            .iter()
            .any(|v| v.region_id == chance_id)
    );
}

#[test]
fn opening_the_square_frees_the_place_and_expands_sight() {
    let (_dir, workspace) = world();
    let entered = enter(&workspace, "copan", None, Some(false));
    let caught_before = entered
        .snapshot
        .overland
        .places
        .iter()
        .filter(|p| p.status == "caught")
        .count();

    thorns::clear(&workspace.connection, &entered.village_id, &["plaza"]);
    let after = look_around(&workspace);

    let copan = after
        .overland
        .places
        .iter()
        .find(|p| p.id == "copan")
        .unwrap();
    assert!(copan.free);
    assert_eq!(copan.status, "free");
    assert!((copan.reach_km - ring::REACH_VILLAGE_KM).abs() < 1e-6);

    let caught_after = after
        .overland
        .places
        .iter()
        .filter(|p| p.status == "caught")
        .count();
    assert!(
        caught_after > caught_before,
        "freeing Copán (180 km reach) should reveal nearby places ({caught_before} -> {caught_after})"
    );
    assert_eq!(after.overland.rings.len(), 1);
    assert_eq!(after.overland.rings[0].heart_id, "copan");
}

#[test]
fn finished_visit_adds_goodbye_tip_and_records_told_mark_by_turn() {
    let (_dir, workspace) = world();
    let entered = enter(&workspace, "copan", None, Some(false));
    thorns::clear(&workspace.connection, &entered.village_id, &["plaza"]);
    let world_before = look_around(&workspace);
    let village = world_before
        .villages
        .iter()
        .find(|v| v.id == entered.village_id)
        .unwrap();
    let guide = role(village, "guide");
    let chat = talk(&workspace, &village.id, &guide.id);

    let replies = workspace.config.behavioral_shaping().visits.guide_replies;
    let mut last_step = None;
    for i in 1..=replies {
        let turn_id = format!("t-tip-{i}");
        let step = exchange(&workspace, &chat, &turn_id, "Hola", "");
        last_step = Some(step);
    }

    let step = last_step.unwrap();
    assert!(
        matches!(step.cue, Cue::Goodbye(_)),
        "expected Goodbye cue on final reply, got: {:?}",
        step.cue
    );
    let content = workspace.config.conversation_prompt();
    let script = step
        .visit
        .script(content, "", &Difficulty::Beginner)
        .unwrap();
    let told_prompt = script.told(step.heard.as_ref().unwrap()).unwrap();
    assert!(
        told_prompt.contains("heard of"),
        "expected goodbye prompt to include a place tip, got: {told_prompt}"
    );

    let final_turn_id = format!("t-tip-{replies}");
    let after = look_around(&workspace);
    let told_place = after
        .overland
        .places
        .iter()
        .find(|p| {
            p.told
                .as_ref()
                .is_some_and(|t| t.turn_id.as_deref() == Some(&final_turn_id))
        })
        .expect("expected a told place recorded from the finished visit's closing turn");
    let told = told_place.told.as_ref().unwrap();
    assert_eq!(told.by, guide.display_name);
    assert_eq!(told.where_name, "Copán");
    assert_eq!(told.said, format!("assistant in {final_turn_id}"));
    assert_eq!(told_place.status, "told");
}

#[test]
fn overland_villages_vary_residents_and_ground_conversations_in_place_facts() {
    let (_dir, workspace) = world();
    let mut guides = std::collections::BTreeSet::new();
    for place_id in ["copan", "suchitoto", "la-esperanza", "livingston", "flores"] {
        let entered = enter(&workspace, place_id, None, Some(false));
        let village = entered
            .snapshot
            .villages
            .iter()
            .find(|v| v.id == entered.village_id)
            .unwrap();
        let names: std::collections::BTreeSet<_> = village
            .npcs
            .iter()
            .map(|npc| npc.display_name.as_str())
            .collect();
        assert_eq!(
            names.len(),
            village.npcs.len(),
            "{place_id} should have distinct villager names"
        );
        let guide = role(village, "guide");
        guides.insert(guide.display_name.clone());
        assert_eq!(
            guide.talk.scene, "{name} has something local to share.",
            "{place_id} guide should open on the local scene instead of generic skeleton shock"
        );
        assert_eq!(
            guide.talk.first_line, None,
            "{place_id} should generate a fresh AI opening instead of a canned opener"
        );
    }
    assert!(
        guides.len() >= 3,
        "overland villages should not all put the same resident at the front: {guides:?}"
    );

    // Suchitoto's conversation facts carry its local craft and character.
    let world_snap = look_around(&workspace);
    let suchitoto = world_snap
        .villages
        .iter()
        .find(|v| v.region_id == "suchitoto")
        .unwrap();
    let guide = role(suchitoto, "guide");
    let chat = talk(&workspace, &suchitoto.id, &guide.id);
    let visit = beginning(&workspace, &chat);
    let joined = visit.facts.join("\n");
    assert!(
        joined.contains("Suchitoto is known for blue dye."),
        "expected known_for in facts, got:\n{joined}"
    );
    assert!(
        joined.contains("a dyer with blue hands"),
        "expected place who in facts, got:\n{joined}"
    );

    // Gazetteer-enriched chance places get their real town/POI names and distilled Wikipedia facts.
    let choapas = enter(&workspace, "w58-65", None, Some(false));
    let choapas_village = choapas
        .snapshot
        .villages
        .iter()
        .find(|v| v.id == choapas.village_id)
        .unwrap();
    assert_eq!(choapas_village.name, "Las Choapas");
    let choapas_guide = role(choapas_village, "guide");
    assert_eq!(
        choapas_guide.talk.scene, "{name} has something local to share.",
        "enriched chance place should open on the local scene"
    );
    assert_eq!(choapas_guide.talk.first_line, None);
    let choapas_chat = talk(&workspace, &choapas_village.id, &choapas_guide.id);
    let choapas_facts = beginning(&workspace, &choapas_chat).facts.join("\n");
    assert!(
        choapas_facts.contains("Las Choapas is known for "),
        "expected real gazetteer known_for in facts, got:\n{choapas_facts}"
    );

    // Gazetteer-enriched wilderness sights also pull real national monuments / POIs and open in English.
    let canyon = enter(&workspace, "w73-45", None, Some(false));
    let canyon_village = canyon
        .snapshot
        .villages
        .iter()
        .find(|v| v.id == canyon.village_id)
        .unwrap();
    assert_eq!(canyon_village.name, "Canyon de Chelly National Monument");
    assert_eq!(canyon_village.language_id, "english");
    assert_eq!(canyon_village.kind, "sight");

    // Unenriched chance places still get deterministic terrain-based local flavor without "in Village."
    let unenriched_id = workspace
        .config
        .chance_places()
        .places
        .iter()
        .find(|p| workspace.config.place_gazetteer().get(&p.id).is_none())
        .unwrap()
        .id
        .clone();
    let chance = enter(&workspace, &unenriched_id, None, Some(false));
    let chance_village = chance
        .snapshot
        .villages
        .iter()
        .find(|v| v.id == chance.village_id)
        .unwrap();
    let chance_guide = role(chance_village, "guide");
    let chance_chat = talk(&workspace, &chance_village.id, &chance_guide.id);
    let chance_facts = beginning(&workspace, &chance_chat).facts.join("\n");
    assert!(
        chance_facts.contains("This village is known for "),
        "expected fallback chance place flavor in facts, got:\n{chance_facts}"
    );
    assert!(
        !chance_facts.contains("in Village."),
        "generic fallback name should read as 'this village', got:\n{chance_facts}"
    );
}

#[test]
fn overland_stuck_villagers_avoid_repeating_scenes_across_villages() {
    let (_dir, workspace) = world();
    let places = ["copan", "suchitoto", "la-esperanza"];
    let mut seen_scenes = std::collections::BTreeSet::new();

    for (idx, place_id) in places.iter().enumerate() {
        let entered = enter(&workspace, place_id, None, Some(false));
        let village = entered
            .snapshot
            .villages
            .iter()
            .find(|v| v.id == entered.village_id)
            .unwrap();
        let neighbor = role(village, "greeter-neighbor");
        let chat = talk(&workspace, &village.id, &neighbor.id);
        let turn_id = format!("t-repeat-{idx}");
        exchange(&workspace, &chat, &turn_id, "Hola", "");

        let scene_id: String = workspace
            .connection
            .query_row(
                "SELECT scene_id FROM village_visits WHERE conversation_id=?1",
                [&chat.conversation_id],
                |r| r.get(0),
            )
            .unwrap();
        assert!(
            seen_scenes.insert(scene_id.clone()),
            "expected {place_id} greeter-neighbor to pick an unplayed thorns scene, repeated '{scene_id}' (seen: {seen_scenes:?})"
        );
    }
    assert_eq!(seen_scenes.len(), 3);
}

#[test]
fn settle_tips_records_at_most_one_told_mark_per_conversation_on_goodbye_turn() {
    let (_dir, workspace) = world();
    let entered = enter(&workspace, "copan", None, Some(false));
    thorns::clear(&workspace.connection, &entered.village_id, &["plaza"]);
    let world_before = look_around(&workspace);
    let village = world_before
        .villages
        .iter()
        .find(|v| v.id == entered.village_id)
        .unwrap();
    let guide = role(village, "guide");
    let chat = talk(&workspace, &village.id, &guide.id);

    let replies = workspace.config.behavioral_shaping().visits.guide_replies;
    for i in 1..=replies {
        exchange(&workspace, &chat, &format!("t-once-{i}"), "Hola", "");
    }
    let after_goodbye = look_around(&workspace);
    let told_count_after_goodbye = after_goodbye
        .overland
        .places
        .iter()
        .filter(|p| p.told.is_some())
        .count();
    assert_eq!(told_count_after_goodbye, 1);

    // Extra Staying replies in the same conversation must NOT create additional `?` marks.
    for extra in 1..=2 {
        exchange(
            &workspace,
            &chat,
            &format!("t-stay-{extra}"),
            "Sí, gracias",
            "",
        );
        let snap = look_around(&workspace);
        let count = snap
            .overland
            .places
            .iter()
            .filter(|p| p.told.is_some())
            .count();
        assert_eq!(
            count, 1,
            "Staying turn {extra} must not create a second told mark"
        );
    }
}

#[test]
fn planting_a_wilderness_flag_casts_least_met_travelers_and_grows_reach_as_they_clear() {
    let (_dir, workspace) = world();
    let planted = plant_flag(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        PlantFlagInput {
            lat: 15.20,
            lon: -88.40,
            land: Some("jungle".into()),
            high: Some(0.2),
            sea_dx: None,
            sea_dy: None,
            sea_near: None,
            river: Some(3),
            language_id: None,
            variety_id: None,
        },
    )
    .unwrap();
    let flag_village = planted
        .snapshot
        .villages
        .iter()
        .find(|v| v.id == planted.village_id)
        .unwrap();
    assert_eq!(flag_village.kind, "flag");
    assert_eq!(flag_village.template_id, "wilderness-camp");
    assert_eq!(flag_village.npcs.len(), 3);
    assert!(flag_village.npcs.iter().all(|n| n.within_reach));

    // Opening a conversation with a wilderness traveler must work without looking up a bundled region.
    let opened = crate::world::villagers::open_npc_conversation(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        &flag_village.id,
        &flag_village.npcs[0].id,
        false,
        None,
    )
    .expect("wilderness traveler conversation should open cleanly");
    assert!(!opened.conversation_id.is_empty());

    // Individual understood replies already nudge reach (45 -> 75 km on a non-heart camp,
    // floored at REACH_LANDING_KM = 75 km on a standalone heart camp), and freeing 1, 2, then 3
    // campers grows flag reach 105 -> 135 -> 165 km and names the flag.
    let learner = crate::world::store::learner_id(&workspace.connection).unwrap();
    workspace
        .connection
        .execute(
            "INSERT INTO village_dewdrops(learner_id,village_id,npc_id,conversation_id,source_kind,source_id,slot_id,policy_id)
             VALUES(?1,?2,?3,?4,'understood','t1','camp-a','test')",
            rusqlite::params![
                learner,
                flag_village.id,
                flag_village.npcs[0].id,
                opened.conversation_id
            ],
        )
        .unwrap();
    let after_one_reply = look_around(&workspace);
    let spot_one = after_one_reply
        .overland
        .places
        .iter()
        .find(|p| p.id == flag_village.region_id)
        .unwrap();
    assert!((spot_one.reach_km - 75.0).abs() < 1e-6);

    let mut expected_reaches = [105.0_f64, 135.0, 165.0].into_iter();
    for slot_id in ["camp-a", "camp-b", "camp-c"] {
        workspace
            .connection
            .execute(
                "UPDATE village_buildings SET tier=1 WHERE village_id=?1 AND slot_id=?2",
                rusqlite::params![flag_village.id, slot_id],
            )
            .unwrap();
        let snap = look_around(&workspace);
        let spot = snap
            .overland
            .places
            .iter()
            .find(|p| p.id == flag_village.region_id)
            .unwrap();
        let expected_km = expected_reaches.next().unwrap();
        assert!(
            (spot.reach_km - expected_km).abs() < 1e-6,
            "after clearing {slot_id}, expected reach {expected_km} km, got {}",
            spot.reach_km
        );
        assert_ne!(spot.name, "Wilderness");
    }

    // A second flag in the same biome avoids repeating the first flag's travelers.
    let second = plant_flag(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        PlantFlagInput {
            lat: 15.90,
            lon: -87.90,
            land: Some("jungle".into()),
            high: Some(0.2),
            sea_dx: None,
            sea_dy: None,
            sea_near: None,
            river: Some(2),
            language_id: None,
            variety_id: None,
        },
    )
    .unwrap();
    let slots_of = |vid: &str| -> std::collections::BTreeSet<String> {
        let raw: String = workspace
            .connection
            .query_row("SELECT flavor_json FROM villages WHERE id=?1", [vid], |r| {
                r.get(0)
            })
            .unwrap();
        let val: serde_json::Value = serde_json::from_str(&raw).unwrap();
        val["wildSlots"]
            .as_object()
            .unwrap()
            .values()
            .map(|v| v.as_str().unwrap().to_owned())
            .collect()
    };
    let first_set = slots_of(&planted.village_id);
    let second_set = slots_of(&second.village_id);
    assert_eq!(first_set.len(), 3);
    assert_eq!(second_set.len(), 3);
    assert!(
        first_set.is_disjoint(&second_set),
        "second flag should pick unvisited wild travelers: {first_set:?} vs {second_set:?}"
    );
}

#[test]
fn living_ring_fades_outermost_hold_respects_grace_and_never_loses_heart_or_buildings() {
    let (_dir, workspace) = world();
    let learner = crate::world::store::learner_id(&workspace.connection).unwrap();
    // Create heart (Copán) and neighbor (Suchitoto, ~100 km away -> same ring).
    let copan = enter(&workspace, "copan", None, Some(false));
    thorns::clear(&workspace.connection, &copan.village_id, &["plaza"]);
    let suchitoto = enter(&workspace, "suchitoto", None, Some(false));
    thorns::clear(&workspace.connection, &suchitoto.village_id, &["plaza"]);
    let snap0 = look_around(&workspace);
    assert_eq!(snap0.overland.rings.len(), 1);
    assert_eq!(snap0.overland.pace_days, 7);

    // Set timestamps to a fixed baseline day so we can test exact day offsets.
    let base = "2026-01-01T12:00:00.000Z";
    workspace
        .connection
        .execute("UPDATE village_dewdrops SET created_at=?1", [base])
        .unwrap();
    workspace
        .connection
        .execute(
            "DELETE FROM place_marks WHERE learner_id=?1 AND kind IN ('freed','lost')",
            [&learner],
        )
        .unwrap();
    workspace
        .connection
        .execute(
            "INSERT INTO place_marks(learner_id, place_id, kind, heart, created_at) VALUES(?1,'copan','freed',1,?2),(?1,'suchitoto','freed',0,?2)",
            rusqlite::params![learner, base],
        )
        .unwrap();

    // After 7 days (still within 1 grace day + 7-day pace), nothing is lost.
    settle_at(
        &workspace.connection,
        &learner,
        &workspace.config,
        Some("2026-01-08T12:00:00.000Z"),
    )
    .unwrap();
    let after_7 = crate::world::snapshot::read_world_snapshot(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
    )
    .unwrap();
    assert!(
        after_7
            .overland
            .places
            .iter()
            .find(|p| p.id == "suchitoto")
            .unwrap()
            .free
    );

    // After a full year (365 days), Suchitoto is lost, Copán (the heart) stays free, and Suchitoto's buildings are intact.
    settle_at(
        &workspace.connection,
        &learner,
        &workspace.config,
        Some("2027-01-01T12:00:00.000Z"),
    )
    .unwrap();
    let after_year = crate::world::snapshot::read_world_snapshot(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
    )
    .unwrap();
    let copan_spot = after_year
        .overland
        .places
        .iter()
        .find(|p| p.id == "copan")
        .unwrap();
    let suchitoto_spot = after_year
        .overland
        .places
        .iter()
        .find(|p| p.id == "suchitoto")
        .unwrap();
    assert!(copan_spot.free, "heart must never fall even after a year");
    assert!(!suchitoto_spot.free);
    assert!(suchitoto_spot.lost_at.is_some());
    let plaza_tier: u32 = workspace
        .connection
        .query_row(
            "SELECT tier FROM village_buildings WHERE village_id=?1 AND archetype_id='plaza'",
            [&suchitoto.village_id],
            |r| r.get(0),
        )
        .unwrap();
    assert!(plaza_tier > 0, "buildings must never be lost");

    // Pace 0 (Off) persists via set_ring_pace.
    let off = set_ring_pace(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        0,
    )
    .unwrap();
    assert_eq!(off.overland.pace_days, 0);
    assert_eq!(off.behavioral_state.ring_pace_days, 0);
}

#[test]
fn small_overland_villages_start_with_empty_lots_that_can_be_built_with_coins() {
    let (_dir, workspace) = world();
    let entered = enter(&workspace, "copan", None, Some(false));
    let village = entered
        .snapshot
        .villages
        .iter()
        .find(|v| v.id == entered.village_id)
        .unwrap();
    let empty_lots: Vec<_> = village
        .buildings
        .iter()
        .filter(|b| b.archetype_id == "lot")
        .collect();
    assert!(
        !empty_lots.is_empty(),
        "overland small village should start with empty buildable lots"
    );
    let lot_slot = empty_lots[0].slot_id.clone();
    let missing_arch = ["home", "cafe", "workshop", "garden"]
        .into_iter()
        .find(|arch| !village.buildings.iter().any(|b| b.archetype_id == *arch))
        .unwrap();

    // Grant coins and build on the empty lot.
    let learner = crate::world::store::learner_id(&workspace.connection).unwrap();
    workspace
        .connection
        .execute(
            "INSERT INTO currency_ledger(id,learner_id,delta,reason,source_kind,source_id,policy_id)
             VALUES('seed-coins',?1,200,'adjustment','transaction','seed-coins','open-book-town-v8')",
            [&learner],
        )
        .unwrap();
    let npc_count_before = village.npcs.len();
    let built = economy::build_on_lot(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        BuildOnLotInput {
            village_id: village.id.clone(),
            slot_id: lot_slot.clone(),
            archetype_id: missing_arch.into(),
            action_id: "build-lot-1".into(),
        },
    )
    .unwrap();
    let updated = built
        .snapshot
        .villages
        .iter()
        .find(|v| v.id == village.id)
        .unwrap();
    let built_slot = updated
        .buildings
        .iter()
        .find(|b| b.slot_id == lot_slot)
        .unwrap();
    assert_eq!(built_slot.archetype_id, missing_arch);
    assert_eq!(built_slot.tier, 1);
    assert_eq!(
        updated.npcs.len(),
        npc_count_before + 1,
        "constructing a building on an empty lot should move in its resident"
    );
}
