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
    assert_eq!(keeper.talk.scene, "{name} needs a new awning.");
    assert!(keeper.asks);
    let chat = talk(&workspace, &village.id, &keeper.id);
    let mut plain = turn(&workspace, false);
    let mut say = |text: &str, does: &str| {
        exchange(&workspace, &chat, &plain(), text, does);
    };
    say("¿Rojo o verde?", "asks");
    assert_eq!(wishes(&workspace), []);
    say("¡Verde, por favor!", "choose green");
    assert_eq!(wishes(&workspace), awning("green"));
    // Two messages, and ten for having decided. It pays once and stays as it is.
    let world = look_around(&workspace);
    assert_eq!(world.coin_balance, 20);
    assert!(!role(&world.villages[0], "shopkeeper").asks);
    // Nobody asks about it any more.
    say("No, azul", "");
    assert_eq!(wishes(&workspace), awning("green"));
    assert_eq!(look_around(&workspace).coin_balance, 25);
}

/// What is asked about a message in this talk.
fn asked(workspace: &Store, chat: &OpenNpcConversationResult) -> Vec<String> {
    let Purpose::Next(next) = visit(workspace, chat, None, Some("Azul")).purpose else {
        panic!("somebody has said something")
    };
    next.moment.questions.into_keys().collect()
}

#[test]
fn only_whoever_wishes_for_it_listens_for_it_and_only_until_it_is_decided() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    thorns::clear(&workspace.connection, &village.id, &["plaza"]);
    let chat = |villager: &str| talk(&workspace, &village.id, &role(&village, villager).id);
    let decides =
        |chat: &OpenNpcConversationResult| asked(&workspace, chat).contains(&"choice".to_owned());
    // The guide has no use for a color, and the shopkeeper is still stuck.
    assert!(!decides(&chat("guide")));
    let stuck = chat("shopkeeper");
    assert!(!decides(&stuck));
    exchange(&workspace, &stuck, "stuck", "Azul", "");
    wait(&workspace, 1);
    // They understand each other, and the thorns let go.
    for nth in 0..5 {
        let turn = format!("heard-{nth}");
        effort(
            &workspace,
            &stuck.conversation_id,
            "partner_understood",
            &turn,
        );
    }
    look_around(&workspace);
    let free = chat("shopkeeper");
    assert_ne!(free.conversation_id, stuck.conversation_id);
    assert!(decides(&free));
    exchange(&workspace, &free, "vague", "No sé", "");
    assert!(decides(&free));
    exchange(&workspace, &free, "red", "Rojo", "choose red");
    assert!(!decides(&free));
    assert_eq!(wishes(&workspace), awning("red"));
}

/// Whoever asked is the one to say that it is there, so it is not there before.
#[test]
fn nothing_is_decided_before_it_was_answered() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let keeper = role(&village, "shopkeeper").id.clone();
    let chat = talk(&workspace, &village.id, &keeper);
    let red = coming(&workspace, &chat, "Rojo", "choose red");
    say(&workspace, &chat.conversation_id, "lost");
    keep(&workspace, "lost", &red);
    assert_eq!(wishes(&workspace), []);
    exchange(&workspace, &chat, "heard", "Verde", "choose green");
    assert_eq!(wishes(&workspace), awning("green"));
}

#[test]
fn each_village_has_wishes_of_its_own() {
    let (_dir, workspace) = world();
    let oaxaca = found(&workspace, "oaxaca-valley", None);
    let levant = found(&workspace, "levant-hills", None);
    for (village, text, does) in [
        (&oaxaca, "un gato negro", "choose black"),
        (&levant, "أبيض", "choose white"),
    ] {
        let chat = talk(&workspace, &village.id, &role(village, "home-neighbor").id);
        let turn = format!("turn in {}", village.id);
        exchange(&workspace, &chat, &turn, text, does);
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
