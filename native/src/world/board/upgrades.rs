//! SkellyNet upgrades and operating economy: village Node Rank upgrades (1 → 4),
//! permanent Undersea Cables (`strait`, `sea`, `ocean`), Heartbeat cadence upgrades (1 → 4),
//! and per-translation fee rules for hired bilingual translators.
use super::super::earnings;
use super::ledger;
use super::network::haversine_km;
use super::translators::canonical_pair;
use crate::configuration::Registry;
use crate::model::{AppError, ErrorCode, Result};
use rusqlite::{Connection, OptionalExtension, params};
use uuid::Uuid;

pub const MAX_NODE_RANK: u32 = 4;
pub const MAX_HEARTBEAT_LEVEL: u32 = 4;

fn refuse(message: impl Into<String>) -> AppError {
    AppError::new(ErrorCode::Validation, message)
}

pub fn node_upgrade_cost(current_rank: u32) -> u32 {
    match current_rank {
        0 | 1 => 60,
        2 => 140,
        3 => 280,
        _ => 0,
    }
}

pub fn heartbeat_upgrade_cost(current_level: u32) -> u32 {
    match current_level {
        0 | 1 => 90,
        2 => 200,
        3 => 380,
        _ => 0,
    }
}

/// Per-translation operating fee charged when a hired translator automatically bridges a post.
/// Manual mediation by Skelly is always free and earns coins.
pub fn translator_fee_for_tier(tier: u32) -> u32 {
    if tier >= 2 { 1 } else { 3 }
}

/// Returns `(cable_kind, coin_cost, required_node_rank)` by great-circle distance.
pub fn cable_spec(distance_km: u32) -> (&'static str, u32, u32) {
    if distance_km <= 500 {
        ("strait", 120, 2)
    } else if distance_km <= 2_200 {
        ("sea", 260, 3)
    } else {
        ("ocean", 450, 3)
    }
}

pub fn read_heartbeat_level(db: &Connection, learner: &str) -> Result<u32> {
    let level: Option<u32> = db
        .query_row(
            "SELECT heartbeat_level FROM skellynet_state WHERE learner_id=?1",
            [learner],
            |r| r.get(0),
        )
        .optional()?;
    Ok(level.unwrap_or(1).clamp(1, MAX_HEARTBEAT_LEVEL))
}

