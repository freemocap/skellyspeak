use super::*;

#[path = "blob_reference_tests.rs"]
mod blob_references;
#[path = "standard_model_default_tests.rs"]
mod standard_model_default;
#[path = "world_game_tests.rs"]
mod world_game;

#[path = "assessment_tests.rs"]
mod assessment;
#[path = "execution_tests.rs"]
mod execution;
#[path = "graph_assessment_tests.rs"]
mod graph_assessments;
#[path = "graph_audio_tests.rs"]
mod graph_audio;
#[path = "graph_audio_delivery_tests.rs"]
mod graph_audio_delivery;
#[path = "graph_publication_tests.rs"]
mod graph_publication;
#[path = "graph_reply_role_tests.rs"]
mod graph_reply_roles;
#[path = "graph_reply_source_tests.rs"]
mod graph_reply_sources;
#[path = "graph_runtime_tests.rs"]
mod graph_runtime;
#[path = "graph_transport_tests.rs"]
mod graph_transport;
#[path = "reading_preload_tests.rs"]
mod reading_preload;
#[path = "skill_direction_tests.rs"]
mod skill_direction;
#[path = "speech_default_tests.rs"]
mod speech_default;
#[path = "speech_fidelity_tests.rs"]
mod speech_fidelity;
#[path = "speech_reliability_tests.rs"]
mod speech_reliability;
#[path = "streak_tests.rs"]
mod streaks;
#[path = "turn_owner_tests.rs"]
mod turn_owner;

fn baseline(path: &Path, extras: bool) -> Connection {
    let db = Connection::open(path).unwrap();
    db.execute_batch(BASELINE).unwrap();
    db.execute_batch(r#"INSERT INTO ai_config VALUES(1,1,'fixture','fixture',
        '{"transcription":{"model":"fixture"},"speech":{"model":"fixture"}}',
        0,'hosted',NULL,'',NULL,'{"baseUrl":"http://127.0.0.1:8765/v1","bearerAuth":true}','chat_model');"#).unwrap();
    if extras {
        db.execute_batch(OPTIONAL_BASELINE).unwrap();
    }
    let preferences = serde_json::json!({
        "theme":"dark", "appearance":{"palette":"warm"},
        "explanationLanguage":"english",
        "explanationVarietyId":"english-united-states",
        "interfaceLocale":"english", "targetVarieties":{}, "myLanguages":["spanish"],
        "textSize":95,"textSpacing":1,"highContrast":false,
        "onboarding":"completed","onboardingRequired":false,"onboardingHelp":false
    });
    db.execute(
        "INSERT INTO learner VALUES('learner',1,'Retained learner',7,?1)",
        [preferences.to_string()],
    )
    .unwrap();
    db.execute_batch(
        "INSERT INTO saved_topics VALUES('topic','保留 café');
        INSERT INTO effort_awards(id,dimension,source_id,language_id,variety_id,policy,claimed)
        VALUES('award','practice_attempts','attempt','spanish','fixture','original-policy',1);
        INSERT INTO reading_attempts VALUES('reading','{\"request_id\":\"retained\"}');
        UPDATE metadata SET revision=19;",
    )
    .unwrap();
    db
}

/// The workspace of `baseline` as each step of the chain leaves it. The chain is walked once for all tests together, so
/// every step is taken from the format right before it and checked by itself. Nothing walks there from older formats.
fn formats() -> &'static [Vec<u8>] {
    static FORMATS: std::sync::OnceLock<Vec<Vec<u8>>> = std::sync::OnceLock::new();
    FORMATS.get_or_init(|| {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("workspace");
        drop(baseline(&path, true));
        let mut formats = vec![std::fs::read(&path).unwrap()];
        for (taken, step) in (1..).zip(STEPS) {
            let mut db = Connection::open(&path).unwrap();
            run_chain(&mut db, step.from, step.from + 1, &STEPS[..taken], noop).unwrap();
            drop(db);
            formats.push(std::fs::read(&path).unwrap());
        }
        formats
    })
}

/// A workspace of one format, in a file of its own: where the test of the next step begins.
fn at(path: &Path, format: i32) -> Connection {
    std::fs::write(path, &formats()[(format - MIN_VERSION) as usize]).unwrap();
    Connection::open(path).unwrap()
}

fn version(db: &Connection) -> i32 {
    db.pragma_query_value(None, "user_version", |r| r.get(0))
        .unwrap()
}

#[test]
fn level_receipts_are_added_empty_and_roll_back_on_final_validation_failure() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = at(&dir.path().join("db"), 46);
    let before = rows(&db, "effort_awards");
    assert!(
        run_chain(&mut db, 46, 47, &STEPS[..2], |_| Err(AppError::new(
            ErrorCode::Storage,
            "Fixture validation failure."
        )))
        .is_err()
    );
    assert_eq!(version(&db), 46);
    assert!(db.prepare("SELECT * FROM skill_level_events").is_err());
    assert_eq!(rows(&db, "effort_awards"), before);
    run_chain(&mut db, 46, 47, &STEPS[..2], validate_47).unwrap();
    assert!(rows(&db, "skill_level_events").is_empty());
    assert_eq!(rows(&db, "effort_awards"), before);
}

fn rows(db: &Connection, table: &str) -> Vec<Vec<rusqlite::types::Value>> {
    let mut statement = db
        .prepare(&format!("SELECT * FROM {table} ORDER BY rowid"))
        .unwrap();
    let count = statement.column_count();
    statement
        .query_map([], |row| (0..count).map(|i| row.get(i)).collect())
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap()
}

