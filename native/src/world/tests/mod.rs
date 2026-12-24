use super::*;
use crate::storage::store::Store;
use rusqlite::params;
use tempfile::TempDir;

mod earning;
mod spending;
mod villages;

fn world() -> (TempDir, Store) {
    let dir = tempfile::tempdir().unwrap();
    let workspace = Store::open(&dir.path().join("world.sqlite3")).unwrap();
    (dir, workspace)
}

fn found(workspace: &Store, region: &str, language: Option<(&str, &str)>) -> VillageView {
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

fn look_around(workspace: &Store) -> WorldSnapshot {
    store::open_world(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
    )
    .unwrap()
}

fn role<'a>(village: &'a VillageView, id: &str) -> &'a VillageNpcView {
    village
        .npcs
        .iter()
        .find(|npc| npc.template_npc_id == id)
        .unwrap()
}

fn talk(workspace: &Store, village: &str, npc: &str) -> OpenNpcConversationResult {
    villagers::open_npc_conversation(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        village,
        npc,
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
