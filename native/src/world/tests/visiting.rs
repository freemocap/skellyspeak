//! A visit: how long it lasts, how it ends, and what the next one remembers.
use super::*;
use crate::conversations::visit_prompt::Cue;
use crate::model::{Difficulty, HelpAmount, PracticeSettings};

fn settings(workspace: &Store, conversation: &str) -> PracticeSettings {
    let raw: String = workspace
        .connection
        .query_row(
            "SELECT settings FROM conversation_settings WHERE conversation_id=?1",
            [conversation],
            |r| r.get(0),
        )
        .unwrap();
    serde_json::from_str(&raw).unwrap()
}

/// The learner changes the settings of a chat.
fn keep(workspace: &Store, conversation: &str, settings: &PracticeSettings) {
    workspace
        .connection
        .execute(
            "UPDATE conversation_settings SET settings=?1 WHERE conversation_id=?2",
            params![serde_json::to_string(settings).unwrap(), conversation],
        )
        .unwrap();
}

fn title(workspace: &Store, conversation: &str) -> String {
    workspace
        .connection
        .query_row(
            "SELECT title FROM conversations WHERE id=?1",
            [conversation],
            |r| r.get(0),
        )
        .unwrap()
}

#[test]
fn a_visit_is_whole_after_a_while_and_the_next_one_remembers_it() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let neighbor = role(&village, "greeter-neighbor");
    assert_eq!((neighbor.visits, neighbor.talk.replies), (0, Some(5)));
    let first = talk(&workspace, &village.id, &neighbor.id);
    for said in 0..6 {
        // Whoever has said what they want there is told about it.
        let (text, does) = if said == 0 {
            ("Flores".to_owned(), "choose flowers")
        } else {
            (format!("user in turn-{said}"), "")
        };
        // It goes on for as long as the learner likes.
        let next = coming(&workspace, &first, &text, does).cue;
        assert!(matches!(next, Cue::Say(_)), "{next:?}");
        if said < 5 {
            // The visit is still going, so walking up again carries on with it.
            let again = talk(&workspace, &village.id, &neighbor.id);
            assert_eq!(again.conversation_id, first.conversation_id);
            let turn = format!("turn-{said}");
            exchange(&workspace, &first, &turn, &text, does);
        }
    }
    let met = look_around(&workspace);
    let met = role(&met.villages[0], "greeter-neighbor");
    assert_eq!((met.visits, met.talk.open), (1, false));

    let second = talk(&workspace, &village.id, &neighbor.id);
    assert_ne!(second.conversation_id, first.conversation_id);
    assert_eq!(second.contact_id, first.contact_id);
    assert!(!second.started);
    assert_eq!(
        title(&workspace, &first.conversation_id),
        "Mateo · Oaxaca Valley"
    );
    assert_eq!(
        title(&workspace, &second.conversation_id),
        "Mateo · Oaxaca Valley (2)"
    );
    let topic = |chat: &str| settings(&workspace, chat).direction.topic;
    assert_ne!(
        topic(&first.conversation_id),
        topic(&second.conversation_id)
    );
    let visit = beginning(&workspace, &second);
    assert_eq!(visit.earlier, 1);
    let remembered: Vec<_> = visit
        .remembered
        .iter()
        .map(|message| message.content.as_str())
        .collect();
    assert_eq!(remembered.len(), 6);
    assert_eq!(remembered[0], "user in turn-2");
    assert_eq!(remembered[5], "assistant in turn-4");
}

#[test]
fn a_visit_left_alone_for_long_enough_is_over() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "levant-hills", None);
    let keeper = role(&village, "shopkeeper").id.clone();
    let first = talk(&workspace, &village.id, &keeper);
    let said = |hours: u32| {
        workspace
            .connection
            .execute(
                "UPDATE messages SET created_at=strftime('%Y-%m-%dT%H:%M:%fZ','now',?1)",
                [format!("-{hours} hours")],
            )
            .unwrap();
        talk(&workspace, &village.id, &keeper)
    };
    answer(&workspace, &first.conversation_id, "hello");
    let sooner = said(11);
    assert_eq!(sooner.conversation_id, first.conversation_id);
    assert!(role(&sooner.snapshot.villages[0], "shopkeeper").talk.open);
    let later = said(13);
    assert_ne!(later.conversation_id, first.conversation_id);
    assert!(!role(&later.snapshot.villages[0], "shopkeeper").talk.open);
    // Nobody has said anything in the new one yet, so it waits as it is.
    assert_eq!(said(200).conversation_id, later.conversation_id);
}

