//! Verification suites for compact `.skelly` export, validation, and transactional join.
use super::*;
use crate::model::{Action, Command, Theme};
use crate::storage::join::small::Part;
use crate::storage::store::SCHEMA_VERSION;
use flate2::{Compression, write::GzEncoder};
use rusqlite::{Connection, params};
use std::io::Write;
use uuid::Uuid;

pub(super) fn new_device() -> String {
    Uuid::new_v4().to_string()
}

pub(super) fn open_store(dir: &tempfile::TempDir, name: &str) -> Store {
    let mut store = Store::open(&dir.path().join(name)).unwrap();
    store.prepare_chat().unwrap();
    store
}

pub(super) fn insert_village(
    store: &Store,
    id: &str,
    region_id: &str,
    name: &str,
    lang: &str,
    level: i64,
) {
    let lid: String = store
        .connection
        .query_row("SELECT id FROM learner WHERE singleton=1", [], |r| r.get(0))
        .unwrap();
    let template_id = store
        .config
        .village_templates()
        .templates
        .first()
        .map(|t| t.id.as_str())
        .unwrap_or("oaxaca");
    store
        .connection
        .execute(
            "INSERT INTO villages(id, learner_id, region_id, template_id, name, language_id, variety_id, globe_lat, globe_lon, town_level, town_xp, local_momentum)
             VALUES(?1, ?2, ?3, ?4, ?5, ?6, 'spanish-mexico', 19.4, -99.1, ?7, 50, 10)",
            params![id, lid, region_id, template_id, name, lang, level],
        )
        .unwrap();
}

pub(super) fn insert_talk(
    store: &Store,
    conv_id: &str,
    created_at: &str,
    turns: &[(&str, &str, &str, &str)], // (turn_id, msg_id, text, created_at)
) {
    let contact_id: String = store
        .connection
        .query_row("SELECT id FROM contacts LIMIT 1", [], |r| r.get(0))
        .unwrap();
    let lang: String = store
        .connection
        .query_row(
            "SELECT p.language_id FROM contacts c JOIN personas p ON p.id=c.persona_id WHERE c.id=?1",
            [&contact_id],
            |r| r.get(0),
        )
        .unwrap();
    store
        .connection
        .execute(
            "INSERT OR IGNORE INTO conversations(id, contact_id, language_id, title, archived, revision, created_at, last_used)
             VALUES(?1, ?2, ?3, 'Talk', 0, 1, ?4, 100)",
            params![conv_id, contact_id, lang, created_at],
        )
        .unwrap();
    store
        .connection
        .execute(
            "INSERT OR IGNORE INTO conversation_settings(conversation_id, revision, settings)
             SELECT ?1, 1, settings FROM conversation_settings LIMIT 1",
            [conv_id],
        )
        .unwrap();
    let lang_ctx = store.config.resolve(&lang, None, "english").unwrap();
    let ctx = serde_json::json!({
        "languageContext": lang_ctx,
        "candidateConstructs": [],
        "speechVoice": "coral",
        "messages": [{"role": "system", "content": "SECRET PROMPT"}],
        "target": {"endpoint": "https://private.invalid", "credential": "cred-secret"},
        "speechTarget": {"endpoint": "https://speech.invalid"}
    })
    .to_string();
    for (idx, (tid, mid, text, ts)) in turns.iter().enumerate() {
        store
            .connection
            .execute(
                "INSERT INTO turns(id, conversation_id, state, paused, profile_revision, credential_id, route, model, context, created_at)
                 VALUES(?1, ?2, 'succeeded', 0, 1, 'cred-123', 'hosted', 'test-model', ?3, ?4)",
                params![tid, conv_id, ctx, ts],
            )
            .unwrap();
        store
            .connection
            .execute(
                "INSERT INTO turn_execution_owners(turn_id, executor, channel) VALUES(?1, 'legacy', 'persona_reply')",
                [tid],
            )
            .unwrap();
        store
            .connection
            .execute(
                "INSERT INTO messages(id, conversation_id, turn_id, sequence, role, text, created_at)
                 VALUES(?1, ?2, ?3, ?4, 'user', ?5, ?6)",
                params![mid, conv_id, tid, (idx as i64) + 1, text, ts],
            )
            .unwrap();
    }
}