#[test]
fn the_whole_chain_preserves_history_settings_and_has_a_recovery_copy() {
    for extras in [false, true] {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("workspace.sqlite3");
        let db = baseline(&path, extras);
        if extras {
            db.execute_batch(
                "UPDATE voice_playback SET rate=1.5;
                UPDATE microphone_selection SET device='Chosen microphone';
                INSERT INTO skill_choices VALUES('spanish',3,NULL,'[]');
                INSERT INTO inference_executions(id,task,state,metadata)
                VALUES('execution','speech','succeeded','{\"request_id\":\"request\"}');",
            )
            .unwrap();
        }
        let mut tables = vec![
            "learner",
            "saved_topics",
            "effort_awards",
            "reading_attempts",
        ];
        if extras {
            tables.extend(["voice_playback", "microphone_selection", "skill_choices"]);
        }
        let original: Vec<_> = tables.iter().map(|table| rows(&db, table)).collect();
        drop(db);
        let store = Store::open(&path).unwrap();
        assert_eq!(version(&store.connection), SCHEMA_VERSION);
        assert_eq!(store.snapshot().unwrap().learner.name, "Retained learner");
        for (table, expected) in tables.iter().zip(&original) {
            let mut actual = rows(&store.connection, table);
            if *table == "learner" {
                if let rusqlite::types::Value::Text(raw) = &mut actual[0][4] {
                    let mut value: serde_json::Value = serde_json::from_str(raw).unwrap();
                    assert_eq!(
                        value.as_object_mut().unwrap().remove("execution").unwrap(),
                        // Format 47 captured the then-current policy. Later fresh
                        // defaults must not rewrite saved learner preferences.
                        serde_json::json!({"assessment":"automatic", "replyBrief":"on_demand", "reading":"on_demand"})
                    );
                    *raw = value.to_string();
                } else {
                    panic!("preferences must remain JSON text");
                }
            }
            assert_eq!(&actual, expected, "{table}");
        }
        // Nothing is made up for the time before.
        for table in [
            "skill_level_events",
            "streak_days",
            "graph_engines",
            "conversation_graph_effects",
            "conversation_graph_publications",
            "villages",
            "currency_ledger",
        ] {
            assert!(rows(&store.connection, table).is_empty(), "{table}");
        }
        let words = "SELECT EXISTS(SELECT 1 FROM reading_dictionary)";
        assert!(
            store
                .connection
                .query_row(words, [], |r| r.get::<_, bool>(0))
                .unwrap()
        );
        let backups: Vec<_> = std::fs::read_dir(dir.path().join("migration-backups"))
            .unwrap()
            .map(|entry| entry.unwrap().path())
            .collect();
        assert_eq!(backups.len(), 1);
        let copy = Connection::open(&backups[0]).unwrap();
        assert_eq!(version(&copy), 45);
        for (table, expected) in tables.iter().zip(&original) {
            assert_eq!(&rows(&copy, table), expected);
        }
        drop(store);
        drop(Store::open(&path).unwrap());
        assert_eq!(
            std::fs::read_dir(dir.path().join("migration-backups"))
                .unwrap()
                .count(),
            1
        );
    }
}

#[test]
fn an_upgraded_workspace_is_like_a_new_one_and_later_choices_stay() {
    let dir = tempfile::tempdir().unwrap();
    let old = dir.path().join("old.sqlite3");
    let choose = "UPDATE ai_config SET audio_settings=json_set(audio_settings,'$.speech.model','eleven_v3'),revision=revision+1";
    baseline(&old, true).execute(choose, []).unwrap();
    let upgraded = Store::open(&old).unwrap();
    let fresh = Store::open(&dir.path().join("fresh.sqlite3")).unwrap();
    let objects = |db: &Connection| {
        db.prepare("SELECT type,name,sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY name")
            .unwrap()
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?.replace("\r\n", "\n"),
                ))
            })
            .unwrap()
            .collect::<rusqlite::Result<Vec<_>>>()
            .unwrap()
    };
    assert_eq!(objects(&upgraded.connection), objects(&fresh.connection));
    // The model that was the default then has become the one of today. Chosen again, it stays.
    let model = speech_fidelity::speech_model;
    assert_eq!(model(&upgraded.connection), model(&fresh.connection));
    upgraded.connection.execute(choose, []).unwrap();
    let chosen = rows(&upgraded.connection, "ai_config");
    drop(upgraded);
    let reopened = Store::open(&old).unwrap();
    assert_eq!(rows(&reopened.connection, "ai_config"), chosen);
}

#[test]
fn invalid_sources_and_backup_failure_leave_the_original_untouched() {
    for damage in [
        "PRAGMA user_version=44",
        "PRAGMA user_version=999",
        "PRAGMA application_id=42",
        "DROP TRIGGER revision_link_update",
        "ALTER TABLE reward_settings ADD COLUMN unrecognized TEXT",
        "INSERT INTO contacts VALUES('bad','missing','missing',0,1)",
        "",
    ] {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("workspace.sqlite3");
        let db = baseline(&path, true);
        db.pragma_update(None, "foreign_keys", false).unwrap();
        db.execute_batch(damage).unwrap();
        if damage.is_empty() {
            std::fs::write(dir.path().join("migration-backups"), b"blocked").unwrap();
        }
        let old_version = version(&db);
        let expected = rows(&db, "learner");
        drop(db);
        assert!(Store::open(&path).is_err(), "{damage}");
        let db = Connection::open(&path).unwrap();
        assert_eq!(version(&db), old_version);
        assert_eq!(rows(&db, "learner"), expected);
    }
}

#[test]
fn invalid_product_json_rolls_back_before_startup_recovery() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("workspace.sqlite3");
    let db = baseline(&path, false);
    db.execute("UPDATE learner SET preferences='{}'", [])
        .unwrap();
    drop(db);
    let Err(error) = Store::open(&path) else {
        panic!("invalid preferences accepted")
    };
    assert_eq!(error.diagnostics.unwrap()["stage"], "validate_final");
    let db = Connection::open(&path).unwrap();
    assert_eq!(version(&db), 45);
    assert!(db.prepare("SELECT * FROM skill_choices").is_err());
}

fn add_column(db: &Connection) -> Result<()> {
    db.execute_batch("ALTER TABLE saved_topics ADD COLUMN extra TEXT;")?;
    Ok(())
}
fn second_step(db: &Connection) -> Result<()> {
    db.execute_batch("UPDATE saved_topics SET extra='filled';")?;
    Ok(())
}
fn noop(_: &Connection) -> Result<()> {
    Ok(())
}
fn fail(db: &Connection) -> Result<()> {
    db.execute_batch("UPDATE saved_topics SET extra='partial'; SELECT * FROM missing_table;")?;
    Ok(())
}

#[test]
fn multiple_steps_resume_from_each_version_without_replaying_committed_steps() {
    let steps = [
        Step {
            from: 45,
            apply: add_column,
            validate: noop,
        },
        Step {
            from: 46,
            apply: second_step,
            validate: noop,
        },
    ];
    for start in [45, 46] {
        let dir = tempfile::tempdir().unwrap();
        let mut db = baseline(&dir.path().join("db"), false);
        if start == 46 {
            add_column(&db).unwrap();
            db.pragma_update(None, "user_version", 46).unwrap();
        }
        run_chain(&mut db, start, 47, &steps, noop).unwrap();
        assert_eq!(version(&db), 47);
        assert_eq!(
            db.query_row("SELECT extra FROM saved_topics", [], |r| r
                .get::<_, String>(0))
                .unwrap(),
            "filled"
        );
    }
}

