//! Transactional cross-device save joining.
//!
//! Combines a validated `Small` save into the open `Store` in a single SQLite
//! transaction. Joining is additive, commutative, and idempotent: repeating a join
//! changes nothing, and failures roll back completely with stage diagnostics.
pub(crate) mod after;
#[cfg(test)]
pub(crate) mod rules;
pub(crate) mod small;
mod talks;
mod towns;

use crate::model::{AppError, Preferences, Result};
use crate::storage::store::Store;
use rusqlite::{Connection, OptionalExtension, TransactionBehavior, params};
use serde::{Deserialize, Serialize};
use small::Small;
use std::collections::BTreeMap;
use std::time::Instant;
use towns::IdMap;
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Joined {
    pub rows: u32,
    pub talks: u32,
    pub towns: u32,
    #[ts(type = "number")]
    pub took_ms: u64,
}

/// Joins `theirs` into `store` in one atomic transaction.
pub(crate) fn join(store: &mut Store, theirs: &Small) -> Result<Joined> {
    let started = Instant::now();
    let src = Connection::open(&theirs.path)?;
    src.pragma_update(None, "foreign_keys", true)?;

    let local_changes = read_last_changes(&store.connection)?;
    let their_changes = read_last_changes(&src)?;
    let local_deleted = read_deleted_items(&store.connection)?;
    let their_deleted = read_deleted_items(&src)?;

    // Deterministic union of change clocks and deletions.
    let mut merged_changes = local_changes.clone();
    for (k, &v) in &their_changes {
        let entry = merged_changes.entry(k.clone()).or_insert(0);
        if v > *entry {
            *entry = v;
        }
    }
    let mut merged_deleted = local_deleted.clone();
    for (k, &v) in &their_deleted {
        let entry = merged_deleted.entry(k.clone()).or_insert(0);
        if v > *entry {
            *entry = v;
        }
    }

    let config = store.config.clone();
    let tx = store
        .connection
        .transaction_with_behavior(TransactionBehavior::Immediate)?;
    let mut stage = "learner";

    let outcome = (|| -> Result<(u32, u32, u32)> {
        let learner_id: String =
            tx.query_row("SELECT id FROM learner WHERE singleton=1", [], |r| r.get(0))?;
        let mut total_rows = 0u32;
        let mut map = IdMap::default();

        // 1. Traveling learner preferences & simple lookup tables.
        stage = "preferences";
        total_rows += merge_learner_preferences(&tx, &src, &local_changes, &their_changes)?;
        total_rows += merge_simple_tables(
            &tx,
            &src,
            &learner_id,
            &local_changes,
            &their_changes,
            &merged_deleted,
        )?;

        // 2. Towns, buildings, and NPC/contact match plan.
        stage = "towns";
        let (t_rows, new_towns) = towns::merge_towns(
            &tx,
            &src,
            &learner_id,
            &local_changes,
            &their_changes,
            &mut map,
        )?;
        total_rows += t_rows;

        // 3. Partners, contacts, conversations, turns, messages, notes, deletions.
        stage = "talks";
        let (talk_rows, new_talks) = talks::merge_talks(
            &tx,
            &src,
            &learner_id,
            &theirs.from.device,
            &local_changes,
            &their_changes,
            &merged_deleted,
            &map,
        )?;
        total_rows += talk_rows;

        // 4. Finish village_npcs now that contacts exist.
        stage = "npcs";
        total_rows += towns::merge_npcs(&tx, &src, &mut map)?;

        // 5. Practice items, gym lines/equipment/sessions, café shifts, world ledgers, board, SkellyNet.
        stage = "world_and_practice";
        total_rows += merge_practice_and_gym(&tx, &src, &learner_id, &merged_deleted, &mut map)?;
        total_rows += merge_world_records(
            &tx,
            &src,
            &learner_id,
            &local_changes,
            &their_changes,
            &merged_deleted,
            &mut map,
        )?;

        // 6. Restore exact merged change/deletion metadata so sync triggers fired during
        // merge writes do not stamp local wall-clock times and cause re-uploads.
        stage = "sync_metadata";
        write_sync_metadata(&tx, &merged_changes, &merged_deleted)?;

        // 7. Post-join reconciliation: streaks, fading, duplicate refunds, floor, settle_world.
        stage = "reconcile";
        after::reconcile(&tx, &learner_id, &config, &map)?;

        Ok((total_rows, new_talks, new_towns))
    })();

    match outcome {
        Ok((rows, talks, towns)) => {
            tx.commit()?;
            let took_ms = started.elapsed().as_millis() as u64;
            let bytes = std::fs::metadata(&theirs.path).map_or(0, |m| m.len());
            log::info!(
                "save_joined rows={rows} talks={talks} towns={towns} bytes={bytes} took_ms={took_ms}"
            );
            Ok(Joined {
                rows,
                talks,
                towns,
                took_ms,
            })
        }
        Err(cause) => {
            let _ = tx.rollback();
            Err(AppError::new(
                cause.code,
                format!("Save join failed during {stage}: {}", cause.message),
            )
            .with_diagnostics(serde_json::json!({
                "stage": stage,
                "cause": cause.diagnostics,
            })))
        }
    }
}

fn read_last_changes(db: &Connection) -> Result<BTreeMap<String, i64>> {
    let mut stmt = db.prepare("SELECT item, changed_ms FROM last_changes")?;
    let mut out = BTreeMap::new();
    for row in stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))? {
        let (k, v) = row?;
        out.insert(k, v);
    }
    Ok(out)
}

fn read_deleted_items(db: &Connection) -> Result<BTreeMap<(String, String), i64>> {
    let mut stmt = db.prepare("SELECT kind, id, deleted_ms FROM deleted_items")?;
    let mut out = BTreeMap::new();
    for row in stmt.query_map([], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, i64>(2)?,
        ))
    })? {
        let (kind, id, ms) = row?;
        out.insert((kind, id), ms);
    }
    Ok(out)
}

fn write_sync_metadata(
    tx: &Connection,
    changes: &BTreeMap<String, i64>,
    deleted: &BTreeMap<(String, String), i64>,
) -> Result<()> {
    tx.execute("DELETE FROM last_changes", [])?;
    for (item, ms) in changes {
        tx.execute(
            "INSERT INTO last_changes(item, changed_ms) VALUES(?1,?2)",
            params![item, ms],
        )?;
    }
    tx.execute("DELETE FROM deleted_items", [])?;
    for ((kind, id), ms) in deleted {
        tx.execute(
            "INSERT INTO deleted_items(kind, id, deleted_ms) VALUES(?1,?2,?3)",
            params![kind, id, ms],
        )?;
    }
    Ok(())
}

fn merge_learner_preferences(
    dst: &Connection,
    src: &Connection,
    local_changes: &BTreeMap<String, i64>,
    their_changes: &BTreeMap<String, i64>,
) -> Result<u32> {
    let local_raw: String = dst.query_row(
        "SELECT preferences FROM learner WHERE singleton=1",
        [],
        |r| r.get(0),
    )?;
    let their_raw: String = src.query_row(
        "SELECT preferences FROM learner WHERE singleton=1",
        [],
        |r| r.get(0),
    )?;
    let mut local: Preferences = serde_json::from_str(&local_raw)?;
    let theirs: Preferences = serde_json::from_str(&their_raw)?;
    let mut changed = false;

    let newer = |key: &str| {
        their_changes.get(key).copied().unwrap_or(0) > local_changes.get(key).copied().unwrap_or(0)
    };

    if (newer("settings/myLanguages") && local.my_languages != theirs.my_languages)
        || (local.my_languages.is_empty() && !theirs.my_languages.is_empty())
    {
        local.my_languages = theirs.my_languages;
        changed = true;
    }
    if newer("settings/targetVarieties") && local.target_varieties != theirs.target_varieties {
        local.target_varieties = theirs.target_varieties;
        changed = true;
    }
    if newer("settings/pacing") && local.pacing != theirs.pacing {
        local.pacing = theirs.pacing;
        changed = true;
    }
    if local.onboarding_required && !theirs.onboarding_required {
        local.onboarding_required = false;
        local.onboarding = theirs.onboarding;
        changed = true;
    }
    if changed {
        dst.execute(
            "UPDATE learner SET preferences=?1, revision=revision+1 WHERE singleton=1",
            [serde_json::to_string(&local)?],
        )?;
        Ok(1)
    } else {
        Ok(0)
    }
}

