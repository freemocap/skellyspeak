//! Creating and visiting villages, and the learner's own town-game state.
use super::*;
use crate::configuration::Registry;
#[cfg(test)]
use crate::configuration::world::VILLAGE_NAME_MAX;
use crate::model::{AppError, ErrorCode, Result};
use rusqlite::{Connection, OptionalExtension, params};

pub fn world_catalog(config: &Registry) -> WorldCatalog {
    WorldCatalog {
        regions: config.world_regions().clone(),
        templates: config.village_templates().clone(),
        phrasebook: config.phrasebook().clone(),
        behavioral_shaping: config.behavioral_shaping().clone(),
        policy_hash: config.behavioral_shaping_hash(),
        places: overland::everywhere(config),
    }
}

pub(super) fn learner_id(db: &Connection) -> Result<String> {
    db.query_row("SELECT id FROM learner WHERE singleton=1", [], |r| r.get(0))
        .map_err(Into::into)
}

/// Brings the game up to date with what has happened since it was last looked at: lets thorns go
/// for what was understood, and pays for everything else that was practice.
pub fn open_world(db: &Connection, session_id: &str, config: &Registry) -> Result<WorldSnapshot> {
    settle_world(db, config)?;
    snapshot::read_world_snapshot(db, session_id, config)
}

/// Whatever has come about since somebody looked last.
pub fn settle_world(db: &Connection, config: &Registry) -> Result<()> {
    let learner = learner_id(db)?;
    villagers::settle_in(db, &learner, config)?;
    earnings::settle(db, &learner, config)?;
    overland::settle(db, &learner, config)?;
    atlas::settle_discoveries(db, &learner, config)?;
    Ok(())
}

fn ensure_behavioral_state(db: &Connection, learner: &str, config: &Registry) -> Result<()> {
    db.execute(
        "INSERT INTO behavioral_state(learner_id,policy_id,onboarding_step,ring_pace_days) VALUES(?1,?2,?3,0)
         ON CONFLICT(learner_id) DO NOTHING",
        params![
            learner,
            config.behavioral_shaping().policy_id,
            snapshot::first_onboarding_step(config)
        ],
    )?;
    Ok(())
}

/// Moves the arrival story on, but only from the steps it follows.
pub(super) fn advance_onboarding(
    db: &Connection,
    learner: &str,
    from: &[&str],
    to: &str,
) -> Result<()> {
    for step in from {
        db.execute(
            "UPDATE behavioral_state
             SET onboarding_step=?1,onboarding_completed=(?1='completed'),
                 last_active_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),
                 updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
             WHERE learner_id=?2 AND onboarding_step=?3",
            params![to, learner, step],
        )?;
    }
    Ok(())
}

/// Something was bought, which is the last of the first steps.
pub(super) fn shopped(db: &Connection, learner: &str) -> Result<()> {
    advance_onboarding(
        db,
        learner,
        &[
            "visit_welcome_center",
            "greet_neighbor",
            "visit_shop_and_buy",
        ],
        "completed",
    )
}

pub(super) fn village_exists(db: &Connection, learner: &str, village: &str) -> Result<()> {
    db.query_row(
        "SELECT 1 FROM villages WHERE id=?1 AND learner_id=?2 AND archived=0",
        params![village, learner],
        |_| Ok(()),
    )
    .optional()?
    .ok_or_else(|| AppError::new(ErrorCode::NotFound, "That village could not be found."))
}

/// The village the learner is in now.
pub(super) fn activate_village(
    db: &Connection,
    learner: &str,
    config: &Registry,
    village: &str,
) -> Result<()> {
    village_exists(db, learner, village)?;
    ensure_behavioral_state(db, learner, config)?;
    db.execute(
        "UPDATE villages SET last_visited_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?1",
        [village],
    )?;
    db.execute(
        "UPDATE behavioral_state
         SET active_village_id=?1,
             last_active_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),
             updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE learner_id=?2",
        params![village, learner],
    )?;
    Ok(())
}

