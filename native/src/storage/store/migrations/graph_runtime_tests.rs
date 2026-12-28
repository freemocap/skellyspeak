use super::*;

#[test]
fn graph_storage_is_added_empty_and_rolls_back() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = at(&dir.path().join("source"), 56);
    db.execute_batch("INSERT INTO personas VALUES('p','learner','english',1,'{}');
        INSERT INTO contacts VALUES('c','learner','p',0,1);
        INSERT INTO conversations VALUES('conversation','c','english','Retained',1,1,'then',1);
        INSERT INTO turns(id,conversation_id,state,paused,profile_revision,credential_id,route,model,context) VALUES('turn','conversation','unknown',1,1,'credential-reference','hosted','captured-model','{}');
        INSERT INTO messages(id,conversation_id,turn_id,sequence,role,text) VALUES('message','conversation','turn',1,'user','Retained café 日本語');
        INSERT INTO operations(id,turn_id,kind,state) VALUES('operation','turn','coach_reply','unknown');
        INSERT INTO attempts(id,operation_id,state,requested_model,diagnostics,preview_text) VALUES('attempt','operation','unknown','captured-model','{\"requestId\":\"retained-provider-id\"}','Retained partial source');").unwrap();
    let preserved = [
        "personas",
        "contacts",
        "conversations",
        "turns",
        "messages",
        "operations",
        "attempts",
    ];
    let history = preserved.map(|table| rows(&db, table));
    let awards = rows(&db, "effort_awards");
    let same = |db: &Connection| {
        assert_eq!(rows(db, "effort_awards"), awards);
        assert_eq!(preserved.map(|table| rows(db, table)), history);
    };
    assert!(
        run_chain(&mut db, 56, 57, &STEPS[..12], |_| Err(AppError::new(
            ErrorCode::Storage,
            "injected final validation failure"
        )))
        .is_err()
    );
    assert_eq!(version(&db), 56);
    assert!(db.prepare("SELECT * FROM graph_engines").is_err());
    same(&db);
    run_chain(&mut db, 56, 57, &STEPS[..12], v57_graph_runtime::validate).unwrap();
    same(&db);
    for table in ["graph_engines", "graph_records", "graph_archives"] {
        assert!(rows(&db, table).is_empty(), "{table}");
    }
}
