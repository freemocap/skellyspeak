//! Where every byte of the workspace is, in words that somebody knows who has only played. The categories add up to
//! the file; a table that nobody has put into one of them fails a test.
use crate::model::{AppError, ErrorCode, Result};
use rusqlite::Connection;
use serde::Serialize;
use std::{collections::BTreeMap, path::Path};
use ts_rs::TS;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub enum StorageKind {
    /// What the learner has said, as sound.
    Recordings,
    /// What people have said, as sound.
    Speech,
    Talks,
    /// How each answer came about: every step, and what was sent for it and came back.
    AiRecords,
    Dictionary,
    Progress,
    World,
    Settings,
    /// What makes the rest quick to find.
    Indexes,
    Free,
    /// What a file of this kind needs to hold together.
    Structure,
}

#[derive(Clone, Debug, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct StorageShare {
    pub kind: StorageKind,
    #[ts(type = "number")]
    pub bytes: u64,
    /// Recordings, pieces of speech, messages, answers, words, or whatever is counted here.
    #[ts(type = "number")]
    pub items: u64,
    /// Whether the app can make it again by itself, or ask for it again.
    pub renewable: bool,
    /// How much of it is kept at most. Recordings, speech and what was sent for answers share one limit.
    #[ts(type = "number | null")]
    pub limit_bytes: Option<u64>,
}

#[derive(Clone, Debug, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct StorageReport {
    /// The size of the file with everything that is on its way into it. The shares add up to it.
    #[ts(type = "number")]
    pub bytes: u64,
    pub shares: Vec<StorageShare>,
    /// Changes that are not in the file yet.
    #[ts(type = "number")]
    pub log_bytes: u64,
    /// Beside the file: recordings from Practice, and copies made before an update changed the file.
    #[ts(type = "number")]
    pub practice_audio_bytes: u64,
    #[ts(type = "number")]
    pub update_copies_bytes: u64,
    #[ts(type = "number")]
    pub sync_bytes: u64,
}

/// `None` for the sounds and answers themselves, which belong to whoever refers to them.
fn kind_of(table: &str) -> Option<Option<StorageKind>> {
    use StorageKind::*;
    let kind = match table {
        "inference_blobs" => return Some(None),
        "transcription_attempts" | "recording_results" => Recordings,
        "graph_audio_receipts"
        | "graph_audio_cache"
        | "graph_audio_deliveries"
        | "workspace_graph_audio_receipts"
        | "workspace_graph_audio_cache"
        | "audio_signals"
        | "audio_signal_sources"
        | "delivered_speech" => Speech,
        "conversations"
        | "conversation_settings"
        | "conversation_openings"
        | "conversation_graph_publications"
        | "conversation_graph_effects"
        | "conversation_graph_reply_sources"
        | "conversation_graph_assessments"
        | "conversation_graph_disclosures"
        | "message_assessments"
        | "assessment_disclosures"
        | "messages"
        | "turns"
        | "contacts"
        | "personas"
        | "saved_topics"
        | "received_turns"
        | "received_notes" => Talks,
        "graph_engines"
        | "graph_records"
        | "graph_archives"
        | "graph_transport_identities"
        | "graph_helper_requests"
        | "graph_speech_requests"
        | "workspace_graph_engines"
        | "workspace_graph_records"
        | "workspace_graph_archives"
        | "workspace_graph_transport_identities"
        | "workspace_graph_runs"
        | "workspace_graph_consumers"
        | "workspace_transcription_cache"
        | "turn_execution_owners"
        | "operations"
        | "attempts"
        | "generation_attempts"
        | "reading_attempts"
        | "ai_content_records"
        | "ai_content_chunks"
        | "receipts" => AiRecords,
        "reading_dictionary" | "reading_packages" | "workspace_reading_cache" => Dictionary,
        "effort_awards" | "skill_level_events" | "skill_choices" | "streak_days"
        | "behavioral_state" | "pacing_choices" | "pacing_moves" | "language_profiles"
        | "drill_items" | "drill_attempts" | "drill_candidates" | "drill_previews"
        | "drill_sessions" | "drill_visits" | "gym_lines" | "gym_rounds" | "gym_lifts"
        | "gym_peeks" | "gym_equipment" | "gym_bouts" | "gym_combos" | "cafe_shifts"
        | "cafe_guests" | "garden_plants" | "garden_rounds" | "garden_finds" | "square_rounds"
        | "square_calls" => Progress,
        "villages"
        | "village_buildings"
        | "village_npcs"
        | "village_npc_contacts"
        | "village_visits"
        | "village_inventory"
        | "village_wishes"
        | "village_deeds"
        | "village_dewdrops"
        | "village_heard"
        | "currency_ledger"
        | "practice_coins"
        | "place_marks"
        | "atlas_discoveries"
        | "world_news_ledger"
        | "cross_town_leads"
        | "board_state"
        | "board_seen_state"
        | "board_threads"
        | "board_thread_meta"
        | "board_replies"
        | "board_reply_links"
        | "board_reply_votes"
        | "board_mediations"
        | "board_translators"
        | "skellynet_state"
        | "skellynet_nodes"
        | "skellynet_cables"
        | "skellynet_translator_ops" => World,
        "learner"
        | "metadata"
        | "ai_config"
        | "credential_cleanup"
        | "inference_cache_settings"
        | "microphone_selection"
        | "reward_settings"
        | "voice_playback"
        | "drill_storage"
        | "last_changes"
        | "deleted_items"
        | "sent_from"
        | "sqlite_sequence" => Settings,
        "sqlite_schema" | "sqlite_master" => Structure,
        _ => return None,
    };
    Some(Some(kind))
}

