//! One recording implementation for everything that is spoken into: a conversation, a drill item and the coach.
use super::RecordingOwner;
use crate::ai::connections::access::ResolvedTarget;
use crate::model::*;
use crate::speech::recording::transcription::views;
use crate::storage::store::Store;
use rusqlite::params;

const ITEM_TEXT: &str = "Quisiera un café, por favor.";

fn setup() -> (
    tempfile::TempDir,
    Store,
    RecordingOwner,
    RecordingOwner,
    ResolvedTarget,
) {
    let dir = tempfile::tempdir().unwrap();
    let mut store = Store::open(&dir.path().join("owners.sqlite3")).unwrap();
    store.prepare_chat().unwrap();
    store
        .connection
        .execute("UPDATE ai_config SET route='hosted'", [])
        .unwrap();
    store
        .set_hosted_connection(1, Some("chat-reference"), "fixture@example.invalid")
        .unwrap();
    store
        .connection
        .execute(
            "UPDATE ai_config SET hosted_credential_id='audio-reference'",
            [],
        )
        .unwrap();
    let conversation = store.snapshot().unwrap().conversations[0].clone();
    store.connection.execute(
        "INSERT INTO drill_items(id,language_id,variety_id,explanation_language,explanation_variety_id,text) VALUES('item','spanish',?1,?2,?3,?4)",
        params![
            conversation.settings.variety_id,
            conversation.settings.explanation_language,
            conversation.settings.explanation_variety_id,
            ITEM_TEXT
        ],
    ).unwrap();
    let target = crate::ai::connections::access::resolve(
        &store.connection,
        crate::ai::connections::access::Capability::Transcription,
    )
    .unwrap();
    (
        dir,
        store,
        RecordingOwner::Conversation(conversation.id),
        RecordingOwner::DrillItem("item".into()),
        target,
    )
}

#[test]
fn a_drill_item_supplies_its_own_language_and_the_line_being_repeated() {
    let (_dir, store, conversation, item, _target) = setup();
    let drill = item.scope(&store).unwrap();
    let chat = conversation.scope(&store).unwrap();
    assert_eq!(drill.language.language_id, "spanish");
    assert_eq!(drill.language.language_tag, chat.language.language_tag);
    assert_eq!(drill.language.variety_id, chat.language.variety_id);
    // The recognizer is told what the learner is repeating, as long as it is told all of it.
    let tag = &drill.language.language_tag;
    assert_eq!(drill.context.unwrap(), format!("{tag}\n{ITEM_TEXT}"));
    let long = format!("{ITEM_TEXT} ").repeat(8);
    let sql = "UPDATE drill_items SET text=?1 WHERE id='item'";
    store.connection.execute(sql, [long.trim()]).unwrap();
    assert_eq!(item.scope(&store).unwrap().context, None);
    // A conversation with no partner message yet has no context to offer.
    assert!(chat.context.is_none());
    // An owner that does not exist resolves to nothing at all.
    let unknown = RecordingOwner::DrillItem("missing".into());
    assert!(unknown.scope(&store).is_err());
    assert!(!unknown.available(&store.connection).unwrap());
}

#[test]
fn the_coach_is_heard_in_the_language_that_it_explains_in() {
    let (_dir, store, conversation, _item, _target) = setup();
    let coach = RecordingOwner::Coach(conversation.id().into());
    let chat = conversation.scope(&store).unwrap();
    let asked = coach.scope(&store).unwrap();
    assert_eq!(chat.language.language_id, "spanish");
    assert_eq!(
        (
            asked.language.language_id.as_str(),
            asked.language.language_tag.as_str()
        ),
        ("english", "en")
    );
    // Its recognizer is chosen for that language as well, and it is told nothing beforehand.
    assert_eq!(asked.language_context.language_id, "english");
    assert_eq!(asked.context, None);
    // Whoever has everything explained in another language asks in that one.
    store.connection.execute("UPDATE conversation_settings SET settings=json_set(settings,'$.explanationLanguage','german','$.explanationVarietyId','german-germany')", []).unwrap();
    let asked = coach.scope(&store).unwrap();
    assert_eq!(asked.language.language_tag, "de");
    assert_eq!(asked.language.variety_id, "german-germany");
    let gone = RecordingOwner::Coach("missing".into());
    assert!(gone.scope(&store).is_err());
    assert!(!gone.available(&store.connection).unwrap());
}

#[test]
fn what_the_coach_is_told_is_on_record_with_its_conversation() {
    let (_dir, mut store, conversation, item, target) = setup();
    let coach = RecordingOwner::Coach(conversation.id().into());
    store.begin_transcription("asked", &coach, &target).unwrap();
    let words = store.finish_transcription("asked", &coach, &target, Ok("Why is that?".into()));
    assert_eq!(words.unwrap(), "Why is that?");
    for owner in [&coach, &conversation] {
        let receipts = views(&store.connection, owner).unwrap();
        assert_eq!(
            (receipts.len(), receipts[0].id.as_str()),
            (1, "asked"),
            "{owner:?}"
        );
        assert_eq!(receipts[0].state, "succeeded");
    }
    assert!(views(&store.connection, &item).unwrap().is_empty());
}

