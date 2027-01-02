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

/// Deterministic, salience-ranked card/header line for a villager talk.
/// Keeps authored titles for real game mechanics (bramble rescue, village wishes, shop/café wares,
/// visiting café guests, outdoor props, first skeleton welcome, and cross-town friend referrals)
/// and replaces generic micro-chore titles (e.g. "{name} has a chair for you.") with live
/// SkellyNet activity or grounded role status.
fn card_scene(
    db: &Connection,
    npc_id: &str,
    villager_id: &str,
    playing: &Playing<'_>,
    said: &[Message],
) -> String {
    if playing.rescues()
        || playing.is_mechanical_opening(said)
        || playing.is_wish_scene()
        || playing.is_outdoors()
        || matches!(
            playing.scene.id.as_str(),
            "guide-arrival" | "arrive-greetings"
        )
    {
        return playing.scene.title.clone();
    }
    let has_post: bool = db
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM board_threads WHERE author_npc_id=?1 AND archived=0)",
            [npc_id],
            |r| r.get(0),
        )
        .unwrap_or(false);
    if has_post {
        return "{name} posted on SkellyNet.".to_owned();
    }
    match villager_id {
        "guide" => "{name} runs the welcome center.",
        "shopkeeper" => "{name} is minding the shop.",
        "greeter-neighbor" | "greeter_neighbor" => "{name} is out on the square.",
        "home-neighbor" | "home_neighbor" => "{name} is at home.",
        "barista" => "{name} is at the café.",
        "artisan" => "{name} is in the workshop.",
        "gardener" => "{name} is tending the garden.",
        _ => "{name} is around town.",
    }
    .to_owned()
}