#[test]
fn later_step_failure_rolls_back_ddl_data_and_version_with_useful_diagnostics() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = baseline(&dir.path().join("db"), false);
    let steps = [
        Step {
            from: 45,
            apply: add_column,
            validate: noop,
        },
        Step {
            from: 46,
            apply: fail,
            validate: noop,
        },
    ];
    let error = run_chain(&mut db, 45, 47, &steps, noop).unwrap_err();
    assert_eq!(version(&db), 45);
    assert!(db.prepare("SELECT extra FROM saved_topics").is_err());
    let details = error.diagnostics.unwrap();
    assert_eq!(details["step_from"], 46);
    assert!(details["cause"]["diagnostics"].is_object());
    assert!(!details.to_string().contains("保留"));
}

#[test]
fn registry_rejects_gaps_duplicates_and_version_bumps_without_a_step() {
    assert!(check_chain(STEPS, SCHEMA_VERSION).is_ok());
    assert!(check_chain(STEPS, SCHEMA_VERSION + 1).is_err());
    assert!(
        check_chain(
            &[Step {
                from: 46,
                apply: noop,
                validate: noop
            }],
            46
        )
        .is_err()
    );
    assert!(
        check_chain(
            &[
                Step {
                    from: 45,
                    apply: noop,
                    validate: noop
                },
                Step {
                    from: 45,
                    apply: noop,
                    validate: noop
                }
            ],
            47
        )
        .is_err()
    );
}

#[test]
fn recovery_copy_contains_committed_wal_records() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("db");
    let db = baseline(&path, true);
    db.pragma_update(None, "journal_mode", "WAL").unwrap();
    db.execute("UPDATE learner SET name='Committed WAL value'", [])
        .unwrap();
    let copy = recovery_copy::create(&db, &path, 45, 46).unwrap();
    let copy = Connection::open(copy).unwrap();
    assert_eq!(rows(&db, "learner"), rows(&copy, "learner"));
}

fn say(store: &mut Store, conversation: &str, text: &str) {
    let connection = "SELECT revision FROM ai_config";
    let connection = store.connection.query_row(connection, [], |r| r.get(0));
    store
        .set_hosted_connection(
            connection.unwrap(),
            Some("fixture-credential"),
            "fixture@example.invalid",
        )
        .unwrap();
    let snapshot = store.snapshot().unwrap();
    let talk = snapshot.conversations.iter().find(|c| c.id == conversation);
    store
        .execute(Command {
            session_id: store.session_id.clone(),
            action_id: id(),
            action: Action::SendMessage {
                input: crate::learning::coaching::InputEvidence::default(),
                conversation_id: conversation.into(),
                text: text.into(),
                expected_revision: talk.unwrap().revision,
            },
        })
        .unwrap();
}

/// The tables of a talk are still what they were in the oldest format, so one that is held today can be put there.
#[test]
fn a_talk_comes_through_the_whole_chain_and_goes_on() {
    let dir = tempfile::tempdir().unwrap();
    let today = dir.path().join("today.sqlite3");
    let mut store = Store::open(&today).unwrap();
    store.prepare_chat().unwrap();
    let conversation = store.snapshot().unwrap().conversations[0].id.clone();
    say(&mut store, &conversation, "Preserved original text");
    let over = "UPDATE turns SET state='succeeded'";
    store.connection.execute(over, []).unwrap();
    drop(store);

    let tables = [
        "personas",
        "contacts",
        "conversations",
        "conversation_settings",
        "turns",
        "messages",
    ];
    let path = dir.path().join("workspace.sqlite3");
    let db = baseline(&path, true);
    db.execute("ATTACH ?1 AS today", [today.to_str().unwrap()])
        .unwrap();
    db.execute_batch("UPDATE learner SET id=(SELECT id FROM today.learner)")
        .unwrap();
    for table in tables {
        db.execute_batch(&format!("INSERT INTO {table} SELECT * FROM today.{table}"))
            .unwrap();
    }
    let original = tables.map(|table| rows(&db, table));
    drop(db);

    let mut store = Store::open(&path).unwrap();
    for (table, expected) in tables.iter().zip(original) {
        assert_eq!(rows(&store.connection, table), expected, "{table}");
    }
    store.prepare_chat().unwrap();
    assert_eq!(store.snapshot().unwrap().conversations.len(), 1);
    say(&mut store, &conversation, "Current inquiry");
    assert!(
        store
            .conversation_snapshot(&conversation, None)
            .unwrap()
            .messages
            .iter()
            .any(|message| message.text == "Current inquiry")
    );
}

#[test]
fn step_validation_failure_rolls_back_and_retry_can_succeed() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("db");
    let mut db = baseline(&path, false);
    let steps = [Step {
        from: 45,
        apply: add_column,
        validate: fail,
    }];
    let error = run_chain(&mut db, 45, 46, &steps, noop).unwrap_err();
    assert_eq!(error.diagnostics.unwrap()["stage"], "validate_step");
    drop(db);
    let mut db = Connection::open(&path).unwrap();
    assert_eq!(version(&db), 45);
    assert!(db.prepare("SELECT extra FROM saved_topics").is_err());
    let steps = [Step {
        from: 45,
        apply: add_column,
        validate: noop,
    }];
    run_chain(&mut db, 45, 46, &steps, noop).unwrap();
    assert_eq!(version(&db), 46);
}

#[test]
fn requested_speech_upgrade_preserves_records_and_rolls_back() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = at(&dir.path().join("speech-requests"), 66);
    let before = rows(&db, "messages");
    assert!(
        run_chain(&mut db, 66, 67, &STEPS[..22], |_| Err(AppError::new(
            ErrorCode::Storage,
            "injected"
        )))
        .is_err()
    );
    assert_eq!(version(&db), 66);
    assert!(db.prepare("SELECT * FROM graph_speech_requests").is_err());
    run_chain(
        &mut db,
        66,
        67,
        &STEPS[..22],
        v67_graph_speech_requests::validate,
    )
    .unwrap();
    assert_eq!(before, rows(&db, "messages"));
    assert!(rows(&db, "graph_speech_requests").is_empty());
    assert_eq!(
        include_str!("v67_graph_speech_requests.sql").replace("\r\n", "\n"),
        include_str!("../../schemas/graph_speech_requests.sql").replace("\r\n", "\n")
    );
}

#[test]
fn workspace_graph_upgrade_is_additive_and_rolls_back() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = at(&dir.path().join("workspace-graphs"), 67);
    let messages = rows(&db, "messages");
    assert!(
        run_chain(&mut db, 67, 68, &STEPS[..23], |_| Err(AppError::new(
            ErrorCode::Storage,
            "injected"
        )))
        .is_err()
    );
    assert_eq!(version(&db), 67);
    assert!(db.prepare("SELECT * FROM workspace_graph_engines").is_err());
    run_chain(
        &mut db,
        67,
        68,
        &STEPS[..23],
        v68_workspace_graphs::validate,
    )
    .unwrap();
    assert_eq!(messages, rows(&db, "messages"));
    assert!(rows(&db, "workspace_graph_engines").is_empty());
    assert_eq!(
        include_str!("v68_workspace_graphs.sql").replace("\r\n", "\n"),
        include_str!("../../schemas/workspace_graph_runtime.sql").replace("\r\n", "\n")
    );
}