/// Whose the sounds and answers are, largest claim first: what somebody has said stays theirs, whoever else uses it.
const OWNERS: &str = "SELECT owner,SUM(bytes),COUNT(*) FROM (SELECT length(payload) AS bytes,CASE
 WHEN EXISTS(SELECT 1 FROM ai_content_chunks c JOIN ai_content_records r ON r.id=c.record_id WHERE c.blob_digest=b.digest AND r.kind IN ('recording.audio','transcription.audio')) THEN 0
 WHEN EXISTS(SELECT 1 FROM graph_audio_cache WHERE blob_digest=b.digest) OR EXISTS(SELECT 1 FROM workspace_graph_audio_cache WHERE blob_digest=b.digest)
  OR EXISTS(SELECT 1 FROM ai_content_chunks c JOIN ai_content_records r ON r.id=c.record_id WHERE c.blob_digest=b.digest AND r.kind LIKE 'speech.%') THEN 1
 WHEN EXISTS(SELECT 1 FROM workspace_reading_cache WHERE blob_digest=b.digest) THEN 2
 ELSE 3 END AS owner FROM inference_blobs b) GROUP BY owner";

fn unknown(tables: &[String]) -> AppError {
    AppError::new(
        ErrorCode::Internal,
        "A part of the workspace belongs to no category.",
    )
    .with_diagnostics(serde_json::json!({"stage":"storage_report","tables":tables}))
}

fn folder(path: &Path) -> u64 {
    std::fs::read_dir(path).map_or(0, |files| {
        files
            .filter_map(|file| file.ok()?.metadata().ok())
            .filter(|file| file.is_file())
            .map(|file| file.len())
            .sum()
    })
}

fn count(db: &Connection, sql: &str) -> Result<u64> {
    Ok(db.query_row(sql, [], |r| r.get::<_, i64>(0))? as u64)
}

