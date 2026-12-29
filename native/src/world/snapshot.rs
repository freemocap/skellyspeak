//! Reads the whole town game as one snapshot. Nothing here writes.
use super::guests::{self, GUEST};
use super::here::Here;
use super::scenes::{Ends, Message, Playing, Telling};
use super::*;
use crate::configuration::{Registry, world::LocationRole};
use crate::learning::learner::pacing::record::Spot;
use crate::model::{AppError, ErrorCode, Result};
use rusqlite::{Connection, OptionalExtension, Row, params, types::Type};
use serde::de::DeserializeOwned;
use std::collections::HashMap;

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
        ring_pace_days: 0,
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
    held: &Held<'_>,
    usual: Option<u32>,
) -> Result<TalkView> {
    let current = telling.current(playing.inside);
    let besides = current.map(|visit| visit.conversation.as_str());
    let open = current.is_some_and(|visit| visit.started);
    let now = match besides {
        Some(conversation) => pace::now(db, held.config, held.spot, Some(conversation))?,
        None => held.at_first.clone(),
    };
    let said = besides.map_or_else(
        || Ok(Vec::new()),
        |conversation| visits::said(db, conversation, None),
    )?;
    let first = visits::had(visits, besides) == 0;
    let ends = current.map(Ends::from).unwrap_or_default();
    // Whatever does not answer what was said is no help.
    let fits = |playing: &Playing<'_>, said: &[Message], ends| {
        now.level == Difficulty::AbsoluteZero
            || playing.keeps_to_story(said, ends, playing.written(&now.level, first).is_some())
    };
    let (mut answers, asks_for_wares) = playing.answers(&said, ends);
    if !fits(playing, &said, ends) {
        answers.clear();
    }
    // Once it is a whole one it can still be on screen, until the learner walks away.
    let last = current.or_else(|| telling.last(playing.inside));
    let onward = match last.filter(|visit| visit.onward) {
        Some(visit) => {
            let (said, ends) = (
                visits::said(db, &visit.conversation, None)?,
                Ends::from(visit),
            );
            let playing = telling.during(&visit.conversation)?;
            let answers = playing.answers(&said, ends).0;
            if fits(&playing, &said, ends) {
                answers
            } else {
                Vec::new()
            }
        }
        None => Vec::new(),
    };
    Ok(TalkView {
        scene: playing.scene.title.clone(),
        inside: playing.inside,
        shows: playing.scene.shows.clone(),
        first_line: playing
            .written(&now.level, first)
            .filter(|_| !open)
            .map(str::to_owned),
        answers,
        onward,
        wares: playing.wares.clone(),
        asks_for_wares,
        open,
        level: now.level,
        asks: now.asks,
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

/// How talks in a village are held, unless one that is going on is held differently.
struct Held<'a> {
    config: &'a Registry,
    spot: Spot<'a>,
    at_first: pace::Now,
}

fn read_npcs(
    db: &Connection,
    config: &Registry,
    village: &VillageView,
    here: &Here,
    held: &Held<'_>,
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
             FROM village_npcs WHERE village_id=?1 AND role<>?2 ORDER BY slot_id,id",
        )?
        .query_map([village.id.as_str(), GUEST], |r| {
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
        let who = visits::Who {
            role: &role,
            id: &template_npc_id,
            home: &slot_id,
        };
        let visits = contact_id.as_deref().map_or_else(
            || Ok(Vec::new()),
            |contact| visits::recorded(db, config, here, contact, who),
        )?;
        let telling = Telling::new(config, here, &template_npc_id, &slot_id, &visits)?;
        let free = own.is_some_and(|place| !place.closed());
        let read = |playing: &Playing<'_>| {
            let usual = free.then(|| visits::length(config, &role, Some(&playing.scene.id)));
            read_talk(db, &telling, playing, &visits, held, usual)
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
            guest: None,
            romanized_name,
            hearts: friendship_xp / per_heart,
            friendship_xp,
            free,
            asks: free && undecided,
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

/// Whoever sits at the tables of the café, from chair to chair. They are among the people of the village for as long as they
/// are there, whether they have been talked with or not.
fn read_guests(
    db: &Connection,
    config: &Registry,
    village: &VillageView,
    here: &Here,
    held: &Held<'_>,
) -> Result<Vec<VillageNpcView>> {
    let cafe = here
        .places
        .iter()
        .find(|place| place.role == LocationRole::Cafe);
    let Some(home) = cafe.map(|place| place.slot.as_str()) else {
        return Ok(Vec::new());
    };
    let per_heart = config.behavioral_shaping().growth.friendship_xp_per_heart;
    let there = here.guests.iter().filter(|guest| guest.seat.is_some());
    there
        .map(|guest| {
            let id = guests::id(&village.id, &guest.person);
            let met: Option<(Option<String>, u32, Option<String>)> = db
                .query_row(
                    "SELECT contact_id,friendship_xp,last_visited_at FROM village_npcs WHERE id=?1",
                    [&id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )
                .optional()?;
            let (contact_id, friendship_xp, last_visited_at) = met.unwrap_or_default();
            let who = visits::Who {
                role: GUEST,
                id: &guest.person,
                home,
            };
            let visits = contact_id.as_deref().map_or_else(
                || Ok(Vec::new()),
                |contact| visits::recorded(db, config, here, contact, who),
            )?;
            let telling = Telling::new(config, here, &guest.person, home, &visits)?;
            let playing = telling.next_anywhere(true)?;
            let usual = visits::length(config, GUEST, Some(&playing.scene.id));
            let talk = read_talk(db, &telling, &playing, &visits, held, Some(usual))?;
            Ok(VillageNpcView {
                slot_id: home.to_owned(),
                template_npc_id: guest.person.clone(),
                role: GUEST.to_owned(),
                guest: guest.view(),
                display_name: guest.name.clone(),
                romanized_name: guest.romanized_name.clone(),
                look: guest.look.clone(),
                personality_seed: String::new(),
                contact_id,
                friendship_xp,
                hearts: friendship_xp / per_heart,
                free: true,
                room: Some(talk.clone()),
                talk,
                asks: false,
                clears: None,
                story_hooks: Vec::new(),
                last_visited_at,
                visits: visits::had(&visits, None),
                id,
            })
        })
        .collect()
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
            let dossier = config.dossier_for_place(&region_id);
            let (template_id, flavor): (String, serde_json::Value) = (r.get(2)?, json(r, 10)?);
            let written = dossier.map(|d| d.setting);
            let setting = overland::setting::of_village(written, &template_id, &flavor);
            let indexical_props = dossier
                .filter(|d| !d.props.is_empty())
                .map(|d| {
                    d.props
                        .iter()
                        .map(|p| DossierPropView {
                            kind: p.kind,
                            slot_affinity: p.slot_affinity,
                            label: p.label.clone(),
                            local_label: p.local_label.clone(),
                            fact_id: p.fact_id.clone(),
                        })
                        .collect()
                });
            let time_zone = overland::time_zone_for_place(config, &region_id, globe_lon);
            Ok(VillageView {
                id: r.get(0)?,
                region_id,
                template_id,
                name: r.get(3)?,
                kind: r.get(4)?,
                seed: r.get(5)?,
                language_id: r.get(6)?,
                variety_id: r.get(7)?,
                globe_lat,
                globe_lon,
                look,
                setting,
                indexical_props,
                time_zone,
                // These are read below, from the visits so far and from what stands open.
                difficulty: Difficulty::AbsoluteZero,
                next_difficulty: None,
                pace: pace::PaceView::default(),
                flavor,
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
    // Villages where the same is spoken share all of this.
    let mut spoken: HashMap<(String, String), (pace::Now, Option<Difficulty>, pace::PaceView)> =
        HashMap::new();
    for village in &mut villages {
        let here = Here::look(db, config, &village.id)?;
        // What somebody at a sight talks about stands beside them. Out in the wild that is decided once, with the flag;
        // here everybody tells what has been told least, until they have begun.
        if here.kind == "sight" {
            let beside = here.homes.iter().filter_map(|home| {
                let story = super::scenes::outdoors(config, &here, home)?;
                Some((home.clone(), story.prop().into()))
            });
            let props: serde_json::Map<String, serde_json::Value> = beside.collect();
            if let Some(flavor) = village.flavor.as_object_mut() {
                flavor.insert("props".into(), props.into());
            }
        }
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
        let (language, variety) = (village.language_id.clone(), village.variety_id.clone());
        let spot = Spot {
            learner,
            language: &language,
            variety: &variety,
        };
        let key = (language.clone(), variety.clone());
        if !spoken.contains_key(&key) {
            let now = pace::at_first(db, config, spot)?;
            // Whoever is followed is not asked whether it may be harder: it gets harder.
            let next = if now.follows {
                None
            } else {
                levels::next(db, config, learner, &language, &now.level)?
            };
            spoken.insert(key.clone(), (now, next, pace::view(db, config, spot)?));
        }
        let (now, next, view) = spoken[&key].clone();
        village.difficulty = now.level.clone();
        village.next_difficulty = next;
        village.pace = view;
        let held = Held {
            config,
            spot,
            at_first: now,
        };
        let guests = read_guests(db, config, village, &here, &held)?;
        village.npcs = read_npcs(db, config, village, &here, &held)?;
        village.npcs.extend(guests);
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
