use crate::storage::join::tests::{new_device, open_store};
use crate::storage::join::{join, small, small::Part};
use crate::storage::store::Store;
use tempfile::TempDir;

/// A device on which this is so.
fn store(dir: &TempDir, name: &str, sql: &str) -> Store {
    let store = open_store(dir, name);
    store.connection.execute_batch(sql).unwrap();
    store
}

/// A card for something in the Spanish of Mexico.
fn card(id: &str, text: &str, put_away: bool) -> String {
    let put_away = u8::from(put_away);
    format!(
        "INSERT INTO drill_items(id,language_id,variety_id,explanation_language,explanation_variety_id,text,archived)
           VALUES('{id}','spanish','spanish-mexico','english','english-united-states','{text}',{put_away});"
    )
}

/// A line at the bar that has this card.
fn line(card: &str) -> String {
    format!(
        "INSERT INTO gym_lines(learner_id,language_id,view,drill_item_id) SELECT id,'spanish','line of {card}','{card}' FROM learner;"
    )
}

fn sent(dir: &TempDir, from: &Store, part: &Part) -> small::Small {
    let bytes = small::write(from, part, &new_device(), "Main").unwrap();
    let folder = dir.path().join(uuid::Uuid::new_v4().to_string());
    small::open(&bytes, &folder, &from.config).unwrap()
}

/// Each hears of what the other had until then. After that this is so on both, and stays so when one hears of the other again.
fn meet(dir: &TempDir, mut one: Store, mut other: Store, check: impl Fn(&Store)) {
    let whole = &Part::Everything;
    let (from_one, from_other) = (sent(dir, &one, whole), sent(dir, &other, whole));
    join(&mut one, &from_other).unwrap();
    join(&mut other, &from_one).unwrap();
    check(&one);
    check(&other);
    join(&mut one, &sent(dir, &other, whole)).unwrap();
    check(&one);
}

fn all(store: &Store, sql: &str) -> Vec<String> {
    let mut rows = store.connection.prepare(sql).unwrap();
    let rows = rows.query_map([], |r| r.get(0)).unwrap();
    rows.collect::<rusqlite::Result<_>>().unwrap()
}

/// The texts of all cards that can be seen in Practice, and of those that can come up at the bar.
fn seen(store: &Store) -> (Vec<String>, Vec<String>) {
    let cards = "SELECT text FROM drill_items WHERE archived=0 ORDER BY text";
    let lines = "SELECT i.text FROM gym_lines l JOIN drill_items i ON i.id=l.drill_item_id AND i.archived=0 WHERE l.left_out=0 ORDER BY i.text";
    (all(store, cards), all(store, lines))
}

#[test]
fn a_card_that_can_be_seen_on_one_device_can_be_seen_on_both_and_is_there_once() {
    let there = [
        card("lifted", "¿Quieres un mapa?", false),
        line("lifted"),
        card("written", "mi casa", false),
        card("both", "el pan", false),
    ];
    // The same was boxed with here and said in the garden, and one of them is the learner's here as well.
    let here = [
        card("boxed", "¿Quieres un mapa?", true),
        card("watered", "mi casa", true),
        card("mine", "el pan", false),
        card("only-here", "la luna", true),
    ];
    let dir = tempfile::tempdir().unwrap();
    let one = store(&dir, "one.sqlite3", &there.concat());
    let other = store(&dir, "other.sqlite3", &here.concat());
    meet(&dir, one, other, |device| {
        let (cards, lines) = seen(device);
        assert_eq!(cards, ["el pan", "mi casa", "¿Quieres un mapa?"]);
        assert_eq!(lines, ["¿Quieres un mapa?"]);
    });
}

#[test]
fn a_card_that_was_made_for_a_game_comes_back_with_a_line_at_the_bar_only() {
    let dir = tempfile::tempdir().unwrap();
    let cards = |lifted: bool, boxed: bool| {
        [
            card("lifted", "¿Quieres un mapa?", lifted),
            card("boxed", "la mesa. el pan.", boxed),
        ]
        .concat()
    };
    // On one of them the bar has taken a card that a game had made, and an earlier version had sent another one in the middle of
    // a bout.
    let one = cards(false, true) + &line("lifted");
    let one = store(&dir, "one.sqlite3", &one);
    let other = store(&dir, "other.sqlite3", &cards(true, false));
    meet(&dir, one, other, |device| {
        let line = vec!["¿Quieres un mapa?".to_owned()];
        assert_eq!(seen(device), (line.clone(), line));
    });
}

