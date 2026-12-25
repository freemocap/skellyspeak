//! The people of a village: who has moved in, what they are called, and the
//! ordinary conversation partner behind each of them.
use super::here::Here;
use super::scenes::Telling;
use super::{OpenNpcConversationResult, snapshot, thorns, visits};
use crate::configuration::{Registry, SPEECH_VOICE, world::LocationRole, world_look::Resident};
use crate::conversations::direction::{ConversationDirection, TimeReference, TopicChoice};
use crate::model::{
    AppError, Difficulty, ErrorCode, HelpAmount, PersonaDetails, PracticeSettings, Preferences,
    Result,
};
use rusqlite::{Connection, OptionalExtension, params};
use uuid::Uuid;

/// The longest title a conversation can be renamed or archived under.
const CONVERSATION_TITLE_MAX: usize = 100;

struct Village {
    id: String,
    region_id: String,
    template_id: String,
    name: String,
    language_id: String,
    variety_id: String,
}

fn villages(db: &Connection, learner: &str) -> Result<Vec<Village>> {
    Ok(db
        .prepare(
            "SELECT id,region_id,template_id,name,language_id,variety_id
             FROM villages WHERE learner_id=?1 AND archived=0",
        )?
        .query_map([learner], |r| {
            Ok(Village {
                id: r.get(0)?,
                region_id: r.get(1)?,
                template_id: r.get(2)?,
                name: r.get(3)?,
                language_id: r.get(4)?,
                variety_id: r.get(5)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?)
}

fn missing_content(kind: &str, id: &str) -> AppError {
    AppError::new(
        ErrorCode::Storage,
        format!("The bundled content no longer includes {kind} '{id}'."),
    )
}

/// Who plays this role in this village.
fn resident<'a>(
    config: &'a Registry,
    village: &Village,
    template_npc_id: &str,
) -> Result<&'a Resident> {
    config
        .world_regions()
        .resident(
            &village.region_id,
            &village.language_id,
            &village.variety_id,
            template_npc_id,
        )
        .ok_or_else(|| missing_content("anyone to play", template_npc_id))
}

/// Lays out every place the village's layout has, puts everybody where they belong, and keeps
/// people nobody has talked with in step with the authored content. A conversation fixes who
/// they are. Only the welcome center starts out open; whoever belongs elsewhere is stuck there
/// until the thorns let go.
pub(super) fn settle_in(db: &Connection, learner: &str, config: &Registry) -> Result<()> {
    use std::collections::HashMap;
    for village in villages(db, learner)? {
        let template = config
            .village_templates()
            .template(&village.template_id)
            .ok_or_else(|| missing_content("village layout", &village.template_id))?;
        let mut building_tiers: HashMap<String, u32> = db
            .prepare("SELECT slot_id,tier FROM village_buildings WHERE village_id=?1")?
            .query_map([&village.id], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, u32>(1)?))
            })?
            .collect::<rusqlite::Result<HashMap<_, _>>>()?;
        for slot in &template.layout_slots {
            if building_tiers.contains_key(&slot.slot_id) {
                continue;
            }
            let place = config.village_templates().archetype(&slot.archetype_id);
            let open = place.is_some_and(|place| place.role == LocationRole::Welcome);
            db.execute(
                "INSERT INTO village_buildings(village_id,slot_id,archetype_id,tier)
                 VALUES(?1,?2,?3,?4) ON CONFLICT(village_id,slot_id) DO NOTHING",
                params![village.id, slot.slot_id, slot.archetype_id, u32::from(open)],
            )?;
            building_tiers.insert(slot.slot_id.clone(), u32::from(open));
        }
        let existing_npcs: HashMap<String, (String, String, String)> = db
            .prepare(
                "SELECT template_npc_id,role,display_name,personality_seed
                 FROM village_npcs WHERE village_id=?1",
            )?
            .query_map([&village.id], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    (
                        r.get::<_, String>(1)?,
                        r.get::<_, String>(2)?,
                        r.get::<_, String>(3)?,
                    ),
                ))
            })?
            .collect::<rusqlite::Result<HashMap<_, _>>>()?;
        for npc in &template.starter_npcs {
            let resident = resident(config, &village, &npc.id)?;
            let villager = config
                .village_templates()
                .villager(&npc.id)
                .ok_or_else(|| missing_content("villager role", &npc.id))?;
            if let Some((role, display_name, personality_seed)) = existing_npcs.get(&npc.id) {
                if role == &villager.role
                    && display_name == &resident.name
                    && personality_seed == &npc.personality_seed
                {
                    continue;
                }
                db.execute(
                    "UPDATE village_npcs SET role=?1,display_name=?2,personality_seed=?3
                     WHERE village_id=?4 AND template_npc_id=?5
                       AND (role<>?1 OR display_name<>?2 OR personality_seed<>?3)
                       AND NOT EXISTS(
                         SELECT 1 FROM conversations c WHERE c.contact_id=village_npcs.contact_id
                           AND (EXISTS(SELECT 1 FROM turns WHERE conversation_id=c.id)
                             OR EXISTS(SELECT 1 FROM conversation_openings WHERE conversation_id=c.id)))",
                    params![
                        villager.role,
                        resident.name,
                        npc.personality_seed,
                        village.id,
                        npc.id,
                    ],
                )?;
                continue;
            }
            let id = Uuid::new_v4().to_string();
            let _ = db.execute(
                "INSERT INTO village_npcs(id,village_id,slot_id,template_npc_id,role,display_name,personality_seed)
                 VALUES(?1,?2,?3,?4,?5,?6,?7) ON CONFLICT(village_id,template_npc_id) DO NOTHING",
                params![
                    id,
                    village.id,
                    npc.slot_id,
                    npc.id,
                    villager.role,
                    resident.name,
                    npc.personality_seed,
                ],
            )?;
        }
    }
    Ok(())
}

