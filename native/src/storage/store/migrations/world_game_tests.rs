use super::*;

#[test]
fn every_supported_start_preserves_history_and_reaches_world_game_format() {
    for start in 45..=76 {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("workspace");
        let mut db = baseline(&path, true);
        if start > 45 {
            let steps = &STEPS[..(start - 45) as usize];
            run_chain(&mut db, 45, start, steps, steps.last().unwrap().validate).unwrap();
        }
        let awards = rows(&db, "effort_awards");
        let learner = rows(&db, "learner");
        drop(db);

        let store = Store::open(&path).unwrap();
        assert_eq!(version(&store.connection), SCHEMA_VERSION, "source {start}");
        assert_eq!(rows(&store.connection, "effort_awards"), awards);
        if start == 76 {
            assert_eq!(rows(&store.connection, "learner"), learner);
        }
        assert!(rows(&store.connection, "villages").is_empty());
        assert!(rows(&store.connection, "currency_ledger").is_empty());
        assert!(rows(&store.connection, "behavioral_state").is_empty());
    }
}

#[test]
fn world_game_migration_rolls_back_on_validation_failure_and_matches_schema() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = baseline(&dir.path().join("source"), true);
    run_chain(
        &mut db,
        45,
        76,
        &STEPS[..31],
        v76_standard_model_default::validate,
    )
    .unwrap();
    let before = rows(&db, "effort_awards");
    assert!(
        run_chain(&mut db, 76, 77, &STEPS[..32], |_| Err(AppError::new(
            ErrorCode::Storage,
            "Injected validation failure."
        )))
        .is_err()
    );
    assert_eq!(version(&db), 76);
    assert!(db.prepare("SELECT * FROM villages").is_err());
    assert_eq!(rows(&db, "effort_awards"), before);

    run_chain(&mut db, 76, 77, &STEPS[..32], v77_world_game::validate).unwrap();
    assert_eq!(version(&db), 77);
    assert!(rows(&db, "villages").is_empty());
    assert_eq!(rows(&db, "effort_awards"), before);
    assert_eq!(
        include_str!("v77_world_game.sql").replace("\r\n", "\n"),
        include_str!("../../schemas/world_game.sql").replace("\r\n", "\n")
    );
}

#[test]
fn currency_ledger_is_append_only_and_enforces_one_time_credit() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(&dir.path().join("workspace")).unwrap();
    let learner_id: String = store
        .connection
        .query_row("SELECT id FROM learner WHERE singleton=1", [], |r| r.get(0))
        .unwrap();
    store
        .connection
        .execute(
            "INSERT INTO currency_ledger(id,learner_id,delta,reason,source_kind,source_id,policy_id)
             VALUES('l1',?1,20,'onboarding_stipend','village_arrival','first-village','open-book-town-v1')",
            [&learner_id],
        )
        .unwrap();
    // Duplicate source credit is rejected.
    assert!(
        store
            .connection
            .execute(
                "INSERT INTO currency_ledger(id,learner_id,delta,reason,source_kind,source_id,policy_id)
                 VALUES('l2',?1,20,'onboarding_stipend','village_arrival','first-village','open-book-town-v1')",
                [&learner_id],
            )
            .is_err()
    );
    // Mutation is rejected by the append-only trigger.
    assert!(
        store
            .connection
            .execute("UPDATE currency_ledger SET delta=999 WHERE id='l1'", [])
            .is_err()
    );
}

/// A workspace of format 77 whose learner has this many coins, earned in two lines.
fn with_coins(path: &Path, coins: i64) -> Connection {
    let mut db = baseline(path, true);
    run_chain(&mut db, 45, 77, &STEPS[..32], v77_world_game::validate).unwrap();
    for (line, delta) in [("a", coins + 5), ("b", -5)] {
        db.execute(
            "INSERT INTO currency_ledger(id,learner_id,delta,reason,source_kind,source_id,policy_id)
             SELECT ?1,id,?2,'adjustment','transaction',?1,'open-book-town-v4' FROM learner",
            rusqlite::params![line, delta],
        )
        .unwrap();
    }
    db.execute(
        "INSERT INTO behavioral_state(learner_id,policy_id,onboarding_step) SELECT id,'open-book-town-v4','complete_first_upgrade' FROM learner",
        [],
    )
    .unwrap();
    db
}

