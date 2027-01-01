//! Compact `.skelly` save writer, reader, validator, and part fingerprinter.
//!
//! A small save is an ordinary SQLite workspace of the current format, containing
//! only the tables that travel, gzip-compressed. Because it uses the app's real
//! schema, older small saves pass straight through the standard migration chain.
use super::practice;
use crate::configuration::Registry;
use crate::model::{AppError, ErrorCode, Preferences, Result};
use crate::storage::device::platform_kind;
use crate::storage::store::{SCHEMA_VERSION, Store, schema};
use flate2::{Compression, read::GzDecoder, write::GzEncoder};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeSet;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use ts_rs::TS;

/// Hard size limits on untrusted incoming `.skelly` bytes.
pub(crate) const MAX_PACKED_BYTES: usize = 64 * 1024 * 1024;
pub(crate) const MAX_UNPACKED_BYTES: usize = 512 * 1024 * 1024;

/// Turn context keys that hold model prompts, routing, or server/account pointers.
const STRIPPED_TURN_CONTEXT_KEYS: &[&str] = &[
    "messages",
    "presenceSkills",
    "presenceInstructions",
    "candidateConstructs",
    "skillCriteria",
    "hearing",
    "executionPreferences",
    "executionPreferencesRevision",
    "routingPolicy",
    "fastModel",
    "target",
    "speechTarget",
];

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Part {
    Everything,
    Now,
    Week(String),
}

impl Part {
    pub(crate) fn as_str(&self) -> &str {
        match self {
            Self::Everything => "everything",
            Self::Now => "now",
            Self::Week(week) => week.as_str(),
        }
    }

    #[allow(dead_code)]
    pub(crate) fn parse(raw: &str) -> Result<Self> {
        match raw {
            "everything" => Ok(Self::Everything),
            "now" => Ok(Self::Now),
            other if is_week_key(other) => Ok(Self::Week(other.to_owned())),
            _ => Err(AppError::new(ErrorCode::Validation, "Invalid save part.")),
        }
    }
}

#[allow(dead_code)]
pub(crate) fn is_week_key(raw: &str) -> bool {
    let b = raw.as_bytes();
    b.len() == 10
        && b[4] == b'-'
        && b[7] == b'-'
        && b.iter()
            .enumerate()
            .all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit())
}

/// Computes the Monday `YYYY-MM-DD` (UTC) of the week containing an ISO-8601 date/timestamp.
pub(crate) fn week_of_iso(iso: &str) -> String {
    if iso.len() < 10 {
        return "1970-01-05".into();
    }
    let year: i64 = iso[0..4].parse().unwrap_or(1970);
    let month: u32 = iso[5..7].parse().unwrap_or(1);
    let day: u32 = iso[8..10].parse().unwrap_or(1);
    let days = days_from_civil(year, month, day);
    // 1970-01-01 was a Thursday (day 0 -> weekday 3 where Monday=0).
    let weekday = (days + 3).rem_euclid(7);
    let monday = days - weekday;
    let (y, m, d) = civil_from_days(monday);
    format!("{y:04}-{m:02}-{d:02}")
}

fn days_from_civil(year: i64, month: u32, day: u32) -> i64 {
    let y = year - if month <= 2 { 1 } else { 0 };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = (y - era * 400) as u64;
    let m = month as u64;
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + day as u64 - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe as i64 - 719_468
}