fn merge_simple_tables(
    dst: &Connection,
    src: &Connection,
    learner_id: &str,
    local_changes: &BTreeMap<String, i64>,
    their_changes: &BTreeMap<String, i64>,
    deleted: &BTreeMap<(String, String), i64>,
) -> Result<u32> {
    let mut rows = 0u32;

    // language_profiles
    {
        let mut stmt = src.prepare("SELECT id, language_id FROM language_profiles")?;
        for row in stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))? {
            let (id, lang) = row?;
            let n = dst.execute(
                "INSERT OR IGNORE INTO language_profiles(id, learner_id, language_id) VALUES(?1,?2,?3)",
                params![id, learner_id, lang],
            )?;
            rows += n as u32;
        }
    }

    // saved_topics
    {
        let mut stmt = src.prepare("SELECT id, text FROM saved_topics")?;
        for row in stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))? {
            let (id, text) = row?;
            if deleted.contains_key(&("topic".into(), id.clone())) {
                continue;
            }
            let n = dst.execute(
                "INSERT OR IGNORE INTO saved_topics(id, text) VALUES(?1,?2)",
                params![id, text],
            )?;
            rows += n as u32;
        }
    }

    // skill_choices (newer by last_changes)
    {
        let mut stmt =
            src.prepare("SELECT language_id, revision, focus, excluded FROM skill_choices")?;
        for row in stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, Option<String>>(2)?,
                r.get::<_, String>(3)?,
            ))
        })? {
            let (lang, rev, focus, excluded) = row?;
            let exists: bool = dst.query_row(
                "SELECT EXISTS(SELECT 1 FROM skill_choices WHERE language_id=?1)",
                [&lang],
                |r| r.get(0),
            )?;
            let key = format!("skills/{lang}");
            if !exists {
                dst.execute(
                    "INSERT INTO skill_choices(language_id, revision, focus, excluded) VALUES(?1,?2,?3,?4)",
                    params![lang, rev, focus, excluded],
                )?;
                rows += 1;
            } else if their_changes.get(&key).copied().unwrap_or(0)
                > local_changes.get(&key).copied().unwrap_or(0)
            {
                dst.execute(
                    "UPDATE skill_choices SET focus=?2, excluded=?3, revision=MAX(revision,?4) WHERE language_id=?1",
                    params![lang, focus, excluded, rev],
                )?;
                rows += 1;
            }
        }
    }

    // pacing_choices (newer by last_changes, including deletion!)
    {
        let mut stmt =
            src.prepare("SELECT language_id, variety_id, level, chosen_at FROM pacing_choices")?;
        let mut their_keys = std::collections::BTreeSet::new();
        for row in stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
            ))
        })? {
            let (lang, var, level, chosen_at) = row?;
            let key = format!("level/{lang}/{var}");
            their_keys.insert((lang.clone(), var.clone()));
            let exists: bool = dst.query_row(
                "SELECT EXISTS(SELECT 1 FROM pacing_choices WHERE learner_id=?1 AND language_id=?2 AND variety_id=?3)",
                params![learner_id, lang, var],
                |r| r.get(0),
            )?;
            let their_t = their_changes.get(&key).copied().unwrap_or(0);
            let local_t = local_changes.get(&key).copied().unwrap_or(0);
            if !exists && their_t >= local_t {
                dst.execute(
                    "INSERT INTO pacing_choices(learner_id, language_id, variety_id, level, chosen_at) VALUES(?1,?2,?3,?4,?5)",
                    params![learner_id, lang, var, level, chosen_at],
                )?;
                rows += 1;
            } else if exists && their_t > local_t {
                dst.execute(
                    "UPDATE pacing_choices SET level=?4, chosen_at=?5 WHERE learner_id=?1 AND language_id=?2 AND variety_id=?3",
                    params![learner_id, lang, var, level, chosen_at],
                )?;
                rows += 1;
            }
        }
        // If theirs deleted a pacing choice more recently than we set it, remove ours too.
        for (key, &their_t) in their_changes {
            if let Some(rest) = key.strip_prefix("level/")
                && let Some((lang, var)) = rest.split_once('/')
                && !their_keys.contains(&(lang.to_owned(), var.to_owned()))
                && their_t > local_changes.get(key).copied().unwrap_or(0)
            {
                let n = dst.execute(
                    "DELETE FROM pacing_choices WHERE learner_id=?1 AND language_id=?2 AND variety_id=?3",
                    params![learner_id, lang, var],
                )?;
                rows += n as u32;
            }
        }
    }

    // streak_days & practice_coins
    {
        let mut stmt = src.prepare(
            "SELECT scope, day, run_length, occurred_at, utc_offset_seconds, session_id, claimed, policy FROM streak_days",
        )?;
        for row in stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, i64>(2)?,
                r.get::<_, i64>(3)?,
                r.get::<_, i64>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, i64>(6)?,
                r.get::<_, String>(7)?,
            ))
        })? {
            let (scope, day, run_len, occ, off, sid, claimed, pol) = row?;
            let existing: Option<i64> = dst
                .query_row(
                    "SELECT claimed FROM streak_days WHERE scope=?1 AND day=?2",
                    params![scope, day],
                    |r| r.get(0),
                )
                .optional()?;
            match existing {
                None => {
                    dst.execute(
                        "INSERT INTO streak_days(scope, day, run_length, occurred_at, utc_offset_seconds, session_id, claimed, policy) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)",
                        params![scope, day, run_len, occ, off, sid, claimed, pol],
                    )?;
                    rows += 1;
                }
                Some(0) if claimed == 1 => {
                    dst.execute(
                        "UPDATE streak_days SET claimed=1 WHERE scope=?1 AND day=?2",
                        params![scope, day],
                    )?;
                    rows += 1;
                }
                _ => {}
            }
        }

        let their_counted: Option<String> = src
            .query_row("SELECT counted_from FROM practice_coins LIMIT 1", [], |r| {
                r.get(0)
            })
            .optional()?;
        if let Some(tc) = their_counted {
            let local_counted: Option<String> = dst
                .query_row(
                    "SELECT counted_from FROM practice_coins WHERE learner_id=?1",
                    [learner_id],
                    |r| r.get(0),
                )
                .optional()?;
            match local_counted {
                None => {
                    dst.execute(
                        "INSERT INTO practice_coins(learner_id, counted_from) VALUES(?1,?2)",
                        params![learner_id, tc],
                    )?;
                    rows += 1;
                }
                Some(lc) if tc < lc => {
                    dst.execute(
                        "UPDATE practice_coins SET counted_from=?2 WHERE learner_id=?1",
                        params![learner_id, tc],
                    )?;
                    rows += 1;
                }
                _ => {}
            }
        }
    }

    Ok(rows)
}