fn preferences(db: &Connection, learner: &str) -> Result<Preferences> {
    let raw: String = db.query_row(
        "SELECT preferences FROM learner WHERE id=?1",
        [learner],
        |r| r.get(0),
    )?;
    Ok(serde_json::from_str(&raw)?)
}

/// The settings of the conversation last held in a language.
fn practice(db: &Connection, language: &str) -> Result<Option<PracticeSettings>> {
    let raw: Option<String> = db
        .query_row(
            "SELECT s.settings FROM conversations c
             JOIN conversation_settings s ON s.conversation_id=c.id
             WHERE c.language_id=?1 ORDER BY c.last_used DESC,c.id LIMIT 1",
            [language],
            |r| r.get(0),
        )
        .optional()?;
    raw.map(|raw| Ok(serde_json::from_str(&raw)?)).transpose()
}

/// Whether the learner has said anything in a language yet.
fn has_spoken(db: &Connection, language: &str) -> Result<bool> {
    Ok(db.query_row(
        "SELECT EXISTS(SELECT 1 FROM messages m JOIN conversations c ON c.id=m.conversation_id
         WHERE c.language_id=?1 AND m.role='user')",
        [language],
        |r| r.get(0),
    )?)
}

/// How the learner practises a language now: the way they last did, so meeting somebody
/// new does not start them over. The very first conversation starts from zero, whoever it
/// is with. Setup leaves an empty chat behind, so having one says nothing: a newcomer has
/// not spoken and has not chosen a level either. Until something has been said, the words
/// stand by themselves; each kind of help with them is one press away.
fn usual(
    db: &Connection,
    config: &Registry,
    learner: &str,
    language: &str,
) -> Result<PracticeSettings> {
    let defaults = config.preference_defaults(language, &preferences(db, learner)?)?;
    let last = practice(db, language)?;
    let spoken = has_spoken(db, language)?;
    let newcomer = !spoken
        && last
            .as_ref()
            .is_none_or(|last| last.difficulty == defaults.difficulty);
    let mut usual = match last {
        Some(last) => PracticeSettings {
            explanation_language: defaults.explanation_language,
            explanation_variety_id: defaults.explanation_variety_id,
            speech_voice: defaults.speech_voice,
            ..last
        },
        None => defaults,
    };
    if newcomer {
        usual.difficulty = Difficulty::AbsoluteZero;
        usual.composing_help = HelpAmount::Generous;
    }
    if !spoken {
        usual.translation = false;
        usual.pronunciation = false;
        usual.romanization = false;
    }
    Ok(usual)
}

/// The level the learner is at in a language, which goes along to everybody who speaks it.
pub(super) fn level(
    db: &Connection,
    config: &Registry,
    learner: &str,
    language: &str,
) -> Result<Difficulty> {
    Ok(usual(db, config, learner, language)?.difficulty)
}

