//! Villagers begin with a line written for them where the learner is only beginning.
use super::*;
use crate::ai::graph::*;
use crate::conversations::direction::ConversationStartConfig;
use crate::model::Difficulty;
use crate::world::{CreateVillageInput, store as world, thorns, villagers};

/// Walks up to a villager at a level and has them speak first. Returns the chat and its
/// opening turn.
pub(super) fn greeted(
    store: &mut Store,
    region: &str,
    villager: &str,
    level: Difficulty,
) -> (String, String) {
    let find = |snapshot: crate::world::WorldSnapshot| {
        snapshot
            .villages
            .into_iter()
            .find(|village| village.region_id == region)
    };
    let look = |store: &Store| {
        find(world::open_world(&store.connection, &store.session_id, &store.config).unwrap())
    };
    let founded = look(store).unwrap_or_else(|| {
        find(
            world::create_village(
                &store.connection,
                &store.session_id,
                &store.config,
                CreateVillageInput {
                    region_id: region.into(),
                    template_id: None,
                    name: None,
                    language_id: None,
                    variety_id: None,
                    flavor: None,
                },
            )
            .unwrap(),
        )
        .unwrap()
    });
    // Everybody can be talked with once the square is free.
    thorns::clear(&store.connection, &founded.id, &["plaza"]);
    let village = look(store).unwrap();
    let npc = village
        .npcs
        .iter()
        .find(|npc| npc.template_npc_id == villager)
        .unwrap();
    let chat = villagers::open_npc_conversation(
        &store.connection,
        &store.session_id,
        &store.config,
        &village.id,
        &npc.id,
        false,
        Some(level.clone()),
    )
    .unwrap()
    .conversation_id;
    let current = store
        .snapshot()
        .unwrap()
        .conversations
        .into_iter()
        .find(|conversation| conversation.id == chat)
        .unwrap();
    let turn = apply(
        store,
        Action::StartConversation {
            conversation_id: chat.clone(),
            configuration: ConversationStartConfig {
                prompt_editor: None,
                difficulty: level,
                variety_id: current.settings.variety_id,
                direction: current.settings.direction,
            },
            message: None,
            input: None,
            expected_revision: current.revision,
        },
    )
    .entity_id;
    (chat, turn)
}

/// The first line of a scene as somebody has written it for this language.
fn written(store: &Store, (language, variety): (&str, &str), scene: &str) -> String {
    let line = store.config.phrasebook().opener(language, variety, scene);
    line.unwrap().text.clone()
}
const MEXICO: (&str, &str) = ("spanish", "spanish-mexico");

fn captured(store: &Store, turn: &str) -> serde_json::Value {
    let raw: String = store
        .connection
        .query_row("SELECT context FROM turns WHERE id=?1", [turn], |r| {
            r.get(0)
        })
        .unwrap();
    serde_json::from_str(&raw).unwrap()
}

#[test]
fn somebody_who_is_only_beginning_hears_a_line_that_was_written_down() {
    let (_dir, mut store, _) = setup();
    let levant = ("arabic", "arabic-levantine");
    let hello = written(&store, levant, "square-party");
    let (_, turn) = greeted(
        &mut store,
        "levant-hills",
        "greeter-neighbor",
        Difficulty::AbsoluteZero,
    );
    let context = captured(&store, &turn);
    assert_eq!(
        context["writtenLine"],
        serde_json::json!({ "source": "square-party", "text": hello })
    );
    // Whoever helps with an answer still knows who is speaking and where.
    assert_eq!(context["messages"].as_array().unwrap().len(), 1);
    assert_eq!(context["speechVoice"], "coral");
    // What a villager says later on is written by the model that can keep more in mind.
    assert_eq!(context["replyRole"], "standard");
}

/// Nothing an AI could do can keep somebody from saying hello, and it costs nothing.
#[tokio::test]
async fn a_line_that_was_written_down_is_said_without_asking_anybody() {
    let (_dir, mut store, _) = setup();
    let (chat, turn) = greeted(
        &mut store,
        "oaxaca-valley",
        "guide",
        Difficulty::AbsoluteZero,
    );
    // No provider can be reached; only work done on this computer is taken up.
    for _ in 0..12 {
        let claim = store
            .graph_runtime
            .next(
                &mut store.connection,
                false,
                &store.config,
                &store.session_id,
            )
            .unwrap();
        let Some(claim) = claim else { break };
        assert_eq!(claim.resource, Resource::Local);
        let report = claim
            .invocation
            .execute(EvidenceLimits {
                observations: 16,
                bytes: 65536,
            })
            .await;
        store
            .graph_runtime
            .finish(&mut store.connection, &chat, &turn, report)
            .unwrap();
    }
    let said = store.conversation_snapshot(&chat, None).unwrap().messages;
    assert_eq!(said.len(), 1);
    assert_eq!(said[0].text, written(&store, MEXICO, "guide-arrival"));
    let graph = store
        .graph_runtime
        .inspection(&store.connection, &chat, &turn)
        .unwrap()
        .unwrap();
    assert_eq!(graph.nodes["reply"], Disposition::Adopted);
    let sent: i64 = store
        .connection
        .query_row("SELECT count(*) FROM graph_transport_identities", [], |r| {
            r.get(0)
        })
        .unwrap();
    assert_eq!(sent, 0);
}

#[test]
fn who_speaks_and_how_far_along_the_learner_is_decide_the_first_line() {
    let (_dir, mut store, _) = setup();
    let [shop, square] = ["shop-stuck", "square-party"].map(|scene| written(&store, MEXICO, scene));
    let mut line = |villager, level| {
        let (_, turn) = greeted(&mut store, "oaxaca-valley", villager, level);
        captured(&store, &turn)["writtenLine"]["text"]
            .as_str()
            .map(str::to_owned)
    };
    assert_eq!(
        line("shopkeeper", Difficulty::AbsoluteZero).as_deref(),
        Some(&*shop)
    );
    assert_eq!(
        line("greeter-neighbor", Difficulty::Beginner).as_deref(),
        Some(&*square)
    );
    // From the third level on they find their own words.
    assert_eq!(line("home-neighbor", Difficulty::Intermediate), None);
}