fn merge_practice_and_gym(
    dst: &Connection,
    src: &Connection,
    learner_id: &str,
    deleted: &BTreeMap<(String, String), i64>,
    map: &mut IdMap,
) -> Result<u32> {
    let mut rows = 0u32;

    // drill_items: match by (language_id, variety_id, text)
    {
        let mut stmt = src.prepare(
            "SELECT id, source, language_id, variety_id, explanation_language, explanation_variety_id, text, archived, created_at FROM drill_items",
        )?;
        for row in stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, i64>(7)?,
                r.get::<_, String>(8)?,
            ))
        })? {
            let (id, source, lang, var, elang, evar, text, arch, created) = row?;
            if deleted.contains_key(&("card".into(), id.clone())) {
                continue;
            }
            let existing: Option<String> = dst
                .query_row(
                    "SELECT id FROM drill_items WHERE id=?1 OR (language_id=?2 AND variety_id=?3 AND text=?4) LIMIT 1",
                    params![id, lang, var, text],
                    |r| r.get(0),
                )
                .optional()?;
            if let Some(lid) = existing {
                map.drill_items.insert(id, lid);
            } else {
                map.drill_items.insert(id.clone(), id.clone());
                dst.execute(
                    "INSERT INTO drill_items(id, source, language_id, variety_id, explanation_language, explanation_variety_id, text, archived, created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)",
                    params![id, source, lang, var, elang, evar, text, arch, created],
                )?;
                rows += 1;
            }
        }
    }

    // drill_sessions (ended only)
    {
        let mut stmt = src.prepare(
            "SELECT id, language_id, started_at, ended_at, end_reason FROM drill_sessions WHERE ended_at IS NOT NULL",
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
            let (id, lang, started, ended, reason) = row?;
            let n = dst.execute(
                "INSERT OR IGNORE INTO drill_sessions(id, language_id, started_at, ended_at, end_reason) VALUES(?1,?2,?3,?4,?5)",
                params![id, lang, started, ended, reason],
            )?;
            rows += n as u32;
        }
    }

    // drill_visits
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
            let mapped_item = map.drill_item(&item_id);
            if !exists_id(dst, "drill_sessions", &sid)?
                || !exists_id(dst, "drill_items", mapped_item)?
            {
                continue;
            }
            let n = dst.execute(
                "INSERT OR IGNORE INTO drill_visits(id, session_id, drill_item_id, entered_at, left_at) VALUES(?1,?2,?3,?4,?5)",
                params![id, sid, mapped_item, entered, left],
            )?;
            rows += n as u32;
        }
    }

    // transcription_attempts
    {
        let mut stmt = src.prepare(
            "SELECT id, conversation_id, drill_item_id, drill_visit_id, route, model, profile_revision, state, started_at, finished_at FROM transcription_attempts",
        )?;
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
            ))
        })? {
            let (id, cid, item_id, vid, route, model, prev, state, started, finished) = row?;
            let mapped_item = item_id.as_deref().map(|i| map.drill_item(i).to_owned());
            let ok = match (&cid, &mapped_item) {
                (Some(c), None) => exists_id(dst, "conversations", c)?,
                (None, Some(i)) => exists_id(dst, "drill_items", i)?,
                _ => false,
            };
            if !ok {
                continue;
            }
            let valid_vid = match vid {
                Some(v) if exists_id(dst, "drill_visits", &v)? => Some(v),
                _ => None,
            };
            let n = dst.execute(
                "INSERT OR IGNORE INTO transcription_attempts(id, conversation_id, drill_item_id, drill_visit_id, route, model, profile_revision, state, started_at, finished_at, error, diagnostics) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,NULL,NULL)",
                params![id, cid, mapped_item, valid_vid, route, model, prev, state, started, finished],
            )?;
            rows += n as u32;
        }
    }

    // drill_attempts (assign next free sequence on conflict)
    {
        let mut stmt = src.prepare(
            "SELECT id, drill_item_id, transcription_attempt_id, visit_id, transcript, comparison, created_at FROM drill_attempts ORDER BY sequence",
        )?;
        for row in stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<String>>(2)?,
                r.get::<_, Option<String>>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, String>(6)?,
            ))
        })? {
            let (id, item_id, ta_id, vid, transcript, comparison, created) = row?;
            if deleted.contains_key(&("take".into(), id.clone())) {
                continue;
            }
            let mapped_item = map.drill_item(&item_id);
            if !exists_id(dst, "drill_items", mapped_item)?
                || exists_id(dst, "drill_attempts", &id)?
            {
                continue;
            }
            let ta_ok = match ta_id {
                Some(t) if exists_id(dst, "transcription_attempts", &t)? => Some(t),
                _ => None,
            };
            let vid_ok = match vid {
                Some(v) if exists_id(dst, "drill_visits", &v)? => Some(v),
                _ => None,
            };
            let next_seq: i64 = dst.query_row(
                "SELECT COALESCE(MAX(sequence), 0) + 1 FROM drill_attempts WHERE drill_item_id=?1",
                [mapped_item],
                |r| r.get(0),
            )?;
            let n = dst.execute(
                "INSERT OR IGNORE INTO drill_attempts(id, drill_item_id, transcription_attempt_id, visit_id, sequence, transcript, comparison, audio_bytes, pending_audio, audio_pruned_at, created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,NULL,NULL,NULL,?8)",
                params![id, mapped_item, ta_ok, vid_ok, next_seq, transcript, comparison, created],
            )?;
            rows += n as u32;
        }
    }

    // gym_lines (match by language_id + view; keep one lifted last)
    {
        let mut stmt = src.prepare(
            "SELECT id, language_id, view, drill_item_id, npc_id, step, rested_on, left_out, created_at FROM gym_lines",
        )?;
        for row in stmt.query_map([], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, Option<String>>(3)?,
                r.get::<_, Option<String>>(4)?,
                r.get::<_, i64>(5)?,
                r.get::<_, Option<i64>>(6)?,
                r.get::<_, i64>(7)?,
                r.get::<_, String>(8)?,
            ))
        })? {
            let (their_id, lang, view, item_id, npc_id, step, rested_on, left_out, created) = row?;
            let existing: Option<(i64, i64, Option<i64>)> = dst
                .query_row(
                    "SELECT id, step, rested_on FROM gym_lines WHERE learner_id=?1 AND language_id=?2 AND view=?3",
                    params![learner_id, lang, view],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )
                .optional()?;
            if let Some((local_id, l_step, l_rested)) = existing {
                map.gym_lines.insert(their_id, local_id);
                if rested_on.unwrap_or(-1) > l_rested.unwrap_or(-1) || step > l_step {
                    dst.execute(
                        "UPDATE gym_lines SET step=MAX(step,?2), rested_on=MAX(COALESCE(rested_on,0),COALESCE(?3,0)) WHERE id=?1",
                        params![local_id, step, rested_on],
                    )?;
                    rows += 1;
                }
            } else {
                let mapped_item = item_id
                    .as_deref()
                    .map(|i| map.drill_item(i).to_owned())
                    .filter(|i| {
                        exists_id(dst, "drill_items", i).unwrap_or(false)
                            && !dst
                                .query_row::<bool, _, _>(
                                    "SELECT EXISTS(SELECT 1 FROM gym_lines WHERE drill_item_id=?1)",
                                    [i],
                                    |r| r.get(0),
                                )
                                .unwrap_or(true)
                    });
                let mapped_npc = npc_id
                    .as_deref()
                    .map(|n| map.npc(n).to_owned())
                    .filter(|n| exists_id(dst, "village_npcs", n).unwrap_or(false));
                dst.execute(
                    "INSERT INTO gym_lines(learner_id, language_id, view, drill_item_id, npc_id, step, rested_on, left_out, created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)",
                    params![learner_id, lang, view, mapped_item, mapped_npc, step, rested_on, left_out, created],
                )?;
                let new_id = dst.last_insert_rowid();
                map.gym_lines.insert(their_id, new_id);
                rows += 1;
            }
        }
    }

    // gym_equipment
    {
        let mut stmt =
            src.prepare("SELECT village_id, station, price, added_at FROM gym_equipment")?;
        for row in stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, i64>(2)?,
                r.get::<_, String>(3)?,
            ))
        })? {
            let (vid, station, price, added_at) = row?;
            let mapped_vid = map.village(&vid);
            if !exists_id(dst, "villages", mapped_vid)? {
                continue;
            }
            let n = dst.execute(
                "INSERT OR IGNORE INTO gym_equipment(village_id, station, price, added_at) VALUES(?1,?2,?3,?4)",
                params![mapped_vid, station, price, added_at],
            )?;
            rows += n as u32;
        }
    }

    // gym_rounds & gym_lifts
    {
        let mut stmt = src.prepare(
            "SELECT id, village_id, language_id, session_id, lines_json, lifts_per_line, started_at, finished_at, score, lamps, medal, coins FROM gym_rounds",
        )?;
        for row in stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, Option<String>>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, i64>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, Option<String>>(7)?,
                r.get::<_, Option<i64>>(8)?,
                r.get::<_, Option<i64>>(9)?,
                r.get::<_, Option<String>>(10)?,
                r.get::<_, Option<i64>>(11)?,
            ))
        })? {
            let (
                id,
                vid,
                lang,
                sid,
                lines_json,
                lpl,
                started,
                finished,
                score,
                lamps,
                medal,
                coins,
            ) = row?;
            if !exists_id(dst, "drill_sessions", &sid)? {
                continue;
            }
            let mapped_vid = vid
                .as_deref()
                .map(|v| map.village(v).to_owned())
                .filter(|v| exists_id(dst, "villages", v).unwrap_or(false));
            let remapped_lines = remap_gym_lines_json(&lines_json, &map.gym_lines)?;
            let n = dst.execute(
                "INSERT OR IGNORE INTO gym_rounds(id, learner_id, village_id, language_id, session_id, lines_json, lifts_per_line, started_at, finished_at, score, lamps, medal, coins) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)",
                params![id, learner_id, mapped_vid, lang, sid, remapped_lines, lpl, started, finished, score, lamps, medal, coins],
            )?;
            rows += n as u32;
        }

        let mut lstmt = src.prepare(
            "SELECT round_id, line_id, nth, covered, recording_id, words, came, nearly, score, lamps, coins, day, lifted_at FROM gym_lifts",
        )?;
        for row in lstmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, i64>(2)?,
                r.get::<_, i64>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, i64>(5)?,
                r.get::<_, i64>(6)?,
                r.get::<_, i64>(7)?,
                r.get::<_, i64>(8)?,
                r.get::<_, i64>(9)?,
                r.get::<_, i64>(10)?,
                r.get::<_, i64>(11)?,
                r.get::<_, String>(12)?,
            ))
        })? {
            let (rid, lid, nth, cov, rec, words, came, nearly, score, lamps, coins, day, at) = row?;
            let mapped_lid = map.gym_line(lid);
            if !exists_id(dst, "gym_rounds", &rid)? {
                continue;
            }
            let n = dst.execute(
                "INSERT OR IGNORE INTO gym_lifts(round_id, line_id, nth, covered, recording_id, words, came, nearly, score, lamps, coins, day, lifted_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)",
                params![rid, mapped_lid, nth, cov, rec, words, came, nearly, score, lamps, coins, day, at],
            )?;
            rows += n as u32;
        }
    }

    // gym_bouts & gym_combos
    {
        let mut stmt = src.prepare(
            "SELECT id, village_id, language_id, session_id, station, kind, items_json, combos, started_at, finished_at, score, words_per_minute, coins FROM gym_bouts",
        )?;
        for row in stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, Option<String>>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, Option<i64>>(7)?,
                r.get::<_, String>(8)?,
                r.get::<_, Option<String>>(9)?,
                r.get::<_, Option<i64>>(10)?,
                r.get::<_, Option<i64>>(11)?,
                r.get::<_, Option<i64>>(12)?,
            ))
        })? {
            let (
                id,
                vid,
                lang,
                sid,
                station,
                kind,
                items_json,
                combos,
                started,
                finished,
                score,
                wpm,
                coins,
            ) = row?;
            if !exists_id(dst, "drill_sessions", &sid)? {
                continue;
            }
            let mapped_vid = vid
                .as_deref()
                .map(|v| map.village(v).to_owned())
                .filter(|v| exists_id(dst, "villages", v).unwrap_or(false));
            let items_rewritten = map.rewrite_text(&items_json);
            let n = dst.execute(
                "INSERT OR IGNORE INTO gym_bouts(id, learner_id, village_id, language_id, session_id, station, kind, items_json, combos, started_at, finished_at, score, words_per_minute, coins) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)",
                params![id, learner_id, mapped_vid, lang, sid, station, kind, items_rewritten, combos, started, finished, score, wpm, coins],
            )?;
            rows += n as u32;
        }

        let mut cstmt = src.prepare(
            "SELECT bout_id, nth, order_json, drill_item_id, own_card, recording_id, hits_json, words_right, seconds, score, coins, landed_at FROM gym_combos",
        )?;
        for row in cstmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, Option<String>>(3)?,
                r.get::<_, i64>(4)?,
                r.get::<_, Option<String>>(5)?,
                r.get::<_, Option<String>>(6)?,
                r.get::<_, i64>(7)?,
                r.get::<_, Option<f64>>(8)?,
                r.get::<_, Option<i64>>(9)?,
                r.get::<_, i64>(10)?,
                r.get::<_, Option<String>>(11)?,
            ))
        })? {
            let (bid, nth, order_json, item_id, own, rec, hits, wr, sec, score, coins, at) = row?;
            if !exists_id(dst, "gym_bouts", &bid)? {
                continue;
            }
            let mapped_item = item_id
                .as_deref()
                .map(|i| map.drill_item(i).to_owned())
                .filter(|i| exists_id(dst, "drill_items", i).unwrap_or(false));
            let n = dst.execute(
                "INSERT OR IGNORE INTO gym_combos(bout_id, nth, order_json, drill_item_id, own_card, recording_id, hits_json, words_right, seconds, score, coins, landed_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)",
                params![bid, nth, order_json, mapped_item, own, rec, hits, wr, sec, score, coins, at],
            )?;
            rows += n as u32;
        }
    }

    // cafe_shifts & cafe_guests
    {
        let mut stmt = src.prepare(
            "SELECT id, village_id, language_id, session_id, rush, step, leads_to, started_at, finished_at, coins FROM cafe_shifts",
        )?;
        for row in stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, Option<String>>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, i64>(4)?,
                r.get::<_, i64>(5)?,
                r.get::<_, Option<i64>>(6)?,
                r.get::<_, String>(7)?,
                r.get::<_, Option<String>>(8)?,
                r.get::<_, Option<i64>>(9)?,
            ))
        })? {
            let (id, vid, lang, sid, rush, step, leads_to, started, finished, coins) = row?;
            if !exists_id(dst, "drill_sessions", &sid)? {
                continue;
            }
            let mapped_vid = vid
                .as_deref()
                .map(|v| map.village(v).to_owned())
                .filter(|v| exists_id(dst, "villages", v).unwrap_or(false));
            let n = dst.execute(
                "INSERT OR IGNORE INTO cafe_shifts(id, learner_id, village_id, language_id, session_id, rush, step, leads_to, started_at, finished_at, coins) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
                params![id, learner_id, mapped_vid, lang, sid, rush, step, leads_to, started, finished, coins],
            )?;
            rows += n as u32;
        }

        let mut gstmt = src.prepare(
            "SELECT shift_id, nth, npc_id, text, back, wants_json, drill_item_id, own_card, misses, read, served_at, coins, tip FROM cafe_guests",
        )?;
        for row in gstmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, Option<String>>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, Option<String>>(6)?,
                r.get::<_, i64>(7)?,
                r.get::<_, i64>(8)?,
                r.get::<_, i64>(9)?,
                r.get::<_, Option<String>>(10)?,
                r.get::<_, i64>(11)?,
                r.get::<_, i64>(12)?,
            ))
        })? {
            let (sid, nth, npc, text, back, wants, item, own, misses, read, served, coins, tip) =
                row?;
            if !exists_id(dst, "cafe_shifts", &sid)? {
                continue;
            }
            let mapped_npc = npc
                .as_deref()
                .map(|n| map.npc(n).to_owned())
                .filter(|n| exists_id(dst, "village_npcs", n).unwrap_or(false));
            let mapped_item = item
                .as_deref()
                .map(|i| map.drill_item(i).to_owned())
                .filter(|i| exists_id(dst, "drill_items", i).unwrap_or(false));
            let n = dst.execute(
                "INSERT OR IGNORE INTO cafe_guests(shift_id, nth, npc_id, text, back, wants_json, drill_item_id, own_card, misses, read, served_at, coins, tip) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)",
                params![sid, nth, mapped_npc, text, back, wants, mapped_item, own, misses, read, served, coins, tip],
            )?;
            rows += n as u32;
        }
    }

    Ok(rows)
}

