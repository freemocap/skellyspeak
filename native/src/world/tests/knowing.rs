//! What is going on with somebody, and what they know about their village as they speak.
use super::*;

fn known(workspace: &Store, chat: &OpenNpcConversationResult) -> Vec<String> {
    visits::for_turn(
        &workspace.connection,
        &workspace.config,
        &chat.contact_id,
        &chat.conversation_id,
        None,
        false,
    )
    .unwrap()
    .unwrap()
    .facts
}

fn scene(workspace: &Store, villager: &str) -> String {
    let village = look_around(workspace).villages.remove(0);
    role(&village, villager).scene.replace("{name}", "X")
}

/// A whole visit that nobody judged.
fn visit(workspace: &Store, village: &VillageView, villager: &str) {
    let npc = role(village, villager);
    let chat = talk(workspace, &village.id, &npc.id).conversation_id;
    for reply in 0..npc.visit_replies {
        answer(workspace, &chat, &format!("{chat}-{reply}"));
    }
    look_around(workspace);
}

fn understand(workspace: &Store, chat: &str, turns: std::ops::Range<u32>) {
    for nth in turns {
        effort(
            workspace,
            chat,
            "partner_understood",
            &format!("{chat}-{nth}"),
        );
    }
    look_around(workspace);
}

#[test]
fn everybody_is_in_the_middle_of_something_from_the_first_hello() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    let scenes: Vec<_> = village.npcs.iter().map(|npc| &npc.scene).collect();
    let different: std::collections::BTreeSet<_> = scenes.iter().collect();
    assert_eq!(different.len(), 7);
    assert_eq!(scene(&workspace, "guide"), "X has never met a skeleton.");
    assert_eq!(
        scene(&workspace, "greeter-neighbor"),
        "X is calling from the square."
    );
}

#[test]
fn a_story_moves_on_with_the_visits_and_with_the_thorns() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    visit(&workspace, &village, "guide");
    // Somebody is stuck, and that is what the guide has in mind.
    assert_eq!(scene(&workspace, "guide"), "X hears somebody calling.");
    visit(&workspace, &village, "guide");
    assert_eq!(scene(&workspace, "guide"), "X is drawing a new map.");
    // Six patches have let go by now, and the square had five.
    assert!(look_around(&workspace).villages[0].awake);
    assert_eq!(
        scene(&workspace, "greeter-neighbor"),
        "X wants the square to come alive."
    );
    visit(&workspace, &village, "greeter-neighbor");
    assert_eq!(
        scene(&workspace, "greeter-neighbor"),
        "X has found half a notice."
    );
    // The shopkeeper is still among the thorns, for one visit and for the next.
    assert_eq!(scene(&workspace, "shopkeeper"), "X cannot find the bread.");
    thorns::clear(
        &workspace.connection,
        &village.id,
        &["shop", "home", "cafe", "workshop", "garden"],
    );
    assert_eq!(
        scene(&workspace, "guide"),
        "X is painting a sign about you."
    );
}

#[test]
fn a_scene_that_began_among_the_thorns_goes_on_when_they_let_go() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    thorns::clear(&workspace.connection, &village.id, &["plaza"]);
    let keeper = role(&village, "shopkeeper").id.clone();
    let chat = talk(&workspace, &village.id, &keeper);
    answer(&workspace, &chat.conversation_id, "one");
    workspace
        .connection
        .execute(
            "UPDATE messages SET created_at=strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 minutes')",
            [],
        )
        .unwrap();
    understand(&workspace, &chat.conversation_id, 0..6);
    let after = look_around(&workspace).villages.remove(0);
    assert!(role(&after, "shopkeeper").free);
    assert_eq!(scene(&workspace, "shopkeeper"), "X cannot find the bread.");
    let facts = known(&workspace, &chat).join("\n");
    assert!(facts.contains("You are free, and your place is open again: the market stall."));
    assert!(!facts.contains("You are still stuck"));
    // The next visit begins with what the thorns have left behind.
    for reply in 1..6 {
        answer(&workspace, &chat.conversation_id, &format!("more-{reply}"));
    }
    assert_eq!(scene(&workspace, "shopkeeper"), "X needs a new awning.");
    let next = talk(&workspace, &village.id, &keeper);
    assert_ne!(next.conversation_id, chat.conversation_id);
    assert!(!known(&workspace, &next).join("\n").contains("You are free"));
}