#[test]
fn a_hello_nobody_answered_is_said_again() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "levant-hills", None);
    let greeter = role(&village, "greeter-neighbor").id.clone();
    let come_by = || talk(&workspace, &village.id, &greeter);
    let first = come_by().conversation_id;
    say(&workspace, &first, "hello");
    // One that never arrived leaves nothing to come back to.
    let second = come_by().conversation_id;
    assert_ne!(second, first);
    greet(&workspace, &second, "hello-again");
    let ago = |minutes: u32| {
        workspace
            .connection
            .execute(
                "UPDATE messages SET created_at=strftime('%Y-%m-%dT%H:%M:%fZ','now',?1)",
                [format!("-{minutes} minutes")],
            )
            .unwrap();
    };
    let back = come_by();
    assert_eq!((&back.conversation_id, back.started), (&second, true));
    ago(14);
    assert_eq!(come_by().conversation_id, second);
    ago(16);
    let later = come_by();
    assert_ne!(later.conversation_id, second);
    let villager = role(&later.snapshot.villages[0], "greeter-neighbor");
    assert_eq!((villager.visits, villager.talk.open), (0, false));
}

#[test]
fn saying_something_differently_does_not_use_up_a_reply() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let guide = role(&village, "guide");
    assert_eq!(guide.talk.replies, Some(3));
    let chat = talk(&workspace, &village.id, &guide.id);
    answer(&workspace, &chat.conversation_id, "one");
    answer(&workspace, &chat.conversation_id, "two");
    let next =
        |replaced: Option<&str>| listened(visit(&workspace, &chat, replaced, Some("Sí")), "").cue;
    let stories = workspace.config.stories();
    let scene = &stories.of("guide").unwrap().first.as_ref().unwrap().beats;
    assert_eq!(next(None), Cue::Say((&scene[3]).into()));
    assert_eq!(next(Some("two")), Cue::Say((&scene[2]).into()));
}

#[test]
fn a_finished_visit_pays_once() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let guide = role(&village, "guide").id.clone();
    let chat = talk(&workspace, &village.id, &guide);
    answer(&workspace, &chat.conversation_id, "one");
    answer(&workspace, &chat.conversation_id, "two");
    assert!(finished(&look_around(&workspace)).is_empty());
    answer(&workspace, &chat.conversation_id, "three");
    for extra in ["four", "five"] {
        let world = look_around(&workspace);
        let paid = finished(&world);
        assert_eq!((paid.len(), paid[0].delta), (1, 10));
        assert_eq!(role(&world.villages[0], "guide").friendship_xp, 10);
        answer(&workspace, &chat.conversation_id, extra);
    }
}

#[test]
fn the_first_conversation_starts_from_zero_and_the_level_follows_the_learner() {
    for (region, language, met_first) in [
        ("andalusia-coast", "spanish", "guide"),
        ("levant-hills", "arabic", "guide"),
        // Walking past the welcome center does not leave anybody without help.
        ("oaxaca-valley", "spanish", "shopkeeper"),
    ] {
        let (_dir, workspace) = world();
        let village = found(&workspace, region, None);
        let level = |villager: &str| {
            let chat = talk(&workspace, &village.id, &role(&village, villager).id);
            assert_eq!(chat.language_id, language);
            (
                settings(&workspace, &chat.conversation_id),
                chat.conversation_id,
            )
        };
        let (first, chat) = level(met_first);
        assert_eq!(first.difficulty, Difficulty::AbsoluteZero);
        assert_eq!(first.composing_help, HelpAmount::Generous);
        assert!(!first.translation && !first.romanization);
        // What helped goes along to the next person, once there is something to help with.
        let mut changed = first;
        changed.romanization = true;
        keep(&workspace, &chat, &changed);
        // A level that is chosen in one talk holds for everybody who speaks the same.
        let (db, chosen) = (&workspace.connection, Difficulty::Intermediate);
        pace::chosen_in_a_talk(db, &workspace.config, &chat, &chosen).unwrap();
        let (unspoken, _) = level("home-neighbor");
        assert_eq!(unspoken.difficulty, Difficulty::Intermediate);
        assert!(!unspoken.romanization);
        keep(&workspace, &chat, &changed);
        answer(&workspace, &chat, "hello");
        workspace
            .connection
            .execute(
                // After every other, however long this machine took to get here.
                "UPDATE conversations SET last_used=(SELECT MAX(last_used) FROM conversations)+1 WHERE id=?1",
                [&chat],
            )
            .unwrap();
        let (next, _) = level("greeter-neighbor");
        assert_eq!(next.difficulty, Difficulty::Intermediate);
        assert!(!next.translation && next.romanization);
        assert_eq!(next.variety_id, village.variety_id);
    }
}