fn civil_from_days(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = y + if m <= 2 { 1 } else { 0 };
    (year, m as u32, d as u32)
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SaveSummary {
    pub villages: u32,
    pub talks: u32,
    #[ts(type = "number")]
    pub coins: i64,
    pub languages: Vec<String>,
    pub current_village: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SentFrom {
    pub device: String,
    pub kind: String,
    pub part: String,
    pub save_name: String,
    pub summary: SaveSummary,
    #[ts(type = "number")]
    pub made_ms: i64,
}

pub(crate) struct Small {
    pub path: PathBuf,
    pub from: SentFrom,
}

/// Private temporary directory removed on drop (avoids depending on `tempfile` in production builds).
pub(crate) struct ScratchDir(PathBuf);

impl ScratchDir {
    pub(crate) fn new() -> Result<Self> {
        let path = std::env::temp_dir().join(format!("skellyspeak-{}", uuid::Uuid::new_v4()));
        crate::storage::store::prepare_private_directory(&path).map_err(|e| {
            AppError::new(
                ErrorCode::Storage,
                format!("Could not prepare temporary folder: {e}"),
            )
        })?;
        Ok(Self(path))
    }

    pub(crate) fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for ScratchDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/// Strips model prompts, transport targets, and credentials from `turns.context`.
pub(crate) fn strip_turn_context(raw: &str) -> Result<String> {
    let mut value: serde_json::Value = serde_json::from_str(raw)?;
    if let Some(obj) = value.as_object_mut() {
        for key in STRIPPED_TURN_CONTEXT_KEYS {
            obj.remove(*key);
        }
    }
    Ok(serde_json::to_string(&value)?)
}

/// Keeps only the three learner preferences that travel plus minimal valid defaults.
pub(crate) fn strip_learner_preferences(raw: &str, _config: &Registry) -> Result<String> {
    let source: Preferences = serde_json::from_str(raw)?;
    let clean = Preferences {
        execution: crate::configuration::execution::ExecutionPreferences::default(),
        practice_view: None,
        theme: crate::model::Theme::default(),
        appearance: crate::configuration::appearance::AppearancePreferences::default(),
        explanation_language: "english".into(),
        explanation_variety_id: "english-united-states".into(),
        interface_locale: "english".into(),
        target_varieties: source.target_varieties,
        script_scales: None,
        voice_speeds: None,
        pacing: source.pacing,
        my_languages: source.my_languages,
        text_size: 100,
        text_spacing: 1,
        high_contrast: false,
        onboarding: source.onboarding,
        onboarding_required: source.onboarding_required,
        onboarding_language: None,
        onboarding_help: source.onboarding_help,
    };
    Ok(serde_json::to_string(&clean)?)
}

/// Summarizes a workspace for the `sent_from` header.
pub(crate) fn summarize(db: &Connection) -> Result<SaveSummary> {
    let pref_raw: String = db.query_row(
        "SELECT preferences FROM learner WHERE singleton=1",
        [],
        |r| r.get(0),
    )?;
    let prefs: Preferences = serde_json::from_str(&pref_raw)?;
    let mut languages = prefs.my_languages;
    let mut stmt = db.prepare(
        "SELECT DISTINCT language_id FROM villages WHERE archived=0 ORDER BY last_visited_at DESC",
    )?;
    for lang in stmt.query_map([], |r| r.get::<_, String>(0))? {
        let lang = lang?;
        if !languages.contains(&lang) {
            languages.push(lang);
        }
    }
    let villages: i64 =
        db.query_row("SELECT COUNT(*) FROM villages WHERE archived=0", [], |r| {
            r.get(0)
        })?;
    let talks: i64 = db.query_row(
        "SELECT COUNT(*) FROM conversations WHERE archived=0 AND EXISTS(SELECT 1 FROM messages m WHERE m.conversation_id=conversations.id)",
        [],
        |r| r.get(0),
    )?;
    let coins: i64 = db.query_row(
        "SELECT COALESCE(SUM(delta), 0) FROM currency_ledger",
        [],
        |r| r.get(0),
    )?;
    let current_village: Option<String> = db
        .query_row(
            "SELECT v.name FROM behavioral_state b JOIN villages v ON v.id=b.active_village_id WHERE v.archived=0 LIMIT 1",
            [],
            |r| r.get(0),
        )
        .optional()?;
    Ok(SaveSummary {
        villages: villages.max(0) as u32,
        talks: talks.max(0) as u32,
        coins,
        languages,
        current_village,
    })
}

/// Returns every Monday week key (`YYYY-MM-DD`) that contains historical rows in `db`.
pub(crate) fn weeks_in(db: &Connection) -> Result<Vec<String>> {
    let queries = [
        "SELECT created_at FROM conversations",
        "SELECT created_at FROM currency_ledger",
        "SELECT created_at FROM effort_awards",
        "SELECT created_at FROM pacing_moves",
        "SELECT created_at FROM place_marks",
        "SELECT created_at FROM world_news_ledger",
        "SELECT created_at FROM board_threads",
        "SELECT started_at FROM transcription_attempts",
        "SELECT started_at FROM drill_sessions WHERE ended_at IS NOT NULL",
        "SELECT created_at FROM drill_attempts",
        "SELECT started_at FROM gym_rounds",
        "SELECT started_at FROM gym_bouts",
        "SELECT started_at FROM cafe_shifts",
        "SELECT started_at FROM garden_rounds",
        "SELECT started_at FROM square_rounds",
    ];
    let mut weeks = BTreeSet::new();
    for sql in queries {
        let mut stmt = db.prepare(sql)?;
        for ts in stmt.query_map([], |r| r.get::<_, String>(0))? {
            weeks.insert(week_of_iso(&ts?));
        }
    }
    Ok(weeks.into_iter().collect())
}

/// Deterministic digest that changes whenever any traveling data in `part` changes.
pub(crate) fn fingerprint(db: &Connection, part: &Part) -> Result<String> {
    let mut hasher = Sha256::new();
    hasher.update(part.as_str().as_bytes());
    hasher.update(b"\n");

    let mut feed = |label: &str, value: &str| {
        hasher.update(label.as_bytes());
        hasher.update(b"=");
        hasher.update(value.as_bytes());
        hasher.update(b"\n");
    };

    if matches!(part, Part::Everything | Part::Now) {
        // Learner traveling preferences only.
        let pref_raw: String = db.query_row(
            "SELECT preferences FROM learner WHERE singleton=1",
            [],
            |r| r.get(0),
        )?;
        let prefs: serde_json::Value = serde_json::from_str(&pref_raw)?;
        for field in [
            "myLanguages",
            "targetVarieties",
            "pacing",
            "onboarding",
            "onboardingRequired",
        ] {
            feed(field, &prefs[field].to_string());
        }
        let now_queries: &[(&str, &str)] = &[
            (
                "last_changes",
                "SELECT COUNT(*), COALESCE(MAX(changed_ms),0), COALESCE(GROUP_CONCAT(item||':'||changed_ms,'|'),'') FROM (SELECT item,changed_ms FROM last_changes ORDER BY item)",
            ),
            (
                "deleted_items",
                "SELECT COUNT(*), COALESCE(MAX(deleted_ms),0), COALESCE(GROUP_CONCAT(kind||':'||id||':'||deleted_ms,'|'),'') FROM (SELECT kind,id,deleted_ms FROM deleted_items ORDER BY kind,id)",
            ),
            (
                "language_profiles",
                "SELECT COUNT(*), COALESCE(GROUP_CONCAT(language_id,'|'),'') FROM (SELECT language_id FROM language_profiles ORDER BY language_id)",
            ),
            (
                "saved_topics",
                "SELECT COUNT(*), COALESCE(GROUP_CONCAT(id||':'||text,'|'),'') FROM (SELECT id,text FROM saved_topics ORDER BY id)",
            ),
            (
                "skill_choices",
                "SELECT COUNT(*), COALESCE(SUM(revision),0), COALESCE(GROUP_CONCAT(language_id||':'||COALESCE(focus,'')||':'||excluded,'|'),'') FROM (SELECT language_id,revision,focus,excluded FROM skill_choices ORDER BY language_id)",
            ),
            (
                "skill_level_events",
                "SELECT COUNT(*), COALESCE(GROUP_CONCAT(id||':'||claimed,'|'),'') FROM (SELECT id,claimed FROM skill_level_events ORDER BY id)",
            ),
            (
                "pacing_choices",
                "SELECT COUNT(*), COALESCE(GROUP_CONCAT(language_id||':'||variety_id||':'||level,'|'),'') FROM (SELECT language_id,variety_id,level FROM pacing_choices ORDER BY language_id,variety_id)",
            ),
            (
                "personas",
                "SELECT COUNT(*), COALESCE(SUM(revision),0) FROM personas",
            ),
            (
                "contacts",
                "SELECT COUNT(*), COALESCE(SUM(revision),0), COALESCE(SUM(archived),0) FROM contacts",
            ),
            (
                "villages",
                "SELECT COUNT(*), COALESCE(SUM(revision),0), COALESCE(SUM(town_level+town_xp+local_momentum),0), COALESCE(MAX(last_visited_at),'') FROM villages",
            ),
            (
                "village_buildings",
                "SELECT COUNT(*), COALESCE(SUM(tier),0), COALESCE(MAX(updated_at),'') FROM village_buildings",
            ),
            (
                "village_npcs",
                "SELECT COUNT(*), COALESCE(SUM(friendship_xp+friendship_level),0), COALESCE(MAX(last_visited_at),'') FROM village_npcs",
            ),
            (
                "village_npc_contacts",
                "SELECT COUNT(*), COALESCE(GROUP_CONCAT(npc_id||':'||language_id||':'||contact_id,'|'),'') FROM (SELECT npc_id,language_id,contact_id FROM village_npc_contacts ORDER BY npc_id,language_id)",
            ),
            (
                "village_inventory",
                "SELECT COUNT(*), COALESCE(SUM(quantity),0), COALESCE(MAX(acquired_at),'') FROM village_inventory",
            ),
            (
                "behavioral_state",
                "SELECT COUNT(*), COALESCE(MAX(updated_at),''), COALESCE(GROUP_CONCAT(COALESCE(active_village_id,'')||':'||quiet_mode_enabled||':'||onboarding_step||':'||onboarding_completed||':'||ring_pace_days,'|'),'') FROM behavioral_state",
            ),
            (
                "streak_days",
                "SELECT COUNT(*), COALESCE(SUM(run_length+claimed),0), COALESCE(MAX(day),0) FROM streak_days",
            ),
            (
                "practice_coins",
                "SELECT COUNT(*), COALESCE(MIN(counted_from),'') FROM practice_coins",
            ),
            (
                "atlas_discoveries",
                "SELECT COUNT(*), COALESCE(MAX(unlocked_at),'') FROM atlas_discoveries",
            ),
            (
                "cross_town_leads",
                "SELECT COUNT(*), COALESCE(GROUP_CONCAT(id||':'||status,'|'),'') FROM (SELECT id,status FROM cross_town_leads ORDER BY id)",
            ),
            (
                "board_state",
                "SELECT COUNT(*), COALESCE(SUM(last_generated_day+paid_refreshes_day+paid_refreshes_count+learner_posts_day+learner_posts_count),0) FROM board_state",
            ),
            (
                "board_seen_state",
                "SELECT COUNT(*), COALESCE(MAX(last_seen_at),'') FROM board_seen_state",
            ),
            (
                "board_translators",
                "SELECT COUNT(*), COALESCE(SUM(tier),0), COALESCE(MAX(COALESCE(upgraded_at,hired_at)),'') FROM board_translators",
            ),
            (
                "skellynet_state",
                "SELECT COUNT(*), COALESCE(MAX(heartbeat_level),0), COALESCE(MAX(updated_at),'') FROM skellynet_state",
            ),
            (
                "skellynet_nodes",
                "SELECT COUNT(*), COALESCE(SUM(rank),0), COALESCE(MAX(upgraded_at),'') FROM skellynet_nodes",
            ),
            (
                "skellynet_cables",
                "SELECT COUNT(*), COALESCE(MAX(created_at),'') FROM skellynet_cables",
            ),
            (
                "skellynet_translator_ops",
                "SELECT COUNT(*), COALESCE(SUM(translations_done),0), COALESCE(MAX(updated_at),'') FROM skellynet_translator_ops",
            ),
            (
                "drill_items",
                "SELECT COUNT(*), COALESCE(SUM(archived),0), COALESCE(MAX(created_at),'') FROM drill_items",
            ),
            (
                "gym_lines",
                "SELECT COUNT(*), COALESCE(SUM(step+left_out+COALESCE(rested_on,0)),0) FROM gym_lines",
            ),
            (
                "gym_equipment",
                "SELECT COUNT(*), COALESCE(MAX(added_at),'') FROM gym_equipment",
            ),
            (
                "garden_plants",
                "SELECT COUNT(*), COALESCE(SUM(step+left_out+looked_up+picked+COALESCE(due_on,0)),0) FROM garden_plants",
            ),
        ];
        for (name, sql) in now_queries {
            let sig = query_signature(db, sql)?;
            feed(name, &sig);
        }
    }

    if let Part::Everything | Part::Week(_) = part {
        let week_filter = match part {
            Part::Week(w) => Some(w.as_str()),
            _ => None,
        };
        let mut add_table = |name: &str, rows: Vec<String>| {
            feed(name, &format!("{}:{}", rows.len(), rows.join("|")));
        };

        // Conversations & turns in week (by conversation created_at)
        let mut conv_ids = BTreeSet::new();
        {
            let mut stmt = db.prepare(
                "SELECT id, revision, archived, title, created_at, last_used FROM conversations ORDER BY id",
            )?;
            let mut lines = Vec::new();
            for row in stmt.query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, i64>(1)?,
                    r.get::<_, i64>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, i64>(5)?,
                ))
            })? {
                let (id, rev, arch, title, created, last_used) = row?;
                if week_filter.is_none_or(|w| week_of_iso(&created) == w) {
                    conv_ids.insert(id.clone());
                    lines.push(format!("{id}:{rev}:{arch}:{last_used}:{title}"));
                }
            }
            add_table("conversations", lines);
        }
        // Turns, messages, notes belonging to those conversations
        {
            let mut stmt = db.prepare(
                "SELECT t.id, t.conversation_id, t.state, t.created_at, (SELECT COUNT(*) FROM messages m WHERE m.turn_id=t.id), (SELECT COUNT(*) FROM received_notes n WHERE n.turn_id=t.id), (SELECT COUNT(*) FROM conversation_graph_assessments a WHERE a.turn_id=t.id) FROM turns t ORDER BY t.id",
            )?;
            let mut lines = Vec::new();
            for row in stmt.query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, i64>(4)?,
                    r.get::<_, i64>(5)?,
                    r.get::<_, i64>(6)?,
                ))
            })? {
                let (id, cid, state, created, msgs, rnotes, gnotes) = row?;
                if conv_ids.contains(&cid) {
                    lines.push(format!("{id}:{state}:{created}:{msgs}:{rnotes}:{gnotes}"));
                }
            }
            add_table("turns", lines);
        }

        // Other weekly tables filtered by timestamp column
        let awards = practice::awards("e.id||':'||e.claimed") + " ORDER BY e.id";
        let takes = practice::takes("t.id||':'||t.state") + " ORDER BY t.id";
        let attempts = practice::attempts("a.id") + " ORDER BY a.id";
        let sessions = format!(
            "SELECT s.id||':'||s.ended_at, s.started_at FROM drill_sessions s WHERE {} ORDER BY s.id",
            practice::OVER
        );
        let timed: &[(&str, &str, &str)] = &[
            (
                "currency_ledger",
                "SELECT id, created_at FROM currency_ledger ORDER BY id",
                "",
            ),
            ("effort_awards", &awards, ""),
            (
                "pacing_moves",
                "SELECT source_kind||':'||source_id||':'||side||':'||step, created_at FROM pacing_moves ORDER BY sequence",
                "",
            ),
            (
                "place_marks",
                "SELECT place_id||':'||kind||':'||heart, created_at FROM place_marks ORDER BY sequence",
                "",
            ),
            (
                "world_news_ledger",
                "SELECT id||':'||times_referenced, created_at FROM world_news_ledger ORDER BY id",
                "",
            ),
            (
                "board_threads",
                "SELECT id||':'||archived, created_at FROM board_threads ORDER BY id",
                "",
            ),
            (
                "board_replies",
                "SELECT id, created_at FROM board_replies ORDER BY id",
                "",
            ),
            (
                "board_mediations",
                "SELECT id, created_at FROM board_mediations ORDER BY id",
                "",
            ),
            ("transcription_attempts", &takes, ""),
            ("drill_sessions", &sessions, ""),
            ("drill_attempts", &attempts, ""),
            (
                "gym_rounds",
                "SELECT id||':'||COALESCE(finished_at,'')||':'||COALESCE(score,0), started_at FROM gym_rounds ORDER BY id",
                "",
            ),
            (
                "gym_lifts",
                "SELECT round_id||':'||line_id||':'||nth||':'||score, lifted_at FROM gym_lifts ORDER BY round_id,line_id,nth",
                "",
            ),
            (
                "gym_peeks",
                "SELECT round_id||':'||peek, peeked_at FROM gym_peeks ORDER BY round_id,peek",
                "",
            ),
            (
                "gym_bouts",
                "SELECT id||':'||COALESCE(finished_at,'')||':'||COALESCE(score,0), started_at FROM gym_bouts ORDER BY id",
                "",
            ),
            (
                "gym_combos",
                "SELECT bout_id||':'||nth||':'||COALESCE(score,0), COALESCE(landed_at,'1970-01-05') FROM gym_combos ORDER BY bout_id,nth",
                "",
            ),
            (
                "cafe_shifts",
                "SELECT id||':'||COALESCE(finished_at,'')||':'||COALESCE(coins,0), started_at FROM cafe_shifts ORDER BY id",
                "",
            ),
            (
                "cafe_guests",
                "SELECT shift_id||':'||nth||':'||COALESCE(served_at,''), COALESCE(served_at,'1970-01-05') FROM cafe_guests ORDER BY shift_id,nth",
                "",
            ),
            (
                "garden_rounds",
                "SELECT id||':'||COALESCE(finished_at,'')||':'||COALESCE(freed,0), started_at FROM garden_rounds ORDER BY id",
                "",
            ),
            (
                "garden_finds",
                "SELECT round_id||':'||nth||':'||COALESCE(score,0), found_at FROM garden_finds ORDER BY round_id,nth",
                "",
            ),
            (
                "square_rounds",
                "SELECT id||':'||COALESCE(finished_at,'')||':'||COALESCE(coins,0), started_at FROM square_rounds ORDER BY id",
                "",
            ),
            (
                "square_calls",
                "SELECT round_id||':'||nth||':'||misses||':'||COALESCE(found_at,''), COALESCE(found_at,'1970-01-05') FROM square_calls ORDER BY round_id,nth",
                "",
            ),
        ];
        for (name, sql, _) in timed {
            let mut stmt = db.prepare(sql)?;
            let mut lines = Vec::new();
            for row in
                stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
            {
                let (key, ts) = row?;
                if week_filter.is_none_or(|w| week_of_iso(&ts) == w) {
                    lines.push(format!("{key}@{ts}"));
                }
            }
            add_table(name, lines);
        }
    }

    Ok(hex_encode(&hasher.finalize()))
}