#[test]
fn helper_owners_upgrade_atomically_without_changing_history() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = at(&dir.path().join("helper-owners"), 68);
    let messages = rows(&db, "messages");
    assert!(
        run_chain(&mut db, 68, 69, &STEPS[..24], |_| Err(AppError::new(
            ErrorCode::Storage,
            "injected"
        )))
        .is_err()
    );
    assert_eq!(version(&db), 68);
    assert!(db.prepare("SELECT * FROM graph_helper_requests").is_err());
    v68_workspace_graphs::validate(&db).unwrap();
    run_chain(
        &mut db,
        68,
        69,
        &STEPS[..24],
        v69_graph_helper_requests::validate,
    )
    .unwrap();
    assert_eq!(messages, rows(&db, "messages"));
    assert!(rows(&db, "graph_helper_requests").is_empty());
    assert_eq!(
        include_str!("v69_graph_helper_requests.sql").replace("\r\n", "\n"),
        include_str!("../../schemas/graph_helper_requests.sql").replace("\r\n", "\n")
    );
}

#[test]
fn cache_ownership_upgrade_is_atomic_and_preserves_graph_payloads() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = at(&dir.path().join("cache-ownership"), 70);
    db.execute(
        "INSERT INTO workspace_graph_engines VALUES('engine','learner',?1,'{}',X'00')",
        ["a".repeat(64)],
    )
    .unwrap();
    db.execute_batch(
        "INSERT INTO workspace_graph_runs VALUES('run','engine','artifact','reading','{}');
        INSERT INTO inference_blobs VALUES('shared',X'010203');
        INSERT INTO workspace_reading_cache VALUES('run','source','shared',1);
        INSERT INTO inference_executions(id,task,state) VALUES('receipt','reading','succeeded');
        INSERT INTO inference_results VALUES('receipt','source','shared',0);
        INSERT INTO inference_consumers VALUES('consumer','receipt');",
    )
    .unwrap();
    let tables = [
        "workspace_graph_engines",
        "workspace_graph_runs",
        "workspace_reading_cache",
        "inference_blobs",
        "inference_cache_settings",
        "effort_awards",
    ];
    let original: Vec<_> = tables.iter().map(|table| rows(&db, table)).collect();
    assert!(
        run_chain(&mut db, 70, 71, &STEPS[..26], |_| Err(AppError::new(
            ErrorCode::Storage,
            "injected"
        )))
        .is_err()
    );
    assert_eq!(version(&db), 70);
    assert_eq!(rows(&db, "inference_results").len(), 1);
    run_chain(&mut db, 70, 71, &STEPS[..26], v71_cache::validate).unwrap();
    for (table, expected) in tables.iter().zip(original) {
        assert_eq!(rows(&db, table), expected, "{table}");
    }
    assert!(db.prepare("SELECT * FROM inference_executions").is_err());
    v71_cache::validate(&db).unwrap();
}

#[test]
fn motion_format_preserves_old_preferences_and_rolls_back() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = at(&dir.path().join("motion"), 72);
    let before = rows(&db, "learner");
    assert!(
        run_chain(&mut db, 72, 73, &STEPS[..28], |_| Err(AppError::new(
            ErrorCode::Storage,
            "Injected failure."
        )))
        .is_err()
    );
    assert_eq!(version(&db), 72);
    assert_eq!(rows(&db, "learner"), before);
    run_chain(&mut db, 72, 73, &STEPS[..28], v72_streaks::validate).unwrap();
    assert_eq!(rows(&db, "learner"), before);
    let raw: String = db
        .query_row("SELECT preferences FROM learner", [], |r| r.get(0))
        .unwrap();
    let preferences: Preferences = serde_json::from_str(&raw).unwrap();
    assert_eq!(
        preferences.appearance.motion,
        crate::configuration::appearance::MotionPreference::System
    );
}

#[test]
fn original_content_migration_preserves_history_and_rolls_back_atomically() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = at(&dir.path().join("db"), 73);
    let before = rows(&db, "learner");
    assert!(
        run_chain(&mut db, 73, 74, &STEPS[..29], |_| Err(AppError::new(
            ErrorCode::Storage,
            "fixture"
        )))
        .is_err()
    );
    assert_eq!(version(&db), 73);
    assert_eq!(rows(&db, "learner"), before);
    assert!(db.prepare("SELECT id FROM ai_content_records").is_err());
    run_chain(&mut db, 73, 74, &STEPS[..29], v74_content::validate).unwrap();
    assert_eq!(rows(&db, "learner"), before);
    assert!(rows(&db, "ai_content_records").is_empty());
}

#[test]
fn pacing_calibration_v87_preserves_history_accepts_new_causes_and_rolls_back() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = at(&dir.path().join("pacing87"), 86);
    let learner: String = db
        .query_row("SELECT id FROM learner LIMIT 1", [], |r| r.get(0))
        .unwrap();
    db.execute(
        "INSERT INTO pacing_moves(learner_id,language_id,variety_id,side,conversation_id,source_kind,source_id,cause,looked_up,step,in_a_row,found,below,policy_id)
         VALUES(?1,'spanish','spanish-mexico','understanding','talk-1','turn','turn-1','looked_up',2,1,0,1,0,'open-book-town-v11')",
        [&learner],
    )
    .unwrap();
    let before = rows(&db, "pacing_moves");
    assert!(
        run_chain(&mut db, 86, 87, &STEPS[..42], |_| Err(AppError::new(
            ErrorCode::Storage,
            "injected"
        )))
        .is_err()
    );
    assert_eq!(version(&db), 86);
    assert_eq!(rows(&db, "pacing_moves"), before);
    run_chain(
        &mut db,
        86,
        87,
        &STEPS[..42],
        v87_pacing_calibration::validate,
    )
    .unwrap();
    assert_eq!(version(&db), 87);
    let (cause, looked_up, units): (String, u32, u32) = db
        .query_row(
            "SELECT cause,looked_up,message_units FROM pacing_moves WHERE source_id='turn-1'",
            [],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .unwrap();
    assert_eq!((cause.as_str(), looked_up, units), ("looked_up", 2, 0));
    for cause in ["all_words", "heavy_lookup", "ready_used"] {
        db.execute(
            "INSERT INTO pacing_moves(learner_id,language_id,variety_id,side,conversation_id,source_kind,source_id,cause,looked_up,message_units,step,in_a_row,found,below,policy_id)
             VALUES(?1,'spanish','spanish-mexico','understanding','talk-2','turn',?2,?3,4,20,2,0,1,0,'open-book-town-v12')",
            params![&learner, format!("turn-{cause}"), cause],
        )
        .unwrap();
    }
}