#[test]
fn coins_and_what_they_built_stay_and_only_new_practice_counts() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = with_coins(&dir.path().join("source"), 67);
    db.execute_batch(
        "INSERT INTO villages(id,learner_id,region_id,template_id,name,language_id,variety_id,globe_lat,globe_lon,created_at)
         SELECT 'home',id,'oaxaca-valley','cozy-crossroads','Home','spanish','spanish-mexico',17,-96,'2026-01-01T00:00:00.000Z' FROM learner;
         INSERT INTO village_buildings(village_id,slot_id,archetype_id,tier) VALUES('home','corner-shop','shop',2);",
    )
    .unwrap();
    let kept = [
        "currency_ledger",
        "villages",
        "village_buildings",
        "effort_awards",
    ];
    let before = kept.map(|table| rows(&db, table));
    run_chain(&mut db, 77, 78, &STEPS[..33], v78_dewdrops::validate).unwrap();
    assert_eq!(kept.map(|table| rows(&db, table)), before);
    let (from, now): (String, String) = db
        .query_row(
            "SELECT counted_from,strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM practice_coins",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert!(from.as_str() > "2026-01-01T00:00:00.000Z" && from <= now);
    let step: String = db
        .query_row("SELECT onboarding_step FROM behavioral_state", [], |r| {
            r.get(0)
        })
        .unwrap();
    assert_eq!(step, "completed");
    assert!(rows(&db, "village_dewdrops").is_empty());
}

/// Whoever has no village yet starts counting with the first one.
#[test]
fn a_learner_without_a_village_has_nothing_counted_yet() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = with_coins(&dir.path().join("source"), 0);
    run_chain(&mut db, 77, 78, &STEPS[..33], v78_dewdrops::validate).unwrap();
    assert!(rows(&db, "practice_coins").is_empty());
}

#[test]
fn a_failed_upgrade_leaves_everything_as_it_was() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = with_coins(&dir.path().join("source"), 67);
    let before = rows(&db, "currency_ledger");
    assert!(
        run_chain(&mut db, 77, 78, &STEPS[..33], |_| Err(AppError::new(
            ErrorCode::Storage,
            "Injected validation failure."
        )))
        .is_err()
    );
    assert_eq!((version(&db), rows(&db, "currency_ledger")), (77, before));
    assert!(db.prepare("SELECT * FROM village_dewdrops").is_err());
}

#[test]
fn dewdrops_are_never_changed_and_new_workspaces_have_the_same_tables() {
    assert_eq!(
        include_str!("v78_dewdrops.sql").replace("\r\n", "\n"),
        include_str!("../../schemas/village_dewdrops.sql").replace("\r\n", "\n")
    );
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(&dir.path().join("workspace")).unwrap();
    store
        .connection
        .execute_batch(
            "INSERT INTO villages(id,learner_id,region_id,template_id,name,language_id,variety_id,globe_lat,globe_lon)
             SELECT 'home',id,'oaxaca-valley','cozy-crossroads','Home','spanish','spanish-mexico',17,-96 FROM learner;
             INSERT INTO village_npcs(id,village_id,slot_id,template_npc_id,role,display_name,personality_seed)
             VALUES('guide','home','road-welcome','guide','guide','Itzel','');
             INSERT INTO village_dewdrops(learner_id,village_id,npc_id,conversation_id,source_kind,source_id,slot_id,policy_id)
             SELECT id,'home','guide','chat','understood','turn','central-plaza','policy' FROM learner;",
        )
        .unwrap();
    for change in [
        "UPDATE village_dewdrops SET slot_id='corner-shop'",
        // One reply is one drop.
        "INSERT INTO village_dewdrops(learner_id,village_id,npc_id,conversation_id,source_kind,source_id,slot_id,policy_id)
         SELECT learner_id,village_id,npc_id,conversation_id,source_kind,source_id,slot_id,policy_id FROM village_dewdrops",
    ] {
        assert!(store.connection.execute(change, []).is_err(), "{change}");
    }
}