fn query_signature(db: &Connection, sql: &str) -> Result<String> {
    let mut stmt = db.prepare(sql)?;
    let cols = stmt.column_count();
    let row: Vec<String> = stmt.query_row([], |r| {
        let mut out = Vec::with_capacity(cols);
        for i in 0..cols {
            let v: rusqlite::types::Value = r.get(i)?;
            let s = match v {
                rusqlite::types::Value::Null => "null".into(),
                rusqlite::types::Value::Integer(n) => n.to_string(),
                rusqlite::types::Value::Real(f) => format!("{f}"),
                rusqlite::types::Value::Text(t) => t,
                rusqlite::types::Value::Blob(b) => format!("blob:{}", b.len()),
            };
            out.push(s);
        }
        Ok(out)
    })?;
    Ok(row.join("|"))
}

fn hex_encode(bytes: &[u8]) -> String {
    let mut s = String::with_capacity(bytes.len() * 2);
    for b in bytes {
        use std::fmt::Write;
        let _ = write!(&mut s, "{b:02x}");
    }
    s
}

/// Writes a compact gzip-compressed `.skelly` save for `part`.
pub(crate) fn write(store: &Store, part: &Part, device: &str, save_name: &str) -> Result<Vec<u8>> {
    if device.len() != 36 {
        return Err(AppError::new(
            ErrorCode::Validation,
            "Invalid device identity.",
        ));
    }
    let dir = ScratchDir::new()?;
    let out_path = dir.path().join("small.sqlite3");
    let mut out = Connection::open(&out_path)?;
    init_empty_current_schema(&out)?;

    let src = &store.connection;
    let summary = summarize(src)?;
    let made_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64;

    out.pragma_update(None, "foreign_keys", false)?;
    let tx = out.transaction()?;

    // Learner row (always present as FK root, preferences stripped to traveling subset).
    {
        let (id, name, revision, prefs_raw): (String, String, i64, String) = src.query_row(
            "SELECT id, name, revision, preferences FROM learner WHERE singleton=1",
            [],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )?;
        let clean_prefs = strip_learner_preferences(&prefs_raw, &store.config)?;
        tx.execute(
            "INSERT INTO learner(id, singleton, name, revision, preferences) VALUES(?1, 1, ?2, ?3, ?4)",
            params![id, name, revision, clean_prefs],
        )?;
    }

    let week_filter = match part {
        Part::Week(w) => Some(w.as_str()),
        _ => None,
    };

    // Determine included weekly records first so Week parts know which gap-fill parents to copy.
    let include_week = matches!(part, Part::Everything | Part::Week(_));
    let include_now = matches!(part, Part::Everything | Part::Now);

    let mut conv_ids = BTreeSet::new();
    let mut turn_ids = BTreeSet::new();
    let mut needed_contacts = BTreeSet::new();
    let mut needed_personas = BTreeSet::new();
    let mut needed_villages = BTreeSet::new();
    let mut needed_npcs = BTreeSet::new();
    let mut needed_drill_items = BTreeSet::new();
    let mut needed_gym_lines = BTreeSet::new();
    let mut needed_plants = BTreeSet::new();

    if include_week {
        // 1. Conversations in this week
        let mut stmt = src.prepare(
            "SELECT id, contact_id, language_id, title, archived, revision, created_at, last_used FROM conversations",
        )?;
        for row in stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, i64>(4)?,
                r.get::<_, i64>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, i64>(7)?,
            ))
        })? {
            let (id, contact_id, lang, title, arch, rev, created, last_used) = row?;
            if week_filter.is_none_or(|w| week_of_iso(&created) == w) {
                conv_ids.insert(id.clone());
                needed_contacts.insert(contact_id.clone());
                tx.execute(
                    "INSERT INTO conversations(id, contact_id, language_id, title, archived, revision, created_at, last_used) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)",
                    params![id, contact_id, lang, title, arch, rev, created, last_used],
                )?;
            }
        }

        // conversation_settings & conversation_openings for included conversations
        copy_filtered_by_set(
            src,
            &tx,
            "conversation_settings",
            "conversation_id",
            &conv_ids,
        )?;
        copy_filtered_by_set(
            src,
            &tx,
            "conversation_openings",
            "conversation_id",
            &conv_ids,
        )?;

        // Turns (stripped of prompts/targets/credentials)
        {
            let mut stmt = src.prepare(
                "SELECT id, replaces_turn_id, refusal_hold, conversation_id, state, paused, profile_revision, route, model, context, created_at FROM turns ORDER BY rowid",
            )?;
            for row in stmt.query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, Option<String>>(1)?,
                    r.get::<_, Option<String>>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, i64>(5)?,
                    r.get::<_, i64>(6)?,
                    r.get::<_, String>(7)?,
                    r.get::<_, String>(8)?,
                    r.get::<_, String>(9)?,
                    r.get::<_, String>(10)?,
                ))
            })? {
                let (id, rep, hold, cid, state, paused, prev, route, model, ctx, created) = row?;
                if !conv_ids.contains(&cid) {
                    continue;
                }
                let stripped = strip_turn_context(&ctx)?;
                turn_ids.insert(id.clone());
                tx.execute(
                    "INSERT INTO turns(id, replaces_turn_id, refusal_hold, conversation_id, state, paused, profile_revision, credential_id, route, model, context, created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,'',?8,?9,?10,?11)",
                    params![id, rep, hold, cid, state, paused, prev, route, model, stripped, created],
                )?;
            }
        }

        // turn_execution_owners travel as legacy with their real channel
        {
            let mut stmt = src.prepare("SELECT turn_id, channel FROM turn_execution_owners")?;
            for row in
                stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
            {
                let (tid, channel) = row?;
                if turn_ids.contains(&tid) {
                    tx.execute(
                        "INSERT INTO turn_execution_owners(turn_id, executor, channel, engine_id, run_id, artifact_id) VALUES(?1, 'legacy', ?2, NULL, NULL, NULL)",
                        params![tid, channel],
                    )?;
                }
            }
        }

        // messages for included conversations
        copy_filtered_by_set(src, &tx, "messages", "conversation_id", &conv_ids)?;

        // received_turns & received_notes (existing + extracted local assessments)
        copy_filtered_by_set(src, &tx, "received_turns", "turn_id", &turn_ids)?;
        copy_filtered_by_set(src, &tx, "received_notes", "turn_id", &turn_ids)?;
        export_local_notes(src, &tx, &turn_ids)?;

        // Talk-scoped village tables
        copy_filtered_by_set(src, &tx, "village_visits", "conversation_id", &conv_ids)?;
        copy_filtered_by_set(src, &tx, "village_heard", "turn_id", &turn_ids)?;
        copy_filtered_by_set_and_collect(
            src,
            &tx,
            "village_deeds",
            "conversation_id",
            &conv_ids,
            &mut needed_villages,
            &mut needed_npcs,
        )?;
        copy_filtered_by_set_and_collect(
            src,
            &tx,
            "village_dewdrops",
            "conversation_id",
            &conv_ids,
            &mut needed_villages,
            &mut needed_npcs,
        )?;
        copy_filtered_by_set_and_collect(
            src,
            &tx,
            "village_wishes",
            "turn_id",
            &turn_ids,
            &mut needed_villages,
            &mut needed_npcs,
        )?;

        // Ledger, awards, pacing, overland marks, news
        copy_filtered_by_week(src, &tx, "currency_ledger", "created_at", week_filter)?;
        practice::send_awards(src, &tx, week_filter)?;
        copy_filtered_by_week(src, &tx, "pacing_moves", "created_at", week_filter)?;
        copy_filtered_by_week(src, &tx, "place_marks", "created_at", week_filter)?;
        copy_filtered_by_week(src, &tx, "world_news_ledger", "created_at", week_filter)?;
        // Towns that something was paid in, and those that were in the news with whoever was there, go along.
        needed_villages.extend(named_in(
            &tx,
            "SELECT village_id FROM currency_ledger UNION SELECT village_id FROM world_news_ledger",
        )?);
        needed_npcs.extend(named_in(&tx, "SELECT npc_id FROM world_news_ledger")?);

        // Board threads & children
        let mut thread_ids = BTreeSet::new();
        {
            let mut stmt = src.prepare("SELECT id, created_at FROM board_threads")?;
            for row in
                stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
            {
                let (id, ts) = row?;
                if week_filter.is_none_or(|w| week_of_iso(&ts) == w) {
                    thread_ids.insert(id);
                }
            }
        }
        copy_filtered_by_set(src, &tx, "board_threads", "id", &thread_ids)?;
        copy_filtered_by_set(src, &tx, "board_thread_meta", "thread_id", &thread_ids)?;
        copy_filtered_by_set(src, &tx, "board_mediations", "thread_id", &thread_ids)?;
        let mut reply_ids = BTreeSet::new();
        {
            let mut stmt = src.prepare("SELECT id, thread_id FROM board_replies")?;
            for row in
                stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
            {
                let (id, tid) = row?;
                if thread_ids.contains(&tid) {
                    reply_ids.insert(id);
                }
            }
        }
        copy_filtered_by_set(src, &tx, "board_replies", "id", &reply_ids)?;
        copy_filtered_by_set(src, &tx, "board_reply_links", "reply_id", &reply_ids)?;
        copy_filtered_by_set(src, &tx, "board_reply_votes", "reply_id", &reply_ids)?;
        needed_villages.extend(named_in(
            &tx,
            "SELECT village_id FROM board_threads
             UNION SELECT lead_village_id FROM board_thread_meta
             UNION SELECT village_id FROM board_replies",
        )?);
        needed_npcs.extend(named_in(
            &tx,
            "SELECT author_npc_id FROM board_threads
             UNION SELECT author_npc_id FROM board_replies",
        )?);

        // Drill sessions (those that are over), visits, transcription_attempts (redacted), drill_attempts (no audio)
        let mut session_ids = BTreeSet::new();
        {
            let mut stmt = src.prepare(&format!(
                "SELECT s.id, s.language_id, s.started_at, s.ended_at, s.end_reason FROM drill_sessions s WHERE {}",
                practice::OVER
            ))?;
            for row in stmt.query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, Option<String>>(4)?,
                ))
            })? {
                let (id, lang, started, ended, reason) = row?;
                if week_filter.is_none_or(|w| week_of_iso(&started) == w) {
                    session_ids.insert(id.clone());
                    tx.execute(
                        "INSERT INTO drill_sessions(id, language_id, started_at, ended_at, end_reason) VALUES(?1,?2,?3,?4,?5)",
                        params![id, lang, started, ended, reason],
                    )?;
                }
            }
        }
        let mut visit_ids = BTreeSet::new();
        {
            let mut stmt = src.prepare(
                "SELECT id, session_id, drill_item_id, entered_at, left_at FROM drill_visits",
            )?;
            for row in stmt.query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, Option<String>>(4)?,
                ))
            })? {
                let (id, sid, item_id, entered, left) = row?;
                if session_ids.contains(&sid) {
                    visit_ids.insert(id.clone());
                    needed_drill_items.insert(item_id.clone());
                    tx.execute(
                        "INSERT INTO drill_visits(id, session_id, drill_item_id, entered_at, left_at) VALUES(?1,?2,?3,?4,?5)",
                        params![id, sid, item_id, entered, left],
                    )?;
                }
            }
        }
        let mut transcription_ids = BTreeSet::new();
        {
            let mut stmt = src.prepare(&practice::takes(
                "t.id, t.conversation_id, t.drill_item_id, t.drill_visit_id, t.route, t.model, t.profile_revision, t.state, t.started_at, t.finished_at",
            ))?;
            for row in stmt.query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, Option<String>>(1)?,
                    r.get::<_, Option<String>>(2)?,
                    r.get::<_, Option<String>>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, i64>(6)?,
                    r.get::<_, String>(7)?,
                    r.get::<_, String>(8)?,
                    r.get::<_, Option<String>>(9)?,
                    r.get::<_, String>(10)?,
                ))
            })? {
                let (id, cid, item_id, vid, route, model, prev, state, started, finished, at) =
                    row?;
                let belongs = if let Some(c) = &cid {
                    conv_ids.contains(c)
                } else {
                    week_filter.is_none_or(|w| week_of_iso(&at) == w)
                };
                if !belongs {
                    continue;
                }
                if let Some(item) = &item_id {
                    needed_drill_items.insert(item.clone());
                }
                let vid_out = vid.filter(|v| visit_ids.contains(v));
                transcription_ids.insert(id.clone());
                tx.execute(
                    "INSERT INTO transcription_attempts(id, conversation_id, drill_item_id, drill_visit_id, route, model, profile_revision, state, started_at, finished_at, error, diagnostics) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,NULL,NULL)",
                    params![id, cid, item_id, vid_out, route, model, prev, state, started, finished],
                )?;
            }
        }
        {
            let mut stmt = src.prepare(&practice::attempts(
                "a.id, a.drill_item_id, a.transcription_attempt_id, a.visit_id, a.sequence, a.transcript, a.comparison, a.created_at",
            ))?;
            for row in stmt.query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, Option<String>>(2)?,
                    r.get::<_, Option<String>>(3)?,
                    r.get::<_, i64>(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, String>(6)?,
                    r.get::<_, String>(7)?,
                    r.get::<_, String>(8)?,
                ))
            })? {
                let (id, item_id, ta_id, vid, seq, transcript, comparison, created, at) = row?;
                if week_filter.is_some_and(|w| week_of_iso(&at) != w) {
                    continue;
                }
                needed_drill_items.insert(item_id.clone());
                let ta_out = ta_id.filter(|t| transcription_ids.contains(t));
                let vid_out = vid.filter(|v| visit_ids.contains(v));
                tx.execute(
                    "INSERT INTO drill_attempts(id, drill_item_id, transcription_attempt_id, visit_id, sequence, transcript, comparison, audio_bytes, pending_audio, audio_pruned_at, created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,NULL,NULL,NULL,?8)",
                    params![id, item_id, ta_out, vid_out, seq, transcript, comparison, created],
                )?;
            }
        }

        // Gym rounds & lifts, gym bouts & combos, café shifts & guests tied to included drill_sessions
        let mut round_ids = BTreeSet::new();
        copy_session_children(
            src,
            &tx,
            "gym_rounds",
            &session_ids,
            &mut round_ids,
            &mut needed_villages,
        )?;
        {
            let mut stmt = src.prepare(
                "SELECT round_id, line_id FROM gym_lifts UNION SELECT round_id, line_id FROM gym_peeks",
            )?;
            for row in stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))? {
                let (rid, lid) = row?;
                if round_ids.contains(&rid) {
                    needed_gym_lines.insert(lid);
                }
            }
        }
        copy_filtered_by_set(src, &tx, "gym_lifts", "round_id", &round_ids)?;
        copy_filtered_by_set(src, &tx, "gym_peeks", "round_id", &round_ids)?;

        let mut bout_ids = BTreeSet::new();
        copy_session_children(
            src,
            &tx,
            "gym_bouts",
            &session_ids,
            &mut bout_ids,
            &mut needed_villages,
        )?;
        copy_filtered_by_set(src, &tx, "gym_combos", "bout_id", &bout_ids)?;
        for (table, key) in [("gym_combos", "bout_id"), ("gym_bouts", "id")] {
            needed_drill_items.extend(cards_of(src, table, key, &bout_ids)?);
        }

        let mut shift_ids = BTreeSet::new();
        copy_session_children(
            src,
            &tx,
            "cafe_shifts",
            &session_ids,
            &mut shift_ids,
            &mut needed_villages,
        )?;
        copy_filtered_by_set(src, &tx, "cafe_guests", "shift_id", &shift_ids)?;
        {
            let mut stmt =
                src.prepare("SELECT shift_id, npc_id, drill_item_id FROM cafe_guests")?;
            for row in stmt.query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, Option<String>>(1)?,
                    r.get::<_, Option<String>>(2)?,
                ))
            })? {
                let (sid, npc, item) = row?;
                if shift_ids.contains(&sid) {
                    if let Some(n) = npc {
                        needed_npcs.insert(n);
                    }
                    if let Some(i) = item {
                        needed_drill_items.insert(i);
                    }
                }
            }
        }

        // Rounds on the squares, and whoever was looking for somebody in them.
        let mut square_ids = BTreeSet::new();
        copy_session_children(
            src,
            &tx,
            "square_rounds",
            &session_ids,
            &mut square_ids,
            &mut needed_villages,
        )?;
        copy_filtered_by_set(src, &tx, "square_calls", "round_id", &square_ids)?;
        {
            let mut stmt =
                src.prepare("SELECT round_id, npc_id FROM square_calls WHERE npc_id IS NOT NULL")?;
            for row in
                stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
            {
                let (round, npc) = row?;
                if square_ids.contains(&round) {
                    needed_npcs.insert(npc);
                }
            }
        }

        // Rounds in the garden, what was found in them, and the plants that both speak of.
        let mut garden_ids = BTreeSet::new();
        copy_session_children(
            src,
            &tx,
            "garden_rounds",
            &session_ids,
            &mut garden_ids,
            &mut needed_villages,
        )?;
        copy_filtered_by_set(src, &tx, "garden_finds", "round_id", &garden_ids)?;
        needed_drill_items.extend(cards_of(src, "garden_rounds", "id", &garden_ids)?);
        {
            let mut stmt = src.prepare(
                "SELECT r.id,json_extract(p.value,'$.plant') FROM garden_rounds r, json_each(r.plants_json) p
                 UNION SELECT round_id,plant_id FROM garden_finds
                 UNION SELECT round_id,taken_id FROM garden_finds WHERE taken_id IS NOT NULL",
            )?;
            for row in stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))? {
                let (round, plant) = row?;
                if garden_ids.contains(&round) {
                    needed_plants.insert(plant);
                }
            }
        }
    }

    if include_now {
        for table in [
            "last_changes",
            "deleted_items",
            "language_profiles",
            "saved_topics",
            "skill_choices",
            "skill_level_events",
            "pacing_choices",
            "personas",
            "contacts",
            "villages",
            "village_buildings",
            "village_npcs",
            "village_npc_contacts",
            "behavioral_state",
            "streak_days",
            "practice_coins",
            "atlas_discoveries",
            "cross_town_leads",
            "board_state",
            "board_seen_state",
            "board_translators",
            "skellynet_state",
            "skellynet_nodes",
            "skellynet_cables",
            "skellynet_translator_ops",
            "drill_items",
            "gym_lines",
            "gym_equipment",
            "garden_plants",
        ] {
            copy_whole_table(src, &tx, table)?;
        }
        // village_inventory: clear ledger_entry_id in Now-only parts because ledger lives in weeks.
        if matches!(part, Part::Now) {
            let mut stmt = src.prepare(
                "SELECT id, learner_id, village_id, item_id, quantity, purchase_mode, acquired_at FROM village_inventory",
            )?;
            for row in stmt.query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, Option<String>>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, i64>(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, String>(6)?,
                ))
            })? {
                let (id, lid, vid, item, qty, mode, at) = row?;
                tx.execute(
                    "INSERT INTO village_inventory(id, learner_id, village_id, item_id, quantity, purchase_mode, ledger_entry_id, acquired_at) VALUES(?1,?2,?3,?4,?5,?6,NULL,?7)",
                    params![id, lid, vid, item, qty, mode, at],
                )?;
            }
        } else {
            copy_whole_table(src, &tx, "village_inventory")?;
        }
    } else {
        // Week-only part: copy only the parent gap-fill rows referenced by FKs in this week.
        if !needed_gym_lines.is_empty() {
            let mut stmt = src.prepare("SELECT id, drill_item_id, npc_id FROM gym_lines")?;
            for row in stmt.query_map([], |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, Option<String>>(1)?,
                    r.get::<_, Option<String>>(2)?,
                ))
            })? {
                let (id, item, npc) = row?;
                if needed_gym_lines.contains(&id) {
                    if let Some(i) = item {
                        needed_drill_items.insert(i);
                    }
                    if let Some(n) = npc {
                        needed_npcs.insert(n);
                    }
                }
            }
        }
        if !needed_plants.is_empty() {
            let mut stmt = src.prepare("SELECT id, npc_id FROM garden_plants")?;
            for row in stmt.query_map([], |r| {
                Ok((r.get::<_, i64>(0)?, r.get::<_, Option<String>>(1)?))
            })? {
                let (id, npc) = row?;
                if needed_plants.contains(&id) {
                    needed_npcs.extend(npc);
                }
            }
        }
        if !needed_contacts.is_empty() {
            let mut stmt = src.prepare("SELECT npc_id, contact_id FROM village_npc_contacts")?;
            for row in
                stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
            {
                let (nid, cid) = row?;
                if needed_contacts.contains(&cid) {
                    needed_npcs.insert(nid);
                }
            }
        }
        if !needed_npcs.is_empty() {
            let mut stmt = src.prepare("SELECT id, village_id, contact_id FROM village_npcs")?;
            for row in stmt.query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, Option<String>>(2)?,
                ))
            })? {
                let (id, vid, cid) = row?;
                if needed_npcs.contains(&id) {
                    needed_villages.insert(vid);
                    if let Some(c) = cid {
                        needed_contacts.insert(c);
                    }
                }
            }
            let mut nc_stmt = src.prepare("SELECT npc_id, contact_id FROM village_npc_contacts")?;
            for row in
                nc_stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
            {
                let (nid, cid) = row?;
                if needed_npcs.contains(&nid) {
                    needed_contacts.insert(cid);
                }
            }
        }
        if !needed_contacts.is_empty() {
            let mut stmt = src.prepare("SELECT id, persona_id FROM contacts")?;
            for row in
                stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
            {
                let (id, pid) = row?;
                if needed_contacts.contains(&id) {
                    needed_personas.insert(pid);
                }
            }
        }
        copy_filtered_by_set(src, &tx, "personas", "id", &needed_personas)?;
        copy_filtered_by_set(src, &tx, "contacts", "id", &needed_contacts)?;
        copy_filtered_by_set(src, &tx, "villages", "id", &needed_villages)?;
        copy_filtered_by_set(src, &tx, "village_npcs", "id", &needed_npcs)?;
        if !needed_npcs.is_empty() {
            let mut nc_stmt =
                src.prepare("SELECT npc_id, language_id, contact_id FROM village_npc_contacts")?;
            for row in nc_stmt.query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                ))
            })? {
                let (nid, lang, cid) = row?;
                if needed_npcs.contains(&nid) && needed_contacts.contains(&cid) {
                    tx.execute(
                        "INSERT OR IGNORE INTO village_npc_contacts(npc_id, language_id, contact_id) VALUES(?1,?2,?3)",
                        params![nid, lang, cid],
                    )?;
                }
            }
        }
        copy_filtered_by_set(src, &tx, "drill_items", "id", &needed_drill_items)?;
        copy_filtered_by_i64_set(src, &tx, "gym_lines", "id", &needed_gym_lines)?;
        copy_filtered_by_i64_set(src, &tx, "garden_plants", "id", &needed_plants)?;
    }

    practice::send_put_away(src, &tx)?;

    // Populate sent_from envelope
    tx.execute(
        "INSERT INTO sent_from(singleton, device, kind, part, save_name, summary, made_ms) VALUES(1, ?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            device,
            platform_kind(),
            part.as_str(),
            save_name,
            serde_json::to_string(&summary)?,
            made_ms.max(1),
        ],
    )?;

    // Null out dangling optional village_id/npc_id/drill_item_id FKs in Week-only exports if parent wasn't included
    if matches!(part, Part::Week(_)) {
        tx.execute_batch(
            "UPDATE gym_rounds SET village_id=NULL WHERE village_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM villages WHERE id=gym_rounds.village_id);
             UPDATE gym_bouts SET village_id=NULL WHERE village_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM villages WHERE id=gym_bouts.village_id);
             UPDATE cafe_shifts SET village_id=NULL WHERE village_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM villages WHERE id=cafe_shifts.village_id);
             UPDATE garden_rounds SET village_id=NULL WHERE village_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM villages WHERE id=garden_rounds.village_id);
             UPDATE square_rounds SET village_id=NULL WHERE village_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM villages WHERE id=square_rounds.village_id);
             UPDATE gym_combos SET drill_item_id=NULL WHERE drill_item_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM drill_items WHERE id=gym_combos.drill_item_id);",
        )?;
    }

    if tx.prepare("PRAGMA foreign_key_check")?.exists([])? {
        return Err(AppError::new(
            ErrorCode::Storage,
            "Exported save failed foreign key integrity check.",
        ));
    }
    tx.commit()?;
    out.pragma_update(None, "foreign_keys", true)?;
    out.pragma_update(None, "journal_mode", "DELETE")?;
    drop(out);

    let raw = std::fs::read(&out_path).map_err(|e| {
        AppError::new(
            ErrorCode::Storage,
            format!("Could not read exported save: {e}"),
        )
    })?;
    let mut encoder = GzEncoder::new(Vec::new(), Compression::default());
    encoder.write_all(&raw).map_err(|e| {
        AppError::new(
            ErrorCode::Storage,
            format!("Could not compress save file: {e}"),
        )
    })?;
    encoder.finish().map_err(|e| {
        AppError::new(
            ErrorCode::Storage,
            format!("Could not finish compressing save file: {e}"),
        )
    })
}

