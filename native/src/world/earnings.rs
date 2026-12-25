//! Pays coins for practice that is already on record: every message that got an answer, better
//! wording, looking things up, looking into what the AI did, practicing aloud, and visits that
//! reached their goodbye. What was understood is not paid for here; it clears thorns instead.
//!
//! The ledger allows one entry per source and reason, so settling is safe to repeat and does not
//! depend on which screen was open. Its `reason` is one of a few broad words that the workspace
//! format fixes; `kind` in the details says exactly what an entry was for.
use super::{thorns, visits, wishes};
use crate::configuration::Registry;
use crate::model::{Difficulty, Result};
use rusqlite::{Connection, OptionalExtension, params};
use uuid::Uuid;

pub(super) struct Entry<'a> {
    /// Where it happened; practice outside any village belongs to none.
    pub village: Option<&'a str>,
    pub delta: i64,
    pub reason: &'static str,
    pub source_kind: &'static str,
    pub source: &'a str,
    pub details: serde_json::Value,
}

/// Writes one ledger line, or returns `None` when this source was already paid.
pub(super) fn record(
    db: &Connection,
    learner: &str,
    config: &Registry,
    entry: Entry<'_>,
) -> Result<Option<String>> {
    let id = Uuid::new_v4().to_string();
    let written = db.execute(
        "INSERT INTO currency_ledger(id,learner_id,village_id,currency_kind,delta,reason,source_kind,source_id,policy_id,metadata_json)
         VALUES(?1,?2,?3,'coins',?4,?5,?6,?7,?8,?9)
         ON CONFLICT(learner_id,source_kind,source_id,reason) DO NOTHING",
        params![
            id,
            learner,
            entry.village,
            entry.delta,
            entry.reason,
            entry.source_kind,
            entry.source,
            config.behavioral_shaping().policy_id,
            entry.details.to_string(),
        ],
    )?;
    Ok((written == 1).then_some(id))
}

pub(super) fn balance(db: &Connection, learner: &str) -> Result<i64> {
    Ok(db.query_row(
        "SELECT COALESCE(SUM(delta), 0) FROM currency_ledger WHERE learner_id=?1 AND currency_kind='coins'",
        [learner],
        |r| r.get(0),
    )?)
}

/// Adds friendship. Each new heart comes with a thank-you, once per heart.
pub(super) fn befriend(
    db: &Connection,
    learner: &str,
    config: &Registry,
    village: &str,
    npc: &str,
    xp: u32,
) -> Result<bool> {
    let policy = config.behavioral_shaping();
    let per_heart = policy.growth.friendship_xp_per_heart;
    let before: u32 = db.query_row(
        "SELECT friendship_xp FROM village_npcs WHERE id=?1",
        [npc],
        |r| r.get(0),
    )?;
    let after = before.saturating_add(xp);
    db.execute(
        "UPDATE village_npcs
         SET friendship_xp=?1,friendship_level=?2,last_visited_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id=?3",
        params![after, 1 + after / per_heart, npc],
    )?;
    let mut new_heart = false;
    for heart in before / per_heart + 1..=after / per_heart {
        new_heart |= policy.economy_rewards.coins_per_new_heart == 0
            || record(
                db,
                learner,
                config,
                Entry {
                    village: Some(village),
                    delta: i64::from(policy.economy_rewards.coins_per_new_heart),
                    reason: "favor_completed",
                    source_kind: "bonus_drop",
                    source: &format!("heart:{npc}:{heart}"),
                    details: serde_json::json!({ "kind": "newHeart", "npcId": npc, "heart": heart }),
                },
            )?
            .is_some();
    }
    Ok(new_heart)
}

/// Brings the villages up to date with everything on record that has not counted yet.
pub(super) fn settle(db: &Connection, learner: &str, config: &Registry) -> Result<()> {
    let from: Option<String> = db
        .query_row(
            "SELECT counted_from FROM practice_coins WHERE learner_id=?1",
            [learner],
            |r| r.get(0),
        )
        .optional()?;
    // Nothing counts before there is a village to spend it in.
    let Some(from) = from else {
        return Ok(());
    };
    thorns::settle(db, learner, config)?;
    settle_messages(db, learner, config, &from)?;
    settle_practice(db, learner, config, &from)?;
    settle_visits(db, learner, config)?;
    wishes::settle(db, learner, config)
}

