//! Post-join reconciliation run inside the same transaction as every join:
//! 1. Recompute `streak_days.run_length` per scope.
//! 2. Remove `place_marks` `lost` rows no longer due once all talks are known.
//! 3. Refund duplicate one-time purchases via `twice:<id>` adjustments.
//! 4. Floor coin balance at zero via `short:<newest_id>` adjustments.
//! 5. Settle world state, verify foreign keys, and validate learner snapshot.
use super::towns::IdMap;
use crate::configuration::Registry;
use crate::model::{AppError, ErrorCode, Result};
use crate::storage::store::snapshot;
use rusqlite::{Connection, OptionalExtension, params};
use std::collections::{BTreeMap, BTreeSet};

pub(crate) fn reconcile(
    tx: &Connection,
    learner_id: &str,
    config: &Registry,
    map: &IdMap,
) -> Result<()> {
    recompute_streaks(tx)?;
    reconcile_fading(tx, learner_id)?;
    refund_duplicate_spends(tx, learner_id, config, &map.duplicate_lots)?;
    floor_coins_at_zero(tx, learner_id, config)?;
    crate::world::store::settle_world(tx, config)?;
    if tx.prepare("PRAGMA foreign_key_check")?.exists([])? {
        return Err(AppError::new(
            ErrorCode::Storage,
            "Joined workspace failed foreign key validation.",
        ));
    }
    snapshot::read_snapshot(tx, "join-validation", config)?;
    Ok(())
}

/// 1. Recount consecutive daily streak run lengths from scratch per scope.
fn recompute_streaks(tx: &Connection) -> Result<()> {
    let mut stmt = tx.prepare("SELECT scope, day FROM streak_days ORDER BY scope ASC, day ASC")?;
    let rows = stmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut last_scope = String::new();
    let mut last_day: Option<i64> = None;
    let mut run: i64 = 0;

    for (scope, day) in rows {
        if scope != last_scope {
            last_scope = scope.clone();
            last_day = Some(day);
            run = 1;
        } else if last_day == Some(day - 1) {
            last_day = Some(day);
            run += 1;
        } else {
            last_day = Some(day);
            run = 1;
        }
        tx.execute(
            "UPDATE streak_days SET run_length=?3 WHERE scope=?1 AND day=?2",
            params![scope, day, run],
        )?;
    }
    Ok(())
}

/// Removes `lost` marks recorded by an idle device when talks on another device
/// show the ring was actually active during that window.
fn reconcile_fading(tx: &Connection, learner_id: &str) -> Result<()> {
    let pace_days: u32 = tx
        .query_row(
            "SELECT ring_pace_days FROM behavioral_state WHERE learner_id=?1",
            [learner_id],
            |r| r.get::<_, i64>(0),
        )
        .optional()?
        .unwrap_or(0)
        .max(0) as u32;

    let mut lost_stmt = tx.prepare(
        "SELECT sequence, place_id, created_at FROM place_marks WHERE learner_id=?1 AND kind='lost' ORDER BY created_at DESC, sequence DESC",
    )?;
    let lost_marks = lost_stmt
        .query_map([learner_id], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    if lost_marks.is_empty() {
        return Ok(());
    }

    // If ring decay is disabled (pace == 0), no losses were due.
    if pace_days == 0 {
        tx.execute(
            "DELETE FROM place_marks WHERE learner_id=?1 AND kind='lost'",
            [learner_id],
        )?;
        return Ok(());
    }

    // Group lost marks by timestamp; for each loss time `at`, compute how many total
    // losses were due based on the latest talk/dewdrop/plant/free prior to `at`.
    let mut by_time: BTreeMap<String, Vec<i64>> = BTreeMap::new();
    for (seq, _place, at) in &lost_marks {
        by_time.entry(at.clone()).or_default().push(*seq);
    }

    let mut to_remove: Vec<i64> = Vec::new();
    let mut kept_so_far: u32 = 0;

    for (at, mut seqs) in by_time {
        // Latest activity across all talks/dewdrops/planted/freed before `at`.
        let last_activity: Option<String> = tx
            .query_row(
                "SELECT MAX(ts) FROM (
                    SELECT created_at AS ts FROM village_dewdrops WHERE learner_id=?1 AND created_at <= ?2
                    UNION ALL
                    SELECT created_at AS ts FROM place_marks WHERE learner_id=?1 AND kind IN ('planted','freed') AND created_at <= ?2
                    UNION ALL
                    SELECT created_at AS ts FROM turns WHERE created_at <= ?2
                 )",
                params![learner_id, at],
                |r| r.get(0),
            )
            .optional()?
            .flatten();

        let expected = match last_activity {
            Some(last) => {
                let at_jd: f64 = tx.query_row("SELECT julianday(?1)", [&at], |r| r.get(0))?;
                let last_jd: f64 = tx.query_row("SELECT julianday(?1)", [&last], |r| r.get(0))?;
                let elapsed = (at_jd - last_jd).floor().max(0.0) as u32;
                let overdue = elapsed.saturating_sub(1);
                overdue / pace_days
            }
            None => 0,
        };

        let allowed_now = expected.saturating_sub(kept_so_far) as usize;
        // `seqs` are ordered newest-first; keep earliest, drop newest beyond `allowed_now`.
        seqs.sort();
        if seqs.len() > allowed_now {
            let excess = seqs.len() - allowed_now;
            for seq in seqs.iter().rev().take(excess) {
                to_remove.push(*seq);
            }
            kept_so_far += allowed_now as u32;
        } else {
            kept_so_far += seqs.len() as u32;
        }
    }

    for seq in to_remove {
        tx.execute("DELETE FROM place_marks WHERE sequence=?1", [seq])?;
    }
    Ok(())
}

