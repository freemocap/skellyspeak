//! The shelf in the shop, and building.
use super::*;

#[test]
fn pointing_at_the_shelf_always_works_at_the_full_price() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    save_up(&workspace, 60);
    let point = |action: &str| {
        let mode = PurchaseMode::GestureAssisted;
        buy(&workspace, &village.id, "warm-loaf", mode, action)
    };
    let pointed = point("a").unwrap();
    assert_eq!((pointed.coins_spent, pointed.friendship_gained), (15, 1));
    assert_eq!(pointed.snapshot.inventory.len(), 1);
    // The same action never buys twice.
    assert!(point("a").is_err());
    // The lower price is for whoever asks for it, and that is not a press.
    let asked = buy(
        &workspace,
        &village.id,
        "warm-loaf",
        PurchaseMode::TargetLanguage,
        "b",
    );
    assert_eq!(asked.unwrap_err().message, "Ask the shopkeeper for it.");
}

#[test]
fn coins_build_but_they_never_open_what_thorns_have() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "levant-hills", None);
    save_up(&workspace, 230);
    let refused = build(&workspace, &village, "cafe", "bribe").unwrap_err();
    assert_eq!(refused.message, "Brambles still have that place.");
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
    assert_eq!(
        refused.unwrap_err().message,
        "Brambles still have the shop."
    );
}
