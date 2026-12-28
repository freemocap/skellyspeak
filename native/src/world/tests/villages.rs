//! Founding a village and the people in it.
use super::*;

#[test]
fn a_new_village_is_home_to_named_people_and_starts_with_nothing() {
    let (_dir, workspace) = world();
    let oaxaca = found(&workspace, "oaxaca-valley", None);
    assert_eq!(
        (oaxaca.language_id.as_str(), oaxaca.variety_id.as_str()),
        ("spanish", "spanish-mexico")
    );
    assert_eq!(oaxaca.buildings.len(), 7);
    let names: Vec<_> = oaxaca
        .npcs
        .iter()
        .map(|npc| npc.display_name.as_str())
        .collect();
    assert_eq!(names.len(), 7, "everybody, stuck or not");
    for name in [
        "Itzel", "Carmen", "Mateo", "Rosario", "Diego", "Xóchitl", "Aurelio",
    ] {
        assert!(names.contains(&name), "{name}");
    }
    assert_eq!(look_around(&workspace).coin_balance, 0);

    // Another open language can be spoken there, and its people are named in it.
    let coast = found(
        &workspace,
        "andalusia-coast",
        Some(("arabic", "arabic-levantine")),
    );
    let keeper = role(&coast, "shopkeeper");
    assert_eq!(
        (
            keeper.display_name.as_str(),
            keeper.romanized_name.as_deref()
        ),
        ("سامي", Some("Sāmī"))
    );
}

#[test]
fn villages_survive_reopening_the_workspace() {
    let (dir, workspace) = world();
    let village = found(&workspace, "andalusia-coast", None);
    drop(workspace);
    let reopened = Store::open(&dir.path().join("world.sqlite3")).unwrap();
    let snapshot = look_around(&reopened);
    assert_eq!(
        snapshot.active_village_id.as_deref(),
        Some(village.id.as_str())
    );
    assert_eq!(snapshot.villages[0].npcs.len(), 7);
}

#[test]
fn unknown_places_and_mismatched_varieties_are_refused() {
    let (_dir, workspace) = world();
    let attempt = |region: &str, language: Option<&str>, variety: Option<&str>| {
        store::create_village(
            &workspace.connection,
            &workspace.session_id,
            &workspace.config,
            CreateVillageInput {
                region_id: region.into(),
                template_id: None,
                name: None,
                language_id: language.map(Into::into),
                variety_id: variety.map(Into::into),
                flavor: None,
            },
        )
    };
    assert!(attempt("nowhere", None, None).is_err());
    assert!(attempt("oaxaca-valley", Some("spanish"), Some("japanese-japan")).is_err());
    for (region, language) in [
        ("kyoto-lanes", None),
        ("oaxaca-valley", Some("japanese")),
        ("kyoto-lanes", Some("spanish")),
    ] {
        assert_eq!(
            attempt(region, language, None).unwrap_err().message,
            "That place is not open yet."
        );
    }
    assert!(
        store::set_active_village(
            &workspace.connection,
            &workspace.session_id,
            &workspace.config,
            "missing-village",
        )
        .is_err()
    );
}

#[test]
fn a_villager_follows_the_village_until_the_first_words_are_said() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let keeper = role(&village, "shopkeeper").id.clone();
    let scene = |conversation: &str| -> crate::model::PracticeSettings {
        let raw: String = workspace
            .connection
            .query_row(
                "SELECT settings FROM conversation_settings WHERE conversation_id=?1",
                [conversation],
                |r| r.get(0),
            )
            .unwrap();
        serde_json::from_str(&raw).unwrap()
    };
    let stock = |conversation: &str| match scene(conversation).direction.topic {
        Some(crate::conversations::direction::TopicChoice::Custom { text }) => text,
        other => panic!("expected a scene, got {other:?}"),
    };
    // A workspace from before residents had names keeps its villagers' identities.
    workspace
        .connection
        .execute(
            "UPDATE village_npcs SET display_name='Market Keeper' WHERE id=?1",
            [&keeper],
        )
        .unwrap();
    let met = talk(&workspace, &village.id, &keeper);
    assert_eq!(
        role(&met.snapshot.villages[0], "shopkeeper").display_name,
        "Carmen"
    );
    let first = talk(&workspace, &village.id, &keeper);
    assert_eq!(first.conversation_id, met.conversation_id);
    assert!(stock(&first.conversation_id).contains("Loaf of bread (8)"));
    assert!(!stock(&first.conversation_id).contains("Market basket"));

    workspace
        .connection
        .execute(
            "UPDATE village_buildings SET tier=2 WHERE archetype_id='shop'",
            [],
        )
        .unwrap();
    let again = talk(&workspace, &village.id, &keeper);
    assert_eq!(again.conversation_id, first.conversation_id);
    assert!(!again.started);
    assert!(stock(&again.conversation_id).contains("Market basket (21)"));

    greet(&workspace, &again.conversation_id, "spoken");
    workspace
        .connection
        .execute(
            "UPDATE village_buildings SET tier=3 WHERE archetype_id='shop'",
            [],
        )
        .unwrap();
    let later = talk(&workspace, &village.id, &keeper);
    assert!(later.started);
    assert!(!stock(&later.conversation_id).contains("Festival banner"));
}