/// Opens, unpacks, validates, and (if older) upgrades an untrusted `.skelly` file.
pub(crate) fn open(bytes: &[u8], folder: &Path, config: &Registry) -> Result<Small> {
    if bytes.is_empty() {
        return Err(AppError::new(
            ErrorCode::Validation,
            "The save file is empty.",
        ));
    }
    if bytes.len() > MAX_PACKED_BYTES {
        return Err(AppError::new(
            ErrorCode::Validation,
            "The save file is too large.",
        ));
    }
    let mut decoder = GzDecoder::new(bytes);
    let mut unpacked = Vec::new();
    let mut chunk = [0u8; 64 * 1024];
    loop {
        let read = decoder
            .read(&mut chunk)
            .map_err(|_| AppError::new(ErrorCode::Validation, "This file is not a valid save."))?;
        if read == 0 {
            break;
        }
        if unpacked.len() + read > MAX_UNPACKED_BYTES {
            return Err(AppError::new(
                ErrorCode::Validation,
                "The unpacked save file is too large.",
            ));
        }
        unpacked.extend_from_slice(&chunk[..read]);
    }
    if unpacked.len() < 100 || !unpacked.starts_with(b"SQLite format 3\0") {
        return Err(AppError::new(
            ErrorCode::Validation,
            "This file is not a SkellySpeak save.",
        ));
    }
    std::fs::create_dir_all(folder).map_err(|e| {
        AppError::new(
            ErrorCode::Storage,
            format!("Could not prepare unpack folder: {e}"),
        )
    })?;
    let path = folder.join("received.sqlite3");
    std::fs::write(&path, &unpacked).map_err(|e| {
        AppError::new(
            ErrorCode::Storage,
            format!("Could not stage received save: {e}"),
        )
    })?;

    let mut db = Connection::open(&path)
        .map_err(|_| AppError::new(ErrorCode::Validation, "This file is not a valid save."))?;
    db.pragma_update(None, "trusted_schema", false)?;
    db.pragma_update(None, "foreign_keys", true)?;

    let app_id: i32 = db
        .pragma_query_value(None, "application_id", |r| r.get(0))
        .unwrap_or(0);
    if app_id != 1397443659 {
        return Err(AppError::new(
            ErrorCode::Validation,
            "This file is not a SkellySpeak save.",
        ));
    }
    let version: i32 = db
        .pragma_query_value(None, "user_version", |r| r.get(0))
        .unwrap_or(0);
    if version > SCHEMA_VERSION {
        return Err(AppError::new(
            ErrorCode::Validation,
            "Update SkellySpeak on this device to open this save.",
        )
        .with_diagnostics(serde_json::json!({
            "code": "NEWER_FORMAT",
            "file_version": version,
            "supported_version": SCHEMA_VERSION
        })));
    }

    // Upgrade older formats through the real migration chain.
    if version < SCHEMA_VERSION {
        crate::storage::store::migrations::upgrade(&mut db, &path, config)?;
    }

    schema::validate_database(&db)?;
    schema::validate_current_schema(&db)?;
    verify_no_extra_objects(&db)?;

    // Read sent_from (required for compact saves; fallback summary if opening an un-enveloped backup).
    let from = read_sent_from(&db)?;
    drop(db);
    Ok(Small { path, from })
}