#[test]
fn both_owners_record_through_the_same_receipts_and_stay_separate() {
    let (_dir, mut store, conversation, item, target) = setup();
    for owner in [&conversation, &item] {
        store
            .begin_transcription(owner.id(), owner, &target)
            .unwrap();
        assert_eq!(
            store
                .finish_transcription(owner.id(), owner, &target, Ok("Spoken words".into()))
                .unwrap(),
            "Spoken words"
        );
    }
    for owner in [&conversation, &item] {
        let receipts = views(&store.connection, owner).unwrap();
        assert_eq!(receipts.len(), 1);
        assert_eq!(receipts[0].id, owner.id());
        assert_eq!(receipts[0].state, "succeeded");
        assert_eq!(receipts[0].route, ConnectionRoute::Hosted);
        assert!(
            !serde_json::to_string(&receipts)
                .unwrap()
                .contains("Spoken words")
        );
    }
    // A receipt cannot be claimed or finished through the other owner.
    store
        .begin_transcription("crossed", &item, &target)
        .unwrap();
    assert!(
        store
            .finish_transcription("crossed", &conversation, &target, Ok("Late".into()))
            .is_err()
    );
    assert_eq!(views(&store.connection, &item).unwrap()[0].state, "running");
}

#[test]
fn recording_receipts_have_independent_owners_and_do_not_invent_provider_usage() {
    let (_dir, mut store, conversation, item, target) = setup();
    let before = store.profile().unwrap();
    for owner in [&conversation, &item] {
        store
            .begin_transcription(owner.id(), owner, &target)
            .unwrap();
        store
            .finish_transcription(owner.id(), owner, &target, Ok("Spoken words".into()))
            .unwrap();
    }
    let after = store.profile().unwrap();
    assert_eq!(after.global.attempts, before.global.attempts);
    assert_eq!(after.global.unknown_usage, before.global.unknown_usage);
    assert!(after.personas.iter().all(|p| p.attempts == 0));
    store
        .connection
        .execute("DELETE FROM drill_items WHERE id='item'", [])
        .unwrap();
    let pruned = store.profile().unwrap();
    assert_eq!(pruned.global.attempts, before.global.attempts);
    assert!(views(&store.connection, &item).unwrap().is_empty());
    assert_eq!(
        views(&store.connection, &conversation).unwrap()[0].state,
        "succeeded"
    );
}

#[test]
fn an_archived_item_stops_publication_with_an_unknown_outcome() {
    let (_dir, mut store, _conversation, item, target) = setup();
    store
        .begin_transcription("recording", &item, &target)
        .unwrap();
    store
        .connection
        .execute("UPDATE drill_items SET archived=1", [])
        .unwrap();
    // The audio may already have cost money, so the outcome is unknown, not failed.
    assert_eq!(
        store
            .finish_transcription("recording", &item, &target, Ok("Late speech".into()))
            .unwrap_err()
            .code,
        ErrorCode::UnknownOutcome
    );
    assert_eq!(views(&store.connection, &item).unwrap()[0].state, "unknown");
    // An archived item cannot start a new recording either.
    assert!(store.begin_transcription("second", &item, &target).is_err());
}

#[test]
fn irish_drill_captures_scribe_in_the_shared_transcription_receipt() {
    let (_dir, store, _, drill, _) = setup();
    store
        .connection
        .execute(
            "UPDATE drill_items SET language_id='irish',variety_id='irish-ireland' WHERE id='item'",
            [],
        )
        .unwrap();
    let scope = drill.scope(&store).unwrap();
    let target = crate::ai::connections::speech_routing::resolve(
        &store.connection,
        crate::ai::connections::access::Capability::Transcription,
        &scope.language_context,
    )
    .unwrap();
    assert_eq!(target.model, "scribe_v2");
    assert_eq!(scope.language.language_tag, "ga");
    crate::speech::recording::transcription::begin(
        &store.connection,
        "irish-attempt",
        &drill,
        &target,
    )
    .unwrap();
    let saved: String = store
        .connection
        .query_row(
            "SELECT model FROM transcription_attempts WHERE id='irish-attempt'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(saved, "scribe_v2");
    let metadata = crate::diagnostics::response::metadata(
        &serde_json::json!({"routing": target.audio_resolution}),
        &[],
    );
    assert_eq!(metadata["routing"]["model"], "scribe_v2");
    assert_eq!(metadata["routing"]["requested_model"], "whisper-large-v3");
    assert_eq!(metadata["routing"]["reason"], "compatible_alternative");
}
