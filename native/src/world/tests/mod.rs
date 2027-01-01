use super::hearing::Heard;
use super::*;
use crate::conversations::visit_prompt::{Cue, Purpose, Visit};
use crate::storage::store::Store;
use deeds::Deed;
use rusqlite::params;
use tempfile::TempDir;

mod asking;
mod boxing;
mod choosing;
mod clearing;
mod doing;
mod earning;
mod finding;
mod following;
mod gossip;
mod growing;
mod guests;
mod hands;
mod hard;
mod held;
mod joining;
mod knowing;
mod levels;
mod lifting;
mod multilingual;
mod neighbors;
mod overland;
mod pacing;
mod purse;
mod ranging;
mod reaching;
mod rooms;
mod serving;
mod settling;
mod spending;
mod telling;
mod villages;
mod visiting;

fn world() -> (TempDir, Store) {
    let dir = tempfile::tempdir().unwrap();
    let workspace = Store::open(&dir.path().join("world.sqlite3")).unwrap();
    (dir, workspace)
}

/// What a scene is called for whoever is about to walk up to this villager.
fn title(workspace: &Store, villager: &str, scene: &str) -> String {
    let story = workspace.config.stories().of(villager).unwrap();
    story.find(scene).unwrap().title.clone()
}

/// The first line of a scene, as somebody has written it for Mexico.
fn written(workspace: &Store, scene: &str) -> String {
    let book = workspace.config.phrasebook();
    let line = book.opener("spanish", "spanish-mexico", scene);
    line.unwrap().text.clone()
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

/// A village in which one can play on the square, for tests that need nothing else of it.
pub(super) fn with_a_square(workspace: &Store) -> String {
    found(workspace, "oaxaca-valley", None).id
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
    talk_from(workspace, village, npc, false, difficulty)
}

/// `inside` their place, or in front of it.
fn talk_from(
    workspace: &Store,
    village: &str,
    npc: &str,
    inside: bool,
    difficulty: Option<Difficulty>,
) -> OpenNpcConversationResult {
    villagers::open_npc_conversation(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        village,
        npc,
        inside,
        difficulty,
    )
    .unwrap()
}

/// What a villager's next message is given to go by.
struct Coming {
    cue: Cue,
    /// The words they are given for what they say.
    named: Vec<(String, String)>,
    /// What was heard in the learner's message.
    heard: Option<Heard>,
    visit: Visit,
}

impl std::ops::Deref for Coming {
    type Target = Visit;
    fn deref(&self) -> &Visit {
        &self.visit
    }
}

impl Coming {
    fn deeds(&self) -> &[Deed] {
        self.heard.as_ref().map_or(&[], |heard| &heard.deeds)
    }

    fn asks(&self) -> bool {
        self.heard.as_ref().is_some_and(|heard| heard.asks)
    }

    /// The end of what whoever answers is given.
    fn ending(&self, workspace: &Store) -> String {
        let content = workspace.config.conversation_prompt();
        let level = &Difficulty::Beginner;
        self.visit.ending(content, "", level).unwrap()
    }
}

/// Where the villager speaks first.
fn beginning(workspace: &Store, chat: &OpenNpcConversationResult) -> Coming {
    let visit = visit(workspace, chat, None, None);
    let Purpose::First(direction) = visit.purpose.clone() else {
        panic!("nobody has said anything yet")
    };
    Coming {
        cue: direction.cue,
        named: direction.named,
        heard: None,
        visit,
    }
}

fn visit(
    workspace: &Store,
    chat: &OpenNpcConversationResult,
    replaced: Option<&str>,
    text: Option<&str>,
) -> Visit {
    visits::for_turn(
        &workspace.connection,
        &workspace.config,
        &chat.contact_id,
        &chat.conversation_id,
        replaced,
        text,
    )
    .unwrap()
    .unwrap()
}

/// After the learner has said `text`, and that was heard to do this; see `hearing::tests::answers`.
fn coming(workspace: &Store, chat: &OpenNpcConversationResult, text: &str, does: &str) -> Coming {
    listened(visit(workspace, chat, None, Some(text)), does)
}

fn listened(visit: Visit, does: &str) -> Coming {
    let Purpose::Next(next) = &visit.purpose else {
        panic!("the learner has said something")
    };
    let answers = hearing::tests::answers(&next.moment, does);
    let heard = next.moment.hear(&answers, "model");
    let after = next.after[&heard.turn].clone();
    Coming {
        cue: after.cue,
        named: after.named,
        heard: Some(heard),
        visit,
    }
}

/// One exchange as the app has it: it is found out what the learner's message does, whoever answers is
/// told, and with the answer it comes true.
fn exchange(
    workspace: &Store,
    chat: &OpenNpcConversationResult,
    turn: &str,
    text: &str,
    does: &str,
) -> Coming {
    let coming = coming(workspace, chat, text, does);
    answer_with(workspace, &chat.conversation_id, turn, text);
    keep(workspace, turn, &coming);
    coming
}

/// What was heard is written down with the message.
fn keep(workspace: &Store, turn: &str, coming: &Coming) {
    let heard = coming.heard.as_ref().unwrap();
    hearing::record::keep(&workspace.connection, turn, heard).unwrap();
}

/// Lets the clock go on, which tells things apart that happened in one conversation.
fn moment() {
    std::thread::sleep(std::time::Duration::from_millis(3));
}

/// Everything that has been said so far was said this many minutes ago.
fn wait(workspace: &Store, minutes: u32) {
    workspace
        .connection
        .execute(
            "UPDATE messages SET created_at=strftime('%Y-%m-%dT%H:%M:%fZ','now',?1)",
            [format!("-{minutes} minutes")],
        )
        .unwrap();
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
    let reply = format!("assistant in {turn}");
    let said = [("user", text), ("assistant", reply.as_str())];
    write_down(workspace, conversation, turn, "persona_reply", &said);
}

/// Everything that was said in a turn, word for word.
fn write_down(
    workspace: &Store,
    conversation: &str,
    turn: &str,
    channel: &str,
    said: &[(&str, &str)],
) {
    say(workspace, conversation, turn);
    workspace
        .connection
        .execute(
            "INSERT INTO turn_execution_owners(turn_id,executor,channel) VALUES(?1,'legacy',?2)",
            [turn, channel],
        )
        .unwrap();
    for (speaker, said) in said {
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