fn verify_no_extra_objects(db: &Connection) -> Result<()> {
    let reference = Connection::open_in_memory()?;
    init_empty_current_schema(&reference)?;
    let expected: BTreeSet<(String, String)> = reference
        .prepare("SELECT type, name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'")?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<_>>()?;
    let actual: BTreeSet<(String, String)> = db
        .prepare("SELECT type, name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'")?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<_>>()?;
    let extra: Vec<_> = actual.difference(&expected).collect();
    if !extra.is_empty() {
        return Err(AppError::new(
            ErrorCode::Validation,
            "This save contains unexpected database objects and was refused.",
        ));
    }
    Ok(())
}

fn read_sent_from(db: &Connection) -> Result<SentFrom> {
    let row: Option<(String, String, String, String, String, i64)> = db
        .query_row(
            "SELECT device, kind, part, save_name, summary, made_ms FROM sent_from WHERE singleton=1",
            [],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                ))
            },
        )
        .optional()?;
    let Some((device, kind, part, save_name, summary_raw, made_ms)) = row else {
        return Err(AppError::new(
            ErrorCode::Validation,
            "This save file is missing its header.",
        ));
    };
    let summary: SaveSummary = serde_json::from_str(&summary_raw)?;
    Ok(SentFrom {
        device,
        kind,
        part,
        save_name,
        summary,
        made_ms,
    })
}

