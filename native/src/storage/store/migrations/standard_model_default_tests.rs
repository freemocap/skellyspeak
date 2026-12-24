use super::*;

#[test]
fn standard_model_default_upgrades_retired_default_and_preserves_history() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("workspace.sqlite3");
    let mut db = baseline(&path, true);
    run_chain(&mut db, 45, 75, &STEPS[..30], v75_blob_references::validate).unwrap();
    db.execute(
        "UPDATE ai_config SET standard_model='google/gemini-2.5-flash'",
        [],
    )
    .unwrap();
    let before_revision: i32 = db
        .query_row("SELECT revision FROM ai_config", [], |r| r.get(0))
        .unwrap();
    let learner = rows(&db, "learner");
    drop(db);

    let store = Store::open(&path).unwrap();
    let (model, revision): (String, i32) = store
        .connection
        .query_row("SELECT standard_model,revision FROM ai_config", [], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })
        .unwrap();
    assert_eq!(model, "google/gemini-3-flash-preview");
    assert_eq!(revision, before_revision + 1);
    assert_eq!(version(&store.connection), SCHEMA_VERSION);
    assert_eq!(rows(&store.connection, "learner"), learner);
    let config = rows(&store.connection, "ai_config");
    drop(store);

    let reopened = Store::open(&path).unwrap();
    assert_eq!(rows(&reopened.connection, "ai_config"), config);
}

#[test]
fn standard_model_default_is_transactional_and_keeps_custom_models() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = baseline(&dir.path().join("workspace.sqlite3"), true);
    run_chain(&mut db, 45, 75, &STEPS[..30], v75_blob_references::validate).unwrap();
    db.execute(
        "UPDATE ai_config SET standard_model='openai/gpt-oss-120b'",
        [],
    )
    .unwrap();
    let custom_config = rows(&db, "ai_config");
    run_chain(
        &mut db,
        75,
        76,
        &STEPS[..31],
        v76_standard_model_default::validate,
    )
    .unwrap();
    assert_eq!(rows(&db, "ai_config"), custom_config);

    db.pragma_update(None, "user_version", 75).unwrap();
    db.execute(
        "UPDATE ai_config SET standard_model='google/gemini-2.5-flash'",
        [],
    )
    .unwrap();
    let before = rows(&db, "ai_config");
    assert!(
        run_chain(&mut db, 75, 76, &STEPS[..31], |_| Err(AppError::new(
            ErrorCode::Storage,
            "injected"
        )))
        .is_err()
    );
    assert_eq!(version(&db), 75);
    assert_eq!(rows(&db, "ai_config"), before);
}