#[test]
fn a_line_that_an_earlier_join_has_given_a_card_that_is_put_away_comes_up_again() {
    let dir = tempfile::tempdir().unwrap();
    let text = "¿Quieres un mapa?";
    let one = card("lifted", text, false) + &line("lifted");
    let one = store(&dir, "one.sqlite3", &one);
    let other =
        card("boxed", text, true) + &line("lifted").replace(",'lifted' FROM", ",'boxed' FROM");
    let other = store(&dir, "other.sqlite3", &other);
    assert!(seen(&other).1.is_empty());
    meet(&dir, one, other, |device| {
        assert_eq!(seen(device), (vec![text.to_owned()], vec![text.to_owned()]));
    });
}

#[test]
fn a_line_that_was_thrown_out_on_one_device_is_out_on_both() {
    let dir = tempfile::tempdir().unwrap();
    let lines = [
        card("lifted", "¿Quieres un mapa?", false),
        line("lifted"),
        card("new", "Hasta mañana.", false),
        line("new"),
    ];
    // They were thrown out on one of them, and one was lifted on the other after that.
    let one = "UPDATE gym_lines SET left_out=1; UPDATE gym_lines SET step=2,rested_on=20810 WHERE drill_item_id='lifted';";
    let one = store(&dir, "one.sqlite3", &(lines.concat() + one));
    let other = "UPDATE gym_lines SET step=1,rested_on=20830 WHERE drill_item_id='lifted';";
    let other = store(&dir, "other.sqlite3", &(lines.concat() + other));
    meet(&dir, one, other, |device| {
        let stands = "SELECT view||': '||left_out||' '||step||' '||COALESCE(rested_on,'never') FROM gym_lines ORDER BY view";
        assert_eq!(
            all(device, stands),
            ["line of lifted: 1 2 20830", "line of new: 1 0 never"]
        );
        assert!(seen(device).1.is_empty());
    });
}

/// Every kind of round, each with a card that was only made for it. None has come to its end.
fn rounds_that_go_on() -> String {
    let mut sql = String::new();
    for id in ["bout", "combo", "item", "guest", "called", "watered"] {
        sql += &card(id, &format!("made for {id}"), false);
    }
    // There is only ever one session that goes on. The others were broken off, and nobody has looked at them since.
    for id in ["boxed", "served", "shouted"] {
        sql += &format!(
            "INSERT INTO drill_sessions(id,language_id,ended_at,end_reason) VALUES('{id}','spanish','2026-12-29T10:00:00.000Z','interrupted');"
        );
    }
    sql + "INSERT INTO drill_sessions(id,language_id) VALUES('poured','spanish');
           INSERT INTO gym_bouts(id,learner_id,language_id,session_id,station,kind,items_json,combos,drill_item_id,own_card)
             SELECT 'bout',id,'spanish','boxed','bag','words','[{\"item\":\"item\",\"own\":true}]',9,'bout',1 FROM learner;
           INSERT INTO gym_combos(bout_id,nth,order_json,drill_item_id,own_card) VALUES('bout',0,'[0]','combo',1);
           INSERT INTO cafe_shifts(id,learner_id,language_id,session_id,rush,step) SELECT 'shift',id,'spanish','served',0,1 FROM learner;
           INSERT INTO cafe_guests(shift_id,nth,text,back,wants_json,drill_item_id,own_card) VALUES('shift',0,'Un café.','un café','[]','guest',1);
           INSERT INTO garden_rounds(id,learner_id,language_id,session_id,game,challenge,plants_json,drill_item_id,own_card)
             SELECT 'called',id,'spanish','shouted','megaphone',40,'[]','called',1 FROM learner;
           INSERT INTO garden_rounds(id,learner_id,language_id,session_id,game,challenge,plants_json)
             SELECT 'watered',id,'spanish','poured','watering',40,'[{\"plant\":1,\"item\":\"watered\",\"own\":true}]' FROM learner;"
}

