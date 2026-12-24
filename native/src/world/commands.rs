//! Tauri commands for the world map and villages. Every command that can change
//! something runs in one transaction, so a refusal leaves nothing behind.
use super::{
    CreateVillageInput, GiveItemInput, GiveItemResult, OpenNpcConversationResult,
    PurchaseShopItemInput, PurchaseShopItemResult, UpgradeBuildingInput, UpgradeBuildingResult,
    WorldCatalog, WorldSnapshot, economy, store, villagers,
};
use crate::application::Application;
use crate::configuration::Registry;
use crate::model::{AppError, Difficulty, ErrorCode, Result};
use rusqlite::Connection;
use std::sync::Arc;

type State<'a> = tauri::State<'a, Arc<Application>>;

/// `session` guards commands issued from a view of an earlier workspace session.
fn change<T>(
    state: &State<'_>,
    session: Option<&str>,
    work: impl FnOnce(&Connection, &str, &Registry) -> Result<T>,
) -> Result<T> {
    let mut workspace = state.lock()?;
    if session.is_some_and(|session| session != workspace.session_id) {
        return Err(AppError::new(
            ErrorCode::SessionExpired,
            "The workspace session changed.",
        ));
    }
    let session = workspace.session_id.clone();
    let config = workspace.config.clone();
    let tx = workspace.connection.transaction()?;
    let result = work(&tx, &session, &config)?;
    tx.commit()?;
    Ok(result)
}

#[tauri::command]
pub(crate) fn get_world_catalog(state: State<'_>) -> Result<WorldCatalog> {
    Ok(store::world_catalog(&state.lock()?.config))
}

/// Looking at the world settles it first; see `store::open_world`.
#[tauri::command]
pub(crate) fn get_world_snapshot(state: State<'_>) -> Result<WorldSnapshot> {
    change(&state, None, store::open_world)
}

#[tauri::command]
pub(crate) fn create_village(
    state: State<'_>,
    session_id: String,
    input: CreateVillageInput,
) -> Result<WorldSnapshot> {
    change(&state, Some(&session_id), |db, session, config| {
        store::create_village(db, session, config, input)
    })
}

#[tauri::command]
pub(crate) fn set_active_village(
    state: State<'_>,
    session_id: String,
    village_id: String,
) -> Result<WorldSnapshot> {
    change(&state, Some(&session_id), |db, session, config| {
        store::set_active_village(db, session, config, &village_id)
    })
}

#[tauri::command]
pub(crate) fn purchase_shop_item(
    state: State<'_>,
    session_id: String,
    input: PurchaseShopItemInput,
) -> Result<PurchaseShopItemResult> {
    change(&state, Some(&session_id), |db, session, config| {
        economy::purchase_shop_item(db, session, config, input)
    })
}

#[tauri::command]
pub(crate) fn give_item(
    state: State<'_>,
    session_id: String,
    input: GiveItemInput,
) -> Result<GiveItemResult> {
    change(&state, Some(&session_id), |db, session, config| {
        economy::give_item(db, session, config, input)
    })
}

#[tauri::command]
pub(crate) fn upgrade_building(
    state: State<'_>,
    session_id: String,
    input: UpgradeBuildingInput,
) -> Result<UpgradeBuildingResult> {
    change(&state, Some(&session_id), |db, session, config| {
        economy::upgrade_building(db, session, config, input)
    })
}

#[tauri::command]
pub(crate) fn open_npc_conversation(
    state: State<'_>,
    session_id: String,
    village_id: String,
    npc_id: String,
    difficulty: Option<Difficulty>,
) -> Result<OpenNpcConversationResult> {
    change(&state, Some(&session_id), |db, session, config| {
        villagers::open_npc_conversation(db, session, config, &village_id, &npc_id, difficulty)
    })
}