/// 3. Refund duplicate one-time purchases made independently on two devices.
fn refund_duplicate_spends(
    tx: &Connection,
    learner_id: &str,
    config: &Registry,
    duplicate_lots: &BTreeSet<(String, String)>,
) -> Result<()> {
    let policy_id = &config.behavioral_shaping().policy_id;
    let mut stmt = tx.prepare(
        "SELECT id, village_id, delta, reason, source_kind, source_id, metadata_json, created_at
         FROM currency_ledger
         WHERE learner_id=?1 AND delta < 0
         ORDER BY created_at ASC, sequence ASC",
    )?;
    let spends = stmt
        .query_map([learner_id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, Option<String>>(1)?,
                r.get::<_, i64>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, String>(7)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut seen_keys: BTreeSet<String> = BTreeSet::new();
    for (id, village_id, delta, reason, _source_kind, source_id, metadata_raw, _created_at) in
        spends
    {
        let key = spend_dedup_key(
            village_id.as_deref(),
            &reason,
            &source_id,
            &metadata_raw,
            duplicate_lots,
        );
        let Some(key) = key else {
            continue;
        };
        if !seen_keys.insert(key) {
            let refund_source = format!("twice:{id}");
            let refund_id = format!("refund-twice-{id}");
            tx.execute(
                "INSERT OR IGNORE INTO currency_ledger(id, learner_id, village_id, currency_kind, delta, reason, source_kind, source_id, policy_id, metadata_json)
                 VALUES(?1, ?2, ?3, 'coins', ?4, 'adjustment', 'transaction', ?5, ?6, ?7)",
                params![
                    refund_id,
                    learner_id,
                    village_id,
                    -delta,
                    refund_source,
                    policy_id,
                    serde_json::json!({ "refundOf": id }).to_string(),
                ],
            )?;
        }
    }
    Ok(())
}

/// Returns a canonical key for one-time spends that must never be charged twice across devices.
/// Board refreshes return `None` because each refresh was genuinely used.
fn spend_dedup_key(
    village_id: Option<&str>,
    reason: &str,
    source_id: &str,
    metadata_raw: &str,
    duplicate_lots: &BTreeSet<(String, String)>,
) -> Option<String> {
    if source_id.starts_with("board_refresh:") {
        return None;
    }
    if let Some(rest) = source_id.strip_prefix("skellynet_cable:") {
        let mut parts: Vec<&str> = rest.split(':').collect();
        if parts.len() == 2 {
            parts.sort_unstable();
            return Some(format!("cable:{}:{}", parts[0], parts[1]));
        }
        return Some(format!("cable:{rest}"));
    }
    if source_id.starts_with("skellynet_node:")
        || source_id.starts_with("skellynet_heartbeat:")
        || source_id.starts_with("board_translator_hire:")
        || source_id.starts_with("board_translator_upgrade:")
        || source_id.starts_with("gym:")
    {
        return Some(source_id.to_owned());
    }
    if reason == "building_upgrade" {
        let meta: serde_json::Value = serde_json::from_str(metadata_raw).unwrap_or_default();
        let slot = meta
            .get("slotId")
            .or_else(|| meta.get("slot_id"))
            .and_then(|v| v.as_str());
        let tier = meta.get("tier").and_then(|v| v.as_i64());
        if let (Some(v), Some(slot)) = (village_id, slot) {
            if duplicate_lots.contains(&(v.to_owned(), slot.to_owned())) {
                // Both built different buildings on the same empty lot; keep earliest spend only.
                return Some(format!("lot:{v}:{slot}"));
            }
            if let Some(tier) = tier {
                return Some(format!("building:{v}:{slot}:t{tier}"));
            }
        }
        return Some(format!(
            "upgrade:{}:{source_id}",
            village_id.unwrap_or_default()
        ));
    }
    None
}

/// 4. Ensure total coin balance never drops below zero after joining.
fn floor_coins_at_zero(tx: &Connection, learner_id: &str, config: &Registry) -> Result<()> {
    let balance: i64 = tx.query_row(
        "SELECT COALESCE(SUM(delta), 0) FROM currency_ledger WHERE learner_id=?1",
        [learner_id],
        |r| r.get(0),
    )?;
    if balance >= 0 {
        return Ok(());
    }
    let newest_id: String = tx
        .query_row(
            "SELECT id FROM currency_ledger WHERE learner_id=?1 ORDER BY sequence DESC LIMIT 1",
            [learner_id],
            |r| r.get(0),
        )
        .unwrap_or_else(|_| "ledger".into());
    let policy_id = &config.behavioral_shaping().policy_id;
    let source = format!("short:{newest_id}");
    let id = format!("adjust-short-{newest_id}");
    tx.execute(
        "INSERT OR IGNORE INTO currency_ledger(id, learner_id, village_id, currency_kind, delta, reason, source_kind, source_id, policy_id, metadata_json)
         VALUES(?1, ?2, NULL, 'coins', ?3, 'adjustment', 'transaction', ?4, ?5, '{}')",
        params![id, learner_id, -balance, source, policy_id],
    )?;
    Ok(())
}
