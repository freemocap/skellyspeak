//! Pays for practice that is already on record. Effort awards say which turns a
//! villager understood; this turns each one into coins, friendship and town growth.
//! A visit that reached its goodbye pays too. The ledger allows one entry per source
//! and reason, so settling is safe to repeat and does not depend on which screen was
//! open when an assessment finished.
use super::visits;
use crate::configuration::Registry;
use crate::model::{Difficulty, Result};
use rusqlite::{Connection, params};
use uuid::Uuid;

pub(super) struct Entry<'a> {
    pub village: &'a str,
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

pub(super) fn grow_town(db: &Connection, config: &Registry, village: &str, xp: u32) -> Result<()> {
    db.execute(
        "UPDATE villages
         SET town_xp=town_xp+?1,
             town_level=1+(town_xp+?1)/?2,
             local_momentum=local_momentum+1,
             last_visited_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),
             revision=revision+1
         WHERE id=?3",
        params![
            xp,
            config.behavioral_shaping().growth.town_xp_per_level,
            village
        ],
    )?;
    Ok(())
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
                    village,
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

struct Unpaid {
    revision: bool,
    turn: String,
    npc: String,
    village: String,
    role: String,
}

/// Pays for everything in villagers' conversations that has not been paid for yet.
/// Conversations with other partners are not part of the game.
pub(super) fn settle(db: &Connection, learner: &str, config: &Registry) -> Result<()> {
    settle_turns(db, learner, config)?;
    settle_visits(db, learner, config)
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
                village,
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

/// Every understood turn and sent revision.
fn settle_turns(db: &Connection, learner: &str, config: &Registry) -> Result<()> {
    let unpaid = db
        .prepare(
            "SELECT a.dimension='revisions_sent',a.source_id,n.id,n.village_id,n.role
             FROM effort_awards a
             JOIN conversations c ON c.id=a.conversation_id
             JOIN village_npcs n ON n.contact_id=c.contact_id
             JOIN villages v ON v.id=n.village_id AND v.learner_id=?1
             WHERE a.dimension IN ('partner_understood','revisions_sent')
               AND NOT EXISTS(
                 SELECT 1 FROM currency_ledger l
                 WHERE l.learner_id=?1 AND l.source_kind='turn' AND l.source_id=a.source_id
                   AND l.reason=CASE a.dimension WHEN 'revisions_sent' THEN 'self_repair' ELSE 'turn_understood' END)
             ORDER BY a.rowid",
        )?
        .query_map([learner], |r| {
            Ok(Unpaid {
                revision: r.get(0)?,
                turn: r.get(1)?,
                npc: r.get(2)?,
                village: r.get(3)?,
                role: r.get(4)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    if unpaid.is_empty() {
        return Ok(());
    }
    let policy = config.behavioral_shaping();
    let rewards = &policy.economy_rewards;
    let streak = crate::learning::streaks::current_run(db)?;
    let (mut met_guide, mut met_neighbor) = (false, false);
    for Unpaid {
        revision,
        turn,
        npc,
        village,
        role,
    } in &unpaid
    {
        let pay = |delta: u32, reason, source_kind, source: &str, details| {
            if delta == 0 {
                return Ok(None);
            }
            record(
                db,
                learner,
                config,
                Entry {
                    village,
                    delta: i64::from(delta),
                    reason,
                    source_kind,
                    source,
                    details,
                },
            )
        };
        let about = serde_json::json!({ "npcId": npc });
        if *revision {
            pay(
                rewards.coins_per_self_repair,
                "self_repair",
                "turn",
                turn,
                about,
            )?;
            continue;
        }
        pay(
            policy.understood_turn_coins(streak),
            "turn_understood",
            "turn",
            turn,
            serde_json::json!({ "npcId": npc, "streakDays": streak }),
        )?;
        let met = pay(
            rewards.coins_per_first_meeting,
            "favor_completed",
            "village_arrival",
            &format!("met:{npc}"),
            serde_json::json!({ "kind": "firstMeeting", "npcId": npc }),
        )?
        .is_some();
        met_guide |= met && role == visits::GUIDE;
        met_neighbor |= met && role != visits::GUIDE;
        if let Some(bonus) = policy.bonus_for_turn(turn) {
            pay(
                bonus.coin_amount,
                "variable_bonus",
                "bonus_drop",
                turn,
                serde_json::json!({ "npcId": npc, "dropId": bonus.id }),
            )?;
        }
        befriend(
            db,
            learner,
            config,
            village,
            npc,
            policy.growth.friendship_xp_per_understood_turn,
        )?;
        grow_town(
            db,
            config,
            village,
            policy.growth.town_xp_per_understood_turn,
        )?;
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

/// The oldest understood turn with this villager that has not bought anything yet.
pub(super) fn unspent_turn(db: &Connection, learner: &str, npc: &str) -> Result<Option<String>> {
    use rusqlite::OptionalExtension;
    Ok(db
        .query_row(
            &format!("SELECT a.source_id {UNSPENT} ORDER BY a.rowid LIMIT 1"),
            params![learner, npc],
            |r| r.get(0),
        )
        .optional()?)
}

pub(super) fn unspent_turns_by_npc(
    db: &Connection,
    learner: &str,
    village: &str,
) -> Result<std::collections::HashMap<String, u32>> {
    Ok(db
        .prepare(
            "SELECT n.id, COUNT(*)
             FROM effort_awards a
             JOIN conversations c ON c.id=a.conversation_id
             JOIN village_npcs n ON n.contact_id=c.contact_id
             WHERE n.village_id=?2 AND a.dimension='partner_understood'
               AND NOT EXISTS(
                 SELECT 1 FROM currency_ledger l
                 WHERE l.learner_id=?1 AND l.source_kind='turn' AND l.source_id=a.source_id AND l.reason='shop_purchase')
             GROUP BY n.id",
        )?
        .query_map(params![learner, village], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, u32>(1)?))
        })?
        .collect::<rusqlite::Result<std::collections::HashMap<_, _>>>()?)
}

const UNSPENT: &str = "FROM effort_awards a
    JOIN conversations c ON c.id=a.conversation_id
    JOIN village_npcs n ON n.contact_id=c.contact_id
    WHERE n.id=?2 AND a.dimension='partner_understood'
      AND NOT EXISTS(
        SELECT 1 FROM currency_ledger l
        WHERE l.learner_id=?1 AND l.source_kind='turn' AND l.source_id=a.source_id AND l.reason='shop_purchase')";