#[test]
fn cards_of_a_round_that_goes_on_arrive_put_away() {
    let dir = tempfile::tempdir().unwrap();
    let mine = card("mine", "mi casa", false);
    let one = store(&dir, "one.sqlite3", &(rounds_that_go_on() + &mine));
    assert_eq!(seen(&one).0.len(), 7);
    for part in [Part::Everything, Part::Now] {
        let name = format!("{}.sqlite3", part.as_str());
        let mut other = store(&dir, &name, "");
        join(&mut other, &sent(&dir, &one, &part)).unwrap();
        assert_eq!(seen(&other).0, ["mi casa"], "{part:?}");
        assert_eq!(all(&other, "SELECT id FROM drill_items").len(), 7);
        // Nothing else of these rounds has come.
        assert!(all(&other, "SELECT id FROM drill_sessions").is_empty());
        assert!(
            all(
                &other,
                "SELECT id FROM gym_bouts UNION SELECT id FROM garden_rounds"
            )
            .is_empty()
        );
    }
}

#[test]
fn a_join_leaves_the_cards_of_a_round_alone_that_goes_on_here() {
    let dir = tempfile::tempdir().unwrap();
    // On the other device one of them is put away, and one with the same text as another is the learner's own.
    let there = card("bout", "made for bout", true) + &card("theirs", "made for watered", false);
    let there = store(&dir, "there.sqlite3", &there);
    let from_there = sent(&dir, &there, &Part::Everything);
    // Joining brings all rounds to their end but the one whose session still goes on.
    let mut here = store(&dir, "here.sqlite3", &rounds_that_go_on());
    let village = "INSERT INTO practice_coins(learner_id,counted_from) SELECT id,'2026-12-01T00:00:00.000Z' FROM learner";
    here.connection.execute(village, []).unwrap();
    join(&mut here, &from_there).unwrap();
    let watered = "SELECT archived||'' FROM drill_items WHERE id='watered'";
    assert_eq!(all(&here, watered), ["0"]);
    // Once that is over, only the learner's own is left.
    let over = "UPDATE drill_sessions SET ended_at='2026-12-30T10:00:00.000Z',end_reason='left' WHERE ended_at IS NULL";
    here.connection.execute(over, []).unwrap();
    crate::world::store::settle_world(&here.connection, &here.config).unwrap();
    let open = "SELECT id FROM drill_items WHERE archived=0";
    assert_eq!(all(&here, open), ["theirs"]);
}

/// A session of Practice that began on a Sunday shortly before midnight, with a take on either side of it and what they have
/// earned. In the end one was written down after it was over.
const OVER_MIDNIGHT: &str = "
    INSERT INTO drill_sessions(id,language_id,started_at,ended_at,end_reason)
      VALUES('session','spanish','2026-12-27T23:55:00.000Z','2026-12-28T00:05:00.000Z','left');
    INSERT INTO drill_visits(id,session_id,drill_item_id,entered_at,left_at)
      VALUES('visit','session','mine','2026-12-27T23:55:00.000Z','2026-12-28T00:05:00.000Z');
    INSERT INTO transcription_attempts(id,drill_item_id,drill_visit_id,route,model,profile_revision,state,started_at)
      VALUES('before','mine','visit','custom','fixture',1,'succeeded','2026-12-27T23:58:00.000Z'),
            ('after','mine','visit','custom','fixture',1,'succeeded','2026-12-28T00:04:00.000Z');
    INSERT INTO drill_attempts(id,drill_item_id,transcription_attempt_id,visit_id,sequence,transcript,comparison,created_at)
      VALUES('said-before','mine','before','visit',1,'mi casa','{}','2026-12-27T23:58:01.000Z'),
            ('said-after','mine','after','visit',2,'mi casa','{}','2026-12-28T00:05:01.000Z');
    INSERT INTO effort_awards(id,dimension,source_id,language_id,variety_id,policy,created_at)
      VALUES('for-before','practice_attempts','before','spanish','spanish-mexico','test','2026-12-27T23:58:01.000Z'),
            ('for-after','practice_attempts','after','spanish','spanish-mexico','test','2026-12-28T00:05:01.000Z');";

