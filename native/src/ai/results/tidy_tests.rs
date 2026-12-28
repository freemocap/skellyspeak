use super::*;
use crate::storage::store::Store;

fn count(db: &Connection, sql: &str) -> i64 {
    db.query_row(sql, [], |r| r.get(0)).unwrap()
}

fn wav(count: usize) -> Vec<u8> {
    let mut bytes = std::io::Cursor::new(Vec::new());
    let spec = hound::WavSpec {
        channels: 1,
        sample_rate: 24_000,
        bits_per_sample: 16,
        sample_format: hound::SampleFormat::Int,
    };
    let mut writer = hound::WavWriter::new(&mut bytes, spec).unwrap();
    for n in 0..count {
        writer
            .write_sample(((n as f64 / 9.0).sin() * 9_000.0) as i16)
            .unwrap();
    }
    writer.finalize().unwrap();
    bytes.into_inner()
}

/// A workspace the way it was kept before, with a recording, a spoken answer and what the graph wrote down.
fn old(db: &Connection) -> (Vec<u8>, Vec<u8>) {
    use base64::{Engine, engine::general_purpose::STANDARD};
    let (said, heard) = (wav(30_000), wav(20_000));
    let blob = |bytes: &[u8]| {
        let digest = digest(bytes);
        db.execute(
            "INSERT OR IGNORE INTO inference_blobs(digest,payload) VALUES(?1,?2)",
            params![digest, bytes],
        )
        .unwrap();
        digest
    };
    db.execute_batch("PRAGMA foreign_keys=OFF").unwrap();
    db.execute("INSERT INTO ai_content_records(id,recording_id,kind,media_type,state,availability,byte_count,digest,last_used) VALUES('take','r','recording.audio','audio/wav','complete','retained',?1,?2,1)", params![said.len() as i64, digest(&said)]).unwrap();
    db.execute(
        "INSERT INTO ai_content_chunks VALUES('take',0,?1)",
        [blob(&said)],
    )
    .unwrap();
    let speech = crate::speech::alignment::SpeechAudio::new(&heard, None);
    db.execute("INSERT INTO graph_audio_receipts(id,engine_id,execution_id,audio_digest,audio_bytes) VALUES('speech','engine','1',?1,?2)", params![digest(&heard), heard.len() as i64]).unwrap();
    db.execute(
        "INSERT INTO graph_audio_cache VALUES('speech','key',?1,1)",
        [blob(&serde_json::to_vec(&speech).unwrap())],
    )
    .unwrap();
    let line = |sound: &[u8]| {
        format!(
            "{{\"version\":3,\"response\":{{\"audio_base64\":\"{}\",\"alignment\":[1]}},\"receipt\":{{\"request_id\":\"id\"}}}}\n",
            STANDARD.encode(sound)
        )
    };
    let answer = line(&heard[..20_000]) + &line(&heard[20_000..]);
    db.execute("INSERT INTO ai_content_records(id,conversation_engine,execution_id,kind,media_type,state,availability,byte_count,digest,last_used) VALUES('answer','engine','1','speech.response','x','complete','retained',?1,?2,2)", params![answer.len() as i64, digest(answer.as_bytes())]).unwrap();
    for (nth, piece) in answer.as_bytes().chunks(9_000).enumerate() {
        db.execute(
            "INSERT INTO ai_content_chunks VALUES('answer',?1,?2)",
            params![nth as i64, blob(piece)],
        )
        .unwrap();
    }
    let step = format!(
        "{{\"events\":[{}]}}",
        vec!["{\"node\":\"reply\",\"state\":\"Adopted\"}"; 400].join(",")
    );
    for nth in 0..5 {
        db.execute(
            "INSERT INTO graph_archives VALUES('engine',?1,'{}',?2)",
            params![format!("{nth:064}"), step.as_bytes()],
        )
        .unwrap();
        db.execute(
            "INSERT INTO graph_records VALUES('engine',?1,?2)",
            params![nth.to_string(), step.as_bytes()],
        )
        .unwrap();
    }
    (said, heard)
}

