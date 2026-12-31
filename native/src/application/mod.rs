//! Application composition and shared runtime entry points.
mod navigation;
use crate::ai::audio;
use crate::ai::connections::access;
use crate::ai::connections::credentials;
use crate::ai::generation;
use crate::ai::generation::generation_receipts;
use crate::ai::policy::admission;
use crate::ai::transport::provider;
use crate::conversations::conversation_export;
use crate::conversations::execution;
use crate::diagnostics;
#[cfg(test)]
use crate::language::languages;
use crate::learning::learner::learner_state;
use crate::learning::learner::progression;
use crate::learning::rewards;
use crate::learning::rewards::reward_settings;
use crate::model;
use crate::partners::persona;
use crate::partners::persona::persona_prompt;
use crate::speech::recording::voice;
use crate::storage::factory_reset;
use crate::storage::store;
use crate::updates as updater;

use model::{
    AppError, Command, ConnectionConfig, ConnectionRoute, ErrorCode, HostedAccount, PersonaDetails,
    ProfileSnapshot, Receipt, Result, StartupState,
};
use std::ops::{Deref, DerefMut};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;
use store::Store;
#[cfg(desktop)]
use tauri::menu::{MenuBuilder, MenuItemBuilder, SubmenuBuilder};
use tauri::{Emitter, Manager};
use zeroize::Zeroizing;

mod audio_analysis;
mod commands;
mod content;
pub(crate) mod conversation_reads;
mod graph_execution;
mod graph_speech;
mod housekeeping;
mod learning_reads;
#[cfg(feature = "workflow-capture")]
mod local_timing;
mod native_reading;
mod native_speech;
mod native_transcription;
mod readers;
mod reading_results;
mod resources;
mod response_cache;
mod scheduler;
mod snapshot_reads;
pub(crate) mod speech_reads;
mod speech_results;
mod startup;
mod state;
mod transcription_results;
pub(crate) mod turn_timing;
mod workflow;
pub(crate) mod workspace_run;
#[cfg(feature = "workflow-capture")]
pub(crate) use workflow::isolated_identifier;
mod workspace_text;
mod workspace_version;

#[cfg(all(test, debug_assertions, desktop))]
pub(crate) use commands::local_server::live as local_ai;
use scheduler::scheduler;
pub use startup::run;
pub(crate) use state::Application;

pub(crate) fn internal() -> AppError {
    AppError::new(ErrorCode::Internal, "Application state is unavailable.")
}

pub(crate) async fn read_secret(id: String) -> Result<Zeroizing<String>> {
    if let Some(cached) = credentials::read_cached(&id)? {
        return Ok(cached);
    }
    static READS: std::sync::LazyLock<admission::CredentialReads> =
        std::sync::LazyLock::new(admission::CredentialReads::new);
    READS.read(move || credentials::read(&id)).await
}

#[cfg(test)]
#[path = "tests/structured_server.rs"]
mod test_server;
/// Recorded talks need the local server only while they are being recorded, and are played everywhere the
/// tests run.
#[cfg(all(test, debug_assertions, desktop))]
#[path = "tests/village_talks/mod.rs"]
mod village_talks;
