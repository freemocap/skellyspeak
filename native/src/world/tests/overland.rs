use super::*;
use crate::world::overland::{EnterPlaceInput, EnterPlaceResult, enter_place};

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

    // Mountain sight uses hillside-hamlet and kind="sight".
    let peak = enter(&workspace, "bus", Some("mountains"), Some(false));
    let sight = peak
        .snapshot
        .villages
        .iter()
        .find(|v| v.id == peak.village_id)
        .unwrap();
    assert_eq!(sight.template_id, "hillside-hamlet");
    assert_eq!(sight.kind, "sight");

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