fn init_empty_current_schema(db: &Connection) -> Result<()> {
    db.execute_batch(include_str!("../schemas/schema.sql"))?;
    db.execute_batch(include_str!("../schemas/generation_schema.sql"))?;
    schema::create_extensions(db)?;
    db.pragma_update(None, "user_version", SCHEMA_VERSION)?;
    Ok(())
}

/// Copies the newest current `coach_feedback` and `skill_assessment` notes from
/// local graph/legacy tables into `received_notes` so they travel without AI records.
fn export_local_notes(
    src: &Connection,
    dst: &Connection,
    turn_ids: &BTreeSet<String>,
) -> Result<()> {
    if turn_ids.is_empty() {
        return Ok(());
    }
    let mut existing: BTreeSet<(String, String)> = BTreeSet::new();
    {
        let mut stmt = dst.prepare("SELECT turn_id, kind FROM received_notes")?;
        for row in stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))? {
            existing.insert(row?);
        }
    }
    let mut stmt = src.prepare(
        "SELECT a.id, a.turn_id, a.message_id, a.kind, a.result, d.decision
         FROM conversation_graph_assessments a
         LEFT JOIN conversation_graph_disclosures d ON d.assessment_id = a.id
         WHERE a.kind IN ('coach_feedback', 'skill_assessment')
         ORDER BY a.rowid DESC",
    )?;
    for row in stmt.query_map([], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, String>(3)?,
            r.get::<_, String>(4)?,
            r.get::<_, Option<String>>(5)?,
        ))
    })? {
        let (id, tid, mid, kind, result, decision) = row?;
        if !turn_ids.contains(&tid) || existing.contains(&(tid.clone(), kind.clone())) {
            continue;
        }
        existing.insert((tid.clone(), kind.clone()));
        dst.execute(
            "INSERT OR IGNORE INTO received_notes(id, turn_id, message_id, kind, result, decision) VALUES(?1,?2,?3,?4,?5,?6)",
            params![id, tid, mid, kind, result, decision],
        )?;
    }
    Ok(())
}

