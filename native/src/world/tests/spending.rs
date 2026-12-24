//! The shop, gifts and building.
use super::*;

#[test]
fn the_language_price_costs_one_understood_turn_with_the_shopkeeper() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let keeper = role(&village, "shopkeeper").id.clone();
    let neighbor = role(&village, "greeter-neighbor").id.clone();
    let mut plain = turn(&workspace, false);

    // Pointing always works, at the full price.
    let pointed = buy(
        &workspace,
        &village.id,
        "warm-loaf",
        PurchaseMode::GestureAssisted,
        "a",
    )
    .unwrap();
    assert_eq!((pointed.coins_spent, pointed.discount_saved), (15, 0));

    // Being understood by somebody else is not asking the shopkeeper.
    let chat = talk(&workspace, &village.id, &neighbor);
    effort(
        &workspace,
        &chat.conversation_id,
        "partner_understood",
        &plain(),
    );
    assert!(
        buy(
            &workspace,
            &village.id,
            "warm-loaf",
            PurchaseMode::TargetLanguage,
            "b"
        )
        .is_err()
    );

    let shop = talk(&workspace, &village.id, &keeper);
    effort(
        &workspace,
        &shop.conversation_id,
        "partner_understood",
        &plain(),
    );
    assert_eq!(
        role(&look_around(&workspace).villages[0], "shopkeeper").language_credits,
        1
    );
    let asked = buy(
        &workspace,
        &village.id,
        "warm-loaf",
        PurchaseMode::TargetLanguage,
        "b",
    )
    .unwrap();
    assert_eq!((asked.coins_spent, asked.discount_saved), (11, 4));
    assert_eq!(asked.friendship_gained, 5);
    assert_eq!(asked.snapshot.inventory.len(), 2);
    assert_eq!(
        role(&asked.snapshot.villages[0], "shopkeeper").language_credits,
        0
    );
    // One turn, one purchase; and the same action never buys twice.
    assert!(
        buy(
            &workspace,
            &village.id,
            "warm-loaf",
            PurchaseMode::TargetLanguage,
            "c"
        )
        .is_err()
    );
    assert!(
        buy(
            &workspace,
            &village.id,
            "warm-loaf",
            PurchaseMode::GestureAssisted,
            "a"
        )
        .is_err()
    );
}

#[test]
fn building_on_an_empty_plot_moves_somebody_in() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "levant-hills", None);
    save_up(&workspace, 60);
    // 90 for the cafe, less the first-upgrade discount of 15, out of 20 and 60.
    let built = build(&workspace, &village, "cafe", "one").unwrap();
    assert_eq!(
        (
            built.new_tier,
            built.coins_spent,
            built.first_upgrade_discount
        ),
        (1, 75, 15)
    );
    assert_eq!(built.snapshot.coin_balance, 5);
    assert_eq!(built.snapshot.upgrade_discount, 0);
    assert_eq!(built.arrived.len(), 1);
    let barista = role(&built.snapshot.villages[0], "barista");
    assert_eq!(barista.id, built.arrived[0]);
    assert_eq!(barista.display_name, "كريم");
    assert!(
        build(&workspace, &village, "cafe", "two").is_err(),
        "not enough coins"
    );
}

#[test]
fn a_place_opens_at_the_village_level_it_asks_for() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "levant-hills", None);
    let neighbor = role(&village, "greeter-neighbor");
    let conversation = talk(&workspace, &village.id, &neighbor.id).conversation_id;
    let mut turn = turn(&workspace, false);
    let mut understood = || effort(&workspace, &conversation, "partner_understood", &turn());
    // Nine replies are worth 45 of the 50 a level takes.
    (0..9).for_each(|_| understood());
    let before = look_around(&workspace);
    assert_eq!(before.villages[0].town_level, 1);
    let refused = build(&workspace, &village, "workshop", "early").unwrap_err();
    assert_eq!(refused.message, "Reach town level 2 to unlock Workshop.");
    assert_eq!(look_around(&workspace).coin_balance, before.coin_balance);
    understood();
    let built = build(&workspace, &village, "workshop", "on time").unwrap();
    assert_eq!((built.new_tier, built.arrived.len()), (1, 1));
    assert_eq!(built.snapshot.villages[0].town_level, 2);
    let refused = build(&workspace, &village, "garden", "early too").unwrap_err();
    assert_eq!(refused.message, "Reach town level 3 to unlock Garden.");
}

#[test]
fn gifts_leave_the_bag_and_new_hearts_say_thank_you_once() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let home = role(&village, "home-neighbor").id.clone();
    buy(
        &workspace,
        &village.id,
        "warm-loaf",
        PurchaseMode::GestureAssisted,
        "a",
    )
    .unwrap();
    let bag = look_around(&workspace).inventory;
    let give = |inventory: &str| {
        economy::give_item(
            &workspace.connection,
            &workspace.session_id,
            &workspace.config,
            GiveItemInput {
                village_id: village.id.clone(),
                npc_id: home.clone(),
                inventory_id: inventory.into(),
            },
        )
    };
    workspace
        .connection
        .execute(
            "UPDATE village_npcs SET friendship_xp=20 WHERE id=?1",
            [&home],
        )
        .unwrap();
    let given = give(&bag[0].id).unwrap();
    assert_eq!((given.friendship_gained, given.new_heart), (6, true));
    assert_eq!(given.snapshot.inventory.len(), 0);
    assert_eq!(given.snapshot.coin_balance, 5 + 25);
    let hearts = |id: &str| role(&given.snapshot.villages[0], id).hearts;
    assert_eq!(
        (hearts("home-neighbor"), hearts("greeter-neighbor")),
        (1, 0)
    );
    assert!(give(&bag[0].id).is_err(), "it is no longer in the bag");
}
