//! Reads the whole town game as one snapshot. Nothing here writes.
use super::*;
use crate::configuration::Registry;
use crate::model::{AppError, ErrorCode, Result};
use rusqlite::{Connection, OptionalExtension, Row, params, types::Type};
use serde::de::DeserializeOwned;

const RECENT_LEDGER_LIMIT: i64 = 50;

fn json<T: DeserializeOwned>(row: &Row<'_>, column: usize) -> rusqlite::Result<T> {
    let raw: String = row.get(column)?;
    serde_json::from_str(&raw).map_err(|reason| {
        rusqlite::Error::FromSqlConversionFailure(column, Type::Text, Box::new(reason))
    })
}

pub(super) fn first_onboarding_step(config: &Registry) -> &str {
    config
        .behavioral_shaping()
        .onboarding
        .arrival_steps
        .first()
        .map_or("greet_neighbor", String::as_str)
}

fn read_behavioral_state(
    db: &Connection,
    learner: &str,
    config: &Registry,
) -> Result<BehavioralStateView> {
    let stored = db
        .query_row(
            "SELECT policy_id,active_village_id,quiet_mode_enabled,onboarding_step,onboarding_completed,
                    consecutive_struggle_turns,consecutive_independent_turns,recent_friction_sessions,
                    last_active_at,last_repaired_construct_id,repair_payoff_turns_remaining,updated_at
             FROM behavioral_state WHERE learner_id=?1",
            [learner],
            |r| {
                Ok(BehavioralStateView {
                    policy_id: r.get(0)?,
                    active_village_id: r.get(1)?,
                    quiet_mode_enabled: r.get(2)?,
                    onboarding_step: r.get(3)?,
                    onboarding_completed: r.get(4)?,
                    consecutive_struggle_turns: r.get(5)?,
                    consecutive_independent_turns: r.get(6)?,
                    recent_friction_sessions: r.get(7)?,
                    last_active_at: r.get(8)?,
                    last_repaired_construct_id: r.get(9)?,
                    repair_payoff_turns_remaining: r.get(10)?,
                    updated_at: r.get(11)?,
                })
            },
        )
        .optional()?;
    Ok(stored.unwrap_or_else(|| BehavioralStateView {
        policy_id: config.behavioral_shaping().policy_id.clone(),
        active_village_id: None,
        quiet_mode_enabled: false,
        onboarding_step: first_onboarding_step(config).to_owned(),
        onboarding_completed: false,
        consecutive_struggle_turns: 0,
        consecutive_independent_turns: 0,
        recent_friction_sessions: 0,
        last_active_at: None,
        last_repaired_construct_id: None,
        repair_payoff_turns_remaining: 0,
        updated_at: String::new(),
    }))
}