/// One of the talks that can be had with somebody.
#[allow(clippy::too_many_arguments)]
fn read_talk(
    db: &Connection,
    npc_id: &str,
    villager_id: &str,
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
    // Only show static phrasebook chips when the talk is actually on a matching authored/mechanical beat.
    let fits = |playing: &Playing<'_>, said: &[Message], ends| {
        playing.keeps_to_story(said, ends, playing.written(&now.level, first).is_some())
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
        scene: card_scene(db, npc_id, villager_id, playing, &said),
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

type PaceCache = HashMap<(String, String), (pace::Now, Option<Difficulty>, pace::PaceView)>;

fn pace_for(
    db: &Connection,
    config: &Registry,
    learner: &str,
    language: &str,
    variety: &str,
    cache: &mut PaceCache,
) -> Result<(pace::Now, Option<Difficulty>, pace::PaceView)> {
    let key = (language.to_owned(), variety.to_owned());
    if let Some(entry) = cache.get(&key) {
        return Ok(entry.clone());
    }
    let spot = Spot {
        learner,
        language,
        variety,
    };
    let now = pace::at_first(db, config, spot)?;
    let next = if now.follows {
        None
    } else {
        levels::next(db, config, learner, language, &now.level)?
    };
    let view = pace::view(db, config, spot)?;
    cache.insert(key, (now.clone(), next.clone(), view.clone()));
    Ok((now, next, view))
}

fn npc_contacts_map(
    db: &Connection,
    npc_id: &str,
    fallback_contact: Option<&str>,
    village_language: &str,
) -> Result<HashMap<String, String>> {
    let mut map: HashMap<String, String> = db
        .prepare(
            "SELECT nc.language_id, nc.contact_id
             FROM village_npc_contacts nc
             JOIN contacts c ON c.id=nc.contact_id AND c.archived=0
             WHERE nc.npc_id=?1",
        )?
        .query_map([npc_id], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<_>>()?;
    if let Some(cid) = fallback_contact
        && !map.contains_key(village_language)
    {
        let active: bool = db.query_row(
            "SELECT EXISTS(SELECT 1 FROM contacts c JOIN personas p ON p.id=c.persona_id WHERE c.id=?1 AND c.archived=0 AND p.language_id=?2)",
            params![cid, village_language],
            |r| r.get(0),
        )?;
        if active {
            map.insert(village_language.to_owned(), cid.to_owned());
        }
    }
    Ok(map)
}

fn last_used_language(
    db: &Connection,
    npc_id: &str,
    spoken: &[(String, String)],
) -> Result<Option<String>> {
    let last: Option<String> = db
        .query_row(
            "SELECT c.language_id
             FROM conversations c
             WHERE c.archived=0
               AND (c.contact_id=(SELECT contact_id FROM village_npcs WHERE id=?1)
                    OR c.contact_id IN (SELECT nc.contact_id FROM village_npc_contacts nc WHERE nc.npc_id=?1))
               AND (EXISTS(SELECT 1 FROM turns WHERE conversation_id=c.id)
                    OR EXISTS(SELECT 1 FROM conversation_openings WHERE conversation_id=c.id))
             ORDER BY c.last_used DESC, c.id LIMIT 1",
            [npc_id],
            |r| r.get(0),
        )
        .optional()?;
    Ok(last.filter(|lang| spoken.iter().any(|(known, _)| known == lang)))
}

#[allow(clippy::too_many_arguments)]
fn read_spoken_languages(
    db: &Connection,
    config: &Registry,
    learner: &str,
    npc_id: &str,
    who: visits::Who<'_>,
    free: bool,
    is_guest: bool,
    spoken_pairs: &[(String, String)],
    contacts_map: &HashMap<String, String>,
    here: &mut Here,
    cache: &mut PaceCache,
) -> Result<(TalkView, Option<TalkView>, Vec<NpcLanguageView>, u32)> {
    let orig_lang = here.language.clone();
    let orig_var = here.variety.clone();
    let mut primary_talk: Option<TalkView> = None;
    let mut primary_room: Option<TalkView> = None;
    let mut views = Vec::with_capacity(spoken_pairs.len());
    let mut total_visits = 0u32;

    for (idx, (lang_id, var_id)) in spoken_pairs.iter().enumerate() {
        here.set_language(lang_id, var_id);
        let lang_contact = contacts_map.get(lang_id).map(String::as_str);
        let visits = lang_contact.map_or_else(
            || Ok(Vec::new()),
            |contact| visits::recorded(db, config, here, contact, who),
        )?;
        let lang_visits_count = visits::had(&visits, None);
        total_visits = total_visits.saturating_add(lang_visits_count);
        let (at_first, _, pace_view) = pace_for(db, config, learner, lang_id, var_id, cache)?;
        let held = Held {
            config,
            spot: Spot {
                learner,
                language: lang_id,
                variety: var_id,
            },
            at_first,
        };
        let telling = Telling::new(config, here, who.id, who.home, &visits)?;
        let (talk, room) = if is_guest {
            let playing = telling.next_anywhere(true)?;
            let usual = visits::length(config, GUEST, Some(&playing.scene.id));
            let talk = read_talk(
                db,
                npc_id,
                GUEST,
                &telling,
                &playing,
                &visits,
                &held,
                Some(usual),
            )?;
            (talk.clone(), Some(talk))
        } else {
            let read = |playing: &Playing<'_>| {
                let usual = free.then(|| visits::length(config, who.role, Some(&playing.scene.id)));
                read_talk(db, npc_id, who.id, &telling, playing, &visits, &held, usual)
            };
            let talk = read(&telling.next_anywhere(false)?)?;
            let room = telling
                .next(true)
                .filter(|playing| playing.inside)
                .map(|playing| read(&playing))
                .transpose()?;
            (talk, room)
        };
        views.push(NpcLanguageView {
            language_id: lang_id.clone(),
            variety_id: var_id.clone(),
            contact_id: lang_contact.map(str::to_owned),
            open: talk.open,
            room_open: room.as_ref().is_some_and(|r| r.open),
            level: talk.level.clone(),
            asks: talk.asks,
            room_level: room.as_ref().map(|r| r.level.clone()),
            room_asks: room.as_ref().map(|r| r.asks),
            first_line: talk.first_line.clone(),
            room_first_line: room.as_ref().and_then(|r| r.first_line.clone()),
            pace: pace_view,
            visits: lang_visits_count,
        });
        if idx == 0 {
            primary_talk = Some(talk);
            primary_room = room;
        }
    }
    here.set_language(&orig_lang, &orig_var);
    let talk = primary_talk.ok_or_else(|| {
        AppError::new(
            ErrorCode::Storage,
            format!("Villager '{npc_id}' has no spoken languages."),
        )
    })?;
    Ok((talk, primary_room, views, total_visits))
}

fn read_npcs(
    db: &Connection,
    config: &Registry,
    learner: &str,
    village: &VillageView,
    here: &mut Here,
    cache: &mut PaceCache,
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
    let spoken_pairs = villagers::spoken_languages(
        config,
        &village.language_id,
        &village.variety_id,
        village.globe_lat,
        village.globe_lon,
        here.icon.as_deref(),
        None,
    );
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
        let free = here.place(&slot_id).is_some_and(|place| !place.closed());
        let who = visits::Who {
            role: &role,
            id: &template_npc_id,
            home: &slot_id,
        };
        let contacts_map = npc_contacts_map(db, &id, contact_id.as_deref(), &village.language_id)?;
        let last_language_id = last_used_language(db, &id, &spoken_pairs)?;
        let (talk, room, spoken_languages, total_visits) = read_spoken_languages(
            db,
            config,
            learner,
            &id,
            who,
            free,
            false,
            &spoken_pairs,
            &contacts_map,
            here,
            cache,
        )?;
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
            visits: total_visits,
            spoken_languages,
            last_language_id,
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
    learner: &str,
    village: &VillageView,
    here: &mut Here,
    cache: &mut PaceCache,
) -> Result<Vec<VillageNpcView>> {
    let cafe = here
        .places
        .iter()
        .find(|place| place.role == LocationRole::Cafe);
    let Some(home) = cafe.map(|place| place.slot.clone()) else {
        return Ok(Vec::new());
    };
    let per_heart = config.behavioral_shaping().growth.friendship_xp_per_heart;
    let there: Vec<_> = here
        .guests
        .iter()
        .filter(|guest| guest.seat.is_some())
        .cloned()
        .collect();
    let mut out = Vec::with_capacity(there.len());
    for guest in there {
        let id = guests::id(&village.id, &guest.person);
        let met: Option<(Option<String>, u32, Option<String>)> = db
            .query_row(
                "SELECT contact_id,friendship_xp,last_visited_at FROM village_npcs WHERE id=?1",
                [&id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()?;
        let (contact_id, friendship_xp, last_visited_at) = met.unwrap_or_default();
        let spoken_pairs = villagers::spoken_languages(
            config,
            &village.language_id,
            &village.variety_id,
            village.globe_lat,
            village.globe_lon,
            here.icon.as_deref(),
            Some(&guest.region),
        );
        let contacts_map = npc_contacts_map(db, &id, contact_id.as_deref(), &village.language_id)?;
        let last_language_id = last_used_language(db, &id, &spoken_pairs)?;
        let who = visits::Who {
            role: GUEST,
            id: &guest.person,
            home: &home,
        };
        let (talk, room, spoken_languages, total_visits) = read_spoken_languages(
            db,
            config,
            learner,
            &id,
            who,
            true,
            true,
            &spoken_pairs,
            &contacts_map,
            here,
            cache,
        )?;
        out.push(VillageNpcView {
            slot_id: home.clone(),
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
            room,
            talk,
            asks: false,
            clears: None,
            story_hooks: Vec::new(),
            last_visited_at,
            visits: total_visits,
            spoken_languages,
            last_language_id,
            id,
        });
    }
    Ok(out)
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
    let mut spoken: PaceCache = HashMap::new();
    for village in &mut villages {
        let mut here = Here::look(db, config, &village.id)?;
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
        let (now, next, view) = pace_for(
            db,
            config,
            learner,
            &village.language_id,
            &village.variety_id,
            &mut spoken,
        )?;
        village.difficulty = now.level;
        village.next_difficulty = next;
        village.pace = view;
        let guests = read_guests(db, config, learner, village, &mut here, &mut spoken)?;
        village.npcs = read_npcs(db, config, learner, village, &mut here, &mut spoken)?;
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