#[allow(clippy::too_many_arguments)]
fn merge_world_records(
    dst: &Connection,
    src: &Connection,
    learner_id: &str,
    local_changes: &BTreeMap<String, i64>,
    their_changes: &BTreeMap<String, i64>,
    deleted: &BTreeMap<(String, String), i64>,
    map: &mut IdMap,
) -> Result<u32> {
    let mut rows = 0u32;

    // behavioral_state
    {
        type BState = (
            String,
            Option<String>,
            i64,
            String,
            i64,
            i64,
            i64,
            i64,
            Option<String>,
            Option<String>,
            i64,
            String,
            i64,
        );
        let theirs: Option<BState> = src
            .query_row(
                "SELECT policy_id, active_village_id, quiet_mode_enabled, onboarding_step, onboarding_completed, consecutive_struggle_turns, consecutive_independent_turns, recent_friction_sessions, last_active_at, last_repaired_construct_id, repair_payoff_turns_remaining, updated_at, ring_pace_days FROM behavioral_state LIMIT 1",
                [],
                |r| {
                    Ok((
                        r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?,
                        r.get(6)?, r.get(7)?, r.get(8)?, r.get(9)?, r.get(10)?, r.get(11)?,
                        r.get(12)?,
                    ))
                },
            )
            .optional()?;
        if let Some((
            pol,
            avid,
            quiet,
            step,
            done,
            cs,
            ci,
            rf,
            last_act,
            last_rep,
            rpt,
            updated,
            rpd,
        )) = theirs
        {
            let mapped_avid = avid
                .as_deref()
                .map(|v| map.village(v).to_owned())
                .filter(|v| exists_id(dst, "villages", v).unwrap_or(false));
            let local: Option<(Option<String>, i64, String, i64, String, i64)> = dst
                .query_row(
                    "SELECT active_village_id, quiet_mode_enabled, onboarding_step, onboarding_completed, updated_at, ring_pace_days FROM behavioral_state WHERE learner_id=?1",
                    [learner_id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)),
                )
                .optional()?;
            if let Some((l_avid, l_quiet, l_step, l_done, l_updated, l_rpd)) = local {
                let next_done = if l_done == 1 || done == 1 { 1 } else { 0 };
                let next_step = if next_done == 1 {
                    "completed".to_owned()
                } else if updated > l_updated {
                    step
                } else {
                    l_step
                };
                let next_avid = if updated > l_updated {
                    mapped_avid.or(l_avid)
                } else {
                    l_avid.or(mapped_avid)
                };
                let next_quiet = if their_changes.get("quiet/mode").copied().unwrap_or(0)
                    > local_changes.get("quiet/mode").copied().unwrap_or(0)
                {
                    quiet
                } else {
                    l_quiet
                };
                let next_rpd = if their_changes.get("rings/pace").copied().unwrap_or(0)
                    > local_changes.get("rings/pace").copied().unwrap_or(0)
                {
                    rpd
                } else {
                    l_rpd
                };
                let next_updated = if updated > l_updated {
                    updated
                } else {
                    l_updated
                };
                dst.execute(
                    "UPDATE behavioral_state SET active_village_id=?2, quiet_mode_enabled=?3, onboarding_step=?4, onboarding_completed=?5, updated_at=?6, ring_pace_days=?7 WHERE learner_id=?1",
                    params![learner_id, next_avid, next_quiet, next_step, next_done, next_updated, next_rpd],
                )?;
                rows += 1;
            } else {
                dst.execute(
                    "INSERT INTO behavioral_state(learner_id, policy_id, active_village_id, quiet_mode_enabled, onboarding_step, onboarding_completed, consecutive_struggle_turns, consecutive_independent_turns, recent_friction_sessions, last_active_at, last_repaired_construct_id, repair_payoff_turns_remaining, updated_at, ring_pace_days) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)",
                    params![learner_id, pol, mapped_avid, quiet, step, done, cs, ci, rf, last_act, last_rep, rpt, updated, rpd],
                )?;
                rows += 1;
            }
        }
    }

    // currency_ledger (append-only, rewrite village/npc IDs in village_id, source_id, metadata_json)
    {
        let mut stmt = src.prepare(
            "SELECT id, village_id, currency_kind, delta, reason, source_kind, source_id, policy_id, metadata_json, created_at FROM currency_ledger ORDER BY sequence",
        )?;
        for row in stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, Option<String>>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, i64>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, String>(7)?,
                r.get::<_, String>(8)?,
                r.get::<_, String>(9)?,
            ))
        })? {
            let (id, vid, kind, delta, reason, skind, sid, pid, meta, created) = row?;
            let mapped_vid = vid
                .as_deref()
                .map(|v| map.village(v).to_owned())
                .filter(|v| exists_id(dst, "villages", v).unwrap_or(false));
            let mapped_meta = map.rewrite_text(&meta);
            let mapped_sid = map.rewrite_text(&sid);
            let n = dst.execute(
                "INSERT OR IGNORE INTO currency_ledger(id, learner_id, village_id, currency_kind, delta, reason, source_kind, source_id, policy_id, metadata_json, created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
                params![id, learner_id, mapped_vid, kind, delta, reason, skind, mapped_sid, pid, mapped_meta, created],
            )?;
            rows += n as u32;
        }
    }

    // village_inventory
    {
        let mut stmt = src.prepare(
            "SELECT id, village_id, item_id, quantity, purchase_mode, ledger_entry_id, acquired_at FROM village_inventory",
        )?;
        for row in stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, Option<String>>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, i64>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, Option<String>>(5)?,
                r.get::<_, String>(6)?,
            ))
        })? {
            let (id, vid, item_id, qty, mode, lid, at) = row?;
            if deleted.contains_key(&("bag".into(), id.clone())) {
                continue;
            }
            let mapped_vid = vid
                .as_deref()
                .map(|v| map.village(v).to_owned())
                .filter(|v| exists_id(dst, "villages", v).unwrap_or(false));
            let valid_lid = lid.filter(|l| exists_id(dst, "currency_ledger", l).unwrap_or(false));
            let n = dst.execute(
                "INSERT OR IGNORE INTO village_inventory(id, learner_id, village_id, item_id, quantity, purchase_mode, ledger_entry_id, acquired_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)",
                params![id, learner_id, mapped_vid, item_id, qty, mode, valid_lid, at],
            )?;
            rows += n as u32;
        }
    }

    // effort_awards (claimed = max)
    {
        let mut stmt = src.prepare(
            "SELECT id, dimension, source_id, language_id, variety_id, conversation_id, policy, created_at, claimed FROM effort_awards",
        )?;
        for row in stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, Option<String>>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, String>(7)?,
                r.get::<_, i64>(8)?,
            ))
        })? {
            let (id, dim, sid, lang, var, cid, pol, created, claimed) = row?;
            let n = dst.execute(
                "INSERT OR IGNORE INTO effort_awards(id, dimension, source_id, language_id, variety_id, conversation_id, policy, created_at, claimed) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)",
                params![id, dim, sid, lang, var, cid, pol, created, claimed],
            )?;
            if n == 0 && claimed == 1 {
                dst.execute(
                    "UPDATE effort_awards SET claimed=1 WHERE dimension=?1 AND source_id=?2 AND claimed=0",
                    params![dim, sid],
                )?;
            }
            rows += n as u32;
        }
    }

    // skill_level_events (claimed = max)
    {
        let mut stmt = src.prepare(
            "SELECT id, language_id, policy_id, kind, skill_id, from_level, to_level, source_attempt_id, chat_id, message_id, claimed FROM skill_level_events",
        )?;
        for row in stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, i64>(5)?,
                r.get::<_, i64>(6)?,
                r.get::<_, Option<String>>(7)?,
                r.get::<_, Option<String>>(8)?,
                r.get::<_, Option<i64>>(9)?,
                r.get::<_, i64>(10)?,
            ))
        })? {
            let (id, lang, pid, kind, skill, fl, tl, sa, chat, mid, claimed) = row?;
            let n = dst.execute(
                "INSERT OR IGNORE INTO skill_level_events(id, learner_id, language_id, policy_id, kind, skill_id, from_level, to_level, source_attempt_id, chat_id, message_id, claimed) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)",
                params![id, learner_id, lang, pid, kind, skill, fl, tl, sa, chat, mid, claimed],
            )?;
            if n == 0 && claimed == 1 {
                dst.execute(
                    "UPDATE skill_level_events SET claimed=1 WHERE learner_id=?1 AND language_id=?2 AND policy_id=?3 AND kind=?4 AND skill_id=?5 AND to_level=?6 AND claimed=0",
                    params![learner_id, lang, pid, kind, skill, tl],
                )?;
            }
            rows += n as u32;
        }
    }

    // village_dewdrops, village_deeds, village_heard, village_visits, village_wishes
    {
        let mut stmt = src.prepare(
            "SELECT village_id, npc_id, conversation_id, source_kind, source_id, slot_id, policy_id, created_at FROM village_dewdrops ORDER BY sequence",
        )?;
        for row in stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, Option<String>>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, String>(7)?,
            ))
        })? {
            let (vid, nid, cid, skind, sid, slot, pid, created) = row?;
            let mvid = map.village(&vid);
            let mnid = map.npc(&nid);
            if !exists_id(dst, "villages", mvid)? || !exists_id(dst, "village_npcs", mnid)? {
                continue;
            }
            let n = dst.execute(
                "INSERT OR IGNORE INTO village_dewdrops(learner_id, village_id, npc_id, conversation_id, source_kind, source_id, slot_id, policy_id, created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)",
                params![learner_id, mvid, mnid, cid, skind, sid, slot, pid, created],
            )?;
            rows += n as u32;
        }

        let mut dstmt = src.prepare(
            "SELECT village_id, npc_id, conversation_id, turn_id, kind, item_id, price, words, done_at, created_at FROM village_deeds ORDER BY sequence",
        )?;
        for row in dstmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, i64>(6)?,
                r.get::<_, String>(7)?,
                r.get::<_, Option<String>>(8)?,
                r.get::<_, String>(9)?,
            ))
        })? {
            let (vid, nid, cid, tid, kind, item, price, words, done_at, created) = row?;
            let mvid = map.village(&vid);
            let mnid = map.npc(&nid);
            if !exists_id(dst, "villages", mvid)? || !exists_id(dst, "village_npcs", mnid)? {
                continue;
            }
            let n = dst.execute(
                "INSERT OR IGNORE INTO village_deeds(learner_id, village_id, npc_id, conversation_id, turn_id, kind, item_id, price, words, done_at, created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
                params![learner_id, mvid, mnid, cid, tid, kind, item, price, words, done_at, created],
            )?;
            if n == 0 && done_at.is_some() {
                dst.execute(
                    "UPDATE village_deeds SET done_at=COALESCE(done_at,?4) WHERE turn_id=?1 AND kind=?2 AND item_id=?3",
                    params![tid, kind, item, done_at],
                )?;
            }
            rows += n as u32;
        }

        let mut hstmt = src.prepare(
            "SELECT turn_id, turn, wish_id, option_id, several, model, created_at FROM village_heard",
        )?;
        for row in hstmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<String>>(2)?,
                r.get::<_, Option<String>>(3)?,
                r.get::<_, i64>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, String>(6)?,
            ))
        })? {
            let (tid, turn, wish, opt, sev, model, created) = row?;
            if !exists_id(dst, "turns", &tid)? {
                continue;
            }
            let n = dst.execute(
                "INSERT OR IGNORE INTO village_heard(turn_id, turn, wish_id, option_id, several, model, created_at) VALUES(?1,?2,?3,?4,?5,?6,?7)",
                params![tid, turn, wish, opt, sev, model, created],
            )?;
            rows += n as u32;
        }

        let mut vstmt = src
            .prepare("SELECT conversation_id, scene_id, indoors, created_at FROM village_visits")?;
        for row in vstmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, i64>(2)?,
                r.get::<_, String>(3)?,
            ))
        })? {
            let (cid, scene, indoors, created) = row?;
            if !exists_id(dst, "conversations", &cid)? {
                continue;
            }
            let n = dst.execute(
                "INSERT OR IGNORE INTO village_visits(conversation_id, scene_id, indoors, created_at) VALUES(?1,?2,?3,?4)",
                params![cid, scene, indoors, created],
            )?;
            rows += n as u32;
        }

        let mut wstmt = src.prepare(
            "SELECT village_id, wish_id, option_id, npc_id, turn_id, created_at FROM village_wishes",
        )?;
        for row in wstmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, String>(5)?,
            ))
        })? {
            let (vid, wish, opt, nid, tid, created) = row?;
            let mvid = map.village(&vid);
            let mnid = map.npc(&nid);
            if !exists_id(dst, "villages", mvid)? || !exists_id(dst, "village_npcs", mnid)? {
                continue;
            }
            let n = dst.execute(
                "INSERT OR IGNORE INTO village_wishes(village_id, wish_id, option_id, npc_id, turn_id, created_at) VALUES(?1,?2,?3,?4,?5,?6)",
                params![mvid, wish, opt, mnid, tid, created],
            )?;
            rows += n as u32;
        }
    }

    // Ordered logs: pacing_moves & place_marks (union + rewrite sorted by created_at)
    rows += merge_ordered_pacing_moves(dst, src, learner_id)?;
    rows += merge_ordered_place_marks(dst, src, learner_id)?;

    // atlas_discoveries & cross_town_leads
    {
        let mut stmt = src.prepare(
            "SELECT id, place_id, dossier_id, fact_id, atlas_label, summary, source_url, conversation_id, turn_id, unlocked_at FROM atlas_discoveries",
        )?;
        for row in stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, Option<String>>(7)?,
                r.get::<_, Option<String>>(8)?,
                r.get::<_, String>(9)?,
            ))
        })? {
            let (id, pid, did, fid, label, sum, url, cid, tid, at) = row?;
            let n = dst.execute(
                "INSERT OR IGNORE INTO atlas_discoveries(id, learner_id, place_id, dossier_id, fact_id, atlas_label, summary, source_url, conversation_id, turn_id, unlocked_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
                params![id, learner_id, pid, did, fid, label, sum, url, cid, tid, at],
            )?;
            rows += n as u32;
        }

        let mut lstmt = src.prepare(
            "SELECT id, from_place_id, to_place_id, shared_thread, hook, distance_km, status, pinned_at, resolved_at FROM cross_town_leads",
        )?;
        for row in lstmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, i64>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, String>(7)?,
                r.get::<_, Option<String>>(8)?,
            ))
        })? {
            let (id, fp, tp, thread, hook, dist, status, pinned, resolved) = row?;
            let existing: Option<(String, String)> = dst
                .query_row(
                    "SELECT id, status FROM cross_town_leads WHERE learner_id=?1 AND from_place_id=?2 AND to_place_id=?3",
                    params![learner_id, fp, tp],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            if let Some((eid, estatus)) = existing {
                if lead_rank(&status) > lead_rank(&estatus) {
                    dst.execute(
                        "UPDATE cross_town_leads SET status=?2, resolved_at=COALESCE(?3, resolved_at) WHERE id=?1",
                        params![eid, status, resolved],
                    )?;
                    rows += 1;
                }
            } else {
                dst.execute(
                    "INSERT INTO cross_town_leads(id, learner_id, from_place_id, to_place_id, shared_thread, hook, distance_km, status, pinned_at, resolved_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)",
                    params![id, learner_id, fp, tp, thread, hook, dist, status, pinned, resolved],
                )?;
                rows += 1;
            }
        }
    }

    // Message board & SkellyNet
    rows += merge_board_and_skellynet(dst, src, learner_id, local_changes, their_changes, map)?;

    Ok(rows)
}