/// Goes through every page of the file, so it belongs on a connection of its own.
pub(crate) fn report(db: &Connection) -> Result<StorageReport> {
    use StorageKind::*;
    let page = count(db, "PRAGMA page_size")?;
    let bytes = count(db, "PRAGMA page_count")? * page;
    let mut found = BTreeMap::from([(Free, count(db, "PRAGMA freelist_count")? * page)]);
    let mut blobs = 0;
    let rows = db
        .prepare("SELECT s.name,s.pgsize,COALESCE(m.type,'table') FROM dbstat s LEFT JOIN sqlite_master m ON m.name=s.name WHERE s.aggregate=TRUE")?
        .query_map([], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)? as u64, r.get::<_, String>(2)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut hidden = Vec::new();
    for (name, size, form) in rows {
        let kind = if form == "index" {
            Some(Some(Indexes))
        } else {
            kind_of(&name)
        };
        match kind {
            Some(Some(kind)) => *found.entry(kind).or_default() += size,
            Some(None) => blobs += size,
            None => hidden.push(name),
        }
    }
    if !hidden.is_empty() {
        return Err(unknown(&hidden));
    }
    // The pages of the sounds and answers are shared out by what is in them.
    let owners = db
        .prepare(OWNERS)?
        .query_map([], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, i64>(1)? as u64,
                r.get::<_, i64>(2)? as u64,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let whole: u64 = owners.iter().map(|(_, size, _)| size).sum();
    let mut left = blobs;
    for (nth, (owner, size, _)) in owners.iter().enumerate() {
        let share = if nth + 1 == owners.len() {
            left
        } else {
            (u128::from(blobs) * u128::from(*size) / u128::from(whole.max(1))) as u64
        };
        left -= share;
        let kind = [Recordings, Speech, Dictionary, AiRecords][*owner as usize];
        *found.entry(kind).or_default() += share;
    }
    // Pages that only say where other pages are.
    let known: u64 = found.values().sum::<u64>() + if owners.is_empty() { blobs } else { 0 };
    *found.entry(Structure).or_default() += bytes.saturating_sub(known);
    if owners.is_empty() {
        *found.entry(AiRecords).or_default() += blobs;
    }
    let limit = crate::ai::results::capacity(db)?;
    let shares = [
        (Recordings, "SELECT count(*) FROM transcription_attempts"),
        (Speech, "SELECT (SELECT count(*) FROM graph_audio_cache)+(SELECT count(*) FROM workspace_graph_audio_cache)"),
        (Talks, "SELECT count(*) FROM messages"),
        (AiRecords, "SELECT count(*) FROM ai_content_records"),
        (Dictionary, "SELECT count(*) FROM reading_dictionary"),
        (Progress, "SELECT (SELECT count(*) FROM effort_awards)+(SELECT count(*) FROM skill_level_events)+(SELECT count(*) FROM drill_attempts)"),
        (World, "SELECT count(*) FROM villages"),
        (Settings, "SELECT 1"),
        (Indexes, "SELECT count(*) FROM sqlite_master WHERE type='index'"),
        (Free, "SELECT 0"),
        (Structure, "SELECT count(*) FROM sqlite_master"),
    ]
    .into_iter()
    .map(|(kind, items)| {
        Ok(StorageShare {
            kind,
            bytes: found.get(&kind).copied().unwrap_or(0),
            items: count(db, items)?,
            renewable: matches!(kind, Speech | Dictionary | Indexes | Free | Structure),
            limit_bytes: matches!(kind, Recordings | Speech | AiRecords).then_some(limit),
        })
    })
    .collect::<Result<Vec<_>>>()?;
    let path = db.path().map(Path::new);
    let beside = |name: &str| path.map_or(0, |path| folder(&path.with_file_name(name)));
    let log_bytes = path.map_or(0, |path| {
        let mut log = path.as_os_str().to_owned();
        log.push("-wal");
        std::fs::metadata(log).map_or(0, |file| file.len())
    });
    let sync_file_bytes = path
        .map(|p| p.with_file_name(crate::sync::engine::SYNC_FILE))
        .and_then(|p| std::fs::metadata(p).ok())
        .map_or(0, |m| m.len());
    let sync_staging_bytes = path
        .and_then(|p| p.parent())
        .map(|dir| folder(&dir.join("sync-staging")))
        .unwrap_or(0);
    Ok(StorageReport {
        bytes,
        shares,
        log_bytes,
        practice_audio_bytes: beside("drill-audio"),
        update_copies_bytes: beside("migration-backups"),
        sync_bytes: sync_file_bytes + sync_staging_bytes,
    })
}

/// Only what an update has left there: the folder belongs to whoever has the computer.
fn delete_copies(folder: &Path) -> Result<()> {
    let failed = |cause: std::io::Error| {
        crate::diagnostics::response::io_context(
            &cause,
            "update_copies",
            AppError::new(ErrorCode::Storage, "A copy could not be deleted."),
        )
    };
    let files = match std::fs::read_dir(folder) {
        Ok(files) => files,
        Err(cause) if cause.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(cause) => return Err(failed(cause)),
    };
    for file in files {
        let file = file.map_err(failed)?;
        let name = file.file_name().to_string_lossy().into_owned();
        let left = name.ends_with(".partial")
            || (name.starts_with("workspace-") && name.ends_with(".sqlite3"));
        if left && file.file_type().map_err(failed)?.is_file() {
            std::fs::remove_file(file.path()).map_err(failed)?;
        }
    }
    Ok(())
}

/// The save as it was before each update stays beside it, in case something went wrong. Whoever asks for the room
/// has it back.
#[tauri::command]
pub(crate) async fn delete_update_copies(
    state: tauri::State<'_, std::sync::Arc<crate::application::Application>>,
) -> Result<()> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let path = state.read(|store| Ok(store.connection.path().map(std::path::PathBuf::from)))?;
        if let Some(path) = path {
            delete_copies(&path.with_file_name("migration-backups"))?;
        }
        state.note_resources("after_deleting_copies")
    })
    .await
    .map_err(|cause| {
        crate::diagnostics::failures::join(
            &cause,
            "update_copies",
            AppError::new(ErrorCode::Internal, "Could not delete the copies."),
        )
    })?
}

