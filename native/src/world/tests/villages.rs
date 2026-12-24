//! Founding a village and the people in it.
use super::*;

#[test]
fn a_new_village_is_home_to_named_people_and_pays_the_stipend_once() {
    let (_dir, workspace) = world();
    let oaxaca = found(&workspace, "oaxaca-valley", None);
    assert_eq!(
        (oaxaca.language_id.as_str(), oaxaca.variety_id.as_str()),
        ("spanish", "spanish-mexico")
    );
    assert_eq!(oaxaca.buildings.len(), 6);
    let names: Vec<_> = oaxaca
        .npcs
        .iter()
        .map(|npc| npc.display_name.as_str())
        .collect();
    assert_eq!(names.len(), 3, "only people whose building stands");
    assert!(names.contains(&"Carmen") && names.contains(&"Mateo") && names.contains(&"Rosario"));
    assert_eq!(look_around(&workspace).coin_balance, 20);

    // Any language can be spoken anywhere, and its people are named in it.
    let kyoto = found(
        &workspace,
        "kyoto-lanes",
        Some(("arabic", "arabic-levantine")),
    );
    let keeper = role(&kyoto, "shopkeeper");
    assert_eq!(
        (
            keeper.display_name.as_str(),
            keeper.romanized_name.as_deref()
        ),
        ("سامي", Some("Sāmī"))
    );
    assert_eq!(look_around(&workspace).coin_balance, 20);
}

#[test]
fn villages_survive_reopening_the_workspace() {
    let (dir, workspace) = world();
    let village = found(&workspace, "galway-bay", None);
    drop(workspace);
    let reopened = Store::open(&dir.path().join("world.sqlite3")).unwrap();
    let snapshot = look_around(&reopened);
    assert_eq!(
        snapshot.active_village_id.as_deref(),
        Some(village.id.as_str())
    );
    assert_eq!(snapshot.villages[0].npcs.len(), 3);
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
    let first = talk(&workspace, &village.id, &keeper);
    assert_eq!(
        role(&first.snapshot.villages[0], "shopkeeper").display_name,
        "Carmen"
    );
    assert!(stock(&first.conversation_id).contains("Loaf of bread (15)"));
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
    assert!(stock(&again.conversation_id).contains("Market basket (42)"));

    say(&workspace, &again.conversation_id, "spoken");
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
fn villagers_exist_for_every_language_and_open_on_a_valid_scene() {
    let (_dir, workspace) = world();
    let regions = workspace.config.world_regions().regions.clone();
    for region in regions {
        let village = found(&workspace, &region.id, None);
        for npc in &village.npcs {
            let opened = talk(&workspace, &village.id, &npc.id);
            assert_eq!(opened.language_id, region.default_language);
            assert_eq!(opened.variety_id, region.default_variety);
        }
    }
}
