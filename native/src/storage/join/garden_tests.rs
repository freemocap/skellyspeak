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

/// Two gardens of one learner. “mesa”, “gato” and “pan” grow in both, with other numbers and not equally far.
fn gardens(dir: &TempDir) -> (Store, Store) {
    let one = store(
        dir,
        "one.sqlite3",
        r#"INSERT INTO garden_plants(id,learner_id,language_id,view,text,variety_id,gloss,gloss_language_id,step,due_on,created_at)
             SELECT 1,id,'spanish','mesa','mesa','spanish-mexico','table','english',2,100,'2026-12-20T10:00:00.000Z' FROM learner;
           INSERT INTO garden_plants(id,learner_id,language_id,view,text,variety_id,label,thing,step,due_on,picked)
             SELECT 2,id,'spanish','el gato','el gato','spanish-mexico','The cat','thing:cat',4,90,1 FROM learner;
           INSERT INTO garden_plants(id,learner_id,language_id,view,text,variety_id,label,left_out)
             SELECT 3,id,'spanish','un pan','un pan','spanish-mexico','Loaf of bread',1 FROM learner;
           INSERT INTO drill_sessions(id,language_id,ended_at,end_reason) VALUES('first','spanish','2026-12-28T10:00:00.000Z','left'),('boxed','spanish','2026-12-28T11:00:00.000Z','left');
           INSERT INTO garden_rounds(id,learner_id,language_id,session_id,game,challenge,plants_json,finished_at,freed,chain,score,coins)
             SELECT 'shot',id,'spanish','first','slingshot',35,'[{"plant":2,"due":true,"grew":true,"step":4},{"plant":1,"due":false}]','2026-12-28T10:00:00.000Z',7,3,50,2 FROM learner;
           INSERT INTO garden_finds(round_id,nth,plant_id,was_right,taken_id,helped,seconds,day)
             VALUES('shot',0,2,1,NULL,0,1.5,20800),('shot',1,1,0,2,0,2.5,20800);
           INSERT INTO drill_items(id,language_id,variety_id,explanation_language,explanation_variety_id,text,archived)
             VALUES('bout-card','spanish','spanish-mexico','english','english-united-states','la mesa. el gato.',1);
           INSERT INTO gym_bouts(id,learner_id,language_id,session_id,station,kind,items_json,combos,drill_item_id,own_card,finished_at,score,coins)
             SELECT 'bout',id,'spanish','boxed','speed_bag','words','[]',10,'bout-card',1,'2026-12-28T11:00:00.000Z',80,1 FROM learner;"#,
    );
    let other = store(
        dir,
        "other.sqlite3",
        r#"INSERT INTO garden_plants(id,learner_id,language_id,view,text,variety_id,label,thing,step,due_on)
             SELECT 1,id,'spanish','el gato','el gato','spanish-mexico','The cat','thing:cat',4,200 FROM learner;
           INSERT INTO garden_plants(id,learner_id,language_id,view,text,variety_id,gloss,gloss_language_id,looked_up,step,due_on,message_id)
             SELECT 2,id,'spanish','mesa','Mesa','spanish-mexico','desk','english',1,1,120,'elsewhere' FROM learner;
           INSERT INTO garden_plants(id,learner_id,language_id,view,text,variety_id,gloss,gloss_language_id)
             SELECT 3,id,'spanish','cometa','cometa','spanish-mexico','kite','english' FROM learner;
           INSERT INTO garden_plants(id,learner_id,language_id,view,text,variety_id,label,step,due_on)
             SELECT 4,id,'spanish','un pan','un pan','spanish-mexico','Loaf of bread',3,110 FROM learner;
           INSERT INTO drill_sessions(id,language_id,ended_at,end_reason) VALUES('second','spanish','2026-12-29T10:00:00.000Z','left');
           INSERT INTO drill_items(id,language_id,variety_id,explanation_language,explanation_variety_id,text,archived)
             VALUES('round-card','spanish','spanish-mexico','english','english-united-states','Mesa. cometa.',1);
           INSERT INTO garden_rounds(id,learner_id,language_id,session_id,game,challenge,chosen,plants_json,drill_item_id,own_card,finished_at,freed,chain,score,came_off,coins)
             SELECT 'called',id,'spanish','second','megaphone',60,1,'[{"plant":2,"due":true},{"plant":3,"due":true}]','round-card',1,'2026-12-29T10:00:00.000Z',2,2,90,75,1 FROM learner;
           INSERT INTO garden_finds(round_id,nth,plant_id,was_right,helped,recording_id,score,day)
             VALUES('called',0,2,1,0,'recording',90,20801);"#,
    );
    (one, other)
}

