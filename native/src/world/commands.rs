//! Tauri commands for the world map and villages. Every command that can change
//! something runs in one transaction, so a refusal leaves nothing behind.
use super::{
    BuildOnLotInput, BuildOnLotResult, OpenNpcConversationResult, PurchaseShopItemInput,
    PurchaseShopItemResult, UpgradeBuildingInput, UpgradeBuildingResult, WorldCatalog,
    WorldSnapshot, atlas, board, cafe, economy, garden,
    gym::{self, boxing},
    held::{self, HeldLand},
    overland, pace, snapshot, square, store, villagers,
};
use crate::application::Application;
use crate::configuration::Registry;
use crate::learning::learner::pacing::record::Spot;
use crate::model::{AppError, Difficulty, ErrorCode, Result};
use crate::speech::alignment::SpeechAudio;
use rusqlite::Connection;
use std::sync::Arc;

type State<'a> = tauri::State<'a, Arc<Application>>;

/// `session` guards commands issued from a view of an earlier workspace session.
async fn change<T: Send + 'static>(
    state: &State<'_>,
    session: Option<String>,
    work: impl FnOnce(&Connection, &str, &Registry) -> Result<T> + Send + 'static,
) -> Result<T> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut workspace = state.lock()?;
        if session
            .as_deref()
            .is_some_and(|session| session != workspace.session_id)
        {
            return Err(AppError::new(
                ErrorCode::SessionExpired,
                "The workspace session changed.",
            ));
        }
        let store: &mut crate::storage::store::Store = &mut workspace;
        let tx = store.connection.transaction()?;
        let result = work(&tx, &store.session_id, &store.config)?;
        tx.commit()?;
        Ok(result)
    })
    .await
    .map_err(|cause| {
        crate::diagnostics::failures::join(
            &cause,
            "world_command_worker",
            AppError::new(ErrorCode::Internal, "World command did not finish."),
        )
    })?
}

#[tauri::command(async)]
pub(crate) fn get_world_catalog(state: State<'_>) -> Result<WorldCatalog> {
    Ok(store::world_catalog(&state.lock()?.config))
}

/// Looking at the world settles it first; see `store::open_world`. Only that is written. The long look comes after it
/// and keeps nobody from writing.
#[tauri::command]
pub(crate) async fn get_world_snapshot(state: State<'_>) -> Result<WorldSnapshot> {
    change(&state, None, |db, _, config| {
        store::settle_world(db, config)
    })
    .await?;
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        state.read(|store| {
            snapshot::read_world_snapshot(&store.connection, &store.session_id, &store.config)
        })
    })
    .await
    .map_err(|cause| {
        crate::diagnostics::failures::join(
            &cause,
            "world_snapshot_worker",
            AppError::new(ErrorCode::Internal, "World command did not finish."),
        )
    })?
}

