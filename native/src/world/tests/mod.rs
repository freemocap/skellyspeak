use super::*;
use crate::storage::store::Store;
use rusqlite::params;
use tempfile::TempDir;

mod choosing;
mod clearing;
mod earning;
mod knowing;
mod levels;
mod spending;
mod villages;
mod visiting;

fn world() -> (TempDir, Store) {
    let dir = tempfile::tempdir().unwrap();
    let workspace = Store::open(&dir.path().join("world.sqlite3")).unwrap();
    (dir, workspace)
}

/// A village whose square, shop and cottage are free of thorns, as most of these tests need it.
fn found(workspace: &Store, region: &str, language: Option<(&str, &str)>) -> VillageView {
    let village = found_asleep(workspace, region, language);
    thorns::clear(
        &workspace.connection,
        &village.id,
        &["plaza", "shop", "home"],
    );
    look_around(workspace)
        .villages
        .into_iter()
        .find(|other| other.id == village.id)
        .unwrap()
}

fn found_asleep(workspace: &Store, region: &str, language: Option<(&str, &str)>) -> VillageView {
    let snapshot = store::create_village(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        CreateVillageInput {
            region_id: region.into(),
            template_id: None,
            name: None,
            language_id: language.map(|(id, _)| id.into()),
            variety_id: language.map(|(_, variety)| variety.into()),
            flavor: None,
        },
    )
    .unwrap();
    snapshot
        .villages
        .into_iter()
        .find(|village| Some(&village.id) == snapshot.active_village_id.as_ref())
        .unwrap()
}

/// Coins from nowhere, for tests that are about spending them.
fn save_up(workspace: &Store, coins: i64) {
    workspace
        .connection
        .execute(
            "INSERT INTO currency_ledger(id,learner_id,delta,reason,source_kind,source_id,policy_id)
             SELECT ?1,id,?2,'adjustment','transaction',?1,'test' FROM learner",
            params![uuid::Uuid::new_v4().to_string(), coins],
        )
        .unwrap();
}

fn look_around(workspace: &Store) -> WorldSnapshot {
    store::open_world(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
    )
    .unwrap()
}

/// What the visits that got as far as a goodbye have paid.
fn finished(world: &WorldSnapshot) -> Vec<&CurrencyLedgerEntry> {
    let entries = world.recent_ledger.iter();
    entries
        .filter(|entry| entry.metadata["kind"] == "visitFinished")
        .collect()
}

fn role<'a>(village: &'a VillageView, id: &str) -> &'a VillageNpcView {
    village
        .npcs
        .iter()
        .find(|npc| npc.template_npc_id == id)
        .unwrap()
}

fn talk(workspace: &Store, village: &str, npc: &str) -> OpenNpcConversationResult {
    talk_at(workspace, village, npc, None)
}

fn talk_at(
    workspace: &Store,
    village: &str,
    npc: &str,
    difficulty: Option<Difficulty>,
) -> OpenNpcConversationResult {
    villagers::open_npc_conversation(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        village,
        npc,
        difficulty,
    )
    .unwrap()
}

/// What the assessment pipeline leaves behind when a partner understood a turn.
fn effort(workspace: &Store, conversation: &str, dimension: &str, turn: &str) {
    workspace
        .connection
        .execute(
            "INSERT INTO effort_awards(id,dimension,source_id,language_id,variety_id,conversation_id,policy)
             SELECT ?1,?2,?3,language_id,'variety',id,'test' FROM conversations WHERE id=?4",
            params![format!("{dimension}-{turn}"), dimension, turn, conversation],
        )
        .unwrap();
}

fn say(workspace: &Store, conversation: &str, turn: &str) {
    workspace
        .connection
        .execute(
            "INSERT INTO turns(id,conversation_id,state,paused,profile_revision,credential_id,route,model,context)
             VALUES(?1,?2,'completed',0,1,'credential','hosted','model','{}')",
            params![turn, conversation],
        )
        .unwrap();
}

/// A hello, said just now and not answered yet.
fn greet(workspace: &Store, conversation: &str, turn: &str) {
    say(workspace, conversation, turn);
    workspace
        .connection
        .execute(
            "INSERT INTO messages(id,conversation_id,turn_id,sequence,role,text)
             SELECT ?2||'-hello',?1,?2,COALESCE(MAX(sequence),0)+1,'assistant','Hello!'
             FROM messages WHERE conversation_id=?1",
            params![conversation, turn],
        )
        .unwrap();
}

/// One exchange: what the learner said, and what the villager said back.
fn answer(workspace: &Store, conversation: &str, turn: &str) {
    answer_with(workspace, conversation, turn, &format!("user in {turn}"));
}

fn answer_with(workspace: &Store, conversation: &str, turn: &str, text: &str) {
    say(workspace, conversation, turn);
    workspace
        .connection
        .execute(
            "INSERT INTO turn_execution_owners(turn_id,executor,channel) VALUES(?1,'legacy','persona_reply')",
            [turn],
        )
        .unwrap();
    let reply = format!("assistant in {turn}");
    for (speaker, said) in [("user", text), ("assistant", &reply)] {
        workspace
            .connection
            .execute(
                "INSERT INTO messages(id,conversation_id,turn_id,sequence,role,text)
                 SELECT ?1,?2,?3,COALESCE(MAX(sequence),0)+1,?4,?5 FROM messages WHERE conversation_id=?2",
                params![
                    format!("{turn}-{speaker}"),
                    conversation,
                    turn,
                    speaker,
                    said
                ],
            )
            .unwrap();
    }
}

fn buy(
    workspace: &Store,
    village: &str,
    item: &str,
    mode: PurchaseMode,
    action: &str,
) -> crate::model::Result<PurchaseShopItemResult> {
    economy::purchase_shop_item(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        PurchaseShopItemInput {
            village_id: village.into(),
            item_id: item.into(),
            purchase_mode: mode,
            action_id: action.into(),
        },
    )
}

fn build(
    workspace: &Store,
    village: &VillageView,
    place: &str,
    action: &str,
) -> crate::model::Result<UpgradeBuildingResult> {
    let plot = village
        .buildings
        .iter()
        .find(|building| building.archetype_id == place)
        .unwrap();
    economy::upgrade_building(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        UpgradeBuildingInput {
            village_id: village.id.clone(),
            slot_id: plot.slot_id.clone(),
            action_id: action.into(),
        },
    )
}

/// A turn whose bonus draw is known, so coin totals can be written out in full.
fn turn(workspace: &Store, bonus: bool) -> impl FnMut() -> String {
    let policy = workspace.config.behavioral_shaping().clone();
    let mut next = 0;
    move || {
        loop {
            next += 1;
            let id = format!("turn-{next}");
            if policy.bonus_for_turn(&id).is_some() == bonus {
                return id;
            }
        }
    }
}