/// Where every byte of the save is.
#[tauri::command]
pub(crate) async fn get_storage_report(
    state: tauri::State<'_, std::sync::Arc<crate::application::Application>>,
) -> Result<StorageReport> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || state.read(|store| report(&store.connection)))
        .await
        .map_err(|cause| {
            crate::diagnostics::failures::join(
                &cause,
                "storage_report",
                AppError::new(ErrorCode::Internal, "Could not look at the storage."),
            )
        })?
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::store::Store;

    #[test]
    fn every_table_belongs_to_a_category_so_that_nothing_new_can_hide() {
        let directory = tempfile::tempdir().unwrap();
        let store = Store::open(&directory.path().join("workspace.sqlite3")).unwrap();
        let tables = store
            .connection
            .prepare("SELECT name FROM sqlite_master WHERE type='table'")
            .unwrap()
            .query_map([], |r| r.get::<_, String>(0))
            .unwrap()
            .collect::<rusqlite::Result<Vec<_>>>()
            .unwrap();
        assert!(tables.len() > 60);
        // It is the format that everybody has after the update, and nothing older.
        let format: i32 = store
            .connection
            .pragma_query_value(None, "user_version", |r| r.get(0))
            .unwrap();
        assert_eq!(format, crate::storage::store::SCHEMA_VERSION);
        let hidden: Vec<_> = tables
            .iter()
            .filter(|table| kind_of(table).is_none())
            .collect();
        assert!(
            hidden.is_empty(),
            "say in storage.rs what these are for: {hidden:?}"
        );
    }

    #[test]
    fn only_what_updates_have_left_is_deleted() {
        let directory = tempfile::tempdir().unwrap();
        let folder = directory.path().join("migration-backups");
        delete_copies(&folder).unwrap();
        std::fs::create_dir(&folder).unwrap();
        for name in ["workspace-83-to-85-a.sqlite3", ".b.partial", "notes.txt"] {
            std::fs::write(folder.join(name), b"copy").unwrap();
        }
        std::fs::create_dir(folder.join("workspace-of-mine.sqlite3")).unwrap();
        delete_copies(&folder).unwrap();
        let mut left: Vec<_> = std::fs::read_dir(&folder)
            .unwrap()
            .map(|file| file.unwrap().file_name().into_string().unwrap())
            .collect();
        left.sort();
        assert_eq!(left, ["notes.txt", "workspace-of-mine.sqlite3"]);
    }

    #[test]
    fn the_shares_add_up_to_the_file_and_sounds_belong_to_whoever_refers_to_them() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("workspace.sqlite3");
        let store = Store::open(&path).unwrap();
        let empty = report(&store.connection).unwrap();
        store
            .connection
            .execute_batch(
                "PRAGMA foreign_keys=OFF;
                 INSERT INTO inference_blobs(digest,payload) VALUES('said',randomblob(600000)),('heard',randomblob(300000)),('sent',randomblob(100000));
                 INSERT INTO ai_content_records(id,recording_id,kind,media_type,state,availability,last_used) VALUES('a','take','recording.audio','audio/wav','complete','retained',1);
                 INSERT INTO ai_content_chunks VALUES('a',0,'said');
                 INSERT INTO graph_audio_cache(receipt_id,request_key,blob_digest,last_used) VALUES('r','k','heard',1);",
            )
            .unwrap();
        let full = report(&store.connection).unwrap();
        for report in [&empty, &full] {
            let sum: u64 = report.shares.iter().map(|share| share.bytes).sum();
            assert_eq!(sum, report.bytes);
        }
        let share = |report: &StorageReport, kind| {
            let mut shares = report.shares.iter();
            shares.find(|share| share.kind == kind).unwrap().bytes as i64
        };
        for (kind, bytes) in [
            (StorageKind::Recordings, 600_000),
            (StorageKind::Speech, 300_000),
            (StorageKind::AiRecords, 100_000),
        ] {
            let grown = share(&full, kind) - share(&empty, kind);
            assert!(
                (grown - bytes).abs() < 20_000,
                "{kind:?} has grown by {grown}"
            );
        }
        store
            .connection
            .execute_batch("PRAGMA wal_checkpoint(TRUNCATE)")
            .unwrap();
        assert_eq!(full.bytes, std::fs::metadata(&path).unwrap().len());
    }
}