/// Everything that was said, each with the session that it belongs to and what it has earned.
const SAID: &str = "SELECT t.id||' '||COALESCE(v.session_id,'nowhere')||' '||a.transcript||' '||e.id FROM transcription_attempts t
    LEFT JOIN drill_visits v ON v.id=t.drill_visit_id JOIN drill_attempts a ON a.transcription_attempt_id=t.id AND a.visit_id IS t.drill_visit_id
    JOIN effort_awards e ON e.source_id=t.id ORDER BY t.id";

#[test]
fn what_is_said_in_a_session_goes_along_with_it_also_after_midnight_on_sunday() {
    let dir = tempfile::tempdir().unwrap();
    let one = store(
        &dir,
        "one.sqlite3",
        &(card("mine", "mi casa", false) + OVER_MIDNIGHT),
    );
    let said = [
        "after session mi casa for-after",
        "before session mi casa for-before",
    ];
    assert_eq!(all(&one, SAID), said);
    // All of it is in the week that the session began in, and nothing of it in the other one.
    let weeks = ["2026-12-21", "2026-12-28"].map(|week| Part::Week(week.into()));
    for (part, there) in weeks.iter().zip([2, 0]) {
        let small = rusqlite::Connection::open(sent(&dir, &one, part).path).unwrap();
        for table in ["transcription_attempts", "drill_attempts", "effort_awards"] {
            let sql = format!("SELECT COUNT(*) FROM {table}");
            let many: i64 = small.query_row(&sql, [], |r| r.get(0)).unwrap();
            assert_eq!(many, there, "{table} in {part:?}");
        }
    }
    for turned in [false, true] {
        let mut other = store(&dir, &format!("other-{turned}.sqlite3"), "");
        let mut parts = weeks.to_vec();
        if turned {
            parts.reverse();
        }
        for part in &parts {
            join(&mut other, &sent(&dir, &one, part)).unwrap();
        }
        assert_eq!(all(&other, SAID), said);
    }
}

#[test]
fn whatever_was_left_out_is_something_new_to_send_once_the_session_is_over() {
    let dir = tempfile::tempdir().unwrap();
    let goes_on = OVER_MIDNIGHT.replace(
        "'2026-12-28T00:05:00.000Z','left');\n    INSERT INTO drill_visits",
        "NULL,NULL);\n    INSERT INTO drill_visits",
    );
    assert_ne!(goes_on, OVER_MIDNIGHT);
    let one = store(
        &dir,
        "one.sqlite3",
        &(card("mine", "mi casa", false) + &goes_on),
    );
    let mut other = store(&dir, "other.sqlite3", "");
    let week = Part::Week("2026-12-21".into());
    let print = || small::fingerprint(&one.connection, &week).unwrap();
    for part in [&Part::Everything, &week, &Part::Week("2026-12-28".into())] {
        join(&mut other, &sent(&dir, &one, part)).unwrap();
        for table in ["transcription_attempts", "drill_attempts", "effort_awards"] {
            let sql = format!(
                "SELECT id FROM {table} WHERE id IN ('before','after','said-before','said-after','for-before','for-after')"
            );
            assert!(all(&other, &sql).is_empty(), "{table} in {part:?}");
        }
    }
    let before = print();
    let over = "UPDATE drill_sessions SET ended_at='2026-12-28T00:05:00.000Z',end_reason='left'";
    one.connection.execute(over, []).unwrap();
    assert_ne!(print(), before);
    join(&mut other, &sent(&dir, &one, &week)).unwrap();
    assert_eq!(all(&other, SAID), all(&one, SAID));
    assert_eq!(all(&other, SAID).len(), 2);
    // What is written down even later is sent as well.
    let before = print();
    let late = "INSERT INTO effort_awards(id,dimension,source_id,language_id,variety_id,policy,created_at)
                  VALUES('late','practice_attempts','another','spanish','spanish-mexico','test','2026-12-29T10:00:00.000Z')";
    one.connection.execute(late, []).unwrap();
    assert_eq!(
        print(),
        before,
        "it belongs to no session, and so to the week after"
    );
    let removed = "DELETE FROM drill_attempts WHERE id='said-after'";
    one.connection.execute(removed, []).unwrap();
    assert_ne!(print(), before);
}