#[allow(clippy::too_many_arguments)]
pub(super) fn add_coins(
    store: &Store,
    id: &str,
    village_id: Option<&str>,
    delta: i64,
    reason: &str,
    source_kind: &str,
    source_id: &str,
    meta: &str,
    created_at: &str,
) {
    let lid: String = store
        .connection
        .query_row("SELECT id FROM learner WHERE singleton=1", [], |r| r.get(0))
        .unwrap();
    store
        .connection
        .execute(
            "INSERT INTO currency_ledger(id, learner_id, village_id, delta, reason, source_kind, source_id, policy_id, metadata_json, created_at)
             VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, 'test-policy', ?8, ?9)",
            params![id, lid, village_id, delta, reason, source_kind, source_id, meta, created_at],
        )
        .unwrap();
}

pub(super) fn coins_of(store: &Store) -> i64 {
    store
        .connection
        .query_row(
            "SELECT COALESCE(SUM(delta), 0) FROM currency_ledger",
            [],
            |r| r.get(0),
        )
        .unwrap()
}

fn state_signature(store: &Store) -> serde_json::Value {
    let db = &store.connection;
    let villages: Vec<(String, String, i64)> = db
        .prepare("SELECT region_id, name, town_level FROM villages ORDER BY region_id")
        .unwrap()
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap();
    let buildings: Vec<(String, String, String, i64)> = db
        .prepare("SELECT v.region_id, b.slot_id, b.archetype_id, b.tier FROM village_buildings b JOIN villages v ON v.id=b.village_id ORDER BY v.region_id, b.slot_id")
        .unwrap()
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap();
    let talks: Vec<(String, Vec<String>)> = db
        .prepare("SELECT id FROM conversations WHERE EXISTS(SELECT 1 FROM messages m WHERE m.conversation_id=conversations.id) ORDER BY id")
        .unwrap()
        .query_map([], |r| r.get::<_, String>(0))
        .unwrap()
        .map(|cid| {
            let cid = cid.unwrap();
            let msgs: Vec<String> = db
                .prepare("SELECT id || ':' || text FROM messages WHERE conversation_id=?1 ORDER BY sequence")
                .unwrap()
                .query_map([&cid], |r| r.get(0))
                .unwrap()
                .collect::<rusqlite::Result<_>>()
                .unwrap();
            (cid, msgs)
        })
        .collect();
    let topics: Vec<String> = db
        .prepare("SELECT text FROM saved_topics ORDER BY text")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap();
    let streaks: Vec<(String, i64, i64)> = db
        .prepare("SELECT scope, day, run_length FROM streak_days ORDER BY scope, day")
        .unwrap()
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap();
    serde_json::json!({
        "villages": villages,
        "buildings": buildings,
        "talks": talks,
        "topics": topics,
        "streaks": streaks,
        "coins": coins_of(store),
    })
}

#[test]
fn every_table_has_a_rule() {
    let dir = tempfile::tempdir().unwrap();
    let store = open_store(&dir, "rules.sqlite3");
    let tables = rules::verify_all_tables_classified(&store.connection).unwrap();
    assert!(tables.len() > 60);
}

