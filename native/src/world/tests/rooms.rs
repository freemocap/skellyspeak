//! Where a talk is held, and what it is about there.
use super::*;

fn now(workspace: &Store, villager: &str) -> VillageNpcView {
    let village = look_around(workspace).villages.remove(0);
    role(&village, villager).clone()
}

/// A village in which the café is free as well.
fn with_cafe(workspace: &Store) -> VillageView {
    let village = found(workspace, "oaxaca-valley", None);
    thorns::clear(&workspace.connection, &village.id, &["cafe"]);
    look_around(workspace).villages.remove(0)
}

fn inside(workspace: &Store, npc: &VillageNpcView) -> OpenNpcConversationResult {
    let village = look_around(workspace).villages.remove(0);
    talk_from(workspace, &village.id, &npc.id, true, None)
}

/// A whole visit with somebody, whatever is said at it.
fn stay(workspace: &Store, chat: &OpenNpcConversationResult, text: &str) {
    for nth in 0..5 {
        let turn = format!("{}-{nth}", chat.conversation_id);
        exchange(workspace, chat, &turn, text, "");
    }
    look_around(workspace);
}

/// The complaint that began this: talking to somebody in the café led back outside, to a sign over
/// its door.
#[test]
fn whoever_is_inside_is_talked_with_inside_about_what_goes_on_there() {
    let (_dir, workspace) = world();
    let village = with_cafe(&workspace);
    let diego = role(&village, "barista");
    let sign = "{name} is painting a sign for the café.";
    assert_eq!(
        (diego.talk.scene.as_str(), diego.talk.inside),
        (sign, false)
    );
    let room = diego.room.as_ref().unwrap();
    assert_eq!(room.scene, "{name} is waiting for your order.");
    assert!(room.inside && room.asks_for_wares);
    assert_eq!(room.answers, ["coffee", "tea", "chocolate"]);

    let order = inside(&workspace, diego);
    assert!(order.inside);
    let facts = coming(&workspace, &order, "Sí", "").facts.clone();
    let here = "The two of you are inside your own place, the small café.";
    assert!(facts.iter().any(|fact| fact == here), "{facts:?}");
    // Whoever sits at the tables on screen is known to him as well.
    let guests = |facts: &[String]| facts.iter().any(|fact| fact.contains("guests from other"));
    assert!(guests(&facts));
    let shop = inside(&workspace, role(&village, "shopkeeper"));
    assert!(!guests(&coming(&workspace, &shop, "Sí", "").facts));
    // The sign can wait, and is still there to be talked about at the door.
    stay(&workspace, &order, "Sí");
    let diego = now(&workspace, "barista");
    assert!(diego.asks);
    assert_eq!(
        (diego.talk.scene.as_str(), diego.talk.inside),
        (sign, false)
    );
    assert_eq!(diego.room.unwrap().scene, "{name} has heard about you.");
}

#[test]
fn a_talk_goes_on_where_it_was_held() {
    let (_dir, workspace) = world();
    let village = with_cafe(&workspace);
    let diego = role(&village, "barista");
    let door = talk(&workspace, &village.id, &diego.id);
    assert!(!door.inside);
    exchange(&workspace, &door, "one", "No sé", "");
    // Going in is not going on with it.
    let room = inside(&workspace, diego);
    assert_ne!(room.conversation_id, door.conversation_id);
    exchange(&workspace, &room, "two", "Un café", "order coffee");
    let again = |indoors| talk_from(&workspace, &village.id, &diego.id, indoors, None);
    assert_eq!(again(false).conversation_id, door.conversation_id);
    assert_eq!(again(true).conversation_id, room.conversation_id);
    let diego = now(&workspace, "barista");
    assert!(diego.talk.open && diego.room.unwrap().open);
}

#[test]
fn whoever_has_nothing_more_to_show_outside_asks_in() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "levant-hills", None);
    let keeper = role(&village, "shopkeeper");
    assert!(!keeper.talk.inside);
    let chat = talk(&workspace, &village.id, &keeper.id);
    exchange(&workspace, &chat, "color", "أحمر", "choose red");
    stay(&workspace, &chat, "نعم");
    let keeper = now(&workspace, "shopkeeper");
    let called = |scene| title(&workspace, "shopkeeper", scene);
    assert_eq!(keeper.talk.scene, called("shop-counter"));
    assert!(keeper.talk.inside && keeper.talk.asks_for_wares);
    let next = talk(&workspace, &village.id, &keeper.id);
    assert!(next.inside);
    // From then on the scenes in there take turns.
    let scenes: Vec<_> = (0..4)
        .map(|_| {
            let chat = talk(&workspace, &village.id, &keeper.id);
            stay(&workspace, &chat, "نعم");
            now(&workspace, "shopkeeper").talk.scene
        })
        .collect();
    // Non-mechanical visits show the clean shopkeeper status; the wares counter keeps its title.
    assert_eq!(
        scenes,
        [
            "{name} is minding the shop.".to_owned(),
            "{name} is minding the shop.".to_owned(),
            "{name} is minding the shop.".to_owned(),
            called("shop-counter"),
        ]
    );
    let shows = now(&workspace, "shopkeeper").talk.shows;
    assert!(shows.is_empty());
}