/// Villages founded before their layout had a welcome center get one, with its guide.
#[test]
fn a_village_gains_the_places_its_layout_has_gained() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let db = &workspace.connection;
    db.execute("DELETE FROM village_npcs WHERE role='guide'", [])
        .unwrap();
    db.execute(
        "DELETE FROM village_buildings WHERE archetype_id='welcome'",
        [],
    )
    .unwrap();
    db.execute(
        "UPDATE village_buildings SET tier=2 WHERE archetype_id='shop'",
        [],
    )
    .unwrap();
    let after = look_around(&workspace);
    let after = &after.villages[0];
    assert_eq!(after.id, village.id);
    let tier = |place: &str| {
        after
            .buildings
            .iter()
            .find(|building| building.archetype_id == place)
            .unwrap()
            .tier
    };
    assert_eq!((tier("welcome"), tier("shop"), tier("cafe")), (1, 2, 0));
    assert_eq!(role(after, "guide").display_name, "Itzel");
}

/// Speaking first is enough: the chat has introduced them under that name.
#[test]
fn whoever_has_spoken_keeps_the_name_they_spoke_under() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let keeper = role(&village, "shopkeeper").id.clone();
    let chat = talk(&workspace, &village.id, &keeper);
    workspace
        .connection
        .execute(
            "INSERT INTO conversation_openings(conversation_id,opening) VALUES(?1,'{}')",
            [&chat.conversation_id],
        )
        .unwrap();
    greet(&workspace, &chat.conversation_id, "hello");
    // As if they had moved in before the bundled content gave them another name.
    workspace
        .connection
        .execute(
            "UPDATE village_npcs SET display_name='Market Keeper' WHERE id=?1",
            [&keeper],
        )
        .unwrap();
    let again = talk(&workspace, &village.id, &keeper);
    assert!(again.started);
    assert_eq!(
        role(&again.snapshot.villages[0], "shopkeeper").display_name,
        "Market Keeper"
    );
}

#[test]
fn settled_open_world_performs_no_database_writes() {
    let (_dir, workspace) = world();
    let _ = found(&workspace, "oaxaca-valley", None);
    let _ = look_around(&workspace);
    let before = workspace.connection.total_changes();
    let snapshot = look_around(&workspace);
    assert_eq!(snapshot.villages.len(), 1);
    assert_eq!(
        workspace.connection.total_changes(),
        before,
        "repeated open_world reads must not execute writes when nothing needs settling"
    );
    // So it can be looked at from a connection that cannot write.
    let reader = workspace.reader().unwrap();
    let seen = crate::world::snapshot::read_world_snapshot(
        &reader.connection,
        &reader.session_id,
        &reader.config,
    )
    .unwrap();
    assert_eq!(
        serde_json::to_value(seen).unwrap(),
        serde_json::to_value(snapshot).unwrap()
    );
}

#[test]
fn every_open_place_has_villagers_who_open_on_a_valid_scene() {
    let (_dir, workspace) = world();
    let world = workspace.config.world_regions().clone();
    let open: Vec<_> = world
        .regions
        .iter()
        .filter(|region| world.open(&region.default_language))
        .collect();
    // Every one of the twelve languages that villagers speak has a place of its own, and some have two.
    assert_eq!(open.len(), 16);
    let spoken: std::collections::BTreeSet<_> =
        open.iter().map(|region| &region.default_language).collect();
    assert_eq!(spoken.len(), world.open_languages.len());
    for region in open {
        let village = found(&workspace, &region.id, None);
        assert_eq!(village.npcs.len(), 7);
        for npc in &village.npcs {
            let opened = talk(&workspace, &village.id, &npc.id);
            assert_eq!(opened.language_id, region.default_language);
            assert_eq!(opened.variety_id, region.default_variety);
        }
    }
}