fn merge_ordered_pacing_moves(dst: &Connection, src: &Connection, learner_id: &str) -> Result<u32> {
    type Move = (
        String,
        String,
        String,
        Option<String>,
        String,
        String,
        String,
        i64,
        i64,
        i64,
        i64,
        i64,
        i64,
        String,
        String,
    );
    let read = |db: &Connection| -> Result<Vec<Move>> {
        let mut stmt = db.prepare(
            "SELECT language_id, variety_id, side, conversation_id, source_kind, source_id, cause, looked_up, message_units, step, in_a_row, found, below, policy_id, created_at FROM pacing_moves ORDER BY created_at, sequence",
        )?;
        Ok(stmt
            .query_map([], |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                    r.get(6)?,
                    r.get(7)?,
                    r.get(8)?,
                    r.get(9)?,
                    r.get(10)?,
                    r.get(11)?,
                    r.get(12)?,
                    r.get(13)?,
                    r.get(14)?,
                ))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?)
    };
    let incoming = read(src)?;
    if incoming.is_empty() {
        return Ok(0);
    }
    let existing = read(dst)?;
    let mut by_key: BTreeMap<(String, String, String), Move> = BTreeMap::new();
    let before_len = existing.len();
    for m in existing.into_iter().chain(incoming) {
        let key = (m.2.clone(), m.4.clone(), m.5.clone());
        by_key
            .entry(key)
            .and_modify(|cur| {
                if m.14 < cur.14 {
                    *cur = m.clone();
                }
            })
            .or_insert(m);
    }
    if by_key.len() == before_len {
        return Ok(0);
    }
    let mut all: Vec<Move> = by_key.into_values().collect();
    all.sort_by(|a, b| (&a.14, &a.2, &a.4, &a.5).cmp(&(&b.14, &b.2, &b.4, &b.5)));
    dst.execute("DELETE FROM pacing_moves WHERE learner_id=?1", [learner_id])?;
    for m in &all {
        dst.execute(
            "INSERT INTO pacing_moves(learner_id, language_id, variety_id, side, conversation_id, source_kind, source_id, cause, looked_up, message_units, step, in_a_row, found, below, policy_id, created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16)",
            params![learner_id, m.0, m.1, m.2, m.3, m.4, m.5, m.6, m.7, m.8, m.9, m.10, m.11, m.12, m.13, m.14],
        )?;
    }
    Ok((all.len() - before_len) as u32)
}

