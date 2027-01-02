//! What is going on with somebody, and what they know about their village as they speak.
use super::*;

fn known(workspace: &Store, chat: &OpenNpcConversationResult) -> Vec<String> {
    coming(workspace, chat, "Sí", "").facts.clone()
}

/// The card line shown for this villager.
fn card(workspace: &Store, villager: &str) -> String {
    let village = look_around(workspace).villages.remove(0);
    role(&village, villager).talk.scene.clone()
}

/// What is going on with them, by the id of the scene (for mechanical scenes whose authored title is shown).
fn scene(workspace: &Store, villager: &str) -> String {
    let title = card(workspace, villager);
    let story = workspace.config.stories().of(villager).unwrap();
    let first = story.first.iter().chain(&story.freed);
    let mut scenes = first.chain(&story.thorns).chain(&story.later);
    scenes.find(|one| one.title == title).unwrap().id.clone()
}

/// A whole visit that nobody judged, at which the learner's first message does something.
fn stay(workspace: &Store, village: &VillageView, villager: &str, does: &str) {
    let npc = role(village, villager);
    let chat = talk(workspace, &village.id, &npc.id);
    for reply in 0..npc.talk.replies.unwrap_or(5) {
        let turn = format!("{}-{reply}", chat.conversation_id);
        let does = if reply == 0 { does } else { "" };
        exchange(workspace, &chat, &turn, "Sí", does);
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
    let scenes: Vec<_> = village.npcs.iter().map(|npc| &npc.talk.scene).collect();
    let different: std::collections::BTreeSet<_> = scenes.iter().collect();
    assert_eq!(different.len(), 7);
    assert_eq!(scene(&workspace, "guide"), "guide-arrival");
    assert_eq!(scene(&workspace, "greeter-neighbor"), "square-stuck");
}

#[test]
fn a_story_moves_on_with_the_visits_and_with_the_thorns() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    stay(&workspace, &village, "guide", "");
    // Non-mechanical guide visits show the clean role status instead of micro-chore titles.
    assert_eq!(card(&workspace, "guide"), "{name} runs the welcome center.");
    stay(&workspace, &village, "guide", "");
    assert_eq!(card(&workspace, "guide"), "{name} runs the welcome center.");
    // The last patches on the square wait for whoever is stuck there.
    assert_eq!(scene(&workspace, "greeter-neighbor"), "square-stuck");
    let mateo = role(&village, "greeter-neighbor").id.clone();
    let chat = talk(&workspace, &village.id, &mateo).conversation_id;
    understand(&workspace, &chat, 0..4);
    assert!(look_around(&workspace).villages[0].awake);
    assert_eq!(scene(&workspace, "greeter-neighbor"), "square-party");
    // It takes somebody to say what.
    stay(&workspace, &village, "greeter-neighbor", "");
    assert_eq!(scene(&workspace, "greeter-neighbor"), "square-party");
    stay(&workspace, &village, "greeter-neighbor", "choose flowers");
    assert_eq!(
        card(&workspace, "greeter-neighbor"),
        "{name} is out on the square."
    );
    assert_eq!(scene(&workspace, "shopkeeper"), "shop-stuck");
    thorns::clear(
        &workspace.connection,
        &village.id,
        &["shop", "home", "cafe", "workshop", "garden"],
    );
    assert_eq!(card(&workspace, "guide"), "{name} runs the welcome center.");
}

#[test]
fn a_talk_that_began_among_the_thorns_stays_what_it_was_when_they_let_go() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    thorns::clear(&workspace.connection, &village.id, &["plaza"]);
    let keeper = role(&village, "shopkeeper").id.clone();
    let chat = talk(&workspace, &village.id, &keeper);
    answer(&workspace, &chat.conversation_id, "one");
    wait(&workspace, 1);
    understand(&workspace, &chat.conversation_id, 0..5);
    let after = look_around(&workspace).villages.remove(0);
    assert!(role(&after, "shopkeeper").free);
    let facts = known(&workspace, &chat).join("\n");
    assert!(facts.contains("your own place, the small shop, have just let go. You are free."));
    assert!(!facts.contains("Babel brambles hold you fast"));
    // What they need now is for another visit.
    assert!(!facts.contains("awning"));
    assert_eq!(scene(&workspace, "shopkeeper"), "shop-awning");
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
    assert!(has(&facts, "in front of your own place, the town square."));
    assert!(has(
        &facts,
        "0 of 3 patches of brambles have let go so far."
    ));
    assert!(has(&facts, "Free of brambles: the welcome center (Itzel)."));
    assert!(has(
        &facts,
        "Brambles still have these, with somebody stuck there: the small shop (Carmen), the cottage (Rosario), the small café (Diego)"
    ));
    assert!(!has(&facts, "since you two began to talk"));
    understand(&workspace, &chat.conversation_id, 0..2);
    let facts = known(&workspace, &chat);
    assert!(has(
        &facts,
        "2 of 3 patches of brambles have let go so far."
    ));
    assert!(has(&facts, "began to talk: 2, at the town square."));
}

#[test]
fn what_the_learner_chose_is_known_to_everybody() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "levant-hills", None);
    let keeper = role(&village, "shopkeeper").id.clone();
    let chat = talk(&workspace, &village.id, &keeper);
    let blue = "The shop has a new awning, in the color the learner chose: blue.";
    let knows = |facts: &[String]| facts.iter().any(|fact| fact == blue);
    assert!(!knows(&known(&workspace, &chat)));
    exchange(&workspace, &chat, "one", "أزرق", "choose blue");
    look_around(&workspace);
    assert!(knows(&known(&workspace, &chat)));
    let guide = talk(&workspace, &village.id, &role(&village, "guide").id);
    assert!(knows(&known(&workspace, &guide)));
}

#[test]
fn once_everybody_is_free_that_is_known_as_well() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let guide = talk(&workspace, &village.id, &role(&village, "guide").id);
    let done = "No brambles are left in the village, thanks to the learner.";
    assert!(!known(&workspace, &guide).iter().any(|fact| fact == done));
    thorns::clear(
        &workspace.connection,
        &village.id,
        &["cafe", "workshop", "garden"],
    );
    let facts = known(&workspace, &guide);
    assert!(facts.iter().any(|fact| fact == done));
    assert!(!facts.iter().any(|fact| fact.starts_with("Still closed in")));
}

/// A line that is written already can be shown to somebody who has not set up any AI yet.
#[test]
fn what_somebody_is_about_to_say_is_known_until_they_have_said_it() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    let line = |villager: &str| {
        role(&look_around(&workspace).villages[0], villager)
            .talk
            .first_line
            .clone()
    };
    let hello = Some(written(&workspace, "guide-arrival"));
    assert_eq!(line("guide"), hello);
    let guide = role(&village, "guide").id.clone();
    let chat = talk(&workspace, &village.id, &guide).conversation_id;
    assert_eq!(line("guide"), hello);
    answer(&workspace, &chat, "first");
    assert_eq!(line("guide"), None);
    // Everybody else has something of their own to say.
    let shop = Some(written(&workspace, "shop-stuck"));
    assert_eq!(line("shopkeeper"), shop);
}
