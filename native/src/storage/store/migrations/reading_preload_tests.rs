use super::*;

#[test]
fn review_upgrade_preserves_imports_and_rolls_back_on_failure() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = at(&dir.path().join("workspace"), 55);
    db.execute_batch("INSERT INTO reading_packages VALUES('retained','1','digest','license','source_checked');
        INSERT INTO reading_dictionary VALUES('retained','entry','english','english-united-states','spanish','spanish-spain','book','{}');").unwrap();
    let packages = rows(&db, "reading_packages");
    let dictionary = rows(&db, "reading_dictionary");
    let awards = rows(&db, "effort_awards");
    assert!(
        run_chain(&mut db, 55, 56, &STEPS[..11], |_| {
            Err(AppError::new(
                ErrorCode::Storage,
                "forced validation failure",
            ))
        })
        .is_err()
    );
    assert_eq!(version(&db), 55);
    assert_eq!(rows(&db, "reading_packages"), packages);
    assert_eq!(rows(&db, "reading_dictionary"), dictionary);
    run_chain(&mut db, 55, 56, &STEPS[..11], |_| Ok(())).unwrap();
    assert_eq!(rows(&db, "reading_packages"), packages);
    assert_eq!(rows(&db, "reading_dictionary"), dictionary);
    assert_eq!(rows(&db, "effort_awards"), awards);
    db.execute(
        "UPDATE reading_packages SET review='editorially_reviewed'",
        [],
    )
    .unwrap();
    assert!(
        db.execute("UPDATE reading_packages SET review='draft'", [])
            .is_err()
    );
    schema::validate_database(&db).unwrap();
}