#[test]
fn atlas_and_leads_v88_preserves_history_and_rolls_back() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = at(&dir.path().join("atlas88"), 87);
    let before = rows(&db, "learner");
    assert!(
        run_chain(&mut db, 87, 88, &STEPS[..43], |_| Err(AppError::new(
            ErrorCode::Storage,
            "injected"
        )))
        .is_err()
    );
    assert_eq!(version(&db), 87);
    assert_eq!(rows(&db, "learner"), before);
    assert!(db.prepare("SELECT id FROM atlas_discoveries").is_err());
    run_chain(&mut db, 87, 88, &STEPS[..43], v88_atlas_and_leads::validate).unwrap();
    assert_eq!(version(&db), 88);
    assert_eq!(rows(&db, "learner"), before);
    assert!(rows(&db, "atlas_discoveries").is_empty());
    assert!(rows(&db, "cross_town_leads").is_empty());
}

#[test]
fn town_message_board_v89_preserves_history_and_rolls_back() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = at(&dir.path().join("board89"), 88);
    let before = rows(&db, "learner");
    assert!(
        run_chain(&mut db, 88, 89, &STEPS[..44], |_| Err(AppError::new(
            ErrorCode::Storage,
            "injected"
        )))
        .is_err()
    );
    assert_eq!(version(&db), 88);
    assert_eq!(rows(&db, "learner"), before);
    assert!(db.prepare("SELECT id FROM board_threads").is_err());
    run_chain(
        &mut db,
        88,
        89,
        &STEPS[..44],
        v89_town_message_board::validate,
    )
    .unwrap();
    assert_eq!(version(&db), 89);
    assert_eq!(rows(&db, "learner"), before);
    for table in [
        "world_news_ledger",
        "board_state",
        "board_threads",
        "board_replies",
        "board_mediations",
        "board_translators",
    ] {
        assert!(rows(&db, table).is_empty(), "{table}");
    }
}

#[test]
fn skellynet_v90_preserves_history_and_rolls_back() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = at(&dir.path().join("skellynet90"), 89);
    let learner: String = db
        .query_row("SELECT id FROM learner WHERE singleton=1", [], |r| r.get(0))
        .unwrap();
    db.execute(
        "INSERT INTO board_threads(id,learner_id,author_kind,author_name,language_id,variety_id,topic_tag,body,created_day)
         VALUES('t-old',?1,'npc','Mateo','spanish','es-MX','kitchen','Pan de yema',10)",
        [&learner],
    )
    .unwrap();
    db.execute(
        "INSERT INTO board_replies(id,thread_id,author_kind,author_name,language_id,variety_id,body)
         VALUES('r-old','t-old','npc','Diego','spanish','es-MX','Mole poblano')",
        [],
    )
    .unwrap();
    let before_threads = rows(&db, "board_threads");
    let before_replies = rows(&db, "board_replies");
    assert!(
        run_chain(&mut db, 89, 90, &STEPS[..45], |_| Err(AppError::new(
            ErrorCode::Storage,
            "injected"
        )))
        .is_err()
    );
    assert_eq!(version(&db), 89);
    assert_eq!(rows(&db, "board_threads"), before_threads);
    assert!(db.prepare("SELECT id FROM skellynet_cables").is_err());

    run_chain(&mut db, 89, 90, &STEPS[..45], v90_skellynet::validate).unwrap();
    assert_eq!(version(&db), 90);
    assert_eq!(rows(&db, "board_threads"), before_threads);
    assert_eq!(rows(&db, "board_replies"), before_replies);
    for table in [
        "board_reply_links",
        "skellynet_state",
        "skellynet_nodes",
        "skellynet_cables",
        "skellynet_translator_ops",
    ] {
        assert!(rows(&db, table).is_empty(), "{table}");
    }
}

#[test]
fn board_living_v91_backfills_and_rolls_back() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = at(&dir.path().join("board91"), 90);
    let learner: String = db
        .query_row("SELECT id FROM learner WHERE singleton=1", [], |r| r.get(0))
        .unwrap();
    db.execute(
        "INSERT INTO board_threads(id,learner_id,author_kind,author_name,language_id,variety_id,topic_tag,body,created_day,created_at)
         VALUES('t-1',?1,'npc','Mateo','spanish','spanish-mexico','kitchen','Pan de yema',10,'2026-12-28T10:00:00.000Z')",
        [&learner],
    )
    .unwrap();
    db.execute(
        "INSERT INTO board_replies(id,thread_id,author_kind,author_name,language_id,variety_id,body,created_at)
         VALUES('r-1','t-1','npc','Diego','spanish','spanish-mexico','Mole poblano','2026-12-28T12:00:00.000Z')",
        [],
    )
    .unwrap();
    let before_threads = rows(&db, "board_threads");
    assert!(
        run_chain(&mut db, 90, 91, &STEPS[..46], |_| Err(AppError::new(
            ErrorCode::Storage,
            "injected"
        )))
        .is_err()
    );
    assert_eq!(version(&db), 90);
    assert!(
        db.prepare("SELECT thread_id FROM board_thread_meta")
            .is_err()
    );

    run_chain(&mut db, 90, 91, &STEPS[..46], v91_board_living::validate).unwrap();
    assert_eq!(version(&db), 91);
    assert_eq!(rows(&db, "board_threads"), before_threads);
    let (upvotes, last_act): (i64, String) = db
        .query_row(
            "SELECT npc_upvotes, last_activity_at FROM board_thread_meta WHERE thread_id='t-1'",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert_eq!(upvotes, 2);
    assert_eq!(last_act, "2026-12-28T12:00:00.000Z");
    let reply_votes: i64 = db
        .query_row(
            "SELECT npc_upvotes FROM board_reply_votes WHERE reply_id='r-1'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(reply_votes, 1);
    assert!(rows(&db, "board_seen_state").is_empty());
}

#[test]
fn the_gym_v92_begins_empty_and_rolls_back() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = at(&dir.path().join("gym92"), 91);
    let kept = ["learner", "drill_items", "currency_ledger", "villages"];
    let before = kept.map(|table| rows(&db, table));
    let refused = |_: &Connection| Err(AppError::new(ErrorCode::Storage, "injected"));
    assert!(run_chain(&mut db, 91, 92, &STEPS[..47], refused).is_err());
    assert_eq!(version(&db), 91);
    assert!(db.prepare("SELECT id FROM gym_lines").is_err());

    run_chain(&mut db, 91, 92, &STEPS[..47], v92_gym::validate).unwrap();
    assert_eq!(version(&db), 92);
    assert_eq!(kept.map(|table| rows(&db, table)), before);
    for table in ["gym_lines", "gym_rounds", "gym_lifts"] {
        assert!(rows(&db, table).is_empty(), "{table}");
    }
}

