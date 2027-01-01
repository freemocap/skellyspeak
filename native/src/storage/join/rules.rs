//! Declarative sync classification for every SQLite table in the workspace.
//! Every table added in future migrations must be classified here; tests enforce completeness.
use crate::model::{AppError, ErrorCode, Result};
use rusqlite::Connection;

/// How conflicting rows from two devices combine during a join.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum MergeRule {
    /// Immutable or append-only facts: insert missing rows, keep the earlier row on conflict.
    AddUp,
    /// Append-only ordered logs whose last row determines current state: union and re-sort by time.
    AddUpOrdered,
    /// Numeric/monotone progress: keep the higher value or claimed/resolved state.
    Higher,
    /// Mutable preferences or labels: compare `last_changes` timestamp; newer wins.
    Newer,
    /// Dedicated merge logic in `towns.rs`, `talks.rs`, `practice.rs`, `garden.rs`, `news.rs`, or `mod.rs`.
    Custom,
    /// Stays strictly on the originating device; never written to small saves.
    LocalOnly,
}

/// Which compact save part(s) carry this table.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum TravelPart {
    /// Never leaves the device.
    LocalOnly,
    /// Current state snapshot (`now` part).
    Now,
    /// Time-bucketed history (`YYYY-MM-DD` week part).
    Week,
    /// Present in `now`, and referenced rows also ride in `week` parts to satisfy foreign keys.
    NowAndWeekRef,
    /// Small-save header written into every exported file (`sent_from`).
    Envelope,
}

/// Returns the merge rule and travel partition for a table, or `None` if unknown.
pub(crate) fn classify(table: &str) -> Option<(MergeRule, TravelPart)> {
    use MergeRule::*;
    use TravelPart as P;
    let pair = match table {
        // ── Envelope ────────────────────────────────────────────────────────
        "sent_from" => (Custom, P::Envelope),

        // ── Sync metadata ───────────────────────────────────────────────────
        "last_changes" | "deleted_items" => (Custom, P::Now),
        "received_turns" | "received_notes" => (Custom, P::Week),

        // ── Learner & preferences (subset travels) ──────────────────────────
        "learner" => (Custom, P::NowAndWeekRef),
        "language_profiles" | "saved_topics" => (AddUp, P::Now),
        "skill_choices" | "pacing_choices" => (Newer, P::Now),

        // ── Talks & partners ────────────────────────────────────────────────
        "personas" | "contacts" => (Custom, P::NowAndWeekRef),
        "conversations"
        | "conversation_settings"
        | "conversation_openings"
        | "turns"
        | "turn_execution_owners"
        | "messages" => (Custom, P::Week),

        // ── World & towns ───────────────────────────────────────────────────
        "villages" | "village_npcs" | "village_npc_contacts" => (Custom, P::NowAndWeekRef),
        "village_buildings" => (Higher, P::Now),
        "village_inventory" => (Custom, P::Now),
        "behavioral_state" => (Custom, P::Now),
        "streak_days" | "practice_coins" => (Custom, P::Now),
        "village_dewdrops" | "village_deeds" | "village_heard" | "village_visits"
        | "village_wishes" => (AddUp, P::Week),
        "currency_ledger" | "effort_awards" => (AddUp, P::Week),
        "skill_level_events" => (AddUp, P::Now),
        "world_news_ledger" => (Custom, P::Week),
        "pacing_moves" | "place_marks" => (AddUpOrdered, P::Week),
        "atlas_discoveries" => (AddUp, P::Now),
        "cross_town_leads" => (Higher, P::Now),

        // ── Message board & SkellyNet ───────────────────────────────────────
        "board_state"
        | "board_seen_state"
        | "board_translators"
        | "skellynet_state"
        | "skellynet_nodes"
        | "skellynet_translator_ops" => (Higher, P::Now),
        "skellynet_cables" => (AddUp, P::Now),
        "board_threads" | "board_replies" | "board_reply_links" | "board_mediations" => {
            (AddUp, P::Week)
        }
        "board_thread_meta" | "board_reply_votes" => (Custom, P::Week),

        // ── Practice, gym, café, garden & square ────────────────────────────
        "drill_items" => (Custom, P::NowAndWeekRef),
        "gym_lines" | "garden_plants" => (Custom, P::NowAndWeekRef),
        "gym_equipment" => (AddUp, P::Now),
        "transcription_attempts"
        | "drill_sessions"
        | "drill_visits"
        | "drill_attempts"
        | "gym_rounds"
        | "gym_lifts"
        | "gym_peeks"
        | "gym_bouts"
        | "gym_combos"
        | "cafe_shifts"
        | "cafe_guests"
        | "garden_rounds"
        | "garden_finds"
        | "square_rounds"
        | "square_calls" => (AddUp, P::Week),

        // ── Device-local tables (never leave the device) ────────────────────
        "metadata"
        | "ai_config"
        | "credential_cleanup"
        | "inference_cache_settings"
        | "microphone_selection"
        | "reward_settings"
        | "voice_playback"
        | "drill_storage"
        | "sqlite_sequence"
        | "inference_blobs"
        | "recording_results"
        | "graph_audio_receipts"
        | "graph_audio_cache"
        | "graph_audio_deliveries"
        | "workspace_graph_audio_receipts"
        | "workspace_graph_audio_cache"
        | "audio_signals"
        | "audio_signal_sources"
        | "delivered_speech"
        | "conversation_graph_publications"
        | "conversation_graph_effects"
        | "conversation_graph_reply_sources"
        | "conversation_graph_assessments"
        | "conversation_graph_disclosures"
        | "message_assessments"
        | "assessment_disclosures"
        | "graph_engines"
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
        | "operations"
        | "attempts"
        | "generation_attempts"
        | "reading_attempts"
        | "ai_content_records"
        | "ai_content_chunks"
        | "receipts"
        | "reading_dictionary"
        | "reading_packages"
        | "workspace_reading_cache"
        | "drill_previews"
        | "drill_candidates" => (LocalOnly, P::LocalOnly),

        _ => return None,
    };
    Some(pair)
}

/// Verifies every table in `db` is explicitly classified in `classify`.
pub(crate) fn verify_all_tables_classified(db: &Connection) -> Result<Vec<String>> {
    let mut stmt = db.prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )?;
    let tables = stmt
        .query_map([], |r| r.get::<_, String>(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let missing: Vec<String> = tables
        .iter()
        .filter(|name| classify(name).is_none())
        .cloned()
        .collect();
    if !missing.is_empty() {
        return Err(AppError::new(
            ErrorCode::Internal,
            format!("Unclassified sync tables: {}", missing.join(", ")),
        ));
    }
    Ok(tables)
}
