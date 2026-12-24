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
        run_chain(&mut db, 76, 77, STEPS, |_| Err(AppError::new(
            ErrorCode::Storage,
            "Injected validation failure."
        )))
        .is_err()
    );
    assert_eq!(version(&db), 76);
    assert!(db.prepare("SELECT * FROM villages").is_err());
    assert_eq!(rows(&db, "effort_awards"), before);

    run_chain(&mut db, 76, 77, STEPS, v77_world_game::validate).unwrap();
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