#[test]
fn a_little_at_a_time_everything_is_packed_and_nothing_is_lost() {
    let directory = tempfile::tempdir().unwrap();
    let store = Store::open(&directory.path().join("workspace.sqlite3")).unwrap();
    let db = &store.connection;
    let (said, heard) = old(db);
    let before = count(db, "SELECT SUM(length(payload)) FROM inference_blobs");
    let mut tidy = Tidy::default();
    let mut steps = 0;
    while tidy.step(db).unwrap() {
        steps += 1;
        assert!(steps < 200);
    }
    let after = count(db, "SELECT SUM(length(payload)) FROM inference_blobs");
    assert!(after * 3 < before, "{before} have become {after}");
    assert_eq!(count(db, "SELECT blobs FROM temp.kept_bytes"), after);
    for table in ["graph_archives", "graph_records"] {
        let sql = format!("SELECT count(*) FROM {table} WHERE substr(payload,1,1)=X'78'");
        assert_eq!(count(db, &sql), 5, "{table}");
    }

    // What the learner has said, what was said to them, and what came with it.
    let read = |id: &str| {
        crate::ai::content::prepare(db, id)
            .unwrap()
            .finish()
            .unwrap()
    };
    use base64::{Engine, engine::general_purpose::STANDARD};
    assert_eq!(read("take").base64.unwrap(), STANDARD.encode(&said));
    let tx = db.unchecked_transaction().unwrap();
    let speech = graph_audio::read(&tx, "speech").unwrap().unwrap();
    tx.commit().unwrap();
    assert_eq!(speech.wav, heard);
    let answer = read("answer").text.unwrap();
    assert_eq!(answer.matches(speech_stream::SOUND).count(), 2);
    assert_eq!(answer.matches("request_id").count(), 2);
    assert!(answer.len() < 400);

    // Another time there is nothing left to do.
    let changes = db.total_changes();
    let mut again = Tidy::default();
    while again.step(db).unwrap() {}
    assert!(db.total_changes() - changes < 3);
}

/// Packs a whole save, the one that SKELLY_SAVE names, which has to be a copy. Everything that could be read or heard
/// before is compared with what can be afterwards, and the save is opened twice more, which replays every engine.
#[test]
#[ignore = "takes a copy of a save"]
fn a_real_save_is_packed_without_losing_anything_and_opens_again() {
    let path = std::path::PathBuf::from(std::env::var("SKELLY_SAVE").expect("a copy of a save"));
    let kept = |store: &Store| -> Vec<(String, String)> {
        let db = &store.connection;
        let sql = "SELECT id FROM ai_content_records WHERE availability='retained' AND kind<>'speech.response' ORDER BY id";
        let ids: Vec<String> = db
            .prepare(sql)
            .unwrap()
            .query_map([], |r| r.get(0))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap();
        let mut kept: Vec<_> = ids
            .into_iter()
            .map(|id| {
                let content = crate::ai::content::prepare(db, &id)
                    .unwrap()
                    .finish()
                    .unwrap();
                let whole = content.text.or(content.base64).unwrap();
                (id, digest(whole.as_bytes()))
            })
            .collect();
        let sounds: Vec<String> = db
            .prepare("SELECT receipt_id FROM native_graph_audio_cache ORDER BY receipt_id")
            .unwrap()
            .query_map([], |r| r.get(0))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap();
        let tx = db.unchecked_transaction().unwrap();
        for id in sounds {
            let sound = graph_audio::read(&tx, &id).unwrap().unwrap();
            kept.push((id, digest(&sound.wav)));
        }
        tx.commit().unwrap();
        kept
    };
    let size = || std::fs::metadata(&path).unwrap().len() / 1024 / 1024;
    let store = Store::open(&path).unwrap();
    let (before, large) = (kept(&store), size());
    let mut tidy = Tidy::default();
    let (mut steps, mut longest) = (0, std::time::Duration::ZERO);
    loop {
        let began = std::time::Instant::now();
        let more = tidy.step(&store.connection).unwrap();
        longest = longest.max(began.elapsed());
        steps += 1;
        if !more {
            break;
        }
    }
    assert!(kept(&store) == before);
    drop(store);
    for _ in 0..2 {
        let store = Store::open(&path).unwrap();
        store.check_whole().unwrap();
        assert!(kept(&store) == before);
    }
    println!(
        "{large} MB have become {} MB in {steps} steps, the longest {longest:?}; {} pieces are the same",
        size(),
        before.len()
    );
}