#[tauri::command]
pub(crate) async fn enter_place(
    state: State<'_>,
    session_id: String,
    input: overland::EnterPlaceInput,
) -> Result<overland::EnterPlaceResult> {
    change(&state, Some(session_id), |db, session, config| {
        overland::enter_place(db, session, config, input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn plant_flag(
    state: State<'_>,
    session_id: String,
    input: overland::PlantFlagInput,
) -> Result<overland::EnterPlaceResult> {
    change(&state, Some(session_id), |db, session, config| {
        overland::plant_flag(db, session, config, input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn set_ring_pace(
    state: State<'_>,
    session_id: String,
    pace_days: u32,
) -> Result<WorldSnapshot> {
    change(&state, Some(session_id), move |db, session, config| {
        overland::set_ring_pace(db, session, config, pace_days)
    })
    .await
}

/// The land that has been cleared since the beginning, and until when each piece of it stays that way.
#[tauri::command]
pub(crate) async fn get_held_land(state: State<'_>) -> Result<Vec<HeldLand>> {
    change(&state, None, |db, _, config| held::held_land(db, config)).await
}

/// How talks follow the learner in one variety, with everything that moved them.
#[tauri::command]
pub(crate) async fn get_pace(
    state: State<'_>,
    language_id: String,
    variety_id: String,
) -> Result<pace::PaceReport> {
    change(&state, None, move |db, session, config| {
        pace::report(db, session, config, &language_id, &variety_id)
    })
    .await
}

/// The learner takes the reins, or hands them back.
#[tauri::command]
pub(crate) async fn steer_pace(
    state: State<'_>,
    session_id: String,
    input: pace::SteerPaceInput,
) -> Result<pace::PaceReport> {
    change(&state, Some(session_id), move |db, session, config| {
        let learner = store::learner_id(db)?;
        let spot = Spot {
            learner: &learner,
            language: &input.language_id,
            variety: &input.variety_id,
        };
        pace::steer(db, config, spot, &input.steer)?;
        pace::report(db, session, config, &input.language_id, &input.variety_id)
    })
    .await
}

#[tauri::command]
pub(crate) async fn build_on_lot(
    state: State<'_>,
    session_id: String,
    input: BuildOnLotInput,
) -> Result<BuildOnLotResult> {
    let result = change(&state, Some(session_id), |db, session, config| {
        economy::build_on_lot(db, session, config, input)
    })
    .await?;
    state.request_sync();
    Ok(result)
}

#[tauri::command]
pub(crate) async fn get_gym(state: State<'_>, village_id: String) -> Result<gym::GymView> {
    change(&state, None, move |db, _, config| {
        gym::read(db, config, &village_id)
    })
    .await
}

#[tauri::command]
pub(crate) async fn start_gym_round(
    state: State<'_>,
    session_id: String,
    input: gym::StartGymRoundInput,
) -> Result<gym::GymRoundView> {
    change(&state, Some(session_id), move |db, _, config| {
        gym::start(db, config, &input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn lift_gym_line(
    state: State<'_>,
    session_id: String,
    input: gym::LiftGymLineInput,
) -> Result<gym::GymLiftView> {
    change(&state, Some(session_id), move |db, _, config| {
        gym::lift(db, config, &input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn peek_gym_line(
    state: State<'_>,
    session_id: String,
    input: gym::PeekGymLineInput,
) -> Result<gym::GymPeekView> {
    change(&state, Some(session_id), move |db, _, config| {
        gym::peek(db, config, &input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn leave_out_gym_line(
    state: State<'_>,
    session_id: String,
    input: gym::GymLineInput,
) -> Result<gym::GymRoundView> {
    change(&state, Some(session_id), move |db, _, config| {
        gym::leave_out(db, config, &input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn finish_gym_round(
    state: State<'_>,
    session_id: String,
    round_id: String,
) -> Result<gym::GymResultView> {
    let result = change(&state, Some(session_id), move |db, session, config| {
        gym::finish(db, session, config, &round_id)
    })
    .await?;
    state.request_sync();
    Ok(result)
}

#[tauri::command]
pub(crate) async fn get_cafe(state: State<'_>, village_id: String) -> Result<cafe::CafeView> {
    change(&state, None, move |db, _, config| {
        cafe::read(db, config, &village_id)
    })
    .await
}

#[tauri::command]
pub(crate) async fn start_cafe_shift(
    state: State<'_>,
    session_id: String,
    input: cafe::StartCafeShiftInput,
) -> Result<cafe::CafeShiftView> {
    change(&state, Some(session_id), move |db, _, config| {
        cafe::start(db, config, &input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn serve_cafe_guest(
    state: State<'_>,
    session_id: String,
    input: cafe::ServeCafeGuestInput,
) -> Result<cafe::CafeServedView> {
    change(&state, Some(session_id), move |db, _, config| {
        cafe::serve(db, config, &input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn say_cafe_order(
    state: State<'_>,
    session_id: String,
    input: cafe::SayCafeOrderInput,
) -> Result<cafe::CafeSaidView> {
    change(&state, Some(session_id), move |db, _, config| {
        cafe::say_back(db, config, &input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn finish_cafe_shift(
    state: State<'_>,
    session_id: String,
    shift_id: String,
) -> Result<cafe::CafeResultView> {
    let result = change(&state, Some(session_id), move |db, session, config| {
        cafe::finish(db, session, config, &shift_id)
    })
    .await?;
    state.request_sync();
    Ok(result)
}

#[tauri::command]
pub(crate) async fn add_gym_equipment(
    state: State<'_>,
    session_id: String,
    input: gym::AddGymEquipmentInput,
) -> Result<gym::GymAddedView> {
    change(&state, Some(session_id), move |db, session, config| {
        gym::add(db, session, config, &input)
    })
    .await
}

/// What there is to box with.
#[tauri::command]
pub(crate) async fn get_gym_picks(
    state: State<'_>,
    input: boxing::GymPicksInput,
) -> Result<boxing::GymPicksView> {
    change(&state, None, move |db, _, config| {
        boxing::picks(db, config, &input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn start_gym_bout(
    state: State<'_>,
    session_id: String,
    input: boxing::StartGymBoutInput,
) -> Result<boxing::GymBoutView> {
    change(&state, Some(session_id), move |db, _, config| {
        boxing::start(db, config, &input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn throw_gym_combo(
    state: State<'_>,
    session_id: String,
    input: boxing::ThrowGymComboInput,
) -> Result<boxing::GymComboView> {
    change(&state, Some(session_id), move |db, _, _| {
        boxing::throw(db, &input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn land_gym_combo(
    state: State<'_>,
    session_id: String,
    input: boxing::LandGymComboInput,
) -> Result<boxing::GymLandedView> {
    change(&state, Some(session_id), move |db, _, config| {
        boxing::land(db, config, &input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn hit_gym_word(
    state: State<'_>,
    session_id: String,
    input: boxing::HitGymWordInput,
) -> Result<boxing::GymWordHitView> {
    change(&state, Some(session_id), move |db, _, config| {
        boxing::hit(db, config, &input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn finish_gym_bout(
    state: State<'_>,
    session_id: String,
    bout_id: String,
) -> Result<boxing::GymBoutResultView> {
    let result = change(&state, Some(session_id), move |db, session, config| {
        boxing::finish(db, session, config, &bout_id)
    })
    .await?;
    state.request_sync();
    Ok(result)
}

#[tauri::command]
pub(crate) async fn get_garden(state: State<'_>, village_id: String) -> Result<garden::GardenView> {
    change(&state, None, move |db, _, config| {
        garden::read(db, config, &village_id)
    })
    .await
}

#[tauri::command]
pub(crate) async fn start_garden_round(
    state: State<'_>,
    session_id: String,
    input: garden::StartGardenRoundInput,
) -> Result<garden::GardenRoundView> {
    change(&state, Some(session_id), move |db, _, config| {
        garden::start(db, config, &input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn note_garden_call(
    state: State<'_>,
    session_id: Option<String>,
    input: garden::NoteGardenCallInput,
) -> Result<()> {
    change(&state, session_id, move |db, _, _| {
        garden::note_call(db, &input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn hear_garden_word(
    state: State<'_>,
    session_id: Option<String>,
    input: garden::HearGardenWordInput,
) -> Result<garden::GardenHeardView> {
    change(&state, session_id, move |db, _, config| {
        garden::hear(db, config, &input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn water_garden_plant(
    state: State<'_>,
    session_id: Option<String>,
    input: garden::WaterGardenPlantInput,
) -> Result<garden::GardenWateredView> {
    change(&state, session_id, move |db, _, config| {
        garden::water(db, config, &input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn finish_garden_round(
    state: State<'_>,
    session_id: String,
    input: garden::FinishGardenRoundInput,
) -> Result<garden::GardenResultView> {
    let result = change(&state, Some(session_id), move |db, session, config| {
        garden::finish(db, session, config, &input)
    })
    .await?;
    state.request_sync();
    Ok(result)
}

#[tauri::command]
pub(crate) async fn pick_garden_flower(
    state: State<'_>,
    session_id: String,
    input: garden::GardenPlantInput,
) -> Result<garden::GardenPickedView> {
    change(&state, Some(session_id), move |db, session, config| {
        garden::pick(db, session, config, &input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn leave_out_garden_plant(
    state: State<'_>,
    session_id: Option<String>,
    input: garden::GardenPlantInput,
) -> Result<garden::GardenView> {
    change(&state, session_id, move |db, _, config| {
        garden::leave_out(db, config, &input)
    })
    .await
}

/// A word that was looked up in a talk becomes a seed, if it is any good for one. Nobody waits for it.
#[tauri::command]
pub(crate) async fn drop_garden_seed(
    state: State<'_>,
    session_id: Option<String>,
    input: garden::DropGardenSeedInput,
) -> Result<bool> {
    change(&state, session_id, move |db, _, _| {
        garden::drop_seed(db, &input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn get_square(state: State<'_>, village_id: String) -> Result<square::SquareView> {
    change(&state, None, move |db, _, config| {
        square::read(db, config, &village_id)
    })
    .await
}

/// Has a round written that can begin at once later on. It takes some seconds, and nothing has been played by that.
#[tauri::command]
pub(crate) async fn prepare_square_round(
    state: State<'_>,
    session_id: String,
    input: square::PrepareSquareRoundInput,
) -> Result<square::SquareRoundView> {
    square::prepare(state.inner().clone(), session_id, input).await
}

#[tauri::command]
pub(crate) async fn begin_square_round(
    state: State<'_>,
    session_id: String,
    round_id: String,
) -> Result<()> {
    let waiting = &state.square;
    let ready = waiting
        .find(&round_id)
        .ok_or_else(|| AppError::new(ErrorCode::NotFound, "That round is not ready any more."))?;
    change(&state, Some(session_id), move |db, _, config| {
        square::begin(db, config, &ready)
    })
    .await?;
    waiting.begun(&round_id);
    Ok(())
}

#[tauri::command]
pub(crate) async fn pick_square_person(
    state: State<'_>,
    session_id: Option<String>,
    input: square::PickSquarePersonInput,
) -> Result<square::SquarePickedView> {
    change(&state, session_id, move |db, _, config| {
        square::pick(db, config, &input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn finish_square_round(
    state: State<'_>,
    session_id: String,
    round_id: String,
) -> Result<square::SquareResultView> {
    change(&state, Some(session_id), move |db, session, config| {
        square::finish(db, session, config, &round_id)
    })
    .await
}

/// A line as it was said in the talk it comes from. Nothing where that voice is no longer there.
#[tauri::command]
pub(crate) async fn get_gym_line_voice(
    state: State<'_>,
    item_id: String,
) -> Result<Option<SpeechAudio>> {
    change(&state, None, move |db, _, _| gym::voice(db, &item_id)).await
}

#[tauri::command]
pub(crate) async fn set_active_village(
    state: State<'_>,
    session_id: String,
    village_id: String,
) -> Result<WorldSnapshot> {
    change(&state, Some(session_id), move |db, session, config| {
        store::set_active_village(db, session, config, &village_id)
    })
    .await
}

#[tauri::command]
pub(crate) async fn purchase_shop_item(
    state: State<'_>,
    session_id: String,
    input: PurchaseShopItemInput,
) -> Result<PurchaseShopItemResult> {
    let result = change(&state, Some(session_id), |db, session, config| {
        economy::purchase_shop_item(db, session, config, input)
    })
    .await?;
    state.request_sync();
    Ok(result)
}

#[tauri::command]
pub(crate) async fn upgrade_building(
    state: State<'_>,
    session_id: String,
    input: UpgradeBuildingInput,
) -> Result<UpgradeBuildingResult> {
    let result = change(&state, Some(session_id), |db, session, config| {
        economy::upgrade_building(db, session, config, input)
    })
    .await?;
    state.request_sync();
    Ok(result)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub(crate) async fn open_npc_conversation(
    state: State<'_>,
    session_id: String,
    village_id: String,
    npc_id: String,
    inside: bool,
    difficulty: Option<Difficulty>,
    restart: Option<bool>,
    language_id: Option<String>,
) -> Result<OpenNpcConversationResult> {
    let result = change(&state, Some(session_id), move |db, session, config| {
        villagers::open_npc_conversation_with_options(
            db,
            session,
            config,
            &village_id,
            &npc_id,
            inside,
            difficulty,
            restart.unwrap_or(false),
            language_id.as_deref(),
        )
    })
    .await?;
    state.notify_conversation_changed();
    Ok(result)
}

#[tauri::command]
pub(crate) async fn get_atlas_snapshot(state: State<'_>) -> Result<atlas::AtlasSnapshot> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        state.read(|store| atlas::read_atlas_snapshot(&store.connection, &store.session_id))
    })
    .await
    .map_err(|cause| {
        crate::diagnostics::failures::join(
            &cause,
            "world_atlas_worker",
            AppError::new(ErrorCode::Internal, "Atlas command did not finish."),
        )
    })?
}

#[tauri::command]
pub(crate) async fn get_board_snapshot(state: State<'_>) -> Result<board::BoardSnapshot> {
    change(&state, None, board::open_board).await
}

#[tauri::command]
pub(crate) async fn trigger_board_wave(
    state: State<'_>,
    session_id: String,
    input: board::TriggerBoardWaveInput,
) -> Result<board::BoardSnapshot> {
    board::trigger_board_wave_async(state.inner().clone(), session_id, input).await
}

#[tauri::command]
pub(crate) async fn create_board_post(
    state: State<'_>,
    session_id: String,
    input: board::CreateBoardPostInput,
) -> Result<board::BoardPostResult> {
    board::create_board_post_async(state.inner().clone(), session_id, input).await
}

#[tauri::command]
pub(crate) async fn mediate_board_thread(
    state: State<'_>,
    session_id: String,
    input: board::MediateBoardThreadInput,
) -> Result<board::BoardMediationResult> {
    board::mediate_board_thread_async(state.inner().clone(), session_id, input).await
}

#[tauri::command]
pub(crate) async fn translator_mediate_thread(
    state: State<'_>,
    session_id: String,
    input: board::TranslatorMediateBoardThreadInput,
) -> Result<board::BoardSnapshot> {
    board::translator_mediate_thread_async(state.inner().clone(), session_id, input).await
}

#[tauri::command]
pub(crate) async fn claim_board_gift(
    state: State<'_>,
    session_id: String,
    input: board::living::ClaimBoardGiftInput,
) -> Result<board::living::ClaimBoardGiftResult> {
    change(&state, Some(session_id), move |db, session, config| {
        board::claim_board_gift(db, session, config, &input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn hire_board_translator(
    state: State<'_>,
    session_id: String,
    input: board::BoardNpcInput,
) -> Result<board::BoardSnapshot> {
    change(&state, Some(session_id), |db, session, config| {
        board::hire_translator(db, session, config, input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn upgrade_board_moderator(
    state: State<'_>,
    session_id: String,
    input: board::BoardNpcInput,
) -> Result<board::BoardSnapshot> {
    change(&state, Some(session_id), |db, session, config| {
        board::upgrade_translator(db, session, config, input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn reply_to_board_thread(
    state: State<'_>,
    session_id: String,
    input: board::ReplyToBoardThreadInput,
) -> Result<board::BoardReplyResult> {
    board::reply_to_board_thread_async(state.inner().clone(), session_id, input).await
}

#[tauri::command]
pub(crate) async fn delete_board_thread(
    state: State<'_>,
    session_id: String,
    input: board::DeleteBoardThreadInput,
) -> Result<board::BoardSnapshot> {
    change(&state, Some(session_id), move |db, session, config| {
        board::delete_board_thread(db, session, config, &input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn delete_board_reply(
    state: State<'_>,
    session_id: String,
    input: board::DeleteBoardReplyInput,
) -> Result<board::BoardSnapshot> {
    change(&state, Some(session_id), move |db, session, config| {
        board::delete_board_reply(db, session, config, &input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn toggle_board_vote(
    state: State<'_>,
    session_id: String,
    input: board::living::ToggleBoardVoteInput,
) -> Result<board::living::ToggleBoardVoteResult> {
    change(&state, Some(session_id), move |db, session, config| {
        board::toggle_board_vote(db, session, config, &input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn mark_board_seen(
    state: State<'_>,
    session_id: String,
) -> Result<board::BoardSnapshot> {
    change(&state, Some(session_id), board::mark_board_seen).await
}

#[tauri::command]
pub(crate) async fn get_skellynet_snapshot(
    state: State<'_>,
) -> Result<board::network::SkellyNetSnapshot> {
    let app = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let workspace = app.lock()?;
        board::read_skellynet_snapshot(&workspace.connection, &workspace.config)
    })
    .await
    .map_err(|err| AppError::new(ErrorCode::Internal, format!("World task failed: {err}")))?
}

#[tauri::command]
pub(crate) async fn upgrade_skellynet_node(
    state: State<'_>,
    session_id: String,
    input: board::SkellyNetNodeInput,
) -> Result<board::BoardSnapshot> {
    change(&state, Some(session_id), |db, session, config| {
        board::upgrade_skellynet_node(db, session, config, input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn lay_skellynet_cable(
    state: State<'_>,
    session_id: String,
    input: board::SkellyNetCableInput,
) -> Result<board::BoardSnapshot> {
    change(&state, Some(session_id), |db, session, config| {
        board::lay_skellynet_cable(db, session, config, input)
    })
    .await
}

#[tauri::command]
pub(crate) async fn upgrade_skellynet_heartbeat(
    state: State<'_>,
    session_id: String,
) -> Result<board::BoardSnapshot> {
    change(&state, Some(session_id), |db, session, config| {
        board::upgrade_skellynet_heartbeat(db, session, config)
    })
    .await
}