#[cfg(test)]
/// Instantiates a new village from a curated declarative template and region seed.
/// Learners may override the region's default language and variety freely.
pub fn create_village(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    input: CreateVillageInput,
) -> Result<WorldSnapshot> {
    let region = config
        .world_regions()
        .region(&input.region_id)
        .ok_or_else(|| {
            AppError::new(
                ErrorCode::Validation,
                format!("Unknown world region '{}'.", input.region_id),
            )
        })?;
    let template_id = input
        .template_id
        .as_deref()
        .unwrap_or(&region.default_template);
    let template = config
        .village_templates()
        .template(template_id)
        .ok_or_else(|| {
            AppError::new(
                ErrorCode::Validation,
                format!("Unknown village template '{template_id}'."),
            )
        })?;
    let language_id = input
        .language_id
        .as_deref()
        .unwrap_or(&region.default_language);
    let language = config.language(language_id)?;
    let regions = config.world_regions();
    if !regions.open(&region.default_language) || !regions.open(language_id) {
        return Err(AppError::new(
            ErrorCode::Validation,
            "That place is not open yet.",
        ));
    }
    let variety_id = match input.variety_id.as_deref() {
        Some(v) => {
            if !language.varieties.iter().any(|item| item.id == v) {
                return Err(AppError::new(
                    ErrorCode::Validation,
                    format!("Variety '{v}' does not belong to language '{language_id}'."),
                ));
            }
            v.to_string()
        }
        None if language_id == region.default_language => region.default_variety.clone(),
        None => language.default_variety.clone(),
    };
    let name = input
        .name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(&region.label);
    if name.chars().count() > VILLAGE_NAME_MAX || name.chars().any(char::is_control) {
        return Err(AppError::new(
            ErrorCode::Validation,
            format!("A village name can be at most {VILLAGE_NAME_MAX} characters."),
        ));
    }
    let flavor = input
        .flavor
        .unwrap_or_else(|| serde_json::Value::Object(Default::default()));
    if !flavor.is_object() {
        return Err(AppError::new(
            ErrorCode::Validation,
            "Village flavor must be a JSON object.",
        ));
    }
    let learner = learner_id(db)?;
    let village_id = uuid::Uuid::new_v4().to_string();
    db.execute(
        "INSERT INTO villages(id,learner_id,region_id,template_id,name,language_id,variety_id,globe_lat,globe_lon,flavor_json)
         VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)",
        params![
            village_id,
            learner,
            region.id,
            template.id,
            name,
            language_id,
            variety_id,
            region.coordinates.lat,
            region.coordinates.lon,
            serde_json::to_string(&flavor)?,
        ],
    )?;
    villagers::settle_in(db, &learner, config)?;
    activate_village(db, &learner, config, &village_id)?;
    // Practice pays from the first village on.
    db.execute(
        "INSERT INTO practice_coins(learner_id,counted_from) VALUES(?1,strftime('%Y-%m-%dT%H:%M:%fZ','now'))
         ON CONFLICT(learner_id) DO NOTHING",
        [&learner],
    )?;
    let onboarding = &config.behavioral_shaping().onboarding;
    if onboarding.scripted_arrival_enabled && onboarding.starting_coins > 0 {
        // Once per learner, however many villages they start.
        earnings::record(
            db,
            &learner,
            config,
            earnings::Entry {
                village: Some(&village_id),
                delta: i64::from(onboarding.starting_coins),
                reason: "onboarding_stipend",
                source_kind: "village_arrival",
                source: "initial_arrival",
                details: serde_json::json!({ "regionId": region.id, "templateId": template.id }),
            },
        )?;
    }
    overland::settle(db, &learner, config)?;
    snapshot::read_world_snapshot(db, session_id, config)
}

pub fn set_active_village(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    village_id: &str,
) -> Result<WorldSnapshot> {
    let learner = learner_id(db)?;
    activate_village(db, &learner, config, village_id)?;
    snapshot::read_world_snapshot(db, session_id, config)
}
