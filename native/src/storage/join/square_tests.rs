use crate::storage::join::{join, small, small::Part};
use crate::storage::store::Store;
use rusqlite::Connection;
use tempfile::TempDir;

const DEVICE: &str = "00000000-0000-4000-8000-000000000001";

fn store(dir: &TempDir, name: &str, sql: &str) -> Store {
    let mut store = Store::open(&dir.path().join(name)).unwrap();
    store.prepare_chat().unwrap();
    store.connection.execute_batch(sql).unwrap();
    store
}

/// Two rounds: one that is over, and one that still goes on.
const PLAYED: &str = r#"INSERT INTO drill_sessions(id,language_id,started_at,ended_at,end_reason)
      VALUES('first','spanish','2026-12-30T10:00:00.000Z','2026-12-30T10:02:00.000Z','left');
    INSERT INTO drill_sessions(id,language_id,started_at) VALUES('second','spanish','2026-12-30T11:00:00.000Z');
    INSERT INTO square_rounds(id,learner_id,language_id,session_id,challenge,chosen,started_at,finished_at,came_off,coins)
      SELECT 'over',id,'spanish','first',45,1,'2026-12-30T10:00:00.000Z','2026-12-30T10:02:00.000Z',75,12 FROM learner;
    INSERT INTO square_rounds(id,learner_id,language_id,session_id,challenge,started_at)
      SELECT 'open',id,'spanish','second',50,'2026-12-30T11:00:00.000Z' FROM learner;
    INSERT INTO square_calls(round_id,nth,text,person,misses,read,early,seconds,coins,found_at) VALUES
      ('over',0,'Busco a mi hermana.',3,0,0,1,2.5,3,'2026-12-30T10:00:10.000Z'),
      ('over',1,'Mi tío lleva gorra.',5,2,1,0,9.0,1,'2026-12-30T10:00:30.000Z'),
      ('open',0,'Busco a mi prima.',1,0,0,0,NULL,0,NULL);"#;

fn seen(db: &Connection) -> Vec<String> {
    let mut all = Vec::new();
    for sql in [
        "SELECT json_array(id,challenge,chosen,came_off,coins) FROM square_rounds ORDER BY id",
        "SELECT json_array(round_id,nth,text,person,misses,read,early,coins) FROM square_calls ORDER BY round_id,nth",
    ] {
        let mut rows = db.prepare(sql).unwrap();
        let rows = rows.query_map([], |r| r.get::<_, String>(0)).unwrap();
        all.extend(rows.map(Result::unwrap));
    }
    all
}

#[test]
fn a_round_that_is_over_is_on_the_other_device_as_well_and_only_once() {
    let dir = tempfile::tempdir().unwrap();
    let one = store(&dir, "one.sqlite3", PLAYED);
    let mut parts = vec![Part::Everything, Part::Now];
    let weeks = small::weeks_in(&one.connection).unwrap();
    parts.extend(weeks.into_iter().map(Part::Week));
    let mut other = store(&dir, "other.sqlite3", "");
    for part in &parts {
        let bytes = small::write(&one, part, DEVICE, "Main").unwrap();
        let folder = dir.path().join(part.as_str());
        let sent = small::open(&bytes, &folder, &one.config).unwrap();
        join(&mut other, &sent).unwrap();
    }
    assert_eq!(
        seen(&other.connection),
        [
            r#"["over",45,1,75,12]"#,
            r#"["over",0,"Busco a mi hermana.",3,0,0,1,3]"#,
            r#"["over",1,"Mi tío lleva gorra.",5,2,1,0,1]"#,
        ]
    );
}

#[test]
fn somebody_who_was_found_since_is_something_new_to_send() {
    let dir = tempfile::tempdir().unwrap();
    let one = store(&dir, "one.sqlite3", PLAYED);
    let print = || small::fingerprint(&one.connection, &Part::Everything).unwrap();
    let before = print();
    let sql = "UPDATE square_calls SET misses=1 WHERE round_id='open'";
    one.connection.execute(sql, []).unwrap();
    assert_ne!(print(), before);
}