#[test]
fn the_cafe_v93_begins_empty_and_rolls_back() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = at(&dir.path().join("cafe93"), 92);
    let kept = ["learner", "drill_items", "currency_ledger", "gym_lines"];
    let before = kept.map(|table| rows(&db, table));
    let refused = |_: &Connection| Err(AppError::new(ErrorCode::Storage, "injected"));
    assert!(run_chain(&mut db, 92, 93, &STEPS[..48], refused).is_err());
    assert_eq!(version(&db), 92);
    assert!(db.prepare("SELECT id FROM cafe_shifts").is_err());

    run_chain(&mut db, 92, 93, &STEPS[..48], v93_cafe::validate).unwrap();
    assert_eq!(version(&db), 93);
    assert_eq!(kept.map(|table| rows(&db, table)), before);
    for table in ["cafe_shifts", "cafe_guests"] {
        assert!(rows(&db, table).is_empty(), "{table}");
    }
}

#[test]
fn the_gym_v94_keeps_every_lift_with_a_score_and_rolls_back() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = at(&dir.path().join("gym94"), 93);
    // A round that is over, in which one line was lifted three times and another only once, and one that is not.
    db.execute_batch(
        r#"INSERT INTO drill_items(id,language_id,variety_id,explanation_language,explanation_variety_id,text)
             VALUES('one','spanish','spanish-mexico','english','english-united-states','¿Te gusta la comida con picante?'),
                   ('two','spanish','spanish-mexico','english','english-united-states','Ven mañana por la tarde.');
           INSERT INTO drill_sessions(id,language_id,ended_at,end_reason) VALUES('first','spanish','2026-12-29T19:14:00.000Z','left'),('second','spanish',NULL,NULL);
           INSERT INTO gym_lines(id,learner_id,language_id,view,drill_item_id,step,rested_on)
             SELECT 1,id,'spanish','te gusta la comida con picante','one',1,20817 FROM learner;
           INSERT INTO gym_lines(id,learner_id,language_id,view,drill_item_id)
             SELECT 2,id,'spanish','ven manana por la tarde','two' FROM learner;
           INSERT INTO gym_rounds(id,learner_id,language_id,session_id,lines_json,started_at,finished_at,lamps,medal,coins)
             SELECT 'over',id,'spanish','first','[{"line":1,"rested":true},{"line":2,"rested":true}]',
                    '2026-12-29T19:11:01.709Z','2026-12-29T19:13:52.393Z',9,'bronze',11 FROM learner;
           INSERT INTO gym_rounds(id,learner_id,language_id,session_id,lines_json,started_at)
             SELECT 'open',id,'spanish','second','[{"line":2,"rested":false}]','2026-12-29T19:20:00.000Z' FROM learner;
           INSERT INTO gym_lifts(round_id,line_id,shown,recording_id,words,came,nearly,lamps,coins,day,lifted_at)
             VALUES('over',1,'whole','a',6,6,0,3,2,20816,'2026-12-29T19:11:15.757Z'),
                   ('over',1,'half','b',6,2,1,1,2,20816,'2026-12-29T19:12:00.286Z'),
                   ('over',1,'meaning','c',6,5,1,3,2,20816,'2026-12-29T19:12:50.551Z'),
                   ('over',2,'half','d',5,4,0,2,2,20816,'2026-12-29T19:13:19.016Z'),
                   ('open',2,'meaning','e',5,0,1,0,0,20816,'2026-12-29T19:20:30.000Z');"#,
    )
    .unwrap();
    let kept = [
        "learner",
        "drill_items",
        "gym_lines",
        "cafe_shifts",
        "currency_ledger",
    ];
    let before = kept.map(|table| rows(&db, table));
    let lifts = rows(&db, "gym_lifts");
    let refused = |_: &Connection| Err(AppError::new(ErrorCode::Storage, "injected"));
    assert!(run_chain(&mut db, 93, 94, &STEPS[..49], refused).is_err());
    assert_eq!(version(&db), 93);
    assert_eq!(rows(&db, "gym_lifts"), lifts);
    assert!(db.prepare("SELECT village_id FROM gym_equipment").is_err());

    run_chain(&mut db, 93, 94, &STEPS[..49], v94_gym::validate).unwrap();
    assert_eq!(version(&db), 94);
    assert_eq!(kept.map(|table| rows(&db, table)), before);
    type Lift = (String, i64, u32, u32, String, u32, u32, u32, String);
    let lifts: Vec<Lift> = db
        .prepare(
            "SELECT round_id,line_id,nth,covered,recording_id,score,lamps,coins,lifted_at FROM gym_lifts ORDER BY rowid",
        )
        .unwrap()
        .query_map([], |r| {
            Ok((
                r.get(0)?,
                r.get(1)?,
                r.get(2)?,
                r.get(3)?,
                r.get(4)?,
                r.get(5)?,
                r.get(6)?,
                r.get(7)?,
                r.get(8)?,
            ))
        })
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap();
    let lift = |round: &str, line, nth, covered, recording: &str, score, lamps, coins, at: &str| {
        let at = format!("2026-12-29T19:{at}Z");
        (
            round.into(),
            line,
            nth,
            covered,
            recording.into(),
            score,
            lamps,
            coins,
            at,
        )
    };
    assert_eq!(
        lifts,
        [
            lift("over", 1, 0, 0, "a", 100, 3, 2, "11:15.757"),
            lift("over", 1, 1, 3, "b", 41, 1, 2, "12:00.286"),
            lift("over", 1, 2, 6, "c", 91, 3, 2, "12:50.551"),
            lift("over", 2, 1, 2, "d", 80, 2, 2, "13:19.016"),
            lift("open", 2, 2, 5, "e", 10, 0, 0, "20:30.000"),
        ]
    );
    let round = |id: &str| -> (Option<u32>, u32, Option<u32>, Option<String>, Option<u32>) {
        let sql = "SELECT score,lifts_per_line,lamps,medal,coins FROM gym_rounds WHERE id=?1";
        db.query_row(sql, [id], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
        })
        .unwrap()
    };
    // Six times something could have been lifted, and four times it was.
    assert_eq!(
        round("over"),
        (Some(52), 3, Some(9), Some("bronze".into()), Some(11))
    );
    assert_eq!(round("open"), (None, 3, None, None, None));
    let broken: i64 = db
        .query_row("SELECT COUNT(*) FROM pragma_foreign_key_check", [], |r| {
            r.get(0)
        })
        .unwrap();
    assert_eq!(broken, 0);
    for table in ["gym_equipment", "gym_bouts", "gym_combos"] {
        assert!(rows(&db, table).is_empty(), "{table}");
    }
}

