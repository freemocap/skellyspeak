use super::*;
use std::{collections::BTreeSet, sync::OnceLock};

/// Workspace format, including persisted JSON; every bump requires a migration.
/// Bump when required stored fields or their meaning change, not only for SQL DDL.
pub(crate) const SCHEMA_VERSION: i32 = 98;
pub(super) const GENERATION_SCHEMA: &str = include_str!("../schemas/generation_schema.sql");

/// A file up to this size is looked through before anything else happens, which takes a few milliseconds.
const SMALL: i64 = 8 * 1024 * 1024;

/// Whether this is a workspace, and whether it is whole. Returns whether the second is still to be found out.
pub(super) fn validate_opened(connection: &Connection) -> Result<bool> {
    let bytes: i64 = connection.query_row(
        "SELECT page_count*page_size FROM pragma_page_count(),pragma_page_size()",
        [],
        |r| r.get(0),
    )?;
    if bytes <= SMALL {
        validate_database(connection)?;
        return Ok(false);
    }
    validate_identity(connection)?;
    Ok(true)
}

fn validate_identity(connection: &Connection) -> Result<()> {
    let application_id: i32 =
        connection.pragma_query_value(None, "application_id", |r| r.get(0))?;
    if application_id != 1397443659 {
        return Err(AppError::new(
            ErrorCode::Storage,
            "Unexpected database identity.",
        ));
    }
    Ok(())
}

pub(crate) fn validate_database(connection: &Connection) -> Result<()> {
    validate_identity(connection)?;
    let integrity: String = connection.query_row("PRAGMA quick_check", [], |r| r.get(0))?;
    if integrity != "ok" {
        return Err(AppError::new(ErrorCode::Storage, integrity));
    }
    if connection.prepare("PRAGMA foreign_key_check")?.exists([])? {
        return Err(AppError::new(
            ErrorCode::Storage,
            "Invalid database ownership references.",
        ));
    }
    Ok(())
}

/// A workspace of the newest format with nothing in it.
fn reference() -> Result<Connection> {
    let reference = Connection::open_in_memory()?;
    for schema in [include_str!("../schemas/schema.sql"), GENERATION_SCHEMA] {
        reference.execute_batch(schema)?;
    }
    create_extensions(&reference)?;
    Ok(reference)
}

/// Check current DDL, including revision constraints, before startup writes.
pub(crate) fn validate_current_schema(connection: &Connection) -> Result<()> {
    validate_objects(connection, &reference()?, false)
}

/// Whether this is what a table of the newest format is called. Those names are ours, and tell nothing about anybody.
pub(crate) fn is_table(name: &str) -> bool {
    static TABLES: OnceLock<BTreeSet<String>> = OnceLock::new();
    let read = || -> Result<BTreeSet<String>> {
        let reference = reference()?;
        let mut tables = reference.prepare("SELECT name FROM sqlite_master WHERE type='table'")?;
        let names = tables.query_map([], |r| r.get(0))?;
        Ok(names.collect::<rusqlite::Result<_>>()?)
    };
    // If they cannot be looked up, none is known, and what somebody asks about stays hidden.
    TABLES
        .get_or_init(|| read().unwrap_or_default())
        .contains(name)
}

pub(crate) fn create_extensions(connection: &Connection) -> Result<()> {
    for sql in [
        include_str!("../schemas/streaks.sql"),
        include_str!("../schemas/settings.sql"),
        include_str!("../schemas/reading_preloads.sql"),
        include_str!("../schemas/audio_signals.sql"),
        include_str!("../schemas/inference_results.sql"),
        include_str!("../schemas/recording_results.sql"),
        include_str!("../schemas/skill_level_events.sql"),
        include_str!("../schemas/graph_runtime.sql"),
        include_str!("../schemas/workspace_graph_runtime.sql"),
        include_str!("../schemas/turn_execution_owners.sql"),
        include_str!("../schemas/graph_publications.sql"),
        include_str!("../schemas/graph_reply_sources.sql"),
        include_str!("../schemas/graph_assessment_owners.sql"),
        include_str!("../schemas/graph_audio.sql"),
        include_str!("../schemas/graph_audio_delivery.sql"),
        include_str!("../schemas/graph_transport.sql"),
        include_str!("../schemas/graph_speech_requests.sql"),
        include_str!("../schemas/graph_helper_requests.sql"),
        include_str!("../schemas/ai_content.sql"),
        include_str!("../schemas/inference_blob_references.sql"),
        include_str!("../schemas/world_game.sql"),
        include_str!("../schemas/village_dewdrops.sql"),
        include_str!("../schemas/village_deeds.sql"),
        include_str!("../schemas/village_heard.sql"),
        include_str!("../schemas/overland.sql"),
        include_str!("../schemas/ring_pace.sql"),
        include_str!("../schemas/pacing.sql"),
        include_str!("../schemas/atlas.sql"),
        include_str!("../schemas/board.sql"),
        include_str!("../schemas/skellynet.sql"),
        include_str!("../schemas/board_living.sql"),
        include_str!("../schemas/gym.sql"),
        include_str!("../schemas/cafe.sql"),
        include_str!("../schemas/gym_boxing.sql"),
        include_str!("../schemas/sync.sql"),
        include_str!("../schemas/garden.sql"),
        include_str!("../schemas/gym_challenge.sql"),
        include_str!("../schemas/square.sql"),
        include_str!("../schemas/npc_contacts.sql"),
    ] {
        connection.execute_batch(sql)?;
    }
    Ok(())
}

pub(super) fn validate_objects(
    connection: &Connection,
    reference: &Connection,
    optional: bool,
) -> Result<()> {
    let mut statement = reference.prepare("SELECT type,name,sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%'")?;
    for row in statement.query_map([], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
        ))
    })? {
        let (kind, name, sql) = row?;
        let actual: Option<(String, String)> = connection
            .query_row(
                "SELECT type,sql FROM sqlite_master WHERE name=?1",
                [&name],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        if optional && actual.is_none() {
            continue;
        }
        // Source checkout line endings are not a database format difference.
        if actual.map(|(kind, sql)| (kind, sql.replace("\r\n", "\n")))
            != Some((kind, sql.replace("\r\n", "\n")))
        {
            return Err(AppError::new(
                ErrorCode::Storage,
                format!("Unexpected schema object: {name}. No data was changed."),
            ));
        }
    }
    Ok(())
}
