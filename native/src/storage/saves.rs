//! Multi-save workspace catalog and app-level settings synchronization.
//!
//! Each save owns an isolated workspace directory (`saves/<id>/skellyspeak.sqlite3`
//! plus its own `drill-audio/` and `migration-backups/`), while an existing single-file
//! workspace at the app data root is adopted in place without moving database files.
//! Credentials, AI routing/models, and device/display preferences are shared at app
//! level in `app-settings.json` and synced into whichever save is open.

use crate::learning::rewards::reward_settings::RewardSettings;
use crate::model::*;
use crate::storage::store::{Store, WORKSPACE_FILE, prepare_private_directory};
use rusqlite::{Connection, OpenFlags, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::io::Write;
use std::path::{Path, PathBuf};
use ts_rs::TS;
use uuid::Uuid;

pub(crate) const MANIFEST_FILE: &str = "saves.json";
pub(crate) const APP_SETTINGS_FILE: &str = "app-settings.json";
pub(crate) const SAVES_DIR: &str = "saves";
const NAME_MAX: usize = 60;

#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SaveSlot {
    pub id: String,
    pub name: String,
    pub active: bool,
    pub created_at: String,
    pub last_played_at: String,
    pub villages: u32,
    #[ts(type = "number")]
    pub coins: i64,
    pub languages: Vec<String>,
    pub started: bool,
    pub current_village: Option<String>,
    pub unreadable: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SaveList {
    pub active_id: String,
    pub saves: Vec<SaveSlot>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub(crate) enum SaveLocation {
    /// Pre-existing single-file workspace adopted in place at the app data root.
    Root,
    /// Isolated folder under `saves/<id>/`.
    Folder,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SaveRecord {
    pub id: String,
    pub name: String,
    pub location: SaveLocation,
    pub created_at: String,
    pub last_played_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SaveManifest {
    pub version: u32,
    pub active_id: String,
    pub saves: Vec<SaveRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AppAiConfig {
    pub standard_model: String,
    pub fast_model: String,
    pub audio_settings: String,
    pub paused: bool,
    pub route: String,
    pub hosted_credential_id: Option<String>,
    pub hosted_email: String,
    pub custom_credential_id: Option<String>,
    pub custom_config: String,
    pub assessment_adapter: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AppPreferences {
    pub execution: crate::configuration::execution::ExecutionPreferences,
    pub theme: Theme,
    pub appearance: crate::configuration::appearance::AppearancePreferences,
    pub explanation_language: String,
    pub explanation_variety_id: String,
    pub interface_locale: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub script_scales: Option<BTreeMap<String, f64>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub voice_speeds: Option<BTreeMap<String, f64>>,
    pub text_size: u16,
    pub text_spacing: u8,
    pub high_contrast: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AppSettings {
    pub version: u32,
    pub ai_config: AppAiConfig,
    pub reward_settings: RewardSettings,
    pub voice_playback_rate: f64,
    pub microphone_device: Option<String>,
    pub preferences: AppPreferences,
}

fn storage_error(message: impl Into<String>) -> AppError {
    AppError::new(ErrorCode::Storage, message.into())
}

fn validation_error(message: impl Into<String>) -> AppError {
    AppError::new(ErrorCode::Validation, message.into())
}

pub(crate) fn now_rfc3339() -> String {
    let duration = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default();
    let total_secs = duration.as_secs() as i64;
    let millis = duration.subsec_millis();
    let days = total_secs.div_euclid(86_400);
    let secs_of_day = total_secs.rem_euclid(86_400);
    let hour = secs_of_day / 3600;
    let minute = (secs_of_day % 3600) / 60;
    let second = secs_of_day % 60;
    // Howard Hinnant's civil-from-days algorithm (UTC proleptic Gregorian).
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = y + if month <= 2 { 1 } else { 0 };
    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}.{millis:03}Z")
}

pub(crate) fn validate_save_name(raw: &str) -> Result<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.chars().count() > NAME_MAX
        || trimmed.chars().any(|c| c.is_control())
    {
        return Err(validation_error(format!(
            "Save name must be 1 to {NAME_MAX} characters."
        )));
    }
    Ok(trimmed.to_owned())
}

fn write_atomic(path: &Path, bytes: &[u8]) -> Result<()> {
    let parent = path
        .parent()
        .ok_or_else(|| storage_error("Invalid file destination."))?;
    prepare_private_directory(parent)
        .map_err(|e| storage_error(format!("Could not prepare directory: {e}")))?;
    let temporary = parent.join(format!(
        ".{}.{}.tmp",
        path.file_name().and_then(|n| n.to_str()).unwrap_or("file"),
        Uuid::new_v4()
    ));
    let write = (|| -> std::io::Result<()> {
        let mut options = std::fs::OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut file = options.open(&temporary)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        std::fs::rename(&temporary, path)
    })();
    if let Err(error) = write {
        let _ = std::fs::remove_file(&temporary);
        return Err(storage_error(format!(
            "Could not save {}: {error}",
            path.file_name().and_then(|n| n.to_str()).unwrap_or("file")
        )));
    }
    Ok(())
}

impl SaveRecord {
    pub(crate) fn directory(&self, root: &Path) -> PathBuf {
        match self.location {
            SaveLocation::Root => root.to_path_buf(),
            SaveLocation::Folder => root.join(SAVES_DIR).join(&self.id),
        }
    }

    pub(crate) fn db_path(&self, root: &Path) -> PathBuf {
        self.directory(root).join(WORKSPACE_FILE)
    }
}

impl SaveManifest {
    pub(crate) fn path(root: &Path) -> PathBuf {
        root.join(MANIFEST_FILE)
    }

    pub(crate) fn load_or_init(root: &Path) -> Result<Self> {
        let path = Self::path(root);
        match std::fs::read_to_string(&path) {
            Ok(raw) => {
                let mut manifest: Self = serde_json::from_str(&raw)
                    .map_err(|e| storage_error(format!("Could not read save index: {e}")))?;
                if manifest.version != 1 || manifest.saves.is_empty() {
                    return Err(storage_error("Save index is invalid."));
                }
                for save in &manifest.saves {
                    Uuid::parse_str(&save.id)
                        .map_err(|_| storage_error("Save index contains an invalid save ID."))?;
                }
                if !manifest.saves.iter().any(|s| s.id == manifest.active_id) {
                    manifest.active_id = manifest.saves[0].id.clone();
                    manifest.write(root)?;
                }
                Ok(manifest)
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                let now = now_rfc3339();
                let location = if root.join(WORKSPACE_FILE).exists() {
                    SaveLocation::Root
                } else {
                    SaveLocation::Folder
                };
                let id = Uuid::new_v4().to_string();
                let manifest = Self {
                    version: 1,
                    active_id: id.clone(),
                    saves: vec![SaveRecord {
                        id,
                        name: "Save 1".into(),
                        location,
                        created_at: now.clone(),
                        last_played_at: now,
                    }],
                };
                manifest.write(root)?;
                Ok(manifest)
            }
            Err(error) => Err(storage_error(format!("Could not read save index: {error}"))),
        }
    }

    pub(crate) fn write(&self, root: &Path) -> Result<()> {
        let bytes = serde_json::to_vec_pretty(self)?;
        write_atomic(&Self::path(root), &bytes)
    }

    pub(crate) fn active(&self) -> Result<&SaveRecord> {
        self.saves
            .iter()
            .find(|s| s.id == self.active_id)
            .ok_or_else(|| storage_error("Active save is missing from the save index."))
    }

    pub(crate) fn find(&self, id: &str) -> Result<&SaveRecord> {
        self.saves
            .iter()
            .find(|s| s.id == id)
            .ok_or_else(|| AppError::new(ErrorCode::NotFound, "Save not found."))
    }

    pub(crate) fn next_default_name(&self) -> String {
        let mut n = self.saves.len() + 1;
        loop {
            let candidate = format!("Save {n}");
            if !self
                .saves
                .iter()
                .any(|s| s.name.eq_ignore_ascii_case(&candidate))
            {
                return candidate;
            }
            n += 1;
        }
    }

    pub(crate) fn create(&mut self, root: &Path, name: Option<&str>) -> Result<SaveRecord> {
        let name = match name {
            Some(raw) if !raw.trim().is_empty() => validate_save_name(raw)?,
            _ => self.next_default_name(),
        };
        let now = now_rfc3339();
        let record = SaveRecord {
            id: Uuid::new_v4().to_string(),
            name,
            location: SaveLocation::Folder,
            created_at: now.clone(),
            last_played_at: now,
        };
        prepare_private_directory(&record.directory(root))
            .map_err(|e| storage_error(format!("Could not create save folder: {e}")))?;
        self.active_id = record.id.clone();
        self.saves.push(record.clone());
        self.write(root)?;
        Ok(record)
    }

    pub(crate) fn rename(&mut self, root: &Path, id: &str, name: &str) -> Result<()> {
        let name = validate_save_name(name)?;
        let entry = self
            .saves
            .iter_mut()
            .find(|s| s.id == id)
            .ok_or_else(|| AppError::new(ErrorCode::NotFound, "Save not found."))?;
        entry.name = name;
        self.write(root)
    }

    pub(crate) fn touch_active(&mut self, root: &Path, id: &str) -> Result<SaveRecord> {
        let now = now_rfc3339();
        let record = {
            let entry = self
                .saves
                .iter_mut()
                .find(|s| s.id == id)
                .ok_or_else(|| AppError::new(ErrorCode::NotFound, "Save not found."))?;
            entry.last_played_at = now;
            entry.clone()
        };
        self.active_id = record.id.clone();
        self.write(root)?;
        Ok(record)
    }

    /// Removes a save record and returns the removed record plus the fallback active ID if the active save was deleted.
    pub(crate) fn remove(&mut self, root: &Path, id: &str) -> Result<(SaveRecord, Option<String>)> {
        if self.saves.len() <= 1 {
            return Err(validation_error(
                "Create another save before deleting the last one.",
            ));
        }
        let index = self
            .saves
            .iter()
            .position(|s| s.id == id)
            .ok_or_else(|| AppError::new(ErrorCode::NotFound, "Save not found."))?;
        let removed = self.saves.remove(index);
        let switched_to = if self.active_id == id {
            let next = self
                .saves
                .iter()
                .max_by(|a, b| a.last_played_at.cmp(&b.last_played_at))
                .expect("at least one save remains")
                .id
                .clone();
            self.active_id = next.clone();
            Some(next)
        } else {
            None
        };
        self.write(root)?;
        Ok((removed, switched_to))
    }
}

/// Removes the database and sidecars for a deleted save without touching shared app files.
pub(crate) fn remove_save_files(root: &Path, record: &SaveRecord) -> Result<()> {
    match record.location {
        SaveLocation::Folder => {
            let dir = record.directory(root);
            match std::fs::remove_dir_all(&dir) {
                Ok(()) => Ok(()),
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
                Err(error) => Err(storage_error(format!(
                    "Could not delete save files: {error}"
                ))),
            }
        }
        SaveLocation::Root => {
            for suffix in ["", "-wal", "-shm", "-journal"] {
                let path = root.join(format!("{WORKSPACE_FILE}{suffix}"));
                match std::fs::remove_file(&path) {
                    Ok(()) => {}
                    Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
                    Err(error) => {
                        return Err(storage_error(format!(
                            "Could not delete save file: {error}"
                        )));
                    }
                }
            }
            for folder in ["drill-audio", "migration-backups"] {
                let path = root.join(folder);
                match std::fs::remove_dir_all(&path) {
                    Ok(()) => {}
                    Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
                    Err(error) => {
                        return Err(storage_error(format!(
                            "Could not delete save data: {error}"
                        )));
                    }
                }
            }
            Ok(())
        }
    }
}

struct DbSummary {
    villages: u32,
    coins: i64,
    languages: Vec<String>,
    started: bool,
    current_village: Option<String>,
}

fn summarize_connection(db: &Connection) -> Result<DbSummary> {
    let preferences_json: String = db.query_row(
        "SELECT preferences FROM learner WHERE singleton=1",
        [],
        |r| r.get(0),
    )?;
    let preferences: Preferences = serde_json::from_str(&preferences_json)?;
    let started = !preferences.onboarding_required;

    let mut languages: Vec<String> = preferences.my_languages.clone();
    let has_villages: bool = db
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='villages')",
            [],
            |r| r.get(0),
        )
        .unwrap_or(false);

    let (villages, coins, current_village) = if has_villages {
        let count: i64 = db
            .query_row("SELECT count(*) FROM villages WHERE archived=0", [], |r| {
                r.get(0)
            })
            .unwrap_or(0);
        let mut stmt = db.prepare(
            "SELECT DISTINCT language_id FROM villages WHERE archived=0 ORDER BY last_visited_at DESC",
        )?;
        for lang in stmt.query_map([], |r| r.get::<_, String>(0))? {
            let lang = lang?;
            if !languages.contains(&lang) {
                languages.push(lang);
            }
        }
        let coins: i64 = db
            .query_row(
                "SELECT COALESCE(SUM(delta), 0) FROM currency_ledger",
                [],
                |r| r.get(0),
            )
            .unwrap_or(0);
        let current: Option<String> = db
            .query_row(
                "SELECT v.name FROM behavioral_state b JOIN villages v ON v.id=b.active_village_id WHERE v.archived=0 LIMIT 1",
                [],
                |r| r.get(0),
            )
            .optional()
            .unwrap_or(None);
        (count.max(0) as u32, coins, current)
    } else {
        (0, 0, None)
    };

    Ok(DbSummary {
        villages,
        coins,
        languages,
        started,
        current_village,
    })
}

fn summarize_file(path: &Path) -> Option<DbSummary> {
    if !path.exists() {
        return Some(DbSummary {
            villages: 0,
            coins: 0,
            languages: Vec::new(),
            started: false,
            current_village: None,
        });
    }
    let conn = Connection::open_with_flags(
        path,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )
    .ok()?;
    let _ = conn.busy_timeout(std::time::Duration::from_millis(250));
    summarize_connection(&conn).ok()
}

pub(crate) fn build_save_list(
    root: &Path,
    manifest: &SaveManifest,
    active_store: Option<&Store>,
) -> SaveList {
    let mut saves = Vec::with_capacity(manifest.saves.len());
    for record in &manifest.saves {
        let active = record.id == manifest.active_id;
        let summary = if active {
            active_store
                .and_then(|store| summarize_connection(&store.connection).ok())
                .or_else(|| summarize_file(&record.db_path(root)))
        } else {
            summarize_file(&record.db_path(root))
        };
        let (villages, coins, languages, started, current_village, unreadable) = match summary {
            Some(s) => (
                s.villages,
                s.coins,
                s.languages,
                s.started,
                s.current_village,
                false,
            ),
            None => (0, 0, Vec::new(), false, None, true),
        };
        saves.push(SaveSlot {
            id: record.id.clone(),
            name: record.name.clone(),
            active,
            created_at: record.created_at.clone(),
            last_played_at: record.last_played_at.clone(),
            villages,
            coins,
            languages,
            started,
            current_village,
            unreadable,
        });
    }
    // Keep active save first, then most recently played.
    saves.sort_by(|a, b| {
        b.active
            .cmp(&a.active)
            .then_with(|| b.last_played_at.cmp(&a.last_played_at))
    });
    SaveList {
        active_id: manifest.active_id.clone(),
        saves,
    }
}

impl AppSettings {
    pub(crate) fn path(root: &Path) -> PathBuf {
        root.join(APP_SETTINGS_FILE)
    }

    pub(crate) fn load(root: &Path) -> Result<Option<Self>> {
        let path = Self::path(root);
        match std::fs::read_to_string(&path) {
            Ok(raw) => {
                let settings: Self = serde_json::from_str(&raw)
                    .map_err(|e| storage_error(format!("Could not read app settings: {e}")))?;
                Ok(Some(settings))
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(error) => Err(storage_error(format!(
                "Could not read app settings: {error}"
            ))),
        }
    }

    pub(crate) fn write(&self, root: &Path) -> Result<()> {
        let bytes = serde_json::to_vec_pretty(self)?;
        write_atomic(&Self::path(root), &bytes)
    }

    pub(crate) fn credential_ids(&self) -> Vec<String> {
        let mut ids = Vec::new();
        if let Some(id) = &self.ai_config.hosted_credential_id {
            ids.push(id.clone());
        }
        if let Some(id) = &self.ai_config.custom_credential_id {
            ids.push(id.clone());
        }
        ids
    }

    pub(crate) fn from_store(store: &Store) -> Result<Self> {
        let db = &store.connection;
        let ai_config = db.query_row(
            "SELECT standard_model,fast_model,audio_settings,paused,route,hosted_credential_id,hosted_email,custom_credential_id,custom_config,assessment_adapter FROM ai_config WHERE singleton=1",
            [],
            |r| {
                Ok(AppAiConfig {
                    standard_model: r.get(0)?,
                    fast_model: r.get(1)?,
                    audio_settings: r.get(2)?,
                    paused: r.get(3)?,
                    route: r.get(4)?,
                    hosted_credential_id: r.get(5)?,
                    hosted_email: r.get(6)?,
                    custom_credential_id: r.get(7)?,
                    custom_config: r.get(8)?,
                    assessment_adapter: r.get(9)?,
                })
            },
        )?;
        let reward_raw: String = db.query_row(
            "SELECT settings FROM reward_settings WHERE singleton=1",
            [],
            |r| r.get(0),
        )?;
        let reward_settings: RewardSettings = serde_json::from_str(&reward_raw)?;
        let voice_playback_rate: f64 = db.query_row(
            "SELECT rate FROM voice_playback WHERE singleton=1",
            [],
            |r| r.get(0),
        )?;
        let microphone_device: Option<String> = db
            .query_row(
                "SELECT device FROM microphone_selection WHERE singleton=1",
                [],
                |r| r.get(0),
            )
            .optional()?
            .flatten();
        let pref_raw: String = db.query_row(
            "SELECT preferences FROM learner WHERE singleton=1",
            [],
            |r| r.get(0),
        )?;
        let prefs: Preferences = serde_json::from_str(&pref_raw)?;
        Ok(Self {
            version: 1,
            ai_config,
            reward_settings,
            voice_playback_rate,
            microphone_device,
            preferences: AppPreferences {
                execution: prefs.execution,
                theme: prefs.theme,
                appearance: prefs.appearance,
                explanation_language: prefs.explanation_language,
                explanation_variety_id: prefs.explanation_variety_id,
                interface_locale: prefs.interface_locale,
                script_scales: prefs.script_scales,
                voice_speeds: prefs.voice_speeds,
                text_size: prefs.text_size,
                text_spacing: prefs.text_spacing,
                high_contrast: prefs.high_contrast,
            },
        })
    }

    /// Applies app-level configuration and preferences into an opened save database,
    /// leaving per-save learner progress, languages, and onboarding state intact.
    pub(crate) fn apply_to_store(&self, store: &mut Store) -> Result<()> {
        let tx = store.connection.transaction()?;
        tx.execute(
            "UPDATE ai_config SET standard_model=?1,fast_model=?2,audio_settings=?3,paused=?4,route=?5,hosted_credential_id=?6,hosted_email=?7,custom_credential_id=?8,custom_config=?9,assessment_adapter=?10 WHERE singleton=1",
            params![
                self.ai_config.standard_model,
                self.ai_config.fast_model,
                self.ai_config.audio_settings,
                self.ai_config.paused,
                self.ai_config.route,
                self.ai_config.hosted_credential_id,
                self.ai_config.hosted_email,
                self.ai_config.custom_credential_id,
                self.ai_config.custom_config,
                self.ai_config.assessment_adapter,
            ],
        )?;
        let current_reward_raw: String = tx.query_row(
            "SELECT settings FROM reward_settings WHERE singleton=1",
            [],
            |r| r.get(0),
        )?;
        let current_reward: RewardSettings = serde_json::from_str(&current_reward_raw)?;
        let mut next_reward = self.reward_settings.clone();
        next_reward.revision = current_reward.revision;
        tx.execute(
            "UPDATE reward_settings SET settings=?1 WHERE singleton=1",
            params![serde_json::to_string(&next_reward)?],
        )?;
        if is_voice_speed(self.voice_playback_rate) {
            tx.execute(
                "UPDATE voice_playback SET rate=?1 WHERE singleton=1",
                params![self.voice_playback_rate],
            )?;
        }
        tx.execute(
            "UPDATE microphone_selection SET device=?1 WHERE singleton=1",
            params![self.microphone_device],
        )?;

        let (learner_id, revision, pref_raw): (String, i32, String) = tx.query_row(
            "SELECT id,revision,preferences FROM learner WHERE singleton=1",
            [],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )?;
        let mut prefs: Preferences = serde_json::from_str(&pref_raw)?;
        prefs.execution = self.preferences.execution.clone();
        prefs.theme = self.preferences.theme.clone();
        prefs.appearance = self.preferences.appearance.clone();
        prefs.explanation_language = self.preferences.explanation_language.clone();
        prefs.explanation_variety_id = self.preferences.explanation_variety_id.clone();
        prefs.interface_locale = self.preferences.interface_locale.clone();
        prefs.script_scales = self.preferences.script_scales.clone();
        prefs.voice_speeds = self.preferences.voice_speeds.clone();
        prefs.text_size = self.preferences.text_size;
        prefs.text_spacing = self.preferences.text_spacing;
        prefs.high_contrast = self.preferences.high_contrast;
        store.config.validate_preferences(&prefs)?;
        // A brand-new save created after app preferences already exist should keep
        // the app-level interface language instead of overwriting it with OS locale.
        let next_revision = if prefs.onboarding_required && revision == 1 {
            2
        } else {
            revision
        };
        tx.execute(
            "UPDATE learner SET preferences=?1,revision=?2 WHERE id=?3",
            params![serde_json::to_string(&prefs)?, next_revision, learner_id],
        )?;
        tx.commit()?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::connections::credentials;
    use crate::storage::store::WorkspaceOwnership;

    #[test]
    fn adopts_existing_root_workspace_in_place_without_moving_files() {
        let dir = tempfile::tempdir().unwrap();
        let root_db = dir.path().join(WORKSPACE_FILE);
        drop(Store::open(&root_db).unwrap());

        let manifest = SaveManifest::load_or_init(dir.path()).unwrap();
        assert_eq!(manifest.saves.len(), 1);
        assert_eq!(manifest.saves[0].location, SaveLocation::Root);
        assert_eq!(manifest.active().unwrap().db_path(dir.path()), root_db);
        assert!(SaveManifest::path(dir.path()).exists());
    }

    #[test]
    fn fresh_directory_creates_folder_save_and_supports_unlimited_saves() {
        let dir = tempfile::tempdir().unwrap();
        let mut manifest = SaveManifest::load_or_init(dir.path()).unwrap();
        assert_eq!(manifest.saves.len(), 1);
        assert_eq!(manifest.saves[0].location, SaveLocation::Folder);
        let first_id = manifest.saves[0].id.clone();

        let second = manifest.create(dir.path(), Some("French run")).unwrap();
        let third = manifest.create(dir.path(), None).unwrap();
        assert_eq!(manifest.saves.len(), 3);
        assert_eq!(second.name, "French run");
        assert_eq!(third.name, "Save 3");
        assert_eq!(manifest.active_id, third.id);

        manifest.rename(dir.path(), &first_id, "Main").unwrap();
        assert_eq!(manifest.find(&first_id).unwrap().name, "Main");

        let (removed, switched) = manifest.remove(dir.path(), &third.id).unwrap();
        assert_eq!(removed.id, third.id);
        assert!(switched.is_some());
        remove_save_files(dir.path(), &removed).unwrap();
        assert!(!removed.directory(dir.path()).exists());
    }

    #[test]
    fn cannot_delete_last_remaining_save() {
        let dir = tempfile::tempdir().unwrap();
        let mut manifest = SaveManifest::load_or_init(dir.path()).unwrap();
        let only_id = manifest.active_id.clone();
        let error = manifest.remove(dir.path(), &only_id).unwrap_err();
        assert_eq!(error.code, ErrorCode::Validation);
    }

    #[test]
    fn app_settings_sync_shares_ai_and_preferences_while_isolating_progress() {
        let dir = tempfile::tempdir().unwrap();
        let ownership = WorkspaceOwnership::acquire(&dir.path().join(WORKSPACE_FILE)).unwrap();
        let cred_index = credentials::index_path(dir.path());
        let mut manifest = SaveManifest::load_or_init(dir.path()).unwrap();

        let first_db = manifest.active().unwrap().db_path(dir.path());
        prepare_private_directory(first_db.parent().unwrap()).unwrap();
        let first =
            Store::open_with_shared(&first_db, ownership.clone(), cred_index.clone()).unwrap();
        first
            .connection
            .execute(
                "UPDATE ai_config SET route='custom',standard_model='custom/model',hosted_email='user@example.com' WHERE singleton=1",
                [],
            )
            .unwrap();
        first
            .connection
            .execute(
                "UPDATE microphone_selection SET device='Desk Mic' WHERE singleton=1",
                [],
            )
            .unwrap();
        let mut snap1 = first.snapshot().unwrap();
        snap1.learner.preferences.theme = Theme::Dark;
        snap1.learner.preferences.interface_locale = "french".into();
        snap1.learner.preferences.explanation_language = "french".into();
        snap1.learner.preferences.explanation_variety_id = "french-france".into();
        snap1.learner.preferences.my_languages = vec!["japanese".into()];
        snap1.learner.preferences.onboarding = OnboardingStatus::Completed;
        snap1.learner.preferences.onboarding_required = false;
        first
            .connection
            .execute(
                "UPDATE learner SET preferences=?1 WHERE singleton=1",
                [serde_json::to_string(&snap1.learner.preferences).unwrap()],
            )
            .unwrap();

        let app_settings = AppSettings::from_store(&first).unwrap();
        app_settings.write(dir.path()).unwrap();
        drop(first);

        let second_rec = manifest.create(dir.path(), Some("Second")).unwrap();
        let mut second =
            Store::open_with_shared(&second_rec.db_path(dir.path()), ownership, cred_index)
                .unwrap();
        let loaded = AppSettings::load(dir.path()).unwrap().unwrap();
        loaded.apply_to_store(&mut second).unwrap();

        let cfg = second.connection_config().unwrap();
        assert_eq!(cfg.route, ConnectionRoute::Custom);
        assert_eq!(cfg.standard_model, "custom/model");
        assert_eq!(
            crate::speech::recording::microphone::selected(&second.connection).unwrap(),
            Some("Desk Mic".into())
        );
        let snap2 = second.snapshot().unwrap();
        assert_eq!(snap2.learner.preferences.theme, Theme::Dark);
        assert_eq!(snap2.learner.preferences.interface_locale, "french");
        assert_eq!(snap2.learner.revision, 2);
        // Per-save fields remain fresh!
        assert!(snap2.learner.preferences.onboarding_required);
        assert!(snap2.learner.preferences.my_languages.is_empty());
    }
}