#[test]
fn there_is_no_room_for_whoever_is_stuck_or_has_no_walls() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    for villager in ["barista", "greeter-neighbor", "gardener"] {
        assert!(role(&village, villager).room.is_none(), "{villager}");
    }
    let stuck = role(&village, "barista");
    let chat = talk_from(&workspace, &village.id, &stuck.id, true, None);
    assert!(!chat.inside);
    // The guide has somebody to help wherever they are met.
    let guide = role(&village, "guide");
    assert_eq!(guide.room.as_ref().unwrap().scene, guide.talk.scene);
}

/// Talks from before it was written down where they were held.
#[test]
fn a_talk_on_record_without_a_scene_goes_on_all_the_same() {
    let (_dir, workspace) = world();
    let village = with_cafe(&workspace);
    let mateo = role(&village, "greeter-neighbor").id.clone();
    let party = talk(&workspace, &village.id, &mateo);
    exchange(&workspace, &party, "flowers", "Flores", "choose flowers");
    let forget = || {
        workspace
            .connection
            .execute("DELETE FROM village_visits", [])
            .unwrap()
    };
    assert_eq!(forget(), 1);
    let scene = || now(&workspace, "greeter-neighbor").talk;
    let called = |scene| title(&workspace, "greeter-neighbor", scene);
    assert_eq!(scene().scene, called("square-party"));
    assert!(scene().open);
    stay(&workspace, &party, "Sí");
    assert_eq!(scene().scene, "{name} is out on the square.");
    let next = talk(&workspace, &village.id, &mateo);
    stay(&workspace, &next, "Sí");
    forget();
    assert_eq!(scene().scene, "{name} is out on the square.");
    // Diego was painting his sign.
    let diego = role(&village, "barista").id.clone();
    let sign = talk(&workspace, &village.id, &diego);
    exchange(&workspace, &sign, "sign", "No sé", "");
    forget();
    assert_eq!(
        talk(&workspace, &village.id, &diego).conversation_id,
        sign.conversation_id
    );
}

#[test]
fn whoever_writes_lines_for_the_learner_knows_where_it_is_and_what_there_is() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    let around = |npc: &str, inside: bool| {
        let village = look_around(&workspace).villages.remove(0);
        let chat = talk_from(
            &workspace,
            &village.id,
            &role(&village, npc).id,
            inside,
            None,
        );
        let (contact, conversation) = (chat.contact_id, chat.conversation_id);
        super::around::around(
            &workspace.connection,
            &workspace.config,
            &contact,
            &conversation,
        )
        .unwrap()
        .unwrap()
    };
    // The learner stands right beside whoever the brambles have, and they are named for what they are.
    let mateo = around("greeter-neighbor", false);
    let place = mateo.place.unwrap();
    assert!(
        place.contains("among the brambles that hold one of them"),
        "{place}"
    );
    assert!(mateo.who.starts_with("Mateo, "), "{}", mateo.who);
    assert!(mateo.bag.is_empty() && mateo.wares.is_empty());

    thorns::clear(&workspace.connection, &village.id, &["plaza", "shop"]);
    save_up(&workspace, 100);
    let bought = buy(
        &workspace,
        &village.id,
        "warm-loaf",
        PurchaseMode::GestureAssisted,
        "a-loaf",
    );
    bought.unwrap();
    let shop = around("shopkeeper", true);
    assert!(shop.place.unwrap().starts_with("inside the "));
    // Things go by what people here call them as well.
    assert!(
        shop.bag.iter().any(|thing| thing.contains("(“")),
        "{:?}",
        shop.bag
    );
    assert!(!shop.wares.is_empty());

    // Somebody the learner writes to from elsewhere stands in no village.
    let nobody = super::around::around(&workspace.connection, &workspace.config, "nobody", "chat");
    assert!(nobody.unwrap().is_none());
}