fn read_buildings(db: &Connection, village: &str) -> Result<Vec<VillageBuildingView>> {
    Ok(db
        .prepare(
            "SELECT slot_id,archetype_id,tier,custom_name,updated_at
             FROM village_buildings WHERE village_id=?1 ORDER BY slot_id",
        )?
        .query_map([village], |r| {
            Ok(VillageBuildingView {
                slot_id: r.get(0)?,
                archetype_id: r.get(1)?,
                tier: r.get(2)?,
                custom_name: r.get(3)?,
                updated_at: r.get(4)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?)
}

fn read_npcs(
    db: &Connection,
    learner: &str,
    config: &Registry,
    village: &VillageView,
) -> Result<Vec<VillageNpcView>> {
    let resident = |villager: &str| {
        config
            .world_regions()
            .resident(
                &village.region_id,
                &village.language_id,
                &village.variety_id,
                villager,
            )
            .ok_or_else(|| {
                AppError::new(
                    ErrorCode::Storage,
                    format!("The bundled content no longer names a villager for '{villager}'."),
                )
            })
    };
    let per_heart = config.behavioral_shaping().growth.friendship_xp_per_heart;
    let credits = earnings::unspent_turns_by_npc(db, learner, &village.id)?;
    let rows = db
        .prepare(
            "SELECT id,template_npc_id,slot_id,role,display_name,personality_seed,contact_id,
                    friendship_xp,story_hooks_json,last_visited_at
             FROM village_npcs WHERE village_id=?1 ORDER BY slot_id,id",
        )?
        .query_map([&village.id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, Option<String>>(6)?,
                r.get::<_, u32>(7)?,
                json::<Vec<String>>(r, 8)?,
                r.get::<_, Option<String>>(9)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut npcs = Vec::with_capacity(rows.len());
    for (
        id,
        template_npc_id,
        slot_id,
        role,
        display_name,
        personality_seed,
        contact_id,
        friendship_xp,
        story_hooks,
        last_visited_at,
    ) in rows
    {
        let person = resident(&template_npc_id)?;
        let language_credits = credits.get(&id).copied().unwrap_or(0);
        let visits = contact_id.as_deref().map_or_else(
            || Ok(Vec::new()),
            |contact| visits::recorded(db, config, contact, &role),
        )?;
        npcs.push(VillageNpcView {
            slot_id,
            romanized_name: person
                .romanized_name
                .clone()
                .filter(|_| person.name == display_name),
            personality_seed,
            contact_id,
            hearts: friendship_xp / per_heart,
            friendship_xp,
            story_hooks,
            last_visited_at,
            look: person.look.clone(),
            language_credits,
            visits: visits::had(&visits, None),
            visit_open: visits::current(&visits).is_some_and(|visit| visit.started),
            visit_replies: visits::length(config, &role),
            role,
            id,
            template_npc_id,
            display_name,
        });
    }
    Ok(npcs)
}

fn read_villages(db: &Connection, learner: &str, config: &Registry) -> Result<Vec<VillageView>> {
    let mut villages = db
        .prepare(
            "SELECT id,region_id,template_id,name,language_id,variety_id,globe_lat,globe_lon,
                    town_level,town_xp,local_momentum,flavor_json,created_at,last_visited_at,revision
             FROM villages WHERE learner_id=?1 AND archived=0
             ORDER BY last_visited_at DESC, id ASC",
        )?
        .query_map([learner], |r| {
            Ok(VillageView {
                id: r.get(0)?,
                region_id: r.get(1)?,
                template_id: r.get(2)?,
                name: r.get(3)?,
                language_id: r.get(4)?,
                variety_id: r.get(5)?,
                globe_lat: r.get(6)?,
                globe_lon: r.get(7)?,
                town_level: r.get(8)?,
                town_xp: r.get(9)?,
                // Both read below, from the visits so far.
                difficulty: Difficulty::AbsoluteZero,
                next_difficulty: None,
                local_momentum: r.get(10)?,
                flavor: json(r, 11)?,
                created_at: r.get(12)?,
                last_visited_at: r.get(13)?,
                revision: r.get(14)?,
                buildings: Vec::new(),
                npcs: Vec::new(),
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut language_levels: std::collections::HashMap<String, (Difficulty, Option<Difficulty>)> =
        std::collections::HashMap::new();
    for village in &mut villages {
        village.buildings = read_buildings(db, &village.id)?;
        village.npcs = read_npcs(db, learner, config, village)?;
        let (difficulty, next_difficulty) =
            if let Some(cached) = language_levels.get(&village.language_id) {
                cached.clone()
            } else {
                let difficulty = villagers::level(db, config, learner, &village.language_id)?;
                let next = levels::next(db, config, learner, &village.language_id, &difficulty)?;
                language_levels.insert(
                    village.language_id.clone(),
                    (difficulty.clone(), next.clone()),
                );
                (difficulty, next)
            };
        village.difficulty = difficulty;
        village.next_difficulty = next_difficulty;
    }
    Ok(villages)
}

fn read_inventory(db: &Connection, learner: &str) -> Result<Vec<InventoryItemView>> {
    db.prepare(
        "SELECT id,village_id,item_id,quantity,purchase_mode,ledger_entry_id,acquired_at
         FROM village_inventory WHERE learner_id=?1 ORDER BY acquired_at DESC, id ASC",
    )?
    .query_map([learner], |r| {
        Ok((
            r.get::<_, String>(4)?,
            InventoryItemView {
                id: r.get(0)?,
                village_id: r.get(1)?,
                item_id: r.get(2)?,
                quantity: r.get(3)?,
                purchase_mode: PurchaseMode::Gift,
                ledger_entry_id: r.get(5)?,
                acquired_at: r.get(6)?,
            },
        ))
    })?
    .map(|row| {
        let (mode, mut item) = row?;
        item.purchase_mode = PurchaseMode::parse(&mode).ok_or_else(|| {
            AppError::new(
                ErrorCode::Storage,
                format!("Invalid inventory purchase_mode '{mode}'."),
            )
        })?;
        Ok(item)
    })
    .collect()
}

fn read_ledger(db: &Connection, learner: &str) -> Result<Vec<CurrencyLedgerEntry>> {
    Ok(db
        .prepare(
            "SELECT sequence,id,village_id,currency_kind,delta,reason,source_kind,source_id,
                    policy_id,metadata_json,created_at
             FROM currency_ledger WHERE learner_id=?1
             ORDER BY sequence DESC LIMIT ?2",
        )?
        .query_map(params![learner, RECENT_LEDGER_LIMIT], |r| {
            Ok(CurrencyLedgerEntry {
                sequence: r.get(0)?,
                id: r.get(1)?,
                village_id: r.get(2)?,
                currency_kind: r.get(3)?,
                delta: r.get(4)?,
                reason: r.get(5)?,
                source_kind: r.get(6)?,
                source_id: r.get(7)?,
                policy_id: r.get(8)?,
                metadata: json(r, 9)?,
                created_at: r.get(10)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?)
}

pub fn read_world_snapshot(
    db: &Connection,
    session_id: &str,
    config: &Registry,
) -> Result<WorldSnapshot> {
    let learner = store::learner_id(db)?;
    let behavioral_state = read_behavioral_state(db, &learner, config)?;
    Ok(WorldSnapshot {
        session_id: session_id.to_string(),
        coin_balance: earnings::balance(db, &learner)?,
        upgrade_discount: economy::upgrade_discount(db, &learner, config)?,
        active_village_id: behavioral_state.active_village_id.clone(),
        villages: read_villages(db, &learner, config)?,
        inventory: read_inventory(db, &learner)?,
        recent_ledger: read_ledger(db, &learner)?,
        behavioral_state,
    })
}