fn merge_ordered_place_marks(dst: &Connection, src: &Connection, learner_id: &str) -> Result<u32> {
    type Mark = (
        String,
        String,
        i64,
        String,
        String,
        Option<String>,
        String,
        String,
    );
    let read = |db: &Connection| -> Result<Vec<Mark>> {
        let mut stmt = db.prepare(
            "SELECT place_id, kind, heart, told_by, told_where, told_turn_id, told_text, created_at FROM place_marks ORDER BY created_at, sequence",
        )?;
        Ok(stmt
            .query_map([], |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                    r.get(6)?,
                    r.get(7)?,
                ))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?)
    };
    let incoming = read(src)?;
    if incoming.is_empty() {
        return Ok(0);
    }
    let existing = read(dst)?;
    let before_len = existing.len();
    let mut by_key: BTreeMap<(String, String, String), Mark> = BTreeMap::new();
    for m in existing.into_iter().chain(incoming) {
        let key = (m.0.clone(), m.1.clone(), m.7.clone());
        by_key.entry(key).or_insert(m);
    }
    if by_key.len() == before_len {
        return Ok(0);
    }
    let mut all: Vec<Mark> = by_key.into_values().collect();
    all.sort_by(|a, b| (&a.7, &a.0, &a.1).cmp(&(&b.7, &b.0, &b.1)));
    dst.execute("DELETE FROM place_marks WHERE learner_id=?1", [learner_id])?;
    for m in &all {
        dst.execute(
            "INSERT INTO place_marks(learner_id, place_id, kind, heart, told_by, told_where, told_turn_id, told_text, created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)",
            params![learner_id, m.0, m.1, m.2, m.3, m.4, m.5, m.6, m.7],
        )?;
    }
    Ok((all.len() - before_len) as u32)
}

