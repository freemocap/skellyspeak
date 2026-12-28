use super::*;

#[test]
fn speech_default_is_transactional_and_keeps_custom_models() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = at(&dir.path().join("workspace"), 51);
    let config = rows(&db, "ai_config");
    run_chain(&mut db, 51, 52, &STEPS[..7], |_| Ok(())).unwrap();
    assert_eq!(rows(&db, "ai_config"), config);
    db.pragma_update(None, "user_version", 51).unwrap();
    db.execute(
        "UPDATE ai_config SET audio_settings=json_set(audio_settings,'$.speech.model','eleven_v3')",
        [],
    )
    .unwrap();
    let before = rows(&db, "ai_config");
    assert!(
        run_chain(&mut db, 51, 52, &STEPS[..7], |_| Err(AppError::new(
            ErrorCode::Storage,
            "injected"
        )))
        .is_err()
    );
    assert_eq!(version(&db), 51);
    assert_eq!(rows(&db, "ai_config"), before);
    run_chain(&mut db, 51, 52, &STEPS[..7], |_| Ok(())).unwrap();
    assert_eq!(super::speech_fidelity::speech_model(&db), "eleven_v4_turbo");
}