/// How a new visit is set up.
fn settings(
    db: &Connection,
    config: &Registry,
    learner: &str,
    village: &Village,
    voice: &str,
    scene: &str,
) -> Result<PracticeSettings> {
    let mut settings = usual(db, config, learner, &village.language_id)?;
    settings.speech_voice = voice.to_owned();
    settings.variety_id = village.variety_id.clone();
    settings.direction = direction(scene);
    config.validate_settings(&village.language_id, &settings)?;
    Ok(settings)
}

/// Who the villager is to a conversation, whatever is going on at the moment.
fn details(
    config: &Registry,
    village: &Village,
    template_npc_id: &str,
    name: &str,
    personality: &str,
) -> Result<PersonaDetails> {
    let villager = config
        .village_templates()
        .villager(template_npc_id)
        .ok_or_else(|| missing_content("villager role", template_npc_id))?;
    let region = config
        .world_regions()
        .region(&village.region_id)
        .ok_or_else(|| missing_content("region", &village.region_id))?;
    let resident = resident(config, village, template_npc_id)?;
    Ok(PersonaDetails {
        name: name.to_owned(),
        romanized_name: resident
            .romanized_name
            .clone()
            .filter(|_| resident.name == name),
        age: None,
        location: if village.name == region.label {
            region.label.clone()
        } else {
            format!("{}, {}", village.name, region.label)
        },
        occupation: villager.occupation.clone(),
        background: format!("Lives among {}.", lower_first(&region.architecture_seed)),
        // Each visit brings its own scene.
        current_situation: String::new(),
        interests: region
            .local_flavor_tags
            .iter()
            .map(|tag| tag.replace('_', " "))
            .collect(),
        opinions: vec![],
        interesting_facts: vec![],
        favorite_books: vec![],
        favorite_movies: vec![],
        manner: personality.to_owned(),
        quirks: vec![],
        vibe: villager.vibe.clone(),
    })
}

fn lower_first(text: &str) -> String {
    let mut letters = text.chars();
    letters.next().map_or_else(String::new, |first| {
        first.to_lowercase().collect::<String>() + letters.as_str()
    })
}

fn direction(scene: &str) -> ConversationDirection {
    ConversationDirection {
        topic: Some(TopicChoice::Custom {
            text: scene.to_owned(),
        }),
        time_reference: TimeReference::Any,
        use_persona_details: true,
    }
}

/// Who it is with and where, and from the second visit on, which one it is.
fn title(name: &str, village: &str, earlier: u32) -> String {
    let which = match earlier {
        0 => String::new(),
        _ => format!(" ({})", earlier + 1),
    };
    let place = CONVERSATION_TITLE_MAX.saturating_sub(which.chars().count());
    let mut title: String = format!("{name} · {village}").chars().take(place).collect();
    title.push_str(&which);
    title
}

