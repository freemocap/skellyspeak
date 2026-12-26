//! Reads the whole town game as one snapshot. Nothing here writes.
use super::here::Here;
use super::scenes::{Playing, Telling};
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
                    last_active_at,last_repaired_construct_id,repair_payoff_turns_remaining,ring_pace_days,updated_at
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
                    ring_pace_days: r.get(11)?,
                    updated_at: r.get(12)?,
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
        ring_pace_days: 7,
        updated_at: String::new(),
    }))
}

fn read_buildings(db: &Connection, village: &str, here: &Here) -> Result<Vec<VillageBuildingView>> {
    Ok(db
        .prepare(
            "SELECT slot_id,archetype_id,tier,custom_name,updated_at
             FROM village_buildings WHERE village_id=?1 ORDER BY slot_id",
        )?
        .query_map([village], |r| {
            let slot_id: String = r.get(0)?;
            let place = here.place(&slot_id);
            Ok(VillageBuildingView {
                archetype_id: r.get(1)?,
                tier: r.get(2)?,
                cleared: place.map_or(0, |place| place.gone),
                thorns: place.map_or(0, |place| place.all),
                custom_name: r.get(3)?,
                updated_at: r.get(4)?,
                slot_id,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?)
}

/// One of the talks that can be had with somebody.
fn read_talk(
    db: &Connection,
    telling: &Telling<'_>,
    playing: &Playing<'_>,
    visits: &[visits::Recorded],
    difficulty: &Difficulty,
    usual: Option<u32>,
) -> Result<TalkView> {
    let current = telling.current(playing.inside);
    let besides = current.map(|visit| visit.conversation.as_str());
    let open = current.is_some_and(|visit| visit.started);
    let said = besides.map_or_else(
        || Ok(Vec::new()),
        |conversation| visits::said(db, conversation, None),
    )?;
    let first = visits::had(visits, besides) == 0;
    let (answers, asks_for_wares) = playing.answers(&said, current.and_then(|visit| visit.length));
    // Once it is over it can still be on screen, until the learner walks away.
    let last = current.or_else(|| telling.last(playing.inside));
    Ok(TalkView {
        scene: playing.scene.title.clone(),
        inside: playing.inside,
        shows: playing.scene.shows.clone(),
        first_line: playing
            .written(difficulty, first)
            .filter(|_| !open)
            .map(str::to_owned),
        answers,
        wares: playing.wares.clone(),
        asks_for_wares,
        open,
        replies: last.map_or(usual, |visit| visit.length),
        understood: last.map_or(Ok(0), |visit| {
            db.query_row(
                "SELECT COUNT(*) FROM effort_awards WHERE conversation_id=?1 AND dimension='partner_understood'",
                [&visit.conversation],
                |r| r.get(0),
            )
        })?,
    })
}

fn read_npcs(
    db: &Connection,
    config: &Registry,
    village: &VillageView,
    here: &Here,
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
    let rows = db
        .prepare(
            "SELECT id,template_npc_id,slot_id,role,display_name,personality_seed,contact_id,
                    friendship_xp,story_hooks_json,last_visited_at,look_json,romanized_name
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
                r.get::<_, String>(10)?,
                r.get::<_, String>(11)?,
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
        look_json,
        stored_romanized_name,
    ) in rows
    {
        let person = resident(&template_npc_id)?;
        let look = if look_json.is_empty() {
            person.look.clone()
        } else {
            serde_json::from_str(&look_json)?
        };
        let romanized_name = if !stored_romanized_name.is_empty() {
            Some(stored_romanized_name)
        } else {
            person
                .romanized_name
                .clone()
                .filter(|_| person.name == display_name)
        };
        let own = here.place(&slot_id);
        let visits = contact_id.as_deref().map_or_else(
            || Ok(Vec::new()),
            |contact| visits::recorded(db, config, contact, &role, own),
        )?;
        let telling = Telling::new(config, here, &template_npc_id, &slot_id, &visits)?;
        let free = own.is_some_and(|place| !place.closed());
        let usual = free.then(|| visits::length(config, &role));
        let read = |playing: &Playing<'_>| {
            read_talk(db, &telling, playing, &visits, &village.difficulty, usual)
        };
        let talk = read(&telling.next_anywhere(false)?)?;
        let room = telling
            .next(true)
            .filter(|playing| playing.inside)
            .map(|playing| read(&playing))
            .transpose()?;
        let undecided = config
            .stories()
            .wish_of(&template_npc_id)
            .is_some_and(|wish| here.decision(&wish.id).is_none());
        npcs.push(VillageNpcView {
            romanized_name,
            hearts: friendship_xp / per_heart,
            friendship_xp,
            free,
            asks: free && undecided,
            within_reach: thorns::within_reach(&here.places, &slot_id),
            talk,
            room,
            clears: thorns::next(config, &here.places, &slot_id).map(|place| place.slot.clone()),
            story_hooks,
            last_visited_at,
            look,
            visits: visits::had(&visits, None),
            slot_id,
            role,
            personality_seed,
            contact_id,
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
            "SELECT id,region_id,template_id,name,kind,seed,language_id,variety_id,globe_lat,globe_lon,
                    flavor_json,created_at,last_visited_at,revision
             FROM villages WHERE learner_id=?1 AND archived=0
             ORDER BY last_visited_at DESC, id ASC",
        )?
        .query_map([learner], |r| {
            let region_id: String = r.get(1)?;
            let globe_lat: f64 = r.get(8)?;
            let globe_lon: f64 = r.get(9)?;
            let look = overland::look_for_place(config, &region_id, globe_lat, globe_lon);
            let time_zone = overland::time_zone_for_place(config, &region_id, globe_lon);
            Ok(VillageView {
                id: r.get(0)?,
                region_id,
                template_id: r.get(2)?,
                name: r.get(3)?,
                kind: r.get(4)?,
                seed: r.get(5)?,
                language_id: r.get(6)?,
                variety_id: r.get(7)?,
                globe_lat,
                globe_lon,
                look,
                time_zone,
                // These are read below, from the visits so far and from what stands open.
                difficulty: Difficulty::AbsoluteZero,
                next_difficulty: None,
                flavor: json(r, 10)?,
                created_at: r.get(11)?,
                last_visited_at: r.get(12)?,
                revision: r.get(13)?,
                awake: false,
                loosened: 0,
                wishes: Vec::new(),
                buildings: Vec::new(),
                npcs: Vec::new(),
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut language_levels: std::collections::HashMap<String, (Difficulty, Option<Difficulty>)> =
        std::collections::HashMap::new();
    for village in &mut villages {
        let here = Here::look(db, config, &village.id)?;
        village.buildings = read_buildings(db, &village.id, &here)?;
        village.awake = thorns::awake(&here.places);
        village.loosened = thorns::loosened(db, config, learner, &village.id)?;
        village.wishes = here
            .decided
            .iter()
            .map(|decision| WishView {
                id: decision.wish.clone(),
                option: decision.option.clone(),
            })
            .collect();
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
        village.npcs = read_npcs(db, config, village, &here)?;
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
        active_village_id: behavioral_state.active_village_id.clone(),
        villages: read_villages(db, &learner, config)?,
        inventory: read_inventory(db, &learner)?,
        recent_ledger: read_ledger(db, &learner)?,
        recent_deeds: deeds::recent(db, &learner)?,
        behavioral_state,
        overland: overland::read_overland_snapshot(db, &learner, config)?,
    })
}
