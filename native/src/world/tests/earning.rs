//! What practice pays, and what it does not.
use super::*;

#[test]
fn opening_a_conversation_earns_nothing_but_being_understood_does() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let neighbor = role(&village, "greeter-neighbor").id.clone();
    let mut plain = turn(&workspace, false);

    let opened = talk(&workspace, &village.id, &neighbor);
    assert!(!opened.started);
    assert_eq!(opened.snapshot.coin_balance, 20);
    assert_eq!(
        opened.snapshot.behavioral_state.onboarding_step,
        "visit_welcome_center"
    );

    let first = plain();
    effort(
        &workspace,
        &opened.conversation_id,
        "partner_understood",
        &first,
    );
    // 20 to start, 8 for the turn, 15 for meeting somebody new.
    let after = look_around(&workspace);
    assert_eq!(after.coin_balance, 43);
    assert_eq!(after.behavioral_state.onboarding_step, "visit_shop_and_buy");
    assert_eq!(
        role(&after.villages[0], "greeter-neighbor").friendship_xp,
        3
    );
    assert_eq!(after.villages[0].town_xp, 5);
    // Looking again pays nothing more.
    assert_eq!(look_around(&workspace).coin_balance, 43);

    let second = plain();
    effort(
        &workspace,
        &opened.conversation_id,
        "partner_understood",
        &second,
    );
    effort(
        &workspace,
        &opened.conversation_id,
        "revisions_sent",
        &second,
    );
    // 8 for the turn and 15 for the repair; meeting them was already paid.
    assert_eq!(look_around(&workspace).coin_balance, 66);
}

#[test]
fn the_arrival_goes_from_the_guide_to_a_neighbor_to_the_shop_to_a_first_building() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "levant-hills", None);
    let step = || look_around(&workspace).behavioral_state.onboarding_step;
    let mut plain = turn(&workspace, false);
    let mut understood_by = |villager: &str| {
        let chat = talk(&workspace, &village.id, &role(&village, villager).id);
        effort(
            &workspace,
            &chat.conversation_id,
            "partner_understood",
            &plain(),
        );
    };
    assert_eq!(step(), "visit_welcome_center");
    understood_by("guide");
    assert_eq!(step(), "greet_neighbor");
    understood_by("home-neighbor");
    assert_eq!(step(), "visit_shop_and_buy");
    buy(
        &workspace,
        &village.id,
        "warm-loaf",
        PurchaseMode::GestureAssisted,
        "a",
    )
    .unwrap();
    assert_eq!(step(), "complete_first_upgrade");
    save_up(&workspace, 100);
    build(&workspace, &village, "cafe", "b").unwrap();
    assert_eq!(step(), "completed");
}

/// Somebody who builds first has nothing left to build for the arrival's sake.
#[test]
fn the_arrival_does_not_ask_for_a_second_first_building() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    save_up(&workspace, 100);
    build(&workspace, &village, "cafe", "a").unwrap();
    let neighbor = role(&village, "greeter-neighbor").id.clone();
    let chat = talk(&workspace, &village.id, &neighbor);
    let lines = turn(&workspace, false)();
    effort(
        &workspace,
        &chat.conversation_id,
        "partner_understood",
        &lines,
    );
    let bought = buy(
        &workspace,
        &village.id,
        "warm-loaf",
        PurchaseMode::GestureAssisted,
        "b",
    )
    .unwrap();
    assert_eq!(
        bought.snapshot.behavioral_state.onboarding_step,
        "completed"
    );
}

#[test]
fn chats_outside_the_village_do_not_mint_coins() {
    let (_dir, workspace) = world();
    found(&workspace, "oaxaca-valley", None);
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
    let conversation = crate::storage::store::create_conversation(
        &workspace.connection,
        &contact,
        "spanish",
        "Elsewhere",
        &config
            .preference_defaults(
                "spanish",
                &serde_json::from_str(
                    &workspace
                        .connection
                        .query_row("SELECT preferences FROM learner", [], |r| {
                            r.get::<_, String>(0)
                        })
                        .unwrap(),
                )
                .unwrap(),
            )
            .unwrap(),
    )
    .unwrap();
    effort(&workspace, &conversation, "partner_understood", "elsewhere");
    assert_eq!(look_around(&workspace).coin_balance, 20);
}

#[test]
fn a_bonus_is_drawn_from_the_turn_and_cannot_be_rerolled() {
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
    effort(
        &workspace,
        &opened.conversation_id,
        "partner_understood",
        &lucky,
    );
    assert_eq!(look_around(&workspace).coin_balance, 43 + i64::from(amount));
    assert_eq!(look_around(&workspace).coin_balance, 43 + i64::from(amount));
}
