//! The people of a village: who has moved in, what they are called, and the
//! ordinary conversation partner behind each of them.
use super::{OpenNpcConversationResult, snapshot};
use crate::configuration::Registry;
use crate::conversations::direction::{ConversationDirection, TimeReference, TopicChoice};
use crate::model::{
    AppError, Difficulty, ErrorCode, PersonaDetails, PracticeSettings, Preferences, Result,
};
use rusqlite::{Connection, OptionalExtension, params};
use uuid::Uuid;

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

/// Moves in everyone whose building stands, and keeps people nobody has talked
/// with in step with the authored content. A conversation fixes who they are.
/// Returns the villagers who just arrived.
pub(super) fn settle_in(db: &Connection, learner: &str, config: &Registry) -> Result<Vec<String>> {
    let mut arrived = Vec::new();
    for village in villages(db, learner)? {
        let template = config
            .village_templates()
            .template(&village.template_id)
            .ok_or_else(|| missing_content("village layout", &village.template_id))?;
        for npc in &template.starter_npcs {
            let tier: Option<u32> = db
                .query_row(
                    "SELECT tier FROM village_buildings WHERE village_id=?1 AND slot_id=?2",
                    params![village.id, npc.slot_id],
                    |r| r.get(0),
                )
                .optional()?;
            if tier.unwrap_or(0) == 0 {
                continue;
            }
            let resident = config
                .world_regions()
                .resident(
                    &village.region_id,
                    &village.language_id,
                    &village.variety_id,
                    &npc.id,
                )
                .ok_or_else(|| missing_content("anyone to play", &npc.id))?;
            let villager = config
                .village_templates()
                .villager(&npc.id)
                .ok_or_else(|| missing_content("villager role", &npc.id))?;
            let id = Uuid::new_v4().to_string();
            let moved_in = db.execute(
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
            if moved_in == 1 {
                arrived.push(id);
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
        }
    }
    Ok(arrived)
}

fn preferences(db: &Connection, learner: &str) -> Result<Preferences> {
    let raw: String = db.query_row(
        "SELECT preferences FROM learner WHERE id=?1",
        [learner],
        |r| r.get(0),
    )?;
    Ok(serde_json::from_str(&raw)?)
}

/// The level the learner last practised this language at, so meeting somebody new
/// does not start them over.
fn latest_difficulty(db: &Connection, language: &str) -> Result<Option<Difficulty>> {
    let raw: Option<String> = db
        .query_row(
            "SELECT s.settings FROM conversations c JOIN conversation_settings s ON s.conversation_id=c.id
             WHERE c.language_id=?1 ORDER BY c.last_used DESC,c.id LIMIT 1",
            [language],
            |r| r.get(0),
        )
        .optional()?;
    raw.map(|raw| Ok(serde_json::from_str::<PracticeSettings>(&raw)?.difficulty))
        .transpose()
}

struct Meeting {
    title: String,
    details: PersonaDetails,
    scene: String,
}

/// Who the villager is to the conversation, and what is going on as you walk up.
fn meeting(
    db: &Connection,
    config: &Registry,
    village: &Village,
    template_npc_id: &str,
    name: &str,
    personality: &str,
) -> Result<Meeting> {
    let templates = config.village_templates();
    let villager = templates
        .villager(template_npc_id)
        .ok_or_else(|| missing_content("villager role", template_npc_id))?;
    let region = config
        .world_regions()
        .region(&village.region_id)
        .ok_or_else(|| missing_content("region", &village.region_id))?;
    let resident = config
        .world_regions()
        .resident(
            &village.region_id,
            &village.language_id,
            &village.variety_id,
            template_npc_id,
        )
        .ok_or_else(|| missing_content("anyone to play", template_npc_id))?;
    let shop_tier: u32 = db.query_row(
        "SELECT COALESCE(MAX(tier),0) FROM village_buildings WHERE village_id=?1 AND archetype_id='shop'",
        [&village.id],
        |r| r.get(0),
    )?;
    let scene = templates.scene(villager, &village.name, shop_tier);
    let location = if village.name == region.label {
        region.label.clone()
    } else {
        format!("{}, {}", village.name, region.label)
    };
    Ok(Meeting {
        title: format!("{name} · {}", village.name),
        details: PersonaDetails {
            name: name.to_owned(),
            romanized_name: resident
                .romanized_name
                .clone()
                .filter(|_| resident.name == name),
            age: None,
            location,
            occupation: villager.occupation.clone(),
            background: format!("Lives among {}.", lower_first(&region.architecture_seed)),
            current_situation: scene.clone(),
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
        },
        scene,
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

/// Opens the ordinary conversation behind a villager, creating their partner the
/// first time. Until something has been said, the partner and scene keep following
/// the village: a shop that has grown since the last visit mentions its new stock.
pub fn open_npc_conversation(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    village_id: &str,
    npc_id: &str,
) -> Result<OpenNpcConversationResult> {
    let learner = super::store::learner_id(db)?;
    settle_in(db, &learner, config)?;
    let village = villages(db, &learner)?
        .into_iter()
        .find(|village| village.id == village_id)
        .ok_or_else(|| AppError::new(ErrorCode::NotFound, "That village could not be found."))?;
    let (template_npc_id, name, personality, contact): (String, String, String, Option<String>) =
        db.query_row(
            "SELECT template_npc_id,display_name,personality_seed,
                    (SELECT id FROM contacts WHERE id=village_npcs.contact_id AND archived=0)
             FROM village_npcs WHERE id=?1 AND village_id=?2",
            params![npc_id, village_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .optional()?
        .ok_or_else(|| AppError::new(ErrorCode::NotFound, "That villager could not be found."))?;
    let meeting = meeting(db, config, &village, &template_npc_id, &name, &personality)?;
    let contact_id = match contact {
        Some(contact) => contact,
        None => {
            let (_, contact) = crate::storage::store::create_persona(
                db,
                config,
                &learner,
                &village.language_id,
                meeting.details.clone(),
            )?;
            db.execute(
                "UPDATE village_npcs SET contact_id=?1 WHERE id=?2",
                params![contact, npc_id],
            )?;
            contact
        }
    };
    let latest: Option<(String, bool)> = db
        .query_row(
            "SELECT c.id,EXISTS(SELECT 1 FROM turns WHERE conversation_id=c.id)
                    OR EXISTS(SELECT 1 FROM conversation_openings WHERE conversation_id=c.id)
             FROM conversations c WHERE c.contact_id=?1 AND c.archived=0
             ORDER BY c.last_used DESC,c.id LIMIT 1",
            [&contact_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let (conversation_id, started) = match latest {
        Some((conversation, started)) => {
            if !started {
                refresh(db, config, &village, &contact_id, &conversation, &meeting)?;
            }
            (conversation, started)
        }
        None => {
            let mut settings =
                config.preference_defaults(&village.language_id, &preferences(db, &learner)?)?;
            settings.variety_id = village.variety_id.clone();
            settings.direction = direction(&meeting.scene);
            if let Some(difficulty) = latest_difficulty(db, &village.language_id)? {
                settings.difficulty = difficulty;
            }
            config.validate_settings(&village.language_id, &settings)?;
            let conversation = crate::storage::store::create_conversation(
                db,
                &contact_id,
                &village.language_id,
                &meeting.title,
                &settings,
            )?;
            (conversation, false)
        }
    };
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
        started,
    })
}

fn refresh(
    db: &Connection,
    config: &Registry,
    village: &Village,
    contact: &str,
    conversation: &str,
    meeting: &Meeting,
) -> Result<()> {
    crate::partners::persona::validate_for_language(
        &meeting.details,
        &config.language(&village.language_id)?,
    )?;
    db.execute(
        "UPDATE personas SET details=?1,revision=revision+1
         WHERE id=(SELECT persona_id FROM contacts WHERE id=?2) AND details<>?1",
        params![serde_json::to_string(&meeting.details)?, contact],
    )?;
    db.execute(
        "UPDATE conversations SET title=?1,revision=revision+1 WHERE id=?2 AND title<>?1",
        params![meeting.title, conversation],
    )?;
    let raw: String = db.query_row(
        "SELECT settings FROM conversation_settings WHERE conversation_id=?1",
        [conversation],
        |r| r.get(0),
    )?;
    let mut settings: PracticeSettings = serde_json::from_str(&raw)?;
    settings.direction = direction(&meeting.scene);
    db.execute(
        "UPDATE conversation_settings SET settings=?1,revision=revision+1
         WHERE conversation_id=?2 AND settings<>?1",
        params![serde_json::to_string(&settings)?, conversation],
    )?;
    Ok(())
}