fn table_columns(db: &Connection, table: &str) -> Result<Vec<String>> {
    let mut stmt = db.prepare(&format!("PRAGMA table_info({table})"))?;
    let cols = stmt
        .query_map([], |r| r.get::<_, String>(1))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(cols)
}

/// The towns or people that rows which are already in there name.
fn named_in(db: &Connection, sql: &str) -> Result<Vec<String>> {
    let named = db
        .prepare(sql)?
        .query_map([], |r| r.get::<_, Option<String>>(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(named.into_iter().flatten().collect())
}

/// The cards of Practice that some rows of a table belong to.
fn cards_of(
    src: &Connection,
    table: &str,
    key: &str,
    rows: &BTreeSet<String>,
) -> Result<BTreeSet<String>> {
    let sql = format!("SELECT {key}, drill_item_id FROM {table} WHERE drill_item_id IS NOT NULL");
    let mut stmt = src.prepare(&sql)?;
    let mut cards = BTreeSet::new();
    for row in stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))? {
        let (id, card) = row?;
        if rows.contains(&id) {
            cards.insert(card);
        }
    }
    Ok(cards)
}

fn copy_whole_table(src: &Connection, dst: &Connection, table: &str) -> Result<()> {
    let cols = table_columns(src, table)?;
    let col_list = cols.join(",");
    let placeholders = (1..=cols.len())
        .map(|i| format!("?{i}"))
        .collect::<Vec<_>>()
        .join(",");
    let select_sql = format!("SELECT {col_list} FROM {table}");
    let insert_sql = format!("INSERT OR IGNORE INTO {table}({col_list}) VALUES({placeholders})");
    let mut sel = src.prepare(&select_sql)?;
    let mut ins = dst.prepare(&insert_sql)?;
    let rows = sel.query_map([], |r| {
        (0..cols.len())
            .map(|i| r.get::<_, rusqlite::types::Value>(i))
            .collect::<rusqlite::Result<Vec<_>>>()
    })?;
    for row in rows {
        let vals = row?;
        let refs: Vec<&dyn rusqlite::ToSql> =
            vals.iter().map(|v| v as &dyn rusqlite::ToSql).collect();
        ins.execute(refs.as_slice())?;
    }
    Ok(())
}