#[test]
fn a_small_save_opens_like_the_whole_one_and_nothing_private_travels() {
    let dir = tempfile::tempdir().unwrap();
    let store = open_store(&dir, "full.sqlite3");
    insert_village(&store, "v1", "oaxaca", "Oaxaca", "spanish", 3);
    insert_talk(
        &store,
        "conv-1",
        "2026-12-28T10:00:00.000Z",
        &[("t1", "m1", "Hola mundo", "2026-12-28T10:01:00.000Z")],
    );
    add_coins(
        &store,
        "l1",
        Some("v1"),
        25,
        "turn_understood",
        "turn",
        "t1",
        "{}",
        "2026-12-28T10:01:00.000Z",
    );

    let device = new_device();
    let bytes = small::write(&store, &Part::Everything, &device, "Main Save").unwrap();
    let unpack_dir = dir.path().join("unpacked");
    let opened = small::open(&bytes, &unpack_dir, &store.config).unwrap();
    assert_eq!(opened.from.device, device);
    assert_eq!(opened.from.save_name, "Main Save");
    assert_eq!(opened.from.summary.villages, 1);
    assert_eq!(opened.from.summary.talks, 1);
    assert_eq!(opened.from.summary.coins, 25);

    // Verify private fields stripped from turns.
    let opened_db = Connection::open(&opened.path).unwrap();
    let (cred, ctx): (String, String) = opened_db
        .query_row(
            "SELECT credential_id, context FROM turns WHERE id='t1'",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert!(cred.is_empty());
    assert!(!ctx.contains("SECRET PROMPT"));
    assert!(!ctx.contains("private.invalid"));
    assert!(!ctx.contains("speech.invalid"));
    assert!(ctx.contains("languageContext"));

    // Verify small save opens cleanly as a full Store and settle_world adds no duplicate coins.
    drop(opened_db);
    let reopened = Store::open(&opened.path).unwrap();
    assert_eq!(coins_of(&reopened), 25);
    crate::world::store::settle_world(&reopened.connection, &reopened.config).unwrap();
    assert_eq!(coins_of(&reopened), 25);
}

#[test]
fn a_week_holds_what_happened_in_it_and_fingerprint_changes_with_its_part_only() {
    let dir = tempfile::tempdir().unwrap();
    let store = open_store(&dir, "weeks.sqlite3");
    insert_talk(
        &store,
        "conv-w1",
        "2026-12-22T10:00:00.000Z", // Tuesday of week 2026-12-21
        &[("tw1", "mw1", "Week one", "2026-12-22T10:01:00.000Z")],
    );
    insert_talk(
        &store,
        "conv-w2",
        "2026-12-29T10:00:00.000Z", // Tuesday of week 2026-12-28
        &[("tw2", "mw2", "Week two", "2026-12-29T10:01:00.000Z")],
    );
    let weeks = small::weeks_in(&store.connection).unwrap();
    assert!(weeks.contains(&"2026-12-21".to_owned()));
    assert!(weeks.contains(&"2026-12-28".to_owned()));

    let fp_now_1 = small::fingerprint(&store.connection, &Part::Now).unwrap();
    let fp_w1_1 = small::fingerprint(&store.connection, &Part::Week("2026-12-21".into())).unwrap();
    let fp_w2_1 = small::fingerprint(&store.connection, &Part::Week("2026-12-28".into())).unwrap();

    // Add a saved topic -> only Now fingerprint changes.
    store
        .connection
        .execute(
            "INSERT INTO saved_topics(id, text) VALUES('top1', 'Markets')",
            [],
        )
        .unwrap();
    let fp_now_2 = small::fingerprint(&store.connection, &Part::Now).unwrap();
    let fp_w1_2 = small::fingerprint(&store.connection, &Part::Week("2026-12-21".into())).unwrap();
    let fp_w2_2 = small::fingerprint(&store.connection, &Part::Week("2026-12-28".into())).unwrap();
    assert_ne!(fp_now_1, fp_now_2);
    assert_eq!(fp_w1_1, fp_w1_2);
    assert_eq!(fp_w2_1, fp_w2_2);

    // Join Now + both week parts into an empty device and verify it matches Everything.
    let dev = new_device();
    let mut target = open_store(&dir, "target.sqlite3");
    for part in [
        Part::Now,
        Part::Week("2026-12-21".into()),
        Part::Week("2026-12-28".into()),
    ] {
        let bytes = small::write(&store, &part, &dev, "Main").unwrap();
        let opened = small::open(
            &bytes,
            &dir.path().join(format!("u-{}", part.as_str())),
            &target.config,
        )
        .unwrap();
        join(&mut target, &opened).unwrap();
    }
    assert_eq!(state_signature(&target), state_signature(&store));
}

#[test]
fn a_file_that_is_no_save_is_refused() {
    let dir = tempfile::tempdir().unwrap();
    let store = open_store(&dir, "refuse.sqlite3");
    let dev = new_device();
    let valid = small::write(&store, &Part::Everything, &dev, "Main").unwrap();

    // Cut short
    assert!(
        small::open(
            &valid[..valid.len() / 2],
            &dir.path().join("r1"),
            &store.config
        )
        .is_err()
    );

    // Random non-SQLite gzip
    let mut enc = GzEncoder::new(Vec::new(), Compression::default());
    enc.write_all(b"not a sqlite file at all, just text")
        .unwrap();
    let bad_gz = enc.finish().unwrap();
    assert!(small::open(&bad_gz, &dir.path().join("r2"), &store.config).is_err());

    // SQLite DB belonging to another program
    let other_path = dir.path().join("other.sqlite3");
    let other = Connection::open(&other_path).unwrap();
    other.execute("CREATE TABLE foo(x INT)", []).unwrap();
    drop(other);
    let mut enc = GzEncoder::new(Vec::new(), Compression::default());
    enc.write_all(&std::fs::read(&other_path).unwrap()).unwrap();
    let other_gz = enc.finish().unwrap();
    assert!(small::open(&other_gz, &dir.path().join("r3"), &store.config).is_err());

    // Valid save tampered with an extra trigger
    let tampered_dir = dir.path().join("tampered");
    let opened = small::open(&valid, &tampered_dir, &store.config).unwrap();
    let db = Connection::open(&opened.path).unwrap();
    db.execute(
        "CREATE TRIGGER sneaky AFTER INSERT ON saved_topics BEGIN SELECT 1; END",
        [],
    )
    .unwrap();
    drop(db);
    let mut enc = GzEncoder::new(Vec::new(), Compression::default());
    enc.write_all(&std::fs::read(&opened.path).unwrap())
        .unwrap();
    let extra_trigger_gz = enc.finish().unwrap();
    assert!(small::open(&extra_trigger_gz, &dir.path().join("r4"), &store.config).is_err());

    // Newer schema version -> refused with NEWER_FORMAT diagnostic code
    let newer_dir = dir.path().join("newer");
    let opened = small::open(&valid, &newer_dir, &store.config).unwrap();
    let db = Connection::open(&opened.path).unwrap();
    db.pragma_update(None, "user_version", SCHEMA_VERSION + 1)
        .unwrap();
    drop(db);
    let mut enc = GzEncoder::new(Vec::new(), Compression::default());
    enc.write_all(&std::fs::read(&opened.path).unwrap())
        .unwrap();
    let newer_gz = enc.finish().unwrap();
    let err = small::open(&newer_gz, &dir.path().join("r5"), &store.config)
        .err()
        .unwrap();
    assert_eq!(err.diagnostics.unwrap()["code"], "NEWER_FORMAT");
}

#[test]
fn two_devices_end_up_the_same_and_joining_again_changes_nothing() {
    let dir = tempfile::tempdir().unwrap();
    let mut a = open_store(&dir, "a.sqlite3");
    let mut b = open_store(&dir, "b.sqlite3");

    // Device A plays in Oaxaca, upgrades bakery to tier 2, continues talk-shared with turn tA,
    // and sets its own theme to Dark (device-local!).
    insert_village(&a, "va-oax", "oaxaca", "Oaxaca", "spanish", 2);
    a.connection
        .execute(
            "INSERT INTO village_buildings(village_id, slot_id, archetype_id, tier, updated_at) VALUES('va-oax', 'slot_1', 'bakery', 2, '2026-12-28T12:00:00.000Z')",
            [],
        )
        .unwrap();
    insert_talk(
        &a,
        "talk-shared",
        "2026-12-28T09:00:00.000Z",
        &[
            (
                "t-root",
                "m-root",
                "Buenos días",
                "2026-12-28T09:00:00.000Z",
            ),
            ("t-a", "m-a", "Quisiera pan", "2026-12-28T10:00:00.000Z"),
        ],
    );
    add_coins(
        &a,
        "la-1",
        Some("va-oax"),
        50,
        "turn_understood",
        "turn",
        "t-a",
        "{}",
        "2026-12-28T10:00:00.000Z",
    );
    // Device A buys gym bag
    add_coins(
        &a,
        "la-bag",
        Some("va-oax"),
        -20,
        "building_upgrade",
        "upgrade",
        "gym:va-oax:bag",
        r#"{"kind":"gymEquipment","station":"bag"}"#,
        "2026-12-28T11:00:00.000Z",
    );
    // Device A sets theme Dark (must stay local)
    {
        let snap = a.snapshot().unwrap();
        let mut prefs = snap.learner.preferences;
        prefs.theme = Theme::Dark;
        let sid = a.session_id.clone();
        a.execute(Command {
            session_id: sid,
            action_id: Uuid::new_v4().to_string(),
            action: Action::UpdateLearner {
                expected_revision: snap.learner.revision,
                name: snap.learner.name,
                preferences: prefs,
            },
        })
        .unwrap();
    }

    // Device B also discovers Oaxaca with a different UUID, upgrades bakery to tier 1,
    // continues talk-shared independently with tB (later), and also buys gym bag.
    insert_village(&b, "vb-oax", "oaxaca", "Oaxaca", "spanish", 3);
    b.connection
        .execute(
            "INSERT INTO village_buildings(village_id, slot_id, archetype_id, tier, updated_at) VALUES('vb-oax', 'slot_1', 'bakery', 1, '2026-12-28T11:00:00.000Z')",
            [],
        )
        .unwrap();
    insert_talk(
        &b,
        "talk-shared",
        "2026-12-28T09:00:00.000Z",
        &[
            (
                "t-root",
                "m-root",
                "Buenos días",
                "2026-12-28T09:00:00.000Z",
            ),
            (
                "t-b",
                "m-b",
                "Un café por favor",
                "2026-12-28T10:30:00.000Z",
            ),
        ],
    );
    add_coins(
        &b,
        "lb-1",
        Some("vb-oax"),
        40,
        "turn_understood",
        "turn",
        "t-b",
        "{}",
        "2026-12-28T10:30:00.000Z",
    );
    add_coins(
        &b,
        "lb-bag",
        Some("vb-oax"),
        -20,
        "building_upgrade",
        "upgrade",
        "gym:vb-oax:bag",
        r#"{"kind":"gymEquipment","station":"bag"}"#,
        "2026-12-28T11:30:00.000Z",
    );

    let dev_a = new_device();
    let dev_b = new_device();
    let bytes_a = small::write(&a, &Part::Everything, &dev_a, "PC").unwrap();
    let bytes_b = small::write(&b, &Part::Everything, &dev_b, "Phone").unwrap();

    let small_b = small::open(&bytes_b, &dir.path().join("sb"), &a.config).unwrap();
    let small_a = small::open(&bytes_a, &dir.path().join("sa"), &b.config).unwrap();

    join(&mut a, &small_b).unwrap();
    join(&mut b, &small_a).unwrap();

    // Both devices end up with identical meaning: 1 merged town (level 3, bakery tier 2),
    // 2 talks (original + deterministic fork for t-b), coins = 50 + 40 - 20 = 70 (bag charged once!).
    assert_eq!(state_signature(&a), state_signature(&b));
    assert_eq!(coins_of(&a), 70);
    assert_eq!(a.snapshot().unwrap().learner.preferences.theme, Theme::Dark);
    assert_ne!(b.snapshot().unwrap().learner.preferences.theme, Theme::Dark);

    // Joining again changes nothing.
    let before = state_signature(&a);
    let second = join(&mut a, &small_b).unwrap();
    assert_eq!(state_signature(&a), before);
    assert_eq!(second.talks, 0);
    assert_eq!(second.towns, 0);
}

#[test]
fn three_devices_in_any_order_end_up_the_same() {
    let dir = tempfile::tempdir().unwrap();
    let devs = [new_device(), new_device(), new_device()];
    let mut exports = Vec::new();
    for (idx, dev) in devs.iter().enumerate() {
        let s = open_store(&dir, &format!("src-{idx}.sqlite3"));
        insert_village(
            &s,
            &format!("v-{idx}"),
            "kyoto",
            "Kyoto",
            "japanese",
            (idx + 1) as i64,
        );
        insert_talk(
            &s,
            &format!("conv-{idx}"),
            "2026-12-28T10:00:00.000Z",
            &[(
                &format!("t-{idx}"),
                &format!("m-{idx}"),
                &format!("Line {idx}"),
                &format!("2026-12-28T10:0{idx}:00.000Z"),
            )],
        );
        add_coins(
            &s,
            &format!("c-{idx}"),
            Some(&format!("v-{idx}")),
            10 * (idx as i64 + 1),
            "turn_understood",
            "turn",
            &format!("t-{idx}"),
            "{}",
            "2026-12-28T10:00:00.000Z",
        );
        s.connection
            .execute(
                "INSERT INTO streak_days(scope, day, run_length, occurred_at, utc_offset_seconds, session_id, claimed, policy) VALUES('', ?1, 1, 1000, 0, 's', 0, 'daily-streak-1')",
                [20810 + idx as i64],
            )
            .unwrap();
        exports.push(small::write(&s, &Part::Everything, dev, &format!("D{idx}")).unwrap());
    }

    let orders = [
        [0, 1, 2],
        [0, 2, 1],
        [1, 0, 2],
        [1, 2, 0],
        [2, 0, 1],
        [2, 1, 0],
    ];
    let mut baseline: Option<serde_json::Value> = None;
    for (run, order) in orders.iter().enumerate() {
        let mut target = open_store(&dir, &format!("order-{run}.sqlite3"));
        for &idx in order {
            let opened = small::open(
                &exports[idx],
                &dir.path().join(format!("u-{run}-{idx}")),
                &target.config,
            )
            .unwrap();
            join(&mut target, &opened).unwrap();
        }
        let sig = state_signature(&target);
        if let Some(expected) = &baseline {
            assert_eq!(&sig, expected, "order {order:?} diverged");
        } else {
            // 3 consecutive streak days => run_lengths 1, 2, 3!
            assert_eq!(sig["coins"], 60);
            assert_eq!(sig["streaks"][2][2], 3);
            baseline = Some(sig);
        }
    }
}

#[test]
fn fading_retracted_when_other_device_played_and_coins_never_go_below_zero() {
    let dir = tempfile::tempdir().unwrap();
    let mut a = open_store(&dir, "fade-a.sqlite3");
    let b = open_store(&dir, "fade-b.sqlite3");

    let lid_a: String = a
        .connection
        .query_row("SELECT id FROM learner WHERE singleton=1", [], |r| r.get(0))
        .unwrap();
    // Device A has pace=2, was idle, and recorded a `lost` mark on 2026-12-28.
    a.connection
        .execute(
            "INSERT INTO behavioral_state(learner_id, policy_id, ring_pace_days) VALUES(?1, 'p', 2)",
            [&lid_a],
        )
        .unwrap();
    a.connection
        .execute(
            "INSERT INTO place_marks(learner_id, place_id, kind, created_at) VALUES(?1, 'oaxaca', 'planted', '2026-12-20T10:00:00.000Z')",
            [&lid_a],
        )
        .unwrap();
    a.connection
        .execute(
            "INSERT INTO place_marks(learner_id, place_id, kind, created_at) VALUES(?1, 'oaxaca', 'lost', '2026-12-28T10:00:00.000Z')",
            [&lid_a],
        )
        .unwrap();
    // Also put A slightly negative via spend so floor-at-zero adjustment triggers.
    add_coins(
        &a,
        "spend-over",
        None,
        -15,
        "shop_purchase",
        "transaction",
        "item-x",
        "{}",
        "2026-12-28T10:00:00.000Z",
    );

    // Device B actually played on 2026-12-27 (only 1 day before A's `lost` mark -> within grace period!).
    insert_talk(
        &b,
        "conv-recent",
        "2026-12-27T12:00:00.000Z",
        &[("t-rec", "m-rec", "Hola", "2026-12-27T12:00:00.000Z")],
    );

    let bytes_b = small::write(&b, &Part::Everything, &new_device(), "Phone").unwrap();
    let opened_b = small::open(&bytes_b, &dir.path().join("fb"), &a.config).unwrap();
    join(&mut a, &opened_b).unwrap();

    // The `lost` mark was retracted because Device B had a talk on 2026-12-27!
    let lost_count: i64 = a
        .connection
        .query_row(
            "SELECT COUNT(*) FROM place_marks WHERE kind='lost'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(lost_count, 0);
    // Coins never go below zero.
    assert_eq!(coins_of(&a), 0);
}

#[test]
fn deleted_talk_is_gone_everywhere_unless_continued_later() {
    let dir = tempfile::tempdir().unwrap();
    let mut a = open_store(&dir, "del-a.sqlite3");
    let b = open_store(&dir, "del-b.sqlite3");

    insert_talk(
        &a,
        "talk-dead",
        "2026-12-20T10:00:00.000Z",
        &[("td-1", "md-1", "Old", "2026-12-20T10:00:00.000Z")],
    );
    insert_talk(
        &b,
        "talk-dead",
        "2026-12-20T10:00:00.000Z",
        &[("td-1", "md-1", "Old", "2026-12-20T10:00:00.000Z")],
    );
    // Delete on B -> trigger records deleted_items('talk', 'talk-dead', now)
    b.connection
        .execute("DELETE FROM conversations WHERE id='talk-dead'", [])
        .unwrap();

    let bytes_b = small::write(&b, &Part::Everything, &new_device(), "Phone").unwrap();
    let opened_b = small::open(&bytes_b, &dir.path().join("db"), &a.config).unwrap();
    join(&mut a, &opened_b).unwrap();

    let still_there: bool = a
        .connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM conversations WHERE id='talk-dead')",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert!(!still_there);
}

#[test]
fn a_received_note_reads_and_discloses_like_ones_own_and_message_can_be_played() {
    let dir = tempfile::tempdir().unwrap();
    let mut a = open_store(&dir, "note-a.sqlite3");
    let b = open_store(&dir, "note-b.sqlite3");

    insert_talk(
        &b,
        "talk-notes",
        "2026-12-28T10:00:00.000Z",
        &[(
            "tn-1",
            "mn-1",
            "Yo quiero un café",
            "2026-12-28T10:00:00.000Z",
        )],
    );
    // Add an assistant message on the same turn so speech request can target it.
    b.connection
        .execute(
            "INSERT INTO messages(id, conversation_id, turn_id, sequence, role, text, created_at) VALUES('mn-2', 'talk-notes', 'tn-1', 2, 'assistant', '¡Claro que sí!', '2026-12-28T10:00:05.000Z')",
            [],
        )
        .unwrap();
    // Attach a coach_feedback note in received_notes on B.
    let coach_result = serde_json::json!({
        "observation": {
            "meaning_recovered": "full",
            "items": []
        },
        "decision": {
            "exposedMove": null,
            "shown": null,
            "retryInvited": false,
            "alsoNoticed": [],
            "keptGoing": false
        },
        "validationOmissions": 0
    })
    .to_string();
    b.connection
        .execute(
            "INSERT INTO received_notes(id, turn_id, message_id, kind, result, decision) VALUES('note-1', 'tn-1', 'mn-1', 'coach_feedback', ?1, NULL)",
            [&coach_result],
        )
        .unwrap();

    let bytes_b = small::write(&b, &Part::Everything, &new_device(), "Phone").unwrap();
    let opened_b = small::open(&bytes_b, &dir.path().join("nb"), &a.config).unwrap();
    join(&mut a, &opened_b).unwrap();

    // Snapshot marks the received messages as received AND reads coach notes!
    let snap = a.conversation_snapshot("talk-notes", None).unwrap();
    let user_msg = snap.messages.iter().find(|m| m.id == "mn-1").unwrap();
    assert_eq!(user_msg.received, Some(true));
    assert!(user_msg.feedback.is_some());

    // Disclosing the received note updates received_notes.decision.
    let decision = serde_json::json!({
        "exposedMove": null,
        "shown": null,
        "retryInvited": false,
        "alsoNoticed": [],
        "keptGoing": true
    });
    crate::conversations::assessments::disclose(&a.connection, "tn-1", "note-1", &decision)
        .unwrap();
    let stored_decision: Option<String> = a
        .connection
        .query_row(
            "SELECT decision FROM received_notes WHERE id='note-1'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert!(stored_decision.is_some());

    // Speech request on a received assistant message is accepted (prepare_speech_request returns Some).
    let cfg = a.connection_config().unwrap();
    a.set_hosted_connection(cfg.revision, Some("cred-test"), "test@example.invalid")
        .unwrap();
    let prepared = a
        .graph_runtime
        .prepare_speech_request(&a.connection, "mn-2", false)
        .unwrap();
    assert!(prepared.is_some());
}

#[test]
fn a_joined_save_keeps_words_that_were_opened_and_how_hard_a_round_was() {
    let dir = tempfile::tempdir().unwrap();
    let there = open_store(&dir, "there.sqlite3");
    insert_village(&there, "village", "oaxaca-valley", "Oaxaca", "spanish", 1);
    there
        .connection
        .execute_batch(
            r#"INSERT INTO drill_items(id,language_id,variety_id,explanation_language,explanation_variety_id,text)
                 VALUES('card','spanish','spanish-mexico','english','english-united-states','¿Quieres un mapa?');
               INSERT INTO drill_sessions(id,language_id,started_at,ended_at,end_reason)
                 VALUES('lifted','spanish','2026-12-30T10:00:00.000Z','2026-12-30T10:03:00.000Z','left'),
                       ('boxed','spanish','2026-12-30T10:05:00.000Z','2026-12-30T10:07:00.000Z','left');
               INSERT INTO gym_lines(id,learner_id,language_id,view,drill_item_id,rested_on)
                 SELECT 7,id,'spanish','quieres un mapa','card',20817 FROM learner;
               INSERT INTO gym_rounds(id,learner_id,village_id,language_id,session_id,lines_json,lifts_per_line,started_at,finished_at,
                   score,lamps,coins,challenge,chosen,purse,purse_paid)
                 SELECT 'round',id,'village','spanish','lifted','[{"line":7,"rested":true,"hardness":44}]',3,
                   '2026-12-30T10:00:00.000Z','2026-12-30T10:03:00.000Z',80,6,8,45,1,3,1 FROM learner;
               INSERT INTO gym_peeks(round_id,peek,line_id,nth,word,cost,peeked_at)
                 VALUES('round',0,7,1,2,1,'2026-12-30T10:01:00.000Z'),('round',1,7,1,NULL,1,'2026-12-30T10:01:10.000Z'),
                       ('round',2,7,2,NULL,0,'2026-12-30T10:02:00.000Z');
               INSERT INTO gym_bouts(id,learner_id,village_id,language_id,session_id,station,kind,items_json,combos,started_at,finished_at,
                   score,coins,challenge,chosen)
                 SELECT 'bout',id,'village','spanish','boxed','bag','mixed','[{"item":"card","own":false,"hardness":44}]',16,
                   '2026-12-30T10:05:00.000Z','2026-12-30T10:07:00.000Z',90,20,50,0 FROM learner;"#,
        )
        .unwrap();
    let bytes = small::write(&there, &Part::Everything, &new_device(), "There").unwrap();
    let unpacked = dir.path().join("unpacked");
    std::fs::create_dir_all(&unpacked).unwrap();
    let small = small::open(&bytes, &unpacked, &there.config).unwrap();

    // The line has another number on this device.
    let mut here = open_store(&dir, "here.sqlite3");
    here.connection
        .execute(
            "INSERT INTO gym_lines(learner_id,language_id,view,step) SELECT id,'spanish','otra linea',0 FROM learner",
            [],
        )
        .unwrap();
    let all = |store: &Store| -> Vec<String> {
        let sql = "SELECT json_array(p.round_id,p.peek,l.view,p.nth,p.word,p.cost,p.peeked_at) FROM gym_peeks p JOIN gym_lines l ON l.id=p.line_id
                   UNION ALL SELECT json_array(r.id,r.challenge,r.chosen,r.purse,r.purse_paid,json_extract(r.lines_json,'$[0].hardness'),
                     (SELECT view FROM gym_lines WHERE id=json_extract(r.lines_json,'$[0].line'))) FROM gym_rounds r
                   UNION ALL SELECT json_array(id,kind,combos,challenge,chosen,json_extract(items_json,'$[0].hardness')) FROM gym_bouts";
        let mut rows = store.connection.prepare(sql).unwrap();
        let rows = rows.query_map([], |r| r.get(0)).unwrap();
        rows.collect::<rusqlite::Result<_>>().unwrap()
    };
    // However often they are joined, everything is there once.
    for _ in 0..2 {
        join(&mut here, &small).unwrap();
        assert_eq!(all(&here), all(&there));
        assert_eq!(all(&here).len(), 5);
    }
}