#[test]
fn the_sync_step_v95_begins_empty_and_rolls_back() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = at(&dir.path().join("sync95"), 94);
    let kept = ["learner", "drill_items", "currency_ledger", "gym_lines"];
    let before = kept.map(|table| rows(&db, table));
    let refused = |_: &Connection| Err(AppError::new(ErrorCode::Storage, "injected"));
    assert!(run_chain(&mut db, 94, 95, &STEPS[..50], refused).is_err());
    assert_eq!(version(&db), 94);
    assert!(db.prepare("SELECT item FROM last_changes").is_err());

    run_chain(&mut db, 94, 95, &STEPS[..50], v95_sync::validate).unwrap();
    assert_eq!(version(&db), 95);
    assert_eq!(kept.map(|table| rows(&db, table)), before);
    for table in [
        "last_changes",
        "deleted_items",
        "received_turns",
        "received_notes",
        "sent_from",
    ] {
        assert!(rows(&db, table).is_empty(), "{table}");
    }
}

#[test]
fn the_garden_v96_begins_empty_keeps_every_bout_and_rolls_back() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = at(&dir.path().join("garden96"), 95);
    // A bout in which each combination had its own card, and a round at the bar.
    db.execute_batch(
        r#"INSERT INTO drill_items(id,language_id,variety_id,explanation_language,explanation_variety_id,text,archived)
             VALUES('own','spanish','spanish-mexico','english','english-united-states','la taza. el pan.',1);
           INSERT INTO drill_sessions(id,language_id,ended_at,end_reason)
             VALUES('boxed','spanish','2026-12-29T22:14:00.000Z','left'),('lifted','spanish','2026-12-29T22:20:00.000Z','left');
           INSERT INTO gym_rounds(id,learner_id,language_id,session_id,lines_json,lifts_per_line,finished_at,score,lamps,medal,coins)
             SELECT 'round',id,'spanish','lifted','[]',3,'2026-12-29T22:20:00.000Z',88,20,'silver',14 FROM learner;
           INSERT INTO gym_bouts(id,learner_id,language_id,session_id,station,kind,items_json,combos,finished_at,score,coins)
             SELECT 'bout',id,'spanish','boxed','bag','words','[{"item":"own","own":true}]',8,'2026-12-29T22:14:00.000Z',25,4 FROM learner;
           INSERT INTO gym_combos(bout_id,nth,order_json,drill_item_id,own_card,recording_id,hits_json,score,coins)
             VALUES('bout',0,'[0,1]','own',1,'a','[100,100]',100,2);"#,
    )
    .unwrap();
    let kept = [
        "learner",
        "drill_items",
        "gym_lines",
        "gym_combos",
        "cafe_shifts",
        "currency_ledger",
        "last_changes",
    ];
    let before = kept.map(|table| rows(&db, table));
    // These two have more columns in the end, and are compared by those that they have now.
    let wider = ["gym_rounds", "gym_bouts"].map(|table| {
        let columns = "SELECT group_concat('quote('||name||')',',') FROM pragma_table_info(?1)";
        let columns: String = db.query_row(columns, [table], |r| r.get(0)).unwrap();
        format!("SELECT json_array({columns}) FROM {table}")
    });
    let told = |db: &Connection| {
        let one = |sql: &String| db.query_row(sql, [], |r| r.get::<_, String>(0)).unwrap();
        wider.each_ref().map(one)
    };
    let played = told(&db);
    let refused = |_: &Connection| Err(AppError::new(ErrorCode::Storage, "injected"));
    assert!(run_chain(&mut db, 95, 96, &STEPS[..51], refused).is_err());
    assert_eq!(version(&db), 95);
    assert_eq!(told(&db), played);
    assert!(db.prepare("SELECT id FROM garden_plants").is_err());
    assert!(db.prepare("SELECT purse FROM gym_rounds").is_err());

    run_chain(&mut db, 95, 96, &STEPS[..51], v96_garden::validate).unwrap();
    assert_eq!(version(&db), 96);
    assert_eq!(kept.map(|table| rows(&db, table)), before);
    assert_eq!(told(&db), played);
    // There is no card for all of an old bout, nobody knows how hard it was to be, and nothing was in a purse.
    for (sql, new) in [
        (
            "SELECT json_array(drill_item_id,own_card,challenge,chosen) FROM gym_bouts",
            "[null,0,null,0]",
        ),
        (
            "SELECT json_array(challenge,chosen,purse,purse_paid) FROM gym_rounds",
            "[null,0,0,0]",
        ),
    ] {
        let now: String = db.query_row(sql, [], |r| r.get(0)).unwrap();
        assert_eq!(now, new);
    }
    for table in [
        "garden_plants",
        "garden_rounds",
        "garden_finds",
        "gym_peeks",
    ] {
        assert!(rows(&db, table).is_empty(), "{table}");
    }
}

#[test]
fn the_square_v97_begins_empty_keeps_everything_and_rolls_back() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = at(&dir.path().join("square97"), 96);
    db.execute_batch(
        r#"INSERT INTO drill_sessions(id,language_id,ended_at,end_reason)
             VALUES('served','spanish','2026-12-30T10:00:00.000Z','left'),('watered','spanish','2026-12-30T11:00:00.000Z','left');
           INSERT INTO cafe_shifts(id,learner_id,language_id,session_id,rush,step,leads_to,finished_at,coins)
             SELECT 'shift',id,'spanish','served',0,1,2,'2026-12-30T10:00:00.000Z',15 FROM learner;
           INSERT INTO garden_rounds(id,learner_id,language_id,session_id,game,challenge,plants_json,finished_at,freed,score,coins)
             SELECT 'night',id,'spanish','watered','slingshot',35,'[]','2026-12-30T11:00:00.000Z',7,50,2 FROM learner;"#,
    )
    .unwrap();
    let kept = [
        "learner",
        "drill_sessions",
        "gym_rounds",
        "cafe_shifts",
        "garden_rounds",
        "currency_ledger",
        "last_changes",
    ];
    let before = kept.map(|table| rows(&db, table));
    let refused = |_: &Connection| Err(AppError::new(ErrorCode::Storage, "injected"));
    assert!(run_chain(&mut db, 96, 97, &STEPS[..52], refused).is_err());
    assert_eq!(version(&db), 96);
    assert!(db.prepare("SELECT id FROM square_rounds").is_err());

    run_chain(&mut db, 96, 97, &STEPS[..52], v97_square::validate).unwrap();
    assert_eq!(version(&db), 97);
    assert_eq!(kept.map(|table| rows(&db, table)), before);
    for table in ["square_rounds", "square_calls"] {
        assert!(rows(&db, table).is_empty(), "{table}");
    }
}

