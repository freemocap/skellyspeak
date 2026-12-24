//! Villagers begin with a line written for them where the learner is only beginning.
use super::*;
use crate::conversations::{direction::ConversationStartConfig, phrase_start};
use crate::model::Difficulty;
use crate::world::{CreateVillageInput, store as world, villagers};

/// Walks up to a villager at a level and has them speak first. Returns the chat and its
/// opening turn.
fn greeted(store: &mut Store, region: &str, villager: &str, level: Difficulty) -> (String, String) {
    let village = world::open_world(&store.connection, &store.session_id, &store.config)
        .unwrap()
        .villages
        .into_iter()
        .find(|village| village.region_id == region)
        .unwrap_or_else(|| {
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
            .unwrap()
            .villages
            .into_iter()
            .find(|village| village.region_id == region)
            .unwrap()
        });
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
    let hello = "مَرْحَبًا! أَنَا ليلى. شُو اِسْمَك؟";
    let (_, turn) = greeted(
        &mut store,
        "levant-hills",
        "greeter-neighbor",
        Difficulty::AbsoluteZero,
    );
    let context = captured(&store, &turn);
    assert_eq!(context["phraseSeed"]["text"], hello);
    assert_eq!(context["phraseSeed"]["villageOpener"], "meet");
    let messages = context["messages"].as_array().unwrap();
    assert_eq!(messages.len(), 2);
    assert_eq!(
        serde_json::from_str::<serde_json::Value>(messages[1]["content"].as_str().unwrap())
            .unwrap(),
        serde_json::json!({ "phrase": hello })
    );
    assert_eq!(context["speechVoice"], "coral");

    // Marks, capitals and punctuation may come back differently; the words may not.
    for said in [hello, "مرحبا! أنا ليلى. شو اسمك؟", "مرحبا أنا ليلى شو اسمك"]
    {
        phrase_start::validate(&store.connection, &turn, said).unwrap();
    }
    for said in ["مرحبًا! أنا ليلى. شو هاد؟", "أنا ليلى.", ""] {
        assert!(phrase_start::validate(&store.connection, &turn, said).is_err());
    }
}

#[test]
fn who_speaks_and_how_far_along_the_learner_is_decide_the_first_line() {
    let (_dir, mut store, _) = setup();
    let mut line = |villager, level| {
        let (_, turn) = greeted(&mut store, "oaxaca-valley", villager, level);
        captured(&store, &turn)["phraseSeed"]["text"]
            .as_str()
            .map(str::to_owned)
    };
    assert_eq!(
        line("shopkeeper", Difficulty::AbsoluteZero).as_deref(),
        Some("¡Hola! Soy Carmen. ¿Qué quieres comprar?")
    );
    assert_eq!(
        line("greeter-neighbor", Difficulty::Beginner).as_deref(),
        Some("¡Hola! Soy Mateo. ¿Cómo te llamas?")
    );
    // From the third level on they find their own words.
    assert_eq!(line("home-neighbor", Difficulty::Intermediate), None);
}