pub fn upgrade_node(
    db: &Connection,
    learner: &str,
    config: &Registry,
    village_id: &str,
) -> Result<()> {
    let vname: String = db
        .query_row(
            "SELECT v.name FROM villages v
             WHERE v.id=?1 AND v.learner_id=?2 AND v.archived=0
               AND EXISTS(SELECT 1 FROM village_buildings b WHERE b.village_id=v.id AND b.archetype_id='plaza' AND b.tier>=1)",
            params![village_id, learner],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(|| refuse("Clear this village's town square before upgrading its SkellyNet node."))?;

    let current: u32 = db
        .query_row(
            "SELECT rank FROM skellynet_nodes WHERE learner_id=?1 AND village_id=?2",
            params![learner, village_id],
            |r| r.get(0),
        )
        .optional()?
        .unwrap_or(1);

    if current >= MAX_NODE_RANK {
        return Err(refuse(format!(
            "{vname} is already at Rank {MAX_NODE_RANK}."
        )));
    }
    let cost = node_upgrade_cost(current);
    let balance = earnings::balance(db, learner)?;
    if balance < i64::from(cost) {
        return Err(refuse(format!(
            "Not enough coins: need {cost}, currently have {balance}."
        )));
    }

    let next_rank = current + 1;
    earnings::record(
        db,
        learner,
        config,
        earnings::Entry {
            village: Some(village_id),
            delta: -i64::from(cost),
            reason: "shop_purchase",
            source_kind: "transaction",
            source: &format!("skellynet_node:{village_id}:r{next_rank}"),
            details: serde_json::json!({ "kind": "skellynet_node", "village": vname, "rank": next_rank }),
        },
    )?;

    db.execute(
        "INSERT INTO skellynet_nodes(learner_id, village_id, rank, upgraded_at)
         VALUES(?1, ?2, ?3, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
         ON CONFLICT(learner_id, village_id) DO UPDATE SET
           rank=excluded.rank, upgraded_at=excluded.upgraded_at",
        params![learner, village_id, next_rank],
    )?;

    let _ = ledger::record_news(
        db,
        learner,
        ledger::NewsEntry {
            event_kind: "skellynet_node_upgraded",
            village_id: Some(village_id),
            npc_id: None,
            language_id: None,
            summary_key: "skellynet_node_upgraded",
            args: serde_json::json!({ "village": vname, "rank": next_rank }),
            salience: 3,
        },
    );
    Ok(())
}

pub fn lay_cable(
    db: &Connection,
    learner: &str,
    config: &Registry,
    village_a: &str,
    village_b: &str,
) -> Result<()> {
    if village_a == village_b {
        return Err(refuse("Pick two different towns to connect with a cable."));
    }
    let (va, vb) = canonical_pair(village_a, village_b);

    let load_node = |vid: &str| -> Result<(String, f64, f64, u32)> {
        let row: Option<(String, f64, f64)> = db
            .query_row(
                "SELECT v.name, v.globe_lat, v.globe_lon FROM villages v
                 WHERE v.id=?1 AND v.learner_id=?2 AND v.archived=0
                   AND EXISTS(SELECT 1 FROM village_buildings b WHERE b.village_id=v.id AND b.archetype_id='plaza' AND b.tier>=1)",
                params![vid, learner],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()?;
        let (name, lat, lon) = row.ok_or_else(|| {
            refuse("Both endpoints must have a cleared town square on SkellyNet.")
        })?;
        let rank: u32 = db
            .query_row(
                "SELECT rank FROM skellynet_nodes WHERE learner_id=?1 AND village_id=?2",
                params![learner, vid],
                |r| r.get(0),
            )
            .optional()?
            .unwrap_or(1);
        Ok((name, lat, lon, rank))
    };

    let (name_a, lat_a, lon_a, rank_a) = load_node(&va)?;
    let (name_b, lat_b, lon_b, rank_b) = load_node(&vb)?;

    let exists: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM skellynet_cables WHERE learner_id=?1 AND village_a=?2 AND village_b=?3)",
        params![learner, va, vb],
        |r| r.get(0),
    )?;
    if exists {
        return Err(refuse(format!(
            "A SkellyNet cable already links {name_a} and {name_b}."
        )));
    }

    let distance_km = haversine_km(lat_a, lon_a, lat_b, lon_b).round() as u32;
    let (kind, cost, req_rank) = cable_spec(distance_km);
    if rank_a < req_rank || rank_b < req_rank {
        return Err(refuse(format!(
            "Both {name_a} and {name_b} need Rank {req_rank} to lay a {kind} cable."
        )));
    }
    let balance = earnings::balance(db, learner)?;
    if balance < i64::from(cost) {
        return Err(refuse(format!(
            "Not enough coins: need {cost}, currently have {balance}."
        )));
    }

    let cable_id = Uuid::new_v4().to_string();
    earnings::record(
        db,
        learner,
        config,
        earnings::Entry {
            village: Some(&va),
            delta: -i64::from(cost),
            reason: "shop_purchase",
            source_kind: "transaction",
            source: &format!("skellynet_cable:{va}:{vb}"),
            details: serde_json::json!({
                "kind": "skellynet_cable",
                "cableKind": kind,
                "from": name_a,
                "to": name_b,
                "distanceKm": distance_km
            }),
        },
    )?;

    db.execute(
        "INSERT INTO skellynet_cables(id, learner_id, village_a, village_b, cable_kind, distance_km, cost_coins)
         VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![cable_id, learner, va, vb, kind, distance_km, cost],
    )?;

    let _ = ledger::record_news(
        db,
        learner,
        ledger::NewsEntry {
            event_kind: "skellynet_cable_laid",
            village_id: Some(&va),
            npc_id: None,
            language_id: None,
            summary_key: "skellynet_cable_laid",
            args: serde_json::json!({ "from": name_a, "to": name_b, "cableKind": kind, "distanceKm": distance_km }),
            salience: 5,
        },
    );
    // Reset last_generated_day so opening the board sparks a First Contact / Cable Landfall wave.
    let _ = db.execute(
        "UPDATE board_state SET last_generated_day=0 WHERE learner_id=?1",
        [learner],
    );
    Ok(())
}

pub fn upgrade_heartbeat(db: &Connection, learner: &str, config: &Registry) -> Result<u32> {
    let current = read_heartbeat_level(db, learner)?;
    if current >= MAX_HEARTBEAT_LEVEL {
        return Err(refuse(format!(
            "SkellyNet Heartbeat is already at Level {MAX_HEARTBEAT_LEVEL}."
        )));
    }
    let cost = heartbeat_upgrade_cost(current);
    let balance = earnings::balance(db, learner)?;
    if balance < i64::from(cost) {
        return Err(refuse(format!(
            "Not enough coins: need {cost}, currently have {balance}."
        )));
    }
    let next = current + 1;
    earnings::record(
        db,
        learner,
        config,
        earnings::Entry {
            village: None,
            delta: -i64::from(cost),
            reason: "shop_purchase",
            source_kind: "transaction",
            source: &format!("skellynet_heartbeat:l{next}"),
            details: serde_json::json!({ "kind": "skellynet_heartbeat", "level": next }),
        },
    )?;

    db.execute(
        "INSERT INTO skellynet_state(learner_id, heartbeat_level, updated_at)
         VALUES(?1, ?2, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
         ON CONFLICT(learner_id) DO UPDATE SET
           heartbeat_level=excluded.heartbeat_level, updated_at=excluded.updated_at",
        params![learner, next],
    )?;
    Ok(next)
}