fn merge_board_and_skellynet(
    dst: &Connection,
    src: &Connection,
    learner_id: &str,
    local_changes: &BTreeMap<String, i64>,
    their_changes: &BTreeMap<String, i64>,
    map: &mut IdMap,
) -> Result<u32> {
    let mut rows = 0u32;

    // world_news_ledger
    {
        let mut stmt = src.prepare(
            "SELECT id, event_kind, village_id, npc_id, language_id, summary_key, args_json, salience, times_referenced, created_at FROM world_news_ledger",
        )?;
        for row in stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<String>>(2)?,
                r.get::<_, Option<String>>(3)?,
                r.get::<_, Option<String>>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, i64>(7)?,
                r.get::<_, i64>(8)?,
                r.get::<_, String>(9)?,
            ))
        })? {
            let (id, ek, vid, nid, lang, sk, args, sal, tref, at) = row?;
            let mvid = vid.as_deref().map(|v| map.village(v).to_owned());
            let mnid = nid.as_deref().map(|n| map.npc(n).to_owned());
            let margs = map.rewrite_text(&args);
            let n = dst.execute(
                "INSERT OR IGNORE INTO world_news_ledger(id, learner_id, event_kind, village_id, npc_id, language_id, summary_key, args_json, salience, times_referenced, created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
                params![id, learner_id, ek, mvid, mnid, lang, sk, margs, sal, tref, at],
            )?;
            rows += n as u32;
        }
    }

    // board_state
    {
        let theirs: Option<(String, i64, i64, i64, i64, i64)> = src
            .query_row(
                "SELECT unlocked_at, last_generated_day, paid_refreshes_day, paid_refreshes_count, learner_posts_day, learner_posts_count FROM board_state LIMIT 1",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)),
            )
            .optional()?;
        if let Some((ua, lgd, prd, prc, lpd, lpc)) = theirs {
            let local: Option<(String, i64, i64, i64, i64, i64)> = dst
                .query_row(
                    "SELECT unlocked_at, last_generated_day, paid_refreshes_day, paid_refreshes_count, learner_posts_day, learner_posts_count FROM board_state WHERE learner_id=?1",
                    [learner_id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)),
                )
                .optional()?;
            if let Some((lua, llgd, lprd, lprc, llpd, llpc)) = local {
                let nua = if ua < lua { ua } else { lua };
                let (nprd, nprc) = if prd > lprd {
                    (prd, prc)
                } else if prd == lprd {
                    (prd, prc.max(lprc))
                } else {
                    (lprd, lprc)
                };
                let (nlpd, nlpc) = if lpd > llpd {
                    (lpd, lpc)
                } else if lpd == llpd {
                    (lpd, lpc.max(llpc))
                } else {
                    (llpd, llpc)
                };
                dst.execute(
                    "UPDATE board_state SET unlocked_at=?2, last_generated_day=?3, paid_refreshes_day=?4, paid_refreshes_count=?5, learner_posts_day=?6, learner_posts_count=?7 WHERE learner_id=?1",
                    params![learner_id, nua, lgd.max(llgd), nprd, nprc, nlpd, nlpc],
                )?;
                rows += 1;
            } else {
                dst.execute(
                    "INSERT INTO board_state(learner_id, unlocked_at, last_generated_day, paid_refreshes_day, paid_refreshes_count, learner_posts_day, learner_posts_count) VALUES(?1,?2,?3,?4,?5,?6,?7)",
                    params![learner_id, ua, lgd, prd, prc, lpd, lpc],
                )?;
                rows += 1;
            }
        }
    }

    // board_seen_state
    {
        if let Some(ts) = src
            .query_row::<String, _, _>(
                "SELECT last_seen_at FROM board_seen_state LIMIT 1",
                [],
                |r| r.get(0),
            )
            .optional()?
        {
            dst.execute(
                "INSERT INTO board_seen_state(learner_id, last_seen_at) VALUES(?1,?2)
                 ON CONFLICT(learner_id) DO UPDATE SET last_seen_at = MAX(last_seen_at, excluded.last_seen_at)",
                params![learner_id, ts],
            )?;
            rows += 1;
        }
    }

    // board_threads & meta
    {
        let mut stmt = src.prepare(
            "SELECT id, author_kind, author_npc_id, author_name, village_id, village_name, language_id, variety_id, topic_tag, body, created_day, created_at, archived FROM board_threads",
        )?;
        for row in stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<String>>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, Option<String>>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, String>(7)?,
                r.get::<_, String>(8)?,
                r.get::<_, String>(9)?,
                r.get::<_, i64>(10)?,
                r.get::<_, String>(11)?,
                r.get::<_, i64>(12)?,
            ))
        })? {
            let (id, ak, anid, aname, vid, vname, lang, var, tag, body, cday, cat, arch) = row?;
            let manid = anid.as_deref().map(|n| map.npc(n).to_owned());
            let mvid = vid.as_deref().map(|v| map.village(v).to_owned());
            let n = dst.execute(
                "INSERT OR IGNORE INTO board_threads(id, learner_id, author_kind, author_npc_id, author_name, village_id, village_name, language_id, variety_id, topic_tag, body, created_day, created_at, archived) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)",
                params![id, learner_id, ak, manid, aname, mvid, vname, lang, var, tag, body, cday, cat, arch],
            )?;
            rows += n as u32;
        }

        let mut mstmt = src.prepare(
            "SELECT thread_id, title, context_kind, context_label, npc_upvotes, learner_upvoted, lead_kind, lead_village_id, lead_place_id, lead_npc_name, lead_reward_coins, lead_resolved, last_activity_at FROM board_thread_meta",
        )?;
        for row in mstmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, i64>(4)?,
                r.get::<_, i64>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, Option<String>>(7)?,
                r.get::<_, Option<String>>(8)?,
                r.get::<_, String>(9)?,
                r.get::<_, i64>(10)?,
                r.get::<_, i64>(11)?,
                r.get::<_, String>(12)?,
            ))
        })? {
            let (tid, title, ck, cl, npc_up, own_up, lk, lvid, lpid, lnname, lcoins, lres, act) =
                row?;
            if !exists_id(dst, "board_threads", &tid)? {
                continue;
            }
            let mlvid = lvid.as_deref().map(|v| map.village(v).to_owned());
            let existing: Option<(i64, i64, i64, String)> = dst
                .query_row(
                    "SELECT npc_upvotes, learner_upvoted, lead_resolved, last_activity_at FROM board_thread_meta WHERE thread_id=?1",
                    [&tid],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
                )
                .optional()?;
            if let Some((lnpc, lown, lresolved, lact)) = existing {
                let vkey = format!("vote/{tid}");
                let next_own = if their_changes.get(&vkey).copied().unwrap_or(0)
                    > local_changes.get(&vkey).copied().unwrap_or(0)
                {
                    own_up
                } else {
                    lown
                };
                dst.execute(
                    "UPDATE board_thread_meta SET npc_upvotes=?2, learner_upvoted=?3, lead_resolved=?4, last_activity_at=?5 WHERE thread_id=?1",
                    params![
                        tid,
                        lnpc.max(npc_up),
                        next_own,
                        lresolved.max(lres),
                        if act > lact { act } else { lact }
                    ],
                )?;
                rows += 1;
            } else {
                dst.execute(
                    "INSERT INTO board_thread_meta(thread_id, title, context_kind, context_label, npc_upvotes, learner_upvoted, lead_kind, lead_village_id, lead_place_id, lead_npc_name, lead_reward_coins, lead_resolved, last_activity_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)",
                    params![tid, title, ck, cl, npc_up, own_up, lk, mlvid, lpid, lnname, lcoins, lres, act],
                )?;
                rows += 1;
            }
        }
    }

    // board_replies, links, votes, mediations
    {
        let mut stmt = src.prepare(
            "SELECT id, thread_id, author_kind, author_npc_id, author_name, village_id, village_name, language_id, variety_id, body, created_at FROM board_replies",
        )?;
        for row in stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, Option<String>>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, Option<String>>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, String>(7)?,
                r.get::<_, String>(8)?,
                r.get::<_, String>(9)?,
                r.get::<_, String>(10)?,
            ))
        })? {
            let (id, tid, ak, anid, aname, vid, vname, lang, var, body, cat) = row?;
            if !exists_id(dst, "board_threads", &tid)? {
                continue;
            }
            let manid = anid.as_deref().map(|n| map.npc(n).to_owned());
            let mvid = vid.as_deref().map(|v| map.village(v).to_owned());
            let n = dst.execute(
                "INSERT OR IGNORE INTO board_replies(id, thread_id, author_kind, author_npc_id, author_name, village_id, village_name, language_id, variety_id, body, created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
                params![id, tid, ak, manid, aname, mvid, vname, lang, var, body, cat],
            )?;
            rows += n as u32;
        }

        let mut lstmt =
            src.prepare("SELECT reply_id, parent_reply_id, stance FROM board_reply_links")?;
        for row in lstmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, Option<String>>(1)?,
                r.get::<_, String>(2)?,
            ))
        })? {
            let (rid, prid, stance) = row?;
            if !exists_id(dst, "board_replies", &rid)? {
                continue;
            }
            let n = dst.execute(
                "INSERT OR IGNORE INTO board_reply_links(reply_id, parent_reply_id, stance) VALUES(?1,?2,?3)",
                params![rid, prid, stance],
            )?;
            rows += n as u32;
        }

        let mut vstmt =
            src.prepare("SELECT reply_id, npc_upvotes, learner_upvoted FROM board_reply_votes")?;
        for row in vstmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, i64>(2)?,
            ))
        })? {
            let (rid, npc_up, own_up) = row?;
            if !exists_id(dst, "board_replies", &rid)? {
                continue;
            }
            let existing: Option<(i64, i64)> = dst
                .query_row(
                    "SELECT npc_upvotes, learner_upvoted FROM board_reply_votes WHERE reply_id=?1",
                    [&rid],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            if let Some((lnpc, lown)) = existing {
                let vkey = format!("vote/{rid}");
                let next_own = if their_changes.get(&vkey).copied().unwrap_or(0)
                    > local_changes.get(&vkey).copied().unwrap_or(0)
                {
                    own_up
                } else {
                    lown
                };
                dst.execute(
                    "UPDATE board_reply_votes SET npc_upvotes=?2, learner_upvoted=?3 WHERE reply_id=?1",
                    params![rid, lnpc.max(npc_up), next_own],
                )?;
                rows += 1;
            } else {
                dst.execute(
                    "INSERT INTO board_reply_votes(reply_id, npc_upvotes, learner_upvoted) VALUES(?1,?2,?3)",
                    params![rid, npc_up, own_up],
                )?;
                rows += 1;
            }
        }

        let mut mstmt = src.prepare(
            "SELECT id, thread_id, target_language_id, target_variety_id, mediated_by, translator_npc_id, mediator_name, body, quality, created_at FROM board_mediations",
        )?;
        for row in mstmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, Option<String>>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, String>(7)?,
                r.get::<_, String>(8)?,
                r.get::<_, String>(9)?,
            ))
        })? {
            let (id, tid, tlang, tvar, mby, tnid, mname, body, qual, cat) = row?;
            if !exists_id(dst, "board_threads", &tid)? {
                continue;
            }
            let mtnid = tnid.as_deref().map(|n| map.npc(n).to_owned());
            let n = dst.execute(
                "INSERT OR IGNORE INTO board_mediations(id, thread_id, target_language_id, target_variety_id, mediated_by, translator_npc_id, mediator_name, body, quality, created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)",
                params![id, tid, tlang, tvar, mby, mtnid, mname, body, qual, cat],
            )?;
            rows += n as u32;
        }
    }

    // board_translators & skellynet_translator_ops
    {
        let mut stmt = src.prepare(
            "SELECT id, npc_id, npc_name, village_id, village_name, lang_a, lang_b, tier, hired_at, upgraded_at FROM board_translators",
        )?;
        for row in stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, i64>(7)?,
                r.get::<_, String>(8)?,
                r.get::<_, Option<String>>(9)?,
            ))
        })? {
            let (id, nid, nname, vid, vname, la, lb, tier, hired, up) = row?;
            let mnid = map.npc(&nid).to_owned();
            let mvid = map.village(&vid).to_owned();
            let existing: Option<(String, i64)> = dst
                .query_row(
                    "SELECT id, tier FROM board_translators WHERE learner_id=?1 AND npc_id=?2",
                    params![learner_id, mnid],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            if let Some((eid, etier)) = existing {
                map.translators.insert(id, eid.clone());
                if tier > etier {
                    dst.execute(
                        "UPDATE board_translators SET tier=?2, upgraded_at=COALESCE(?3, upgraded_at) WHERE id=?1",
                        params![eid, tier, up],
                    )?;
                    rows += 1;
                }
            } else {
                map.translators.insert(id.clone(), id.clone());
                dst.execute(
                    "INSERT INTO board_translators(id, learner_id, npc_id, npc_name, village_id, village_name, lang_a, lang_b, tier, hired_at, upgraded_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
                    params![id, learner_id, mnid, nname, mvid, vname, la, lb, tier, hired, up],
                )?;
                rows += 1;
            }
        }

        let mut ostmt = src.prepare(
            "SELECT translator_id, translations_done, paused_reason, updated_at FROM skellynet_translator_ops",
        )?;
        for row in ostmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, Option<String>>(2)?,
                r.get::<_, String>(3)?,
            ))
        })? {
            let (tid, done, paused, updated) = row?;
            let mtid = map.translator(&tid).to_owned();
            if !exists_id(dst, "board_translators", &mtid)? {
                continue;
            }
            dst.execute(
                "INSERT INTO skellynet_translator_ops(translator_id, translations_done, paused_reason, updated_at) VALUES(?1,?2,?3,?4)
                 ON CONFLICT(translator_id) DO UPDATE SET translations_done=MAX(translations_done, excluded.translations_done), updated_at=MAX(updated_at, excluded.updated_at)",
                params![mtid, done, paused, updated],
            )?;
            rows += 1;
        }
    }

    // skellynet_state, nodes, cables
    {
        if let Some((hb, up)) = src
            .query_row::<(i64, String), _, _>(
                "SELECT heartbeat_level, updated_at FROM skellynet_state LIMIT 1",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?
        {
            dst.execute(
                "INSERT INTO skellynet_state(learner_id, heartbeat_level, updated_at) VALUES(?1,?2,?3)
                 ON CONFLICT(learner_id) DO UPDATE SET heartbeat_level=MAX(heartbeat_level, excluded.heartbeat_level), updated_at=MAX(updated_at, excluded.updated_at)",
                params![learner_id, hb, up],
            )?;
            rows += 1;
        }

        let mut nstmt = src.prepare("SELECT village_id, rank, upgraded_at FROM skellynet_nodes")?;
        for row in nstmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, String>(2)?,
            ))
        })? {
            let (vid, rank, up) = row?;
            let mvid = map.village(&vid).to_owned();
            dst.execute(
                "INSERT INTO skellynet_nodes(learner_id, village_id, rank, upgraded_at) VALUES(?1,?2,?3,?4)
                 ON CONFLICT(learner_id, village_id) DO UPDATE SET rank=MAX(rank, excluded.rank), upgraded_at=MAX(upgraded_at, excluded.upgraded_at)",
                params![learner_id, mvid, rank, up],
            )?;
            rows += 1;
        }

        let mut cstmt = src.prepare(
            "SELECT id, village_a, village_b, cable_kind, distance_km, cost_coins, created_at FROM skellynet_cables",
        )?;
        for row in cstmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, i64>(4)?,
                r.get::<_, i64>(5)?,
                r.get::<_, String>(6)?,
            ))
        })? {
            let (id, va, vb, kind, dist, cost, at) = row?;
            let mva = map.village(&va).to_owned();
            let mvb = map.village(&vb).to_owned();
            let (a, b) = if mva <= mvb { (mva, mvb) } else { (mvb, mva) };
            let n = dst.execute(
                "INSERT OR IGNORE INTO skellynet_cables(id, learner_id, village_a, village_b, cable_kind, distance_km, cost_coins, created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)",
                params![id, learner_id, a, b, kind, dist, cost, at],
            )?;
            rows += n as u32;
        }
    }

    Ok(rows)
}

fn lead_rank(status: &str) -> u8 {
    match status {
        "resolved" => 3,
        "visited" => 2,
        _ => 1,
    }
}

fn exists_id(db: &Connection, table: &str, id: &str) -> Result<bool> {
    Ok(db.query_row(
        &format!("SELECT EXISTS(SELECT 1 FROM {table} WHERE id=?1)"),
        [id],
        |r| r.get(0),
    )?)
}

fn remap_gym_lines_json(raw: &str, map: &BTreeMap<i64, i64>) -> Result<String> {
    let mut val: serde_json::Value = serde_json::from_str(raw)?;
    if let Some(arr) = val.as_array_mut() {
        for item in arr {
            if let Some(id) = item.get("line").and_then(|v| v.as_i64())
                && let Some(&mapped) = map.get(&id)
            {
                item["line"] = serde_json::json!(mapped);
            }
        }
    }
    Ok(serde_json::to_string(&val)?)
}

#[cfg(test)]
mod tests;
