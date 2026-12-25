//! Deciding something for somebody by saying it.
use super::*;

/// What has been decided, as the interface is told.
fn wishes(workspace: &Store) -> Vec<(String, String)> {
    let village = look_around(workspace).villages.remove(0);
    let wishes = village.wishes.into_iter();
    wishes.map(|wish| (wish.id, wish.option)).collect()
}

fn awning(color: &str) -> Vec<(String, String)> {
    vec![("awning".to_owned(), color.to_owned())]
}

#[test]
fn the_color_somebody_says_is_the_color_the_shop_gets() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let keeper = role(&village, "shopkeeper");
    assert_eq!(keeper.scene, "{name} needs a new awning.");
    assert!(keeper.asks);
    let chat = talk(&workspace, &village.id, &keeper.id).conversation_id;
    let mut plain = turn(&workspace, false);
    answer_with(&workspace, &chat, &plain(), "¿Rojo o verde?");
    assert_eq!(wishes(&workspace), []);
    answer_with(&workspace, &chat, &plain(), "¡Verde, por favor!");
    assert_eq!(wishes(&workspace), awning("green"));
    // Two messages, and ten for having decided. It pays once and stays as it is.
    let world = look_around(&workspace);
    assert_eq!(world.coin_balance, 20);
    assert!(!role(&world.villages[0], "shopkeeper").asks);
    answer_with(&workspace, &chat, &plain(), "No, azul");
    assert_eq!(wishes(&workspace), awning("green"));
    assert_eq!(look_around(&workspace).coin_balance, 25);
}

#[test]
fn it_has_to_be_said_to_whoever_wishes_for_it_once_they_are_free() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    thorns::clear(&workspace.connection, &village.id, &["plaza"]);
    let chat = |villager: &str| {
        let npc = role(&village, villager).id.clone();
        talk(&workspace, &village.id, &npc).conversation_id
    };
    // The guide has no use for a color, and the shopkeeper is still looking for the bread.
    answer_with(&workspace, &chat("guide"), "one", "azul");
    let stuck = chat("shopkeeper");
    answer_with(&workspace, &stuck, "two", "azul");
    for nth in 0..6 {
        effort(
            &workspace,
            &stuck,
            "partner_understood",
            &format!("heard-{nth}"),
        );
    }
    let shop = |workspace: &Store| {
        let village = look_around(workspace).villages.remove(0);
        role(&village, "shopkeeper").free
    };
    assert!(shop(&workspace));
    // Let the visit among the thorns lie a little further back than the moment they were gone.
    workspace
        .connection
        .execute(
            "UPDATE messages SET created_at='2020-01-01T00:00:00.000Z'",
            [],
        )
        .unwrap();
    assert_eq!(wishes(&workspace), []);
    let free = chat("shopkeeper");
    assert_ne!(free, stuck);
    answer_with(&workspace, &free, "three", "rojo");
    assert_eq!(wishes(&workspace), awning("red"));
}

#[test]
fn each_village_has_wishes_of_its_own() {
    let (_dir, workspace) = world();
    let oaxaca = found(&workspace, "oaxaca-valley", None);
    let levant = found(&workspace, "levant-hills", None);
    for (village, text) in [(&oaxaca, "un gato negro"), (&levant, "أبيض")] {
        let host = role(village, "home-neighbor").id.clone();
        let chat = talk(&workspace, &village.id, &host).conversation_id;
        answer_with(&workspace, &chat, &format!("turn in {}", village.id), text);
    }
    let world = look_around(&workspace);
    let cat = |id: &str| {
        let village = world.villages.iter().find(|village| village.id == id);
        village.unwrap().wishes[0].option.clone()
    };
    assert_eq!(
        (cat(&oaxaca.id), cat(&levant.id)),
        ("black".into(), "white".into())
    );
}
