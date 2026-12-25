//! The shop, gifts and building.
use super::*;

#[test]
fn the_language_price_costs_one_understood_turn_with_the_shopkeeper() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let keeper = role(&village, "shopkeeper").id.clone();
    let neighbor = role(&village, "greeter-neighbor").id.clone();
    let mut plain = turn(&workspace, false);

    save_up(&workspace, 60);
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
    assert_eq!((asked.coins_spent, asked.discount_saved), (8, 7));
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
fn coins_build_but_they_never_open_what_thorns_have() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "levant-hills", None);
    save_up(&workspace, 230);
    let refused = build(&workspace, &village, "cafe", "bribe").unwrap_err();
    assert_eq!(refused.message, "Thorns still have that place.");
    let built = build(&workspace, &village, "home", "one").unwrap();
    assert_eq!((built.new_tier, built.coins_spent), (2, 120));
    assert_eq!(built.snapshot.coin_balance, 110);
    let refused = build(&workspace, &village, "home", "two").unwrap_err();
    assert_eq!(
        refused.message,
        "Not enough coins: need 165, currently have 110."
    );
}

#[test]
fn nobody_sells_anything_from_behind_the_thorns() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "levant-hills", None);
    save_up(&workspace, 100);
    let refused = buy(
        &workspace,
        &village.id,
        "warm-loaf",
        PurchaseMode::GestureAssisted,
        "a",
    );
    assert_eq!(refused.unwrap_err().message, "Thorns still have the shop.");
}

#[test]
fn gifts_leave_the_bag_and_new_hearts_say_thank_you_once() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let home = role(&village, "home-neighbor").id.clone();
    save_up(&workspace, 15);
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
    assert_eq!(given.snapshot.coin_balance, 25);
    let hearts = |id: &str| role(&given.snapshot.villages[0], id).hearts;
    assert_eq!(
        (hearts("home-neighbor"), hearts("greeter-neighbor")),
        (1, 0)
    );
    assert!(give(&bag[0].id).is_err(), "it is no longer in the bag");
}