#[test]
fn what_is_done_by_saying_it_has_a_place_of_its_own() {
    assert_eq!(
        include_str!("v79_deeds.sql").replace("\r\n", "\n"),
        include_str!("../../schemas/village_deeds.sql").replace("\r\n", "\n")
    );
    let dir = tempfile::tempdir().unwrap();
    let mut db = with_coins(&dir.path().join("source"), 67);
    run_chain(&mut db, 77, 78, &STEPS[..33], v78_dewdrops::validate).unwrap();
    db.execute_batch(
        "INSERT INTO villages(id,learner_id,region_id,template_id,name,language_id,variety_id,globe_lat,globe_lon)
         SELECT 'home',id,'oaxaca-valley','cozy-crossroads','Home','spanish','spanish-mexico',17,-96 FROM learner;
         INSERT INTO village_npcs(id,village_id,slot_id,template_npc_id,role,display_name,personality_seed,friendship_xp)
         VALUES('mateo','home','central-plaza','greeter-neighbor','neighbor','Mateo','',53);
         INSERT INTO village_inventory(id,learner_id,village_id,item_id,quantity,purchase_mode)
         SELECT 'loaf',id,'home','warm-loaf',2,'target_language' FROM learner;",
    )
    .unwrap();
    let kept = [
        "currency_ledger",
        "village_npcs",
        "village_inventory",
        "village_wishes",
        "practice_coins",
    ];
    let before = kept.map(|table| rows(&db, table));
    assert!(
        run_chain(&mut db, 78, 79, &STEPS[..34], |_| Err(AppError::new(
            ErrorCode::Storage,
            "Injected validation failure."
        )))
        .is_err()
    );
    assert_eq!(version(&db), 78);
    assert!(db.prepare("SELECT * FROM village_deeds").is_err());
    run_chain(&mut db, 78, 79, &STEPS[..34], v79_deeds::validate).unwrap();
    assert_eq!(kept.map(|table| rows(&db, table)), before);
    assert!(rows(&db, "village_visits").is_empty() && rows(&db, "village_deeds").is_empty());
    for (kind, taken) in [("gift", true), ("gift", false), ("theft", false)] {
        let written = db.execute(
            "INSERT INTO village_deeds(learner_id,village_id,npc_id,conversation_id,turn_id,kind,item_id,words)
             SELECT id,'home','mateo','chat','turn',?1,'warm-loaf','pan' FROM learner",
            [kind],
        );
        assert_eq!(written.is_ok(), taken, "{kind}");
    }
}

#[test]
fn what_was_heard_is_kept_with_the_message() {
    assert_eq!(
        include_str!("v80_heard.sql").replace("\r\n", "\n"),
        include_str!("../../schemas/village_heard.sql").replace("\r\n", "\n")
    );
    let dir = tempfile::tempdir().unwrap();
    let mut db = with_coins(&dir.path().join("source"), 67);
    run_chain(&mut db, 77, 79, &STEPS[..34], v79_deeds::validate).unwrap();
    db.execute_batch(
        "INSERT INTO villages(id,learner_id,region_id,template_id,name,language_id,variety_id,globe_lat,globe_lon)
         SELECT 'home',id,'oaxaca-valley','cozy-crossroads','Home','spanish','spanish-mexico',17,-96 FROM learner;
         INSERT INTO village_npcs(id,village_id,slot_id,template_npc_id,role,display_name,personality_seed,friendship_xp)
         VALUES('mateo','home','central-plaza','greeter-neighbor','neighbor','Mateo','',53);
         INSERT INTO village_deeds(learner_id,village_id,npc_id,conversation_id,turn_id,kind,item_id,words,done_at)
         SELECT id,'home','mateo','chat','turn','gift','warm-loaf','pan','2026-12-25T10:00:00.000Z' FROM learner;",
    )
    .unwrap();
    let kept = ["village_npcs", "village_deeds", "village_visits", "turns"];
    let before = kept.map(|table| rows(&db, table));
    assert!(
        run_chain(&mut db, 79, 80, &STEPS[..35], |_| Err(AppError::new(
            ErrorCode::Storage,
            "Injected validation failure."
        )))
        .is_err()
    );
    assert_eq!(version(&db), 79);
    assert!(db.prepare("SELECT * FROM village_heard").is_err());
    run_chain(&mut db, 79, 80, &STEPS[..35], v80_heard::validate).unwrap();
    assert_eq!(kept.map(|table| rows(&db, table)), before);
    assert!(rows(&db, "village_heard").is_empty());
}

