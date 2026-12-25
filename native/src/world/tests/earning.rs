//! What practice pays in coins, and what it does not.
use super::*;

fn coins(workspace: &Store) -> i64 {
    look_around(workspace).coin_balance
}

#[test]
fn a_message_that_was_answered_pays_whether_it_was_understood_or_not() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let neighbor = role(&village, "greeter-neighbor").id.clone();
    let mut plain = turn(&workspace, false);

    let opened = talk(&workspace, &village.id, &neighbor);
    assert!(!opened.started);
    greet(&workspace, &opened.conversation_id, "hello");
    let waiting = plain();
    say(&workspace, &opened.conversation_id, &waiting);
    let world = look_around(&workspace);
    assert_eq!(world.coin_balance, 0, "nothing was answered yet");
    assert_eq!(
        world.behavioral_state.onboarding_step,
        "visit_welcome_center"
    );

    answer(&workspace, &opened.conversation_id, &plain());
    let world = look_around(&workspace);
    assert_eq!(world.coin_balance, 5);
    assert_eq!(world.behavioral_state.onboarding_step, "visit_shop_and_buy");
    assert_eq!(world.recent_ledger[0].metadata["kind"], "message");
    // Looking again pays nothing more, and neither does having been understood.
    effort(
        &workspace,
        &opened.conversation_id,
        "partner_understood",
        "heard",
    );
    let world = look_around(&workspace);
    assert_eq!(world.coin_balance, 5);
    assert_eq!(
        role(&world.villages[0], "greeter-neighbor").friendship_xp,
        3
    );
}

#[test]
fn everything_else_that_is_practice_pays_once() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let chat = talk(&workspace, &village.id, &role(&village, "guide").id).conversation_id;
    let mut paid = 0;
    for (dimension, source, amount, kind) in [
        ("revisions_sent", "better", 8, "ownCorrection"),
        ("explorations", "reading:one", 2, "lookup"),
        ("practice_attempts", "receipt", 3, "practice"),
        ("bot", "inspection:one", 2, "inspection"),
    ] {
        effort(&workspace, &chat, dimension, source);
        paid += amount;
        assert_eq!(coins(&workspace), paid, "{dimension}");
        let world = look_around(&workspace);
        assert_eq!(world.coin_balance, paid, "{dimension} once more");
        assert_eq!(world.recent_ledger[0].metadata["kind"], kind);
    }
    // Setting a conversation up is not practice, and neither is making somebody up.
    effort(&workspace, &chat, "bot", "steering:chat");
    effort(&workspace, &chat, "bot", "persona:one");
    effort(&workspace, &chat, "no_issues_flagged", "clean");
    assert_eq!(coins(&workspace), paid);
}

#[test]
fn the_arrival_goes_from_the_guide_to_a_neighbor_to_the_shop() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "levant-hills", None);
    let step = || look_around(&workspace).behavioral_state.onboarding_step;
    let mut plain = turn(&workspace, false);
    let mut say_something = |villager: &str| {
        let chat = talk(&workspace, &village.id, &role(&village, villager).id);
        answer(&workspace, &chat.conversation_id, &plain());
    };
    assert_eq!(step(), "visit_welcome_center");
    say_something("guide");
    assert_eq!(step(), "greet_neighbor");
    say_something("home-neighbor");
    assert_eq!(step(), "visit_shop_and_buy");
    save_up(&workspace, 15);
    buy(
        &workspace,
        &village.id,
        "warm-loaf",
        PurchaseMode::GestureAssisted,
        "a",
    )
    .unwrap();
    assert_eq!(step(), "completed");
}

/// A chat with a partner who lives nowhere.
fn chat_elsewhere(workspace: &Store) -> String {
    let config = &workspace.config;
    let learner = store::learner_id(&workspace.connection).unwrap();
    let (_, contact) = crate::storage::store::create_persona(
        &workspace.connection,
        config,
        &learner,
        "spanish",
        config.starter_persona("spanish").unwrap(),
    )
    .unwrap();
    let preferences: String = workspace
        .connection
        .query_row("SELECT preferences FROM learner", [], |r| r.get(0))
        .unwrap();
    crate::storage::store::create_conversation(
        &workspace.connection,
        &contact,
        "spanish",
        "Elsewhere",
        &config
            .preference_defaults("spanish", &serde_json::from_str(&preferences).unwrap())
            .unwrap(),
    )
    .unwrap()
}

#[test]
fn practice_outside_the_village_pays_too_but_lets_no_thorns_go() {
    let (_dir, workspace) = world();
    found_asleep(&workspace, "oaxaca-valley", None);
    let chat = chat_elsewhere(&workspace);
    answer(&workspace, &chat, "elsewhere");
    effort(&workspace, &chat, "partner_understood", "elsewhere");
    effort(&workspace, &chat, "explorations", "reading:one");
    let world = look_around(&workspace);
    assert_eq!(world.coin_balance, 7);
    assert!(
        world
            .recent_ledger
            .iter()
            .all(|entry| entry.village_id.is_none())
    );
    assert!(
        world.villages[0]
            .buildings
            .iter()
            .all(|place| place.cleared == 0)
    );
}

#[test]
fn nothing_counts_from_before_there_was_a_village() {
    let (_dir, workspace) = world();
    let chat = chat_elsewhere(&workspace);
    for turn in ["one", "two"] {
        answer(&workspace, &chat, turn);
        effort(&workspace, &chat, "explorations", turn);
    }
    assert_eq!(coins(&workspace), 0);
    let earlier = "2020-01-01T00:00:00.000Z";
    for table in ["turns", "effort_awards"] {
        workspace
            .connection
            .execute(&format!("UPDATE {table} SET created_at=?1"), [earlier])
            .unwrap();
    }
    found(&workspace, "oaxaca-valley", None);
    assert_eq!(coins(&workspace), 0);
    answer(&workspace, &chat, "three");
    assert_eq!(coins(&workspace), 5);
}

#[test]
fn a_tip_is_drawn_from_the_message_and_cannot_be_rerolled() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let neighbor = role(&village, "greeter-neighbor").id.clone();
    let lucky = turn(&workspace, true)();
    let amount = workspace
        .config
        .behavioral_shaping()
        .bonus_for_turn(&lucky)
        .unwrap()
        .coin_amount;
    let opened = talk(&workspace, &village.id, &neighbor);
    answer(&workspace, &opened.conversation_id, &lucky);
    assert_eq!(coins(&workspace), 5 + i64::from(amount));
    assert_eq!(coins(&workspace), 5 + i64::from(amount));
}
