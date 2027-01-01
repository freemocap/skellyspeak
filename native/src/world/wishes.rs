//! What the learner decides for a villager by saying it. What a message decides is found out as it is
//! sent (`hearing`); here it comes true.
use super::{earnings, visits};
use crate::configuration::{Registry, stories::Wish};
use crate::model::Result;
use rusqlite::{Connection, OptionalExtension, params};

/// One thing the learner has decided, and since when.
pub(super) struct Decision {
    pub wish: String,
    pub option: String,
    pub at: String,
}

/// What has been decided in a village, in that order.
pub(super) fn decided(db: &Connection, village: &str) -> Result<Vec<Decision>> {
    Ok(db
        .prepare(
            "SELECT wish_id,option_id,created_at FROM village_wishes WHERE village_id=?1 ORDER BY created_at,wish_id",
        )?
        .query_map([village], |r| {
            Ok(Decision {
                wish: r.get(0)?,
                option: r.get(1)?,
                at: r.get(2)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?)
}

/// Grants whatever has been decided and answered, so that whoever asked is the one to say so. The
/// first word counts.
pub(super) fn settle(db: &Connection, learner: &str, config: &Registry) -> Result<()> {
    let villages = db
        .prepare("SELECT id FROM villages WHERE learner_id=?1 AND archived=0")?
        .query_map([learner], |r| r.get::<_, String>(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for village in &villages {
        let known = decided(db, village)?;
        let open = config
            .stories()
            .wishes
            .iter()
            .filter(|wish| known.iter().all(|decision| decision.wish != wish.id));
        for wish in open {
            let first: Option<(String, String, String)> = db
                .query_row(
                    &format!(
                        "SELECT n.id,t.id,h.option_id FROM village_heard h
                         JOIN turns t ON t.id=h.turn_id AND {}
                         JOIN conversations c ON c.id=t.conversation_id
                         JOIN village_npcs n ON n.id={}
                         WHERE n.village_id=?1 AND n.template_npc_id=?2 AND h.wish_id=?3
                         ORDER BY t.rowid LIMIT 1",
                        visits::ANSWERED,
                        super::NPC_OF_CONTACT
                    ),
                    params![village, wish.villager, wish.id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )
                .optional()?;
            if let Some((npc, turn, option)) = first {
                grant(db, learner, config, village, &npc, wish, &turn, &option)?;
            }
        }
    }
    Ok(())
}

#[allow(clippy::too_many_arguments)]
fn grant(
    db: &Connection,
    learner: &str,
    config: &Registry,
    village: &str,
    npc: &str,
    wish: &Wish,
    turn: &str,
    option: &str,
) -> Result<()> {
    db.execute(
        "INSERT INTO village_wishes(village_id,wish_id,option_id,npc_id,turn_id) VALUES(?1,?2,?3,?4,?5)",
        params![village, wish.id, option, npc, turn],
    )?;
    let coins = config.behavioral_shaping().economy_rewards.coins_per_wish;
    if coins > 0 {
        earnings::record(
            db,
            learner,
            config,
            earnings::Entry {
                village: Some(village),
                delta: i64::from(coins),
                reason: "favor_completed",
                source_kind: "bonus_drop",
                source: &format!("wish:{village}:{}", wish.id),
                details: serde_json::json!({ "kind": "wish", "npcId": npc, "wishId": wish.id, "option": option }),
            },
        )?;
    }
    Ok(())
}