#[test]
fn overland_migration_backfills_seen_freed_and_heart_and_enforces_append_only() {
    assert_eq!(
        include_str!("v81_overland.sql").replace("\r\n", "\n"),
        include_str!("../../schemas/overland.sql").replace("\r\n", "\n")
    );
    let dir = tempfile::tempdir().unwrap();
    let mut db = with_coins(&dir.path().join("source"), 67);
    run_chain(&mut db, 77, 80, &STEPS[..35], v80_heard::validate).unwrap();
    db.execute_batch(
        "INSERT INTO villages(id,learner_id,region_id,template_id,name,language_id,variety_id,globe_lat,globe_lon,created_at)
         SELECT 'older',id,'oaxaca-valley','cozy-crossroads','Older','spanish','spanish-mexico',17,-96,'2026-01-01T00:00:00.000Z' FROM learner;
         INSERT INTO village_buildings(village_id,slot_id,archetype_id,tier) VALUES('older','central-plaza','plaza',1);
         INSERT INTO villages(id,learner_id,region_id,template_id,name,language_id,variety_id,globe_lat,globe_lon,created_at)
         SELECT 'newer',id,'granada-coast','harbor-cove','Newer','spanish','spanish-spain',36,-3,'2026-02-01T00:00:00.000Z' FROM learner;
         INSERT INTO village_buildings(village_id,slot_id,archetype_id,tier) VALUES('newer','central-plaza','plaza',0);
         INSERT INTO village_npcs(id,village_id,slot_id,template_npc_id,role,display_name,personality_seed)
         VALUES('mateo','older','central-plaza','greeter-neighbor','neighbor','Mateo','');",
    )
    .unwrap();
    let kept = ["currency_ledger", "village_buildings", "village_heard"];
    let before = kept.map(|table| rows(&db, table));
    assert!(
        run_chain(&mut db, 80, 81, &STEPS[..36], |_| Err(AppError::new(
            ErrorCode::Storage,
            "Injected validation failure."
        )))
        .is_err()
    );
    assert_eq!(version(&db), 80);
    assert!(db.prepare("SELECT * FROM place_marks").is_err());

    run_chain(&mut db, 80, 81, &STEPS[..36], v81_overland::validate).unwrap();
    assert_eq!(version(&db), 81);
    assert_eq!(kept.map(|table| rows(&db, table)), before);

    // Defaults applied to existing rows.
    let (kind, seed): (String, i64) = db
        .query_row(
            "SELECT kind, seed FROM villages WHERE id='older'",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert_eq!((kind.as_str(), seed), ("village", 0));

    let (look_json, voice, romanized): (String, String, String) = db
        .query_row(
            "SELECT look_json, voice, romanized_name FROM village_npcs WHERE id='mateo'",
            [],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .unwrap();
    assert_eq!(
        (look_json.as_str(), voice.as_str(), romanized.as_str()),
        ("", "", "")
    );

    // Backfilled place_marks: older is seen+freed and heart=1; newer is seen and heart=0.
    let marks: Vec<(String, String, i64)> = db
        .prepare("SELECT place_id, kind, heart FROM place_marks ORDER BY sequence")
        .unwrap()
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .unwrap()
        .collect::<rusqlite::Result<Vec<_>>>()
        .unwrap();
    assert_eq!(
        marks,
        vec![
            ("oaxaca-valley".to_owned(), "seen".to_owned(), 1),
            ("granada-coast".to_owned(), "seen".to_owned(), 0),
            ("oaxaca-valley".to_owned(), "freed".to_owned(), 1),
        ]
    );

    // Append-only trigger rejects updates.
    assert!(
        db.execute(
            "UPDATE place_marks SET kind='lost' WHERE place_id='oaxaca-valley'",
            []
        )
        .is_err()
    );
}

#[test]
fn how_fast_rings_fade_is_added_beside_everything_that_is_there() {
    assert_eq!(
        include_str!("v82_ring_pace.sql").replace("\r\n", "\n"),
        include_str!("../../schemas/ring_pace.sql").replace("\r\n", "\n")
    );
    let dir = tempfile::tempdir().unwrap();
    let mut db = with_coins(&dir.path().join("source"), 67);
    run_chain(&mut db, 77, 81, &STEPS[..36], v81_overland::validate).unwrap();
    let kept = ["currency_ledger", "villages", "place_marks"];
    let before = kept.map(|table| rows(&db, table));
    assert!(
        run_chain(&mut db, 81, 82, &STEPS[..37], |_| Err(AppError::new(
            ErrorCode::Storage,
            "Injected validation failure."
        )))
        .is_err()
    );
    assert_eq!(version(&db), 81);
    let pace = "SELECT ring_pace_days FROM behavioral_state";
    assert!(db.prepare(pace).is_err());
    run_chain(&mut db, 81, 82, &STEPS[..37], v82_ring_pace::validate).unwrap();
    assert_eq!(kept.map(|table| rows(&db, table)), before);
    let days: i64 = db.query_row(pace, [], |r| r.get(0)).unwrap();
    assert_eq!(days, 7);

    // Speeds for each language are only a new optional preference: not one record changes.
    let learner = rows(&db, "learner");
    assert!(
        run_chain(&mut db, 82, 83, &STEPS[..38], |_| Err(AppError::new(
            ErrorCode::Storage,
            "Injected validation failure."
        )))
        .is_err()
    );
    assert_eq!(version(&db), 82);
    run_chain(&mut db, 82, 83, &STEPS[..38], v82_ring_pace::validate).unwrap();
    assert_eq!(rows(&db, "learner"), learner);
    assert_eq!(kept.map(|table| rows(&db, table)), before);
}

/// Whoever has talked already goes on at the level they were at, and nothing else changes.
#[test]
fn where_somebody_stands_is_carried_over_from_their_last_talk() {
    assert_eq!(
        include_str!("v84_pacing.sql").replace("\r\n", "\n"),
        include_str!("../../schemas/pacing.sql").replace("\r\n", "\n")
    );
    let dir = tempfile::tempdir().unwrap();
    let mut db = with_coins(&dir.path().join("source"), 67);
    run_chain(&mut db, 77, 83, &STEPS[..38], v82_ring_pace::validate).unwrap();
    db.execute_batch(
        "INSERT INTO personas(id,learner_id,language_id,revision,details)
         SELECT spoken.value,learner.id,spoken.value,1,'{}' FROM learner,json_each('[\"spanish\",\"arabic\"]') AS spoken;
         INSERT INTO contacts(id,learner_id,persona_id,archived,revision) SELECT id,learner_id,id,0,1 FROM personas;",
    )
    .unwrap();
    for (id, language, variety, level, spoken) in [
        ("old", "spanish", "spanish-mexico", "beginner", true),
        ("new", "spanish", "spanish-spain", "advanced", true),
        ("empty", "arabic", "arabic-levantine", "fluent", false),
    ] {
        db.execute(
            "INSERT INTO conversations(id,contact_id,language_id,title,archived,revision,last_used)
             VALUES(?1,?2,?2,'Talk',0,1,(SELECT COALESCE(MAX(last_used),0)+1 FROM conversations))",
            [id, language],
        )
        .unwrap();
        db.execute(
            "INSERT INTO conversation_settings(conversation_id,settings,revision)
             VALUES(?1,json_object('varietyId',?2,'difficulty',?3),1)",
            [id, variety, level],
        )
        .unwrap();
        if spoken {
            db.execute(
                "INSERT INTO turns(id,conversation_id,state,paused,profile_revision,credential_id,route,model,context)
                 VALUES(?1,?1,'completed',0,1,'credential','hosted','model','{}')",
                [id],
            )
            .unwrap();
            db.execute(
                "INSERT INTO messages(id,conversation_id,turn_id,sequence,role,text) VALUES(?1,?1,?1,1,'user','Hola')",
                [id],
            )
            .unwrap();
        }
    }
    let kept = ["currency_ledger", "learner", "conversations", "messages"];
    let before = kept.map(|table| rows(&db, table));
    assert!(
        run_chain(&mut db, 83, 84, &STEPS[..39], |_| Err(AppError::new(
            ErrorCode::Storage,
            "Injected validation failure."
        )))
        .is_err()
    );
    assert_eq!(version(&db), 83);
    assert!(db.prepare("SELECT * FROM pacing_moves").is_err());
    run_chain(&mut db, 83, 84, &STEPS[..39], v84_pacing::validate).unwrap();
    assert_eq!(kept.map(|table| rows(&db, table)), before);
    let stands: Vec<(String, String, String, u32)> = db
        .prepare("SELECT language_id,variety_id,side,step FROM pacing_moves ORDER BY sequence")
        .unwrap()
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap();
    let spanish = |side: &str, step| {
        (
            "spanish".to_owned(),
            "spanish-spain".to_owned(),
            side.to_owned(),
            step,
        )
    };
    assert_eq!(
        stands,
        [spanish("understanding", 3), spanish("speaking", 2)]
    );
    assert!(rows(&db, "pacing_choices").is_empty());
}