#[test]
fn multilingual_npc_contacts_v98_backfills_and_rolls_back() {
    assert_eq!(
        include_str!("v98_npc_contacts.sql").replace("\r\n", "\n"),
        include_str!("../../schemas/npc_contacts.sql").replace("\r\n", "\n")
    );
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("v97-multilingual.sqlite3");
    let mut db = at(&path, 97);
    let details = serde_json::to_string(&PersonaDetails {
        name: "Mateo".into(),
        romanized_name: None,
        age: None,
        location: "Oaxaca".into(),
        occupation: "Neighbor".into(),
        background: "Lives in Oaxaca.".into(),
        current_situation: String::new(),
        interests: vec![],
        opinions: vec![],
        interesting_facts: vec![],
        favorite_books: vec![],
        favorite_movies: vec![],
        manner: "Warm".into(),
        quirks: vec![],
        vibe: vec!["☕".into(), "🌿".into()],
    })
    .unwrap();
    db.execute(
        "INSERT INTO personas(id,learner_id,language_id,revision,details)
         SELECT 'p-es',id,'spanish',1,?1 FROM learner",
        [&details],
    )
    .unwrap();
    db.execute_batch(
        "INSERT INTO contacts(id,learner_id,persona_id,archived,revision)
         SELECT 'c-es',id,'p-es',0,1 FROM learner;
         INSERT INTO villages(id,learner_id,region_id,template_id,name,language_id,variety_id,globe_lat,globe_lon)
         SELECT 'v-home',id,'oaxaca-valley','cozy-crossroads','Oaxaca','spanish','spanish-mexico',17.07,-96.72 FROM learner;
         INSERT INTO village_npcs(id,village_id,slot_id,template_npc_id,role,display_name,personality_seed,contact_id,friendship_xp)
         VALUES('npc-mateo','v-home','central-plaza','greeter-neighbor','neighbor','Mateo','warm','c-es',40);
         INSERT INTO village_npcs(id,village_id,slot_id,template_npc_id,role,display_name,personality_seed,contact_id,friendship_xp)
         VALUES('npc-unmet','v-home','shop','shopkeeper','shopkeeper','Rosa','kind',NULL,0);",
    )
    .unwrap();
    let kept = [
        "learner",
        "personas",
        "contacts",
        "villages",
        "village_npcs",
    ];
    let before = kept.map(|table| rows(&db, table));

    // Rollback on failure leaves format 97 untouched.
    let refused = |_: &Connection| Err(AppError::new(ErrorCode::Storage, "injected"));
    assert!(run_chain(&mut db, 97, 98, &STEPS[..53], refused).is_err());
    assert_eq!(version(&db), 97);
    assert!(
        db.prepare("SELECT npc_id FROM village_npc_contacts")
            .is_err()
    );
    assert_eq!(kept.map(|table| rows(&db, table)), before);

    // Upgrade to 98 backfills existing contacts and preserves every row.
    run_chain(&mut db, 97, 98, &STEPS[..53], v98_npc_contacts::validate).unwrap();
    assert_eq!(version(&db), 98);
    assert_eq!(kept.map(|table| rows(&db, table)), before);

    let backfilled: Vec<(String, String, String)> = db
        .prepare("SELECT npc_id, language_id, contact_id FROM village_npc_contacts ORDER BY npc_id, language_id")
        .unwrap()
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap();
    assert_eq!(
        backfilled,
        vec![("npc-mateo".into(), "spanish".into(), "c-es".into())]
    );
    drop(db);

    // Reopening via Store::open is idempotent and passes full schema equivalence.
    let reopened = Store::open(&path).unwrap();
    assert_eq!(version(&reopened.connection), SCHEMA_VERSION);
    validate_current_schema(&reopened.connection).unwrap();
}

#[test]
fn only_what_travels_counts_as_a_change() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(&dir.path().join("sync-triggers.sqlite3")).unwrap();
    let db = &store.connection;
    db.execute(
        "UPDATE learner SET preferences = json_set(preferences, '$.theme', 'light') WHERE singleton=1",
        [],
    )
    .unwrap();
    assert!(rows(db, "last_changes").is_empty());

    db.execute(
        "UPDATE learner SET preferences = json_set(preferences, '$.myLanguages', json('[\"spanish\",\"french\"]')) WHERE singleton=1",
        [],
    )
    .unwrap();
    let items: Vec<String> = db
        .prepare("SELECT item FROM last_changes")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap();
    assert_eq!(items, ["settings/myLanguages"]);
}

#[test]
fn a_deleted_talk_leaves_one_line_and_a_deleted_turn_its_own() {
    let dir = tempfile::tempdir().unwrap();
    let mut store = Store::open(&dir.path().join("sync-deletes.sqlite3")).unwrap();
    store.prepare_chat().unwrap();
    let talk_id = store.snapshot().unwrap().conversations[0].id.clone();
    say(&mut store, &talk_id, "First line");
    say(&mut store, &talk_id, "Second line");
    let db = &store.connection;
    let turns: Vec<String> = db
        .prepare("SELECT id FROM turns WHERE conversation_id=?1 ORDER BY rowid")
        .unwrap()
        .query_map([&talk_id], |r| r.get(0))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap();
    assert!(turns.len() >= 2);
    db.execute("DELETE FROM turns WHERE id=?1", [&turns[0]])
        .unwrap();
    let deleted: Vec<(String, String)> = db
        .prepare("SELECT kind, id FROM deleted_items ORDER BY kind, id")
        .unwrap()
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap();
    assert_eq!(deleted, [("turn".into(), turns[0].clone())]);

    db.execute("DELETE FROM conversations WHERE id=?1", [&talk_id])
        .unwrap();
    let deleted: Vec<(String, String)> = db
        .prepare("SELECT kind, id FROM deleted_items ORDER BY kind, id")
        .unwrap()
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap();
    assert_eq!(
        deleted,
        [("talk".into(), talk_id), ("turn".into(), turns[0].clone()),]
    );
}

#[test]
fn a_change_is_newer_than_everything_received() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(&dir.path().join("sync-clock.sqlite3")).unwrap();
    let db = &store.connection;
    let far_future: i64 = 9_999_999_999_000;
    db.execute(
        "INSERT INTO last_changes(item, changed_ms) VALUES('town/some-region', ?1)",
        [far_future],
    )
    .unwrap();
    db.execute(
        "UPDATE learner SET preferences = json_set(preferences, '$.myLanguages', json('[\"german\"]')) WHERE singleton=1",
        [],
    )
    .unwrap();
    let ms: i64 = db
        .query_row(
            "SELECT changed_ms FROM last_changes WHERE item='settings/myLanguages'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert!(ms > far_future);
}
