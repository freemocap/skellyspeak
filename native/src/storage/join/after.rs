//! Post-join reconciliation run inside the same transaction as every join:
//! 1. Recompute `streak_days.run_length` per scope.
//! 2. Remove `place_marks` `lost` rows no longer due once all talks are known.
//! 3. Refund duplicate one-time purchases, and what was spent on a building that has gone, via `twice:<id>` adjustments.
//! 4. Floor coin balance at zero via `short:<newest_id>` adjustments.
//! 5. Settle world state, verify foreign keys, and validate learner snapshot.
use super::towns::Building;
use crate::configuration::Registry;
use crate::model::{AppError, ErrorCode, Result};
use crate::storage::store::snapshot;
use rusqlite::{Connection, OptionalExtension, params};
use std::collections::{BTreeMap, BTreeSet};

pub(crate) fn reconcile(tx: &Connection, learner_id: &str, config: &Registry) -> Result<()> {
    recompute_streaks(tx)?;
    reconcile_fading(tx, learner_id)?;
    refund_duplicate_spends(tx, learner_id, config)?;
    prune_displaced_villagers(tx, learner_id, config)?;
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

/// Something that was paid, as the ledger has it.
struct Spend {
    id: String,
    village: Option<String>,
    delta: i64,
    reason: String,
    source: String,
    details: serde_json::Value,
    at: String,
}

impl Spend {
    /// The plot of a town that a building was paid for, and what was to stand there then.
    fn building(&self) -> Option<(Plot, Building)> {
        if self.reason != "building_upgrade" {
            return None;
        }
        let text = |key: &str| Some(self.details.get(key)?.as_str()?.to_owned());
        let building = Building {
            tier: self.details.get("toTier")?.as_i64()?,
            since: self.at.clone(),
            what: text("archetypeId")?,
        };
        Some(((self.village.clone()?, text("slotId")?), building))
    }
}

/// A town, and one of its slots.
type Plot = (String, String);

/// What was paid for buildings, as far as another one may have taken their place.
struct Built {
    /// Plots on which something was built that was an empty lot. Only there two devices can have built different things.
    lots: BTreeSet<Plot>,
    /// The most that each building had come to, whoever has paid for it.
    most: BTreeMap<(Plot, String), Building>,
}

impl Built {
    fn of(spends: &[Spend]) -> Self {
        let mut built = Self {
            lots: BTreeSet::new(),
            most: BTreeMap::new(),
        };
        for spend in spends {
            let Some((plot, paid)) = spend.building() else {
                continue;
            };
            if spend.details.get("fromArchetype").is_some() {
                built.lots.insert(plot.clone());
            }
            let most = built
                .most
                .entry((plot, paid.what.clone()))
                .or_insert_with(|| paid.clone());
            if paid.stays_over(most) {
                *most = paid;
            }
        }
        built
    }

    /// Whether something else stands there now that has taken its place. As long as only the payments have come and not yet what
    /// stands there, a building that is going to stay has not gone.
    fn has_gone(&self, db: &Connection, plot: &Plot, paid: &Building) -> Result<bool> {
        if !self.lots.contains(plot) {
            return Ok(false);
        }
        let stands: Option<Building> = db
            .query_row(
                "SELECT archetype_id, tier, updated_at FROM village_buildings WHERE village_id=?1 AND slot_id=?2",
                params![plot.0, plot.1],
                |r| {
                    Ok(Building {
                        what: r.get(0)?,
                        tier: r.get(1)?,
                        since: r.get(2)?,
                    })
                },
            )
            .optional()?;
        let most = &self.most[&(plot.clone(), paid.what.clone())];
        Ok(stands.is_some_and(|stands| stands.what != paid.what && stands.stays_over(most)))
    }
}

/// 3. Refund what two devices have paid for one and the same thing, and what a building has cost that another one has taken the
///    place of. It follows from the ledger and from what stands there, whichever of both a part of a save has brought first.
fn refund_duplicate_spends(tx: &Connection, learner_id: &str, config: &Registry) -> Result<()> {
    let policy_id = &config.behavioral_shaping().policy_id;
    let spends = tx
        .prepare(
            "SELECT id, village_id, delta, reason, source_id, metadata_json, created_at
             FROM currency_ledger
             WHERE learner_id=?1 AND delta < 0
             ORDER BY created_at ASC, id ASC",
        )?
        .query_map([learner_id], |r| {
            let details: String = r.get(5)?;
            Ok(Spend {
                id: r.get(0)?,
                village: r.get(1)?,
                delta: r.get(2)?,
                reason: r.get(3)?,
                source: r.get(4)?,
                details: serde_json::from_str(&details).unwrap_or_default(),
                at: r.get(6)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let built = Built::of(&spends);

    // Recover buildings that an older build turned back into empty lots, using the ledger.
    let mut best_by_plot: BTreeMap<Plot, Building> = BTreeMap::new();
    for ((plot, _what), building) in &built.most {
        if !built.lots.contains(plot) {
            continue;
        }
        best_by_plot
            .entry(plot.clone())
            .and_modify(|cur| {
                if building.stays_over(cur) {
                    *cur = building.clone();
                }
            })
            .or_insert_with(|| building.clone());
    }
    for ((village_id, slot_id), best) in best_by_plot {
        let is_lot: Option<bool> = tx
            .query_row(
                "SELECT archetype_id = 'lot' FROM village_buildings WHERE village_id=?1 AND slot_id=?2",
                params![village_id, slot_id],
                |r| r.get(0),
            )
            .optional()?;
        if is_lot == Some(true) {
            tx.execute(
                "UPDATE village_buildings SET archetype_id=?3, tier=?4, updated_at=?5 WHERE village_id=?1 AND slot_id=?2 AND archetype_id='lot'",
                params![village_id, slot_id, best.what, best.tier, best.since],
            )?;
        }
    }

    let mut paid: BTreeSet<String> = BTreeSet::new();
    for spend in &spends {
        let once = match spend.building() {
            Some((plot, building)) if built.has_gone(tx, &plot, &building)? => false,
            Some(((village, slot), Building { tier, what, .. })) => {
                paid.insert(format!("building:{village}:{slot}:{what}:t{tier}"))
            }
            None => spend_dedup_key(&spend.source).is_none_or(|key| paid.insert(key)),
        };
        if once {
            continue;
        }
        let id = &spend.id;
        tx.execute(
            "INSERT OR IGNORE INTO currency_ledger(id, learner_id, village_id, currency_kind, delta, reason, source_kind, source_id, policy_id, metadata_json)
             VALUES(?1, ?2, ?3, 'coins', ?4, 'adjustment', 'transaction', ?5, ?6, ?7)",
            params![
                format!("refund-twice-{id}"),
                learner_id,
                spend.village,
                -spend.delta,
                format!("twice:{id}"),
                policy_id,
                serde_json::json!({ "refundOf": id }).to_string(),
            ],
        )?;
    }
    Ok(())
}

/// Returns a canonical key for one-time spends that must never be charged twice across devices.
/// Board refreshes return `None` because each refresh was genuinely used.
fn spend_dedup_key(source_id: &str) -> Option<String> {
    if let Some(rest) = source_id.strip_prefix("skellynet_cable:") {
        let mut parts: Vec<&str> = rest.split(':').collect();
        if parts.len() == 2 {
            parts.sort_unstable();
            return Some(format!("cable:{}:{}", parts[0], parts[1]));
        }
        return Some(format!("cable:{rest}"));
    }
    let once = [
        "skellynet_node:",
        "skellynet_heartbeat:",
        "board_translator_hire:",
        "board_translator_upgrade:",
        "gym:",
    ];
    once.iter()
        .any(|kind| source_id.starts_with(kind))
        .then(|| source_id.to_owned())
}

/// Removes villagers whose building lost a lot conflict so they do not stay in a town
/// where another building now stands on that plot. Past conversations remain archived.
fn prune_displaced_villagers(tx: &Connection, learner_id: &str, config: &Registry) -> Result<()> {
    let villages: Vec<(String, String)> = tx
        .prepare("SELECT id, template_id FROM villages WHERE learner_id=?1")?
        .query_map([learner_id], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<_>>()?;
    for (village_id, template_id) in villages {
        let Some(template) = config.village_templates().template(&template_id) else {
            continue;
        };
        let slot_archetypes: BTreeMap<String, String> = tx
            .prepare("SELECT slot_id, archetype_id FROM village_buildings WHERE village_id=?1")?
            .query_map([&village_id], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?;
        let npcs: Vec<(String, String, String, Option<String>)> = tx
            .prepare(
                "SELECT id, slot_id, template_npc_id, contact_id
                 FROM village_npcs
                 WHERE village_id=?1 AND role <> 'guest'",
            )?
            .query_map([&village_id], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
            })?
            .collect::<rusqlite::Result<_>>()?;
        for (npc_id, slot_id, template_npc_id, contact_id) in npcs {
            let Some(expected_arch) = template
                .starter_npcs
                .iter()
                .find(|s| s.id == template_npc_id)
                .and_then(|s| {
                    template
                        .layout_slots
                        .iter()
                        .find(|l| l.slot_id == s.slot_id)
                        .map(|l| l.archetype_id.as_str())
                })
            else {
                continue;
            };
            let stands_here = slot_archetypes.get(&slot_id).map(String::as_str);
            let stands_anywhere = slot_archetypes.values().any(|a| a == expected_arch);
            if stands_here == Some(expected_arch) || stands_anywhere {
                continue;
            }
            if let Some(cid) = &contact_id {
                tx.execute("UPDATE contacts SET archived=1 WHERE id=?1", [cid])?;
            }
            tx.execute(
                "UPDATE contacts SET archived=1 WHERE id IN (SELECT contact_id FROM village_npc_contacts WHERE npc_id=?1)",
                [&npc_id],
            )?;
            let has_evidence: bool = tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM village_dewdrops WHERE npc_id=?1)
                     OR EXISTS(SELECT 1 FROM village_deeds WHERE npc_id=?1)
                     OR EXISTS(SELECT 1 FROM village_wishes WHERE npc_id=?1)",
                [&npc_id],
                |r| r.get(0),
            )?;
            if !has_evidence {
                tx.execute("DELETE FROM village_npcs WHERE id=?1", [&npc_id])?;
            }
        }
    }
    Ok(())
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