#[test]
fn whoever_is_stuck_knows_how_far_the_thorns_are_gone() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    let greeter = role(&village, "greeter-neighbor").id.clone();
    let chat = talk(&workspace, &village.id, &greeter);
    let facts = known(&workspace, &chat);
    assert!(facts[0].starts_with("It is ") && facts[0].ends_with(" in Oaxaca Valley."));
    let has = |facts: &[String], part: &str| facts.iter().any(|fact| fact.contains(part));
    assert!(has(&facts, "at your own place: the village square."));
    assert!(has(&facts, "have let go so far: 0 of 5."));
    assert!(has(&facts, "Free of thorns: the welcome center (Itzel)."));
    assert!(has(
        &facts,
        "Still under thorns, with whoever is stuck there: the market stall (Carmen), the cottage (Rosario), the coffee counter (Diego)"
    ));
    assert!(!has(&facts, "Since this conversation began"));
    understand(&workspace, &chat.conversation_id, 0..2);
    let facts = known(&workspace, &chat);
    assert!(has(&facts, "have let go so far: 2 of 5."));
    assert!(has(&facts, "Patches: 2, at the village square."));
}

#[test]
fn what_the_learner_chose_is_known_to_everybody() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "levant-hills", None);
    let keeper = role(&village, "shopkeeper").id.clone();
    let chat = talk(&workspace, &village.id, &keeper);
    let asks = "The learner still has to decide something for you, and nobody else can: red, blue or green.";
    assert!(
        known(&workspace, &chat)
            .iter()
            .any(|fact| fact.starts_with(asks))
    );
    answer_with(&workspace, &chat.conversation_id, "one", "أزرق");
    look_around(&workspace);
    let blue = "The shop has a new awning, in the color the learner chose: blue.";
    let facts = known(&workspace, &chat);
    assert!(facts.iter().any(|fact| fact == blue));
    assert!(
        !facts
            .iter()
            .any(|fact| fact.starts_with("The learner still has"))
    );
    let guide = talk(&workspace, &village.id, &role(&village, "guide").id);
    assert!(known(&workspace, &guide).iter().any(|fact| fact == blue));
}

#[test]
fn once_everybody_is_free_that_is_known_as_well() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let guide = talk(&workspace, &village.id, &role(&village, "guide").id);
    let done = "No thorns are left in the village, and that is the learner's doing.";
    assert!(!known(&workspace, &guide).iter().any(|fact| fact == done));
    thorns::clear(
        &workspace.connection,
        &village.id,
        &["cafe", "workshop", "garden"],
    );
    let facts = known(&workspace, &guide);
    assert!(facts.iter().any(|fact| fact == done));
    assert!(
        !facts
            .iter()
            .any(|fact| fact.starts_with("Still under thorns"))
    );
}

/// A line that is written already can be shown to somebody who has not set up any AI yet.
#[test]
fn what_somebody_is_about_to_say_is_known_until_they_have_said_it() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    let line = |villager: &str| {
        role(&look_around(&workspace).villages[0], villager)
            .first_line
            .clone()
    };
    let hello = Some("¡Ay, un esqueleto! ¿Hablas español?".to_owned());
    assert_eq!(line("guide"), hello);
    let guide = role(&village, "guide").id.clone();
    let chat = talk(&workspace, &village.id, &guide).conversation_id;
    assert_eq!(line("guide"), hello);
    answer(&workspace, &chat, "first");
    assert_eq!(line("guide"), None);
    // Everybody else has something of their own to say.
    assert_eq!(line("shopkeeper").as_deref(), Some("¡Mi pan! ¿Ves mi pan?"));
}