fn copy_filtered_by_set(
    src: &Connection,
    dst: &Connection,
    table: &str,
    key_col: &str,
    allowed: &BTreeSet<String>,
) -> Result<()> {
    if allowed.is_empty() {
        return Ok(());
    }
    let cols = table_columns(src, table)?;
    let key_idx = cols.iter().position(|c| c == key_col).ok_or_else(|| {
        AppError::new(ErrorCode::Internal, format!("Missing {key_col} in {table}"))
    })?;
    let col_list = cols.join(",");
    let placeholders = (1..=cols.len())
        .map(|i| format!("?{i}"))
        .collect::<Vec<_>>()
        .join(",");
    let mut sel = src.prepare(&format!("SELECT {col_list} FROM {table}"))?;
    let mut ins = dst.prepare(&format!(
        "INSERT OR IGNORE INTO {table}({col_list}) VALUES({placeholders})"
    ))?;
    let rows = sel.query_map([], |r| {
        (0..cols.len())
            .map(|i| r.get::<_, rusqlite::types::Value>(i))
            .collect::<rusqlite::Result<Vec<_>>>()
    })?;
    for row in rows {
        let vals = row?;
        if let rusqlite::types::Value::Text(key) = &vals[key_idx]
            && allowed.contains(key)
        {
            let refs: Vec<&dyn rusqlite::ToSql> =
                vals.iter().map(|v| v as &dyn rusqlite::ToSql).collect();
            ins.execute(refs.as_slice())?;
        }
    }
    Ok(())
}

fn copy_filtered_by_i64_set(
    src: &Connection,
    dst: &Connection,
    table: &str,
    key_col: &str,
    allowed: &BTreeSet<i64>,
) -> Result<()> {
    if allowed.is_empty() {
        return Ok(());
    }
    let cols = table_columns(src, table)?;
    let key_idx = cols.iter().position(|c| c == key_col).ok_or_else(|| {
        AppError::new(ErrorCode::Internal, format!("Missing {key_col} in {table}"))
    })?;
    let col_list = cols.join(",");
    let placeholders = (1..=cols.len())
        .map(|i| format!("?{i}"))
        .collect::<Vec<_>>()
        .join(",");
    let mut sel = src.prepare(&format!("SELECT {col_list} FROM {table}"))?;
    let mut ins = dst.prepare(&format!(
        "INSERT OR IGNORE INTO {table}({col_list}) VALUES({placeholders})"
    ))?;
    let rows = sel.query_map([], |r| {
        (0..cols.len())
            .map(|i| r.get::<_, rusqlite::types::Value>(i))
            .collect::<rusqlite::Result<Vec<_>>>()
    })?;
    for row in rows {
        let vals = row?;
        if let rusqlite::types::Value::Integer(key) = vals[key_idx]
            && allowed.contains(&key)
        {
            let refs: Vec<&dyn rusqlite::ToSql> =
                vals.iter().map(|v| v as &dyn rusqlite::ToSql).collect();
            ins.execute(refs.as_slice())?;
        }
    }
    Ok(())
}

fn copy_filtered_by_set_and_collect(
    src: &Connection,
    dst: &Connection,
    table: &str,
    key_col: &str,
    allowed: &BTreeSet<String>,
    needed_villages: &mut BTreeSet<String>,
    needed_npcs: &mut BTreeSet<String>,
) -> Result<()> {
    if allowed.is_empty() {
        return Ok(());
    }
    let cols = table_columns(src, table)?;
    let key_idx = cols.iter().position(|c| c == key_col).unwrap_or(0);
    let vid_idx = cols.iter().position(|c| c == "village_id");
    let npc_idx = cols.iter().position(|c| c == "npc_id");
    let col_list = cols.join(",");
    let placeholders = (1..=cols.len())
        .map(|i| format!("?{i}"))
        .collect::<Vec<_>>()
        .join(",");
    let mut sel = src.prepare(&format!("SELECT {col_list} FROM {table}"))?;
    let mut ins = dst.prepare(&format!(
        "INSERT OR IGNORE INTO {table}({col_list}) VALUES({placeholders})"
    ))?;
    let rows = sel.query_map([], |r| {
        (0..cols.len())
            .map(|i| r.get::<_, rusqlite::types::Value>(i))
            .collect::<rusqlite::Result<Vec<_>>>()
    })?;
    for row in rows {
        let vals = row?;
        if let rusqlite::types::Value::Text(key) = &vals[key_idx]
            && allowed.contains(key)
        {
            if let Some(i) = vid_idx
                && let rusqlite::types::Value::Text(v) = &vals[i]
            {
                needed_villages.insert(v.clone());
            }
            if let Some(i) = npc_idx
                && let rusqlite::types::Value::Text(n) = &vals[i]
            {
                needed_npcs.insert(n.clone());
            }
            let refs: Vec<&dyn rusqlite::ToSql> =
                vals.iter().map(|v| v as &dyn rusqlite::ToSql).collect();
            ins.execute(refs.as_slice())?;
        }
    }
    Ok(())
}

fn copy_filtered_by_week(
    src: &Connection,
    dst: &Connection,
    table: &str,
    ts_col: &str,
    week_filter: Option<&str>,
) -> Result<()> {
    if week_filter.is_none() {
        return copy_whole_table(src, dst, table);
    }
    let cols = table_columns(src, table)?;
    let ts_idx = cols.iter().position(|c| c == ts_col).ok_or_else(|| {
        AppError::new(ErrorCode::Internal, format!("Missing {ts_col} in {table}"))
    })?;
    let col_list = cols.join(",");
    let placeholders = (1..=cols.len())
        .map(|i| format!("?{i}"))
        .collect::<Vec<_>>()
        .join(",");
    let mut sel = src.prepare(&format!("SELECT {col_list} FROM {table}"))?;
    let mut ins = dst.prepare(&format!(
        "INSERT OR IGNORE INTO {table}({col_list}) VALUES({placeholders})"
    ))?;
    let rows = sel.query_map([], |r| {
        (0..cols.len())
            .map(|i| r.get::<_, rusqlite::types::Value>(i))
            .collect::<rusqlite::Result<Vec<_>>>()
    })?;
    for row in rows {
        let vals = row?;
        if let rusqlite::types::Value::Text(ts) = &vals[ts_idx]
            && week_filter.is_none_or(|w| week_of_iso(ts) == w)
        {
            let refs: Vec<&dyn rusqlite::ToSql> =
                vals.iter().map(|v| v as &dyn rusqlite::ToSql).collect();
            ins.execute(refs.as_slice())?;
        }
    }
    Ok(())
}

fn copy_session_children(
    src: &Connection,
    dst: &Connection,
    table: &str,
    session_ids: &BTreeSet<String>,
    collected_ids: &mut BTreeSet<String>,
    needed_villages: &mut BTreeSet<String>,
) -> Result<()> {
    if session_ids.is_empty() {
        return Ok(());
    }
    let cols = table_columns(src, table)?;
    let id_idx = cols.iter().position(|c| c == "id").unwrap_or(0);
    let sid_idx = cols.iter().position(|c| c == "session_id").unwrap_or(0);
    let vid_idx = cols.iter().position(|c| c == "village_id");
    let col_list = cols.join(",");
    let placeholders = (1..=cols.len())
        .map(|i| format!("?{i}"))
        .collect::<Vec<_>>()
        .join(",");
    let mut sel = src.prepare(&format!("SELECT {col_list} FROM {table}"))?;
    let mut ins = dst.prepare(&format!(
        "INSERT OR IGNORE INTO {table}({col_list}) VALUES({placeholders})"
    ))?;
    let rows = sel.query_map([], |r| {
        (0..cols.len())
            .map(|i| r.get::<_, rusqlite::types::Value>(i))
            .collect::<rusqlite::Result<Vec<_>>>()
    })?;
    for row in rows {
        let vals = row?;
        if let rusqlite::types::Value::Text(sid) = &vals[sid_idx]
            && session_ids.contains(sid)
        {
            if let rusqlite::types::Value::Text(id) = &vals[id_idx] {
                collected_ids.insert(id.clone());
            }
            if let Some(i) = vid_idx
                && let rusqlite::types::Value::Text(v) = &vals[i]
            {
                needed_villages.insert(v.clone());
            }
            let refs: Vec<&dyn rusqlite::ToSql> =
                vals.iter().map(|v| v as &dyn rusqlite::ToSql).collect();
            ins.execute(refs.as_slice())?;
        }
    }
    Ok(())
}