/// Everything there is of a garden, by the words of it and not by the numbers they have on a device.
fn seen(db: &Connection) -> Vec<String> {
    let mut all = Vec::new();
    for sql in [
        "SELECT json_array(view,text,gloss,label,thing,looked_up,left_out,picked,step,due_on,message_id) FROM garden_plants ORDER BY view",
        "SELECT json_array(r.id,r.game,r.challenge,r.chosen,r.freed,r.score,r.came_off,r.coins,i.text,r.own_card,
                (SELECT group_concat(p.view) FROM json_each(r.plants_json) j JOIN garden_plants p ON p.id=json_extract(j.value,'$.plant')))
         FROM garden_rounds r LEFT JOIN drill_items i ON i.id=r.drill_item_id ORDER BY r.id",
        "SELECT json_array(f.round_id,f.nth,p.view,f.was_right,t.view,f.recording_id,f.score,f.day)
         FROM garden_finds f JOIN garden_plants p ON p.id=f.plant_id LEFT JOIN garden_plants t ON t.id=f.taken_id ORDER BY f.round_id,f.nth",
        "SELECT json_array(b.id,i.text,b.own_card) FROM gym_bouts b LEFT JOIN drill_items i ON i.id=b.drill_item_id ORDER BY b.id",
    ] {
        let mut rows = db.prepare(sql).unwrap();
        let rows = rows.query_map([], |r| r.get::<_, String>(0)).unwrap();
        all.extend(rows.map(Result::unwrap));
    }
    all
}

fn sent(dir: &TempDir, name: &str, from: &Store, part: &Part) -> small::Small {
    let bytes = small::write(from, part, DEVICE, "Main").unwrap();
    let folder = dir.path().join(format!("{name}-{}", part.as_str()));
    small::open(&bytes, &folder, &from.config).unwrap()
}

#[test]
fn a_word_that_grows_on_two_devices_is_one_plant_that_stands_where_it_got_to() {
    let dir = tempfile::tempdir().unwrap();
    let (mut one, mut other) = gardens(&dir);
    let from_one = sent(&dir, "one", &one, &Part::Everything);
    let from_other = sent(&dir, "other", &other, &Part::Everything);
    join(&mut one, &from_other).unwrap();
    join(&mut other, &from_one).unwrap();
    let all = seen(&one.connection);
    assert_eq!(
        all,
        [
            r#"["cometa","cometa","kite",null,null,0,0,0,0,null,null]"#,
            // Its flower was picked on one of them, and that is further than having it still.
            r#"["el gato","el gato",null,"The cat","thing:cat",0,0,1,4,90,null]"#,
            // It is as it was first, and whatever only the other one knew is known now.
            r#"["mesa","mesa","table",null,null,1,0,0,2,100,"elsewhere"]"#,
            r#"["un pan","un pan",null,"Loaf of bread",null,0,1,0,3,110,null]"#,
            r#"["called","megaphone",60,1,2,90,75,1,"Mesa. cometa.",1,"mesa,cometa"]"#,
            r#"["shot","slingshot",35,0,7,50,null,2,null,0,"el gato,mesa"]"#,
            r#"["called",0,"mesa",1,null,"recording",90,20801]"#,
            r#"["shot",0,"el gato",1,null,null,null,20800]"#,
            r#"["shot",1,"mesa",0,"el gato",null,null,20800]"#,
            r#"["bout","la mesa. el gato.",1]"#,
        ]
    );
    assert_eq!(seen(&other.connection), all);
    // Once more it changes nothing.
    join(&mut one, &from_other).unwrap();
    assert_eq!(seen(&one.connection), all);
}

#[test]
fn a_garden_travels_in_parts_as_well() {
    let dir = tempfile::tempdir().unwrap();
    let (one, _) = gardens(&dir);
    let all = seen(&one.connection);
    let mut parts = vec![Part::Now];
    let weeks = small::weeks_in(&one.connection).unwrap();
    parts.extend(weeks.into_iter().map(Part::Week));
    // Whichever of them comes first.
    for (name, turned) in [("forward", false), ("backward", true)] {
        if turned {
            parts.reverse();
        }
        let mut empty = store(&dir, &format!("{name}.sqlite3"), "");
        for part in &parts {
            join(&mut empty, &sent(&dir, name, &one, part)).unwrap();
        }
        assert_eq!(seen(&empty.connection), all, "{name}");
    }
}

#[test]
fn a_plant_that_has_grown_is_something_new_to_send() {
    let dir = tempfile::tempdir().unwrap();
    let (one, _) = gardens(&dir);
    let print = |part: &Part| small::fingerprint(&one.connection, part).unwrap();
    let before = print(&Part::Now);
    let sql = "UPDATE garden_plants SET step=3,due_on=108 WHERE id=1";
    one.connection.execute(sql, []).unwrap();
    assert_ne!(print(&Part::Now), before);
}
