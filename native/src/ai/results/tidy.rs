//! Brings what was kept in the old way into the new one, a little at a time and only while nothing is going on: sounds
//! that were written out as text a second time go, and everything else is packed. Nothing that anybody can hear or
//! read is lost, and stopping at any point is fine.
use super::digest;
use crate::{
    ai::{graph_store::packed as text, transport::speech_stream},
    model::Result,
    speech::{alignment::SpeechAlignment, graph_audio, packed as sound},
};
use rusqlite::{Connection, OptionalExtension, params};

/// As much as is read for one step, so that a step is over before anybody could notice.
const AT_ONCE: usize = 2 * 1024 * 1024;

#[derive(Default)]
pub(crate) struct Tidy {
    stage: usize,
    /// The last row that has been looked at in this stage.
    row: i64,
}

type Stage = fn(&Connection, i64) -> Result<Option<i64>>;
const STAGES: [Stage; 7] = [
    speech_twice,
    sounds,
    |db, row| archives(db, "graph_archives", row),
    |db, row| archives(db, "workspace_graph_archives", row),
    |db, row| records(db, "graph_records", row),
    |db, row| records(db, "workspace_graph_records", row),
    give_back,
];

impl Tidy {
    /// One step. Returns whether there is more to do.
    pub(crate) fn step(&mut self, db: &Connection) -> Result<bool> {
        // Once everything is packed, only the room that becomes free now and then is given back.
        let stage = STAGES.get(self.stage).unwrap_or(&(give_back as Stage));
        let tx = db.unchecked_transaction()?;
        let reached = stage(&tx, self.row)?;
        tx.commit()?;
        match reached {
            Some(row) => self.row = row,
            None => {
                self.stage = (self.stage + 1).min(STAGES.len());
                self.row = 0;
            }
        }
        Ok(self.stage < STAGES.len())
    }
}