fn settle_visits(db: &Connection, learner: &str, config: &Registry) -> Result<()> {
    let unpaid = db
        .prepare(&format!(
            "SELECT c.id,n.id,n.village_id,n.role,
                    (SELECT COUNT(*) FROM turns t WHERE t.conversation_id=c.id AND {}),
                    json_extract(s.settings,'$.difficulty')
             FROM conversations c
             JOIN conversation_settings s ON s.conversation_id=c.id
             JOIN village_npcs n ON n.contact_id=c.contact_id
             JOIN villages v ON v.id=n.village_id AND v.learner_id=?1
             WHERE NOT EXISTS(
               SELECT 1 FROM currency_ledger l
               WHERE l.learner_id=?1 AND l.source_kind='bonus_drop' AND l.source_id='visit:'||c.id
                 AND l.reason='favor_completed')
             ORDER BY c.rowid",
            visits::ANSWERED
        ))?
        .query_map([learner], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, u32>(4)?,
                r.get::<_, String>(5)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let policy = config.behavioral_shaping();
    for (conversation, npc, village, role, replies, level) in &unpaid {
        if *replies < visits::length(config, role) {
            continue;
        }
        let level: Difficulty = serde_json::from_value(level.as_str().into())?;
        let paid = record(
            db,
            learner,
            config,
            Entry {
                village: Some(village),
                delta: i64::from(policy.finished_visit_coins(&level)),
                reason: "favor_completed",
                source_kind: "bonus_drop",
                source: &format!("visit:{conversation}"),
                details: serde_json::json!({
                    "kind": "visitFinished", "npcId": npc, "difficulty": level,
                }),
            },
        )?;
        if paid.is_some() {
            befriend(
                db,
                learner,
                config,
                village,
                npc,
                policy.growth.friendship_xp_per_finished_visit,
            )?;
        }
    }
    Ok(())
}

struct Message {
    turn: String,
    /// Who answered and where they live, unless it was a partner outside the villages.
    villager: Option<(String, String, String)>,
}

/// Every message that got an answer, whoever it was to. A villager may add a tip.
fn settle_messages(db: &Connection, learner: &str, config: &Registry, from: &str) -> Result<()> {
    let messages = db
        .prepare(&format!(
            "SELECT t.id,n.id,n.village_id,n.role
             FROM turns t
             JOIN conversations c ON c.id=t.conversation_id
             LEFT JOIN village_npcs n ON n.contact_id=c.contact_id
             WHERE t.created_at>=?2 AND {}
               AND EXISTS(SELECT 1 FROM messages m WHERE m.turn_id=t.id AND m.role='user')
               AND NOT EXISTS(
                 SELECT 1 FROM currency_ledger l
                 WHERE l.learner_id=?1 AND l.source_kind='turn' AND l.source_id=t.id AND l.reason='favor_completed')
             ORDER BY t.rowid",
            visits::ANSWERED
        ))?
        .query_map(params![learner, from], |r| {
            let npc: Option<String> = r.get(1)?;
            Ok(Message {
                turn: r.get(0)?,
                villager: match npc {
                    Some(npc) => Some((npc, r.get(2)?, r.get(3)?)),
                    None => None,
                },
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let policy = config.behavioral_shaping();
    let coins = policy.economy_rewards.coins_per_message;
    let (mut met_guide, mut met_neighbor) = (false, false);
    for Message { turn, villager } in &messages {
        let npc = villager.as_ref().map(|(npc, ..)| npc);
        let village = villager.as_ref().map(|(_, village, _)| village.as_str());
        if coins > 0 {
            record(
                db,
                learner,
                config,
                Entry {
                    village,
                    delta: i64::from(coins),
                    reason: "favor_completed",
                    source_kind: "turn",
                    source: turn,
                    details: serde_json::json!({ "kind": "message", "npcId": npc }),
                },
            )?;
        }
        let Some((npc, _, role)) = villager else {
            continue;
        };
        met_guide |= role == visits::GUIDE;
        met_neighbor |= role != visits::GUIDE;
        if let Some(bonus) = policy.bonus_for_turn(turn) {
            record(
                db,
                learner,
                config,
                Entry {
                    village,
                    delta: i64::from(bonus.coin_amount),
                    reason: "variable_bonus",
                    source_kind: "bonus_drop",
                    source: turn,
                    details: serde_json::json!({ "npcId": npc, "dropId": bonus.id }),
                },
            )?;
        }
    }
    let welcomed = "visit_welcome_center";
    let greeted = "greet_neighbor";
    if met_guide {
        super::store::advance_onboarding(db, learner, &[welcomed], greeted)?;
    }
    if met_neighbor {
        super::store::advance_onboarding(db, learner, &[welcomed, greeted], "visit_shop_and_buy")?;
    }
    Ok(())
}

/// Everything that is practice without being a message, wherever it was done.
fn settle_practice(db: &Connection, learner: &str, config: &Registry, from: &str) -> Result<()> {
    let done = db
        .prepare(
            "SELECT a.dimension,a.source_id,n.id,n.village_id
             FROM effort_awards a
             LEFT JOIN conversations c ON c.id=a.conversation_id
             LEFT JOIN village_npcs n ON n.contact_id=c.contact_id
             WHERE a.created_at>=?2
               AND (a.dimension IN ('revisions_sent','explorations','practice_attempts')
                    OR (a.dimension='bot' AND a.source_id LIKE 'inspection:%'))
               AND NOT EXISTS(
                 SELECT 1 FROM currency_ledger l
                 WHERE l.learner_id=?1 AND l.source_kind=CASE a.dimension WHEN 'revisions_sent' THEN 'turn' ELSE 'observation' END
                   AND l.source_id=CASE a.dimension WHEN 'revisions_sent' THEN a.source_id ELSE a.dimension||':'||a.source_id END
                   AND l.reason=CASE a.dimension WHEN 'revisions_sent' THEN 'self_repair' ELSE 'favor_completed' END)
             ORDER BY a.rowid",
        )?
        .query_map(params![learner, from], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<String>>(2)?,
                r.get::<_, Option<String>>(3)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let rewards = &config.behavioral_shaping().economy_rewards;
    for (dimension, source, npc, village) in &done {
        let (coins, kind) = match dimension.as_str() {
            "revisions_sent" => (rewards.coins_per_self_repair, "ownCorrection"),
            "explorations" => (rewards.coins_per_lookup, "lookup"),
            "practice_attempts" => (rewards.coins_per_practice, "practice"),
            _ => (rewards.coins_per_inspection, "inspection"),
        };
        if coins == 0 {
            continue;
        }
        let repair = dimension == "revisions_sent";
        record(
            db,
            learner,
            config,
            Entry {
                village: village.as_deref(),
                delta: i64::from(coins),
                reason: if repair {
                    "self_repair"
                } else {
                    "favor_completed"
                },
                source_kind: if repair { "turn" } else { "observation" },
                source: &if repair {
                    source.clone()
                } else {
                    format!("{dimension}:{source}")
                },
                details: serde_json::json!({ "kind": kind, "npcId": npc }),
            },
        )?;
    }
    Ok(())
}

/// The oldest understood turn with this villager that has not bought anything yet.
pub(super) fn unspent_turn(db: &Connection, learner: &str, npc: &str) -> Result<Option<String>> {
    Ok(db
        .query_row(
            &format!("SELECT a.source_id {UNSPENT} ORDER BY a.rowid LIMIT 1"),
            params![learner, npc],
            |r| r.get(0),
        )
        .optional()?)
}

pub(super) fn unspent_turns(db: &Connection, learner: &str, npc: &str) -> Result<u32> {
    Ok(db.query_row(
        &format!("SELECT COUNT(*) {UNSPENT}"),
        params![learner, npc],
        |r| r.get(0),
    )?)
}

const UNSPENT: &str = "FROM effort_awards a
    JOIN conversations c ON c.id=a.conversation_id
    JOIN village_npcs n ON n.contact_id=c.contact_id
    WHERE n.id=?2 AND a.dimension='partner_understood'
      AND NOT EXISTS(
        SELECT 1 FROM currency_ledger l
        WHERE l.learner_id=?1 AND l.source_kind='turn' AND l.source_id=a.source_id AND l.reason='shop_purchase')";