/// Walks up to a villager. A visit that is not over carries on; otherwise a new one
/// begins, with the partner the villager has always been. Until something has been said
/// the scene keeps following the village: a shop that has grown since the last look
/// mentions its new stock. Either way it is held at the level the learner is at, or at
/// the one they ask for here. `inside` is where the learner is: in the villager's room, where they
/// talk about what is in there, or outside. Whoever has nothing to talk about there is talked with
/// at the other place.
pub fn open_npc_conversation(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    village_id: &str,
    npc_id: &str,
    inside: bool,
    difficulty: Option<Difficulty>,
) -> Result<OpenNpcConversationResult> {
    let learner = super::store::learner_id(db)?;
    settle_in(db, &learner, config)?;
    let village = villages(db, &learner)?
        .into_iter()
        .find(|village| village.id == village_id)
        .ok_or_else(|| AppError::new(ErrorCode::NotFound, "That village could not be found."))?;
    let (template_npc_id, role, name, personality, home, contact): (
        String,
        String,
        String,
        String,
        String,
        Option<String>,
    ) = db
        .query_row(
            "SELECT template_npc_id,role,display_name,personality_seed,slot_id,
                    (SELECT id FROM contacts WHERE id=village_npcs.contact_id AND archived=0)
             FROM village_npcs WHERE id=?1 AND village_id=?2",
            params![npc_id, village_id],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                ))
            },
        )
        .optional()?
        .ok_or_else(|| AppError::new(ErrorCode::NotFound, "That villager could not be found."))?;
    let here = Here::look(db, config, village_id)?;
    if !thorns::within_reach(&here.places, &home) {
        return Err(AppError::new(
            ErrorCode::Validation,
            "There are too many thorns between you.",
        ));
    }
    let details = details(config, &village, &template_npc_id, &name, &personality)?;
    let voice = resident(config, &village, &template_npc_id)?
        .voice
        .as_deref()
        .unwrap_or(SPEECH_VOICE);
    let contact_id = match contact {
        Some(contact) => contact,
        None => {
            let (_, contact) = crate::storage::store::create_persona(
                db,
                config,
                &learner,
                &village.language_id,
                details.clone(),
            )?;
            db.execute(
                "UPDATE village_npcs SET contact_id=?1 WHERE id=?2",
                params![contact, npc_id],
            )?;
            contact
        }
    };
    let visits = visits::recorded(db, config, &contact_id, &role, here.place(&home))?;
    let telling = Telling::new(config, &here, &template_npc_id, &home, &visits)?;
    let playing = telling.next_anywhere(inside)?;
    let inside = playing.inside;
    let current = telling.current(inside);
    let earlier = visits::had(&visits, current.map(|visit| visit.conversation.as_str()));
    let shop = here
        .places
        .iter()
        .find(|place| place.role == LocationRole::Shop)
        .map_or(0, |place| place.tier);
    let policy = config.behavioral_shaping();
    let scene = playing.scene.told(
        config.village_templates(),
        config.phrasebook(),
        &village.name,
        shop,
        |price| policy.effective_shop_price(price, true),
    );
    let title = title(&name, &village.name, earlier);
    let difficulty = match difficulty {
        Some(chosen) => chosen,
        None => level(db, config, &learner, &village.language_id)?,
    };
    let (conversation_id, started) = match current {
        Some(visit) => {
            if !visit.started && earlier == 0 {
                update_partner(db, config, &village, &contact_id, &details)?;
            }
            update_visit(db, &village, visit, &title, &scene, voice, difficulty)?;
            (visit.conversation.clone(), visit.started)
        }
        None => {
            let settings = PracticeSettings {
                difficulty,
                ..settings(db, config, &learner, &village, voice, &scene)?
            };
            let conversation = crate::storage::store::create_conversation(
                db,
                &contact_id,
                &village.language_id,
                &title,
                &settings,
            )?;
            (conversation, false)
        }
    };
    if !started {
        visits::settle_on(db, &conversation_id, &playing.scene.id, inside)?;
    }
    db.execute(
        "UPDATE village_npcs SET last_visited_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?1",
        [npc_id],
    )?;
    super::store::activate_village(db, &learner, config, village_id)?;
    Ok(OpenNpcConversationResult {
        snapshot: snapshot::read_world_snapshot(db, session_id, config)?,
        conversation_id,
        contact_id,
        npc_id: npc_id.to_string(),
        language_id: village.language_id,
        variety_id: village.variety_id,
        inside,
        started,
    })
}

fn update_partner(
    db: &Connection,
    config: &Registry,
    village: &Village,
    contact: &str,
    details: &PersonaDetails,
) -> Result<()> {
    crate::partners::persona::validate_for_language(
        details,
        &config.language(&village.language_id)?,
    )?;
    db.execute(
        "UPDATE personas SET details=?1,revision=revision+1
         WHERE id=(SELECT persona_id FROM contacts WHERE id=?2) AND details<>?1",
        params![serde_json::to_string(details)?, contact],
    )?;
    Ok(())
}

/// Walking up to somebody again. What a visit is about is settled by its first words;
/// until then it follows the authored content. Its people go on speaking the way their
/// village does, whichever variety has been chosen for the open chat in the meantime, and
/// a level reached with somebody else is not lost by coming back to them.
fn update_visit(
    db: &Connection,
    village: &Village,
    visit: &visits::Recorded,
    title: &str,
    scene: &str,
    voice: &str,
    difficulty: Difficulty,
) -> Result<()> {
    let raw: String = db.query_row(
        "SELECT settings FROM conversation_settings WHERE conversation_id=?1",
        [&visit.conversation],
        |r| r.get(0),
    )?;
    let mut settings: PracticeSettings = serde_json::from_str(&raw)?;
    settings.variety_id = village.variety_id.clone();
    settings.speech_voice = voice.to_owned();
    settings.difficulty = difficulty;
    if !visit.started {
        settings.direction = direction(scene);
        db.execute(
            "UPDATE conversations SET title=?1,revision=revision+1 WHERE id=?2 AND title<>?1",
            params![title, visit.conversation],
        )?;
    }
    db.execute(
        "UPDATE conversation_settings SET settings=?1,revision=revision+1
         WHERE conversation_id=?2 AND settings<>?1",
        params![serde_json::to_string(&settings)?, visit.conversation],
    )?;
    Ok(())
}