/// Answers of the speech service that are kept word for word, although the sound in them is kept beside them.
fn speech_twice(db: &Connection, after: i64) -> Result<Option<i64>> {
    let next: Option<(i64, String)> = db
        .prepare_cached(
            "SELECT r.rowid,r.id FROM ai_content_records r WHERE r.rowid>?1 AND r.kind='speech.response' AND r.availability='retained' AND r.state<>'pending'
             AND (SELECT count(*) FROM ai_content_chunks WHERE record_id=r.id)>1 ORDER BY r.rowid LIMIT 1",
        )?
        .query_row([after], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?;
    let Some((row, id)) = next else {
        return Ok(None);
    };
    let pieces = db
        .prepare_cached("SELECT c.blob_digest,b.payload FROM ai_content_chunks c JOIN inference_blobs b ON b.digest=c.blob_digest WHERE c.record_id=?1 ORDER BY c.sequence")?
        .query_map([&id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, Vec<u8>>(1)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let whole: Vec<u8> = pieces
        .iter()
        .flat_map(|(_, bytes)| bytes.iter().copied())
        .collect();
    let mut kept = Vec::new();
    for line in whole.split_inclusive(|byte| *byte == b'\n') {
        let said: Option<serde_json::Value> = serde_json::from_slice(line).ok();
        let sound = said
            .as_ref()
            .and_then(|said| said["response"]["audio_base64"].as_str());
        match said {
            Some(_) => kept.extend(speech_stream::without_sound(
                line,
                sound.unwrap_or_default(),
            )),
            // The connection broke in the middle of it.
            None => kept.extend_from_slice(&line[..line.len().min(4096)]),
        }
    }
    if kept.is_empty() {
        return Ok(Some(row));
    }
    let blob = digest(&kept);
    db.execute(
        "INSERT OR IGNORE INTO inference_blobs(digest,payload) VALUES(?1,?2)",
        params![blob, kept],
    )?;
    db.execute("DELETE FROM ai_content_chunks WHERE record_id=?1", [&id])?;
    db.execute(
        "INSERT INTO ai_content_chunks VALUES(?1,0,?2)",
        params![id, blob],
    )?;
    db.execute(
        "UPDATE ai_content_records SET byte_count=?2,digest=CASE WHEN digest IS NULL THEN NULL ELSE ?3 END WHERE id=?1",
        params![id, kept.len() as i64, blob],
    )?;
    for (old, _) in pieces {
        forget(db, &old)?;
    }
    Ok(Some(row))
}

/// A sound or an answer goes once nobody refers to it any more.
fn forget(db: &Connection, blob: &str) -> Result<()> {
    db.prepare_cached("DELETE FROM inference_blobs WHERE digest=?1 AND NOT EXISTS(SELECT 1 FROM native_graph_audio_cache WHERE blob_digest=?1) AND NOT EXISTS(SELECT 1 FROM workspace_reading_cache WHERE blob_digest=?1) AND NOT EXISTS(SELECT 1 FROM workspace_transcription_cache WHERE blob_digest=?1) AND NOT EXISTS(SELECT 1 FROM ai_content_chunks WHERE blob_digest=?1)")?
        .execute([blob])?;
    Ok(())
}

/// Recordings as they came from the microphone, and speech that was written out as text.
fn sounds(db: &Connection, after: i64) -> Result<Option<i64>> {
    let rows = db
        .prepare_cached("SELECT rowid,digest,length(payload),substr(payload,1,4)=X'52494646',substr(payload,1,1)=X'7B' FROM inference_blobs WHERE rowid>?1 ORDER BY rowid LIMIT 400")?
        .query_map([after], |r| {
            Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)? as usize, r.get::<_, bool>(3)?, r.get::<_, bool>(4)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let Some(last) = rows.last().map(|row| row.0) else {
        return Ok(None);
    };
    let mut read = 0;
    for (row, old, length, plain, written) in rows {
        if !plain && !written {
            continue;
        }
        let receipts = if written {
            db.prepare_cached("SELECT r.id,r.alignment FROM native_graph_audio_cache c JOIN native_graph_audio_receipts r ON r.id=c.receipt_id WHERE c.blob_digest=?1")?
                .query_map([&old], |r| Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?)))?
                .collect::<rusqlite::Result<Vec<_>>>()?
        } else {
            Vec::new()
        };
        if written && receipts.is_empty() {
            continue; // Any other answer.
        }
        let payload: Vec<u8> = db
            .prepare_cached("SELECT payload FROM inference_blobs WHERE digest=?1")?
            .query_row([&old], |r| r.get(0))?;
        read += length;
        let packed = if plain {
            sound::pack(&payload)
        } else {
            let alignment: Option<SpeechAlignment> = receipts[0]
                .1
                .as_deref()
                .and_then(|raw| serde_json::from_str(raw).ok());
            graph_audio::kept(&payload, alignment.as_ref())
                .ok()
                .map(|wav| graph_audio::keep(&wav))
        };
        if let Some(packed) = packed {
            let blob = digest(&packed);
            db.execute(
                "INSERT OR IGNORE INTO inference_blobs(digest,payload) VALUES(?1,?2)",
                params![blob, packed],
            )?;
            for sql in [
                "UPDATE ai_content_chunks SET blob_digest=?2 WHERE blob_digest=?1",
                "UPDATE graph_audio_cache SET blob_digest=?2 WHERE blob_digest=?1",
                "UPDATE workspace_graph_audio_cache SET blob_digest=?2 WHERE blob_digest=?1",
            ] {
                db.execute(sql, params![old, blob])?;
            }
            forget(db, &old)?;
        }
        if read >= AT_ONCE {
            return Ok(Some(row));
        }
    }
    Ok(Some(last))
}

/// Finished chapters of the steps. They cannot be changed, only put down anew.
fn archives(db: &Connection, table: &str, after: i64) -> Result<Option<i64>> {
    let mut read = 0;
    let mut reached = None;
    let mut rows = db.prepare_cached(&format!(
        "SELECT rowid,engine_id,checksum,stamp,payload FROM {table} WHERE rowid>?1 AND rowid<=?2 ORDER BY rowid"
    ))?;
    // Whatever is put down anew stands behind the ones that are there now.
    let end: i64 = db.query_row(
        &format!("SELECT COALESCE(MAX(rowid),0) FROM {table}"),
        [],
        |r| r.get(0),
    )?;
    let mut found = Vec::new();
    let mut query = rows.query(params![after, end])?;
    while let Some(row) = query.next()? {
        let payload: Vec<u8> = row.get(4)?;
        read += payload.len();
        reached = Some(row.get(0)?);
        if !text::is_packed(&payload) {
            found.push((
                row.get::<_, i64>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                payload,
            ));
        }
        if read >= AT_ONCE {
            break;
        }
    }
    drop(query);
    for (row, engine, checksum, stamp, payload) in found {
        let packed = text::pack(&payload);
        if packed.len() < payload.len() {
            db.execute(&format!("DELETE FROM {table} WHERE rowid=?1"), [row])?;
            db.execute(
                &format!(
                    "INSERT INTO {table}(engine_id,checksum,stamp,payload) VALUES(?1,?2,?3,?4)"
                ),
                params![engine, checksum, stamp, packed],
            )?;
        }
    }
    Ok(reached)
}

fn records(db: &Connection, table: &str, after: i64) -> Result<Option<i64>> {
    let mut read = 0;
    let mut reached = None;
    let mut found = Vec::new();
    {
        let mut rows = db.prepare_cached(&format!(
            "SELECT rowid,payload FROM {table} WHERE rowid>?1 ORDER BY rowid"
        ))?;
        let mut query = rows.query([after])?;
        while let Some(row) = query.next()? {
            let payload: Vec<u8> = row.get(1)?;
            read += payload.len();
            let id: i64 = row.get(0)?;
            reached = Some(id);
            if !text::is_packed(&payload) {
                found.push((id, payload));
            }
            if read >= AT_ONCE {
                break;
            }
        }
    }
    let mut update = db.prepare_cached(&format!("UPDATE {table} SET payload=?2 WHERE rowid=?1"))?;
    for (row, payload) in found {
        let packed = text::pack(&payload);
        if packed.len() < payload.len() {
            update.execute(params![row, packed])?;
        }
    }
    Ok(reached)
}

/// The room that has become free goes back to the system. `row` counts the steps, so that it ends.
pub(crate) fn give_back(db: &Connection, row: i64) -> Result<Option<i64>> {
    let free: i64 = db.query_row("PRAGMA freelist_count", [], |r| r.get(0))?;
    if free <= 256 || row > 1_000 {
        return Ok(None);
    }
    let mut vacuum = db.prepare("PRAGMA incremental_vacuum(512)")?;
    let mut rows = vacuum.query([])?;
    while rows.next()?.is_some() {}
    Ok(Some(row + 1))
}

#[cfg(test)]
#[path = "tidy_tests.rs"]
mod tests;