#[test]
fn the_empty_chat_that_setup_leaves_behind_makes_nobody_experienced() {
    // Whoever set a level for a chat, or has talked in one, is talked with at the level it has. Nobody has
    // done either in the empty one, so it says nothing.
    for (chosen, spoken, expected) in [
        (None, false, Difficulty::AbsoluteZero),
        (
            Some(Difficulty::Intermediate),
            false,
            Difficulty::Intermediate,
        ),
        (Some(Difficulty::Advanced), true, Difficulty::Advanced),
        (None, true, Difficulty::Beginner),
    ] {
        let (_dir, mut workspace) = world();
        workspace.prepare_chat().unwrap();
        let empty = workspace.snapshot().unwrap().conversations[0].id.clone();
        if let Some(level) = chosen {
            let mut practice = settings(&workspace, &empty);
            practice.difficulty = level;
            keep(&workspace, &empty, &practice);
        }
        if spoken {
            answer(&workspace, &empty, "before");
        }
        let village = found(&workspace, "oaxaca-valley", None);
        let chat = talk(&workspace, &village.id, &role(&village, "guide").id);
        let first = settings(&workspace, &chat.conversation_id);
        assert_eq!(first.difficulty, expected);
        assert!(!first.translation && !first.romanization);
    }
}

#[test]
fn everybody_keeps_a_voice_of_their_own() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "levant-hills", None);
    let mut heard = Vec::new();
    for villager in ["guide", "shopkeeper", "greeter-neighbor", "home-neighbor"] {
        let npc = role(&village, villager).id.clone();
        let chat = talk(&workspace, &village.id, &npc).conversation_id;
        let begun = settings(&workspace, &chat);
        // A visit begun before people had voices of their own gets theirs too.
        let mut before = begun.clone();
        before.speech_voice = "alloy".into();
        keep(&workspace, &chat, &before);
        talk(&workspace, &village.id, &npc);
        assert_eq!(settings(&workspace, &chat).speech_voice, begun.speech_voice);
        heard.push(begun.speech_voice);
    }
    assert_eq!(heard, ["ash", "echo", "coral", "sage"]);
}

#[test]
fn villagers_go_on_speaking_the_way_their_village_does() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let neighbor = role(&village, "greeter-neighbor").id.clone();
    let chat = talk(&workspace, &village.id, &neighbor).conversation_id;
    answer(&workspace, &chat, "hello");
    let begun = settings(&workspace, &chat);
    // The language picker changes the variety of whichever chat was open last.
    let mut elsewhere = begun.clone();
    elsewhere.variety_id = "spanish-spain".into();
    keep(&workspace, &chat, &elsewhere);
    let again = talk(&workspace, &village.id, &neighbor);
    assert_eq!(again.conversation_id, chat);
    let after = settings(&workspace, &chat);
    assert_eq!(after.variety_id, "spanish-mexico");
    assert_eq!(after.direction, begun.direction);
}

#[test]
fn partners_who_do_not_live_in_a_village_are_not_on_a_visit() {
    let (_dir, workspace) = world();
    found(&workspace, "oaxaca-valley", None);
    assert!(
        visits::for_turn(
            &workspace.connection,
            &workspace.config,
            "somebody-else",
            "chat",
            None,
            None
        )
        .unwrap()
        .is_none()
    );
}
