//! What comes of what the learner does by saying it. Whether a message does it is found out by asking; the
//! tests in `hearing` have real sentences and what was answered about them.
use super::deeds::{DeedKind, Refusal};
use super::*;

struct Shop<'a> {
    workspace: &'a Store,
    village: VillageView,
    said: std::cell::Cell<u32>,
}

impl<'a> Shop<'a> {
    fn open(workspace: &'a Store, region: &str) -> Self {
        let village = found(workspace, region, None);
        thorns::clear(&workspace.connection, &village.id, &["cafe"]);
        Self {
            workspace,
            village,
            said: Default::default(),
        }
    }

    fn with(&self, villager: &str, inside: bool) -> OpenNpcConversationResult {
        let npc = &role(&self.village, villager).id;
        talk_from(self.workspace, &self.village.id, npc, inside, None)
    }

    /// The learner says something that does this, and everything that came before has come true.
    fn say(&self, chat: &OpenNpcConversationResult, text: &str, does: &str) -> Coming {
        look_around(self.workspace);
        // Nobody leaves a tip for these messages, so that coins can be counted.
        let policy = self.workspace.config.behavioral_shaping();
        let turn = loop {
            self.said.set(self.said.get() + 1);
            let turn = format!("said-{}", self.said.get());
            if policy.bonus_for_turn(&turn).is_none() {
                break turn;
            }
        };
        exchange(self.workspace, chat, &turn, text, does)
    }

    /// What is asked about the next message in this talk.
    fn asks(&self, chat: &OpenNpcConversationResult) -> Vec<String> {
        look_around(self.workspace);
        let next = visit(self.workspace, chat, None, Some("Sí"));
        let Purpose::Next(next) = next.purpose else {
            panic!("somebody has said something")
        };
        next.moment.questions.into_keys().collect()
    }

    fn put_in_the_bag(&self, item: &str) {
        self.workspace
            .connection
            .execute(
                "INSERT INTO village_inventory(id,learner_id,village_id,item_id,quantity,purchase_mode)
                 SELECT ?1,id,?2,?3,1,'gift' FROM learner",
                params![uuid::Uuid::new_v4().to_string(), self.village.id, item],
            )
            .unwrap();
    }

    fn bag(&self) -> Vec<String> {
        let items = look_around(self.workspace).inventory.into_iter();
        items.map(|held| held.item_id).collect()
    }
}

/// Whether the learner's message does this, and what it costs.
fn did(coming: &Coming, kind: DeedKind, item: &str, price: u32) -> bool {
    let mut deeds = coming.deeds().iter();
    deeds.any(|deed| (deed.kind, deed.item.as_str(), deed.price) == (kind, item, price))
}

fn has(questions: &[String], question: &str) -> bool {
    questions.iter().any(|asked| asked == question)
}

/// The complaint that began this: a present changed hands with the press of a button.
#[test]
fn a_present_is_given_by_offering_it() {
    let (_dir, workspace) = world();
    let shop = Shop::open(&workspace, "oaxaca-valley");
    shop.put_in_the_bag("warm-loaf");
    let mateo = shop.with("greeter-neighbor", false);
    let given = shop.say(&mateo, "Hola, ¿quieres este pan?", "gift warm-loaf, asks");
    assert!(did(&given, DeedKind::Gift, "warm-loaf", 0));
    // The question was the offer, and what they were about to say can wait.
    assert!(!given.asks() && matches!(given.cue, Cue::Carry(Some(_))));
    let world = look_around(&workspace);
    assert!(world.inventory.is_empty());
    let deed = &world.recent_deeds[0];
    let words = "Hola";
    assert_eq!((deed.kind, deed.words.as_str()), (DeedKind::Gift, words));
    let mateo_now = role(&world.villages[0], "greeter-neighbor");
    assert_eq!(mateo_now.friendship_xp, 6);
    let paid = |kind: &str| {
        let entries = world.recent_ledger.iter();
        entries
            .filter(|entry| entry.metadata["kind"] == kind)
            .count()
    };
    assert_eq!(paid("gift"), 1);
    // They know what they have, and nothing is given twice.
    assert!(!has(&shop.asks(&mateo), "held:warm-loaf"));
    let later = shop.say(&mateo, "Sí", "");
    let presents = "Presents that the learner has given you: loaf of bread.";
    assert!(later.facts.iter().any(|fact| fact == presents));
    assert!(look_around(&workspace).recent_deeds.len() == 1);
}

#[test]
fn only_what_is_in_the_bag_can_be_given_and_only_where_nothing_is_in_the_way() {
    let (_dir, workspace) = world();
    let shop = Shop::open(&workspace, "oaxaca-valley");
    let mateo = shop.with("greeter-neighbor", false);
    let none = shop.say(&mateo, "¿Quieres pan?", "none warm-loaf");
    assert_eq!(none.deeds()[0].refusal, Some(Refusal::EmptyHanded));

    shop.put_in_the_bag("painted-mug");
    let xochitl = shop.with("artisan", false);
    // Nobody asks for what cannot reach them.
    let shown = shop.say(&xochitl, "Mira mi taza", "offer painted-mug");
    assert!(shown.deeds().is_empty());
    let through = shop.say(&xochitl, "Esta taza es para ti", "thorns painted-mug");
    assert_eq!(through.deeds()[0].refusal, Some(Refusal::Thorns));
    let held = "The brambles hold your arms";
    assert!(through.ending(&workspace).contains(held));
    assert_eq!(shop.bag(), ["painted-mug"]);
}

#[test]
fn speaking_of_something_in_the_bag_gets_asked_whether_it_is_for_them() {
    let (_dir, workspace) = world();
    let shop = Shop::open(&workspace, "oaxaca-valley");
    shop.put_in_the_bag("warm-loaf");
    let mateo = shop.with("greeter-neighbor", false);
    let spoken = shop.say(&mateo, "Tengo pan.", "offer warm-loaf");
    assert_eq!(spoken.deeds()[0].kind, DeedKind::Offer);
    assert_eq!(spoken.cue, Cue::Carry(None));
    let village = look_around(&workspace).villages.remove(0);
    assert_eq!(
        role(&village, "greeter-neighbor").talk.answers,
        ["yes", "no"]
    );
    // It is not theirs yet, and a no keeps it that way.
    assert_eq!(shop.bag(), ["warm-loaf"]);
    let yes = coming(&workspace, &mateo, "Sí", "gift warm-loaf");
    assert_eq!(yes.deeds()[0].kind, DeedKind::Gift);
    let no = shop.say(&mateo, "No, es para Rosario", "keep warm-loaf");
    assert!(no.deeds().is_empty());
    // Nobody asks twice, and a yes to anything else is a yes to that.
    let again = shop.say(&mateo, "Me gusta el pan", "offer warm-loaf");
    assert!(again.deeds().is_empty());
    assert!(!has(&shop.asks(&mateo), "offered:warm-loaf"));
    // It can still be given.
    shop.say(&mateo, "Toma", "gift warm-loaf");
    assert!(shop.bag().is_empty());
}

#[test]
fn in_the_shop_somebody_asks_hears_the_price_and_takes_it() {
    let (_dir, workspace) = world();
    let shop = Shop::open(&workspace, "oaxaca-valley");
    save_up(&workspace, 10);
    let carmen = shop.with("shopkeeper", true);
    let asked = shop.say(&carmen, "Quiero un pan.", "request warm-loaf");
    assert!(did(&asked, DeedKind::Request, "warm-loaf", 8));
    assert_eq!(asked.cue, Cue::Carry(None));
    let counter = |world: &WorldSnapshot| {
        let keeper = role(&world.villages[0], "shopkeeper").clone();
        keeper.room.unwrap()
    };
    // What there is to answer is that, and not everything else on the shelf.
    let at = counter(&look_around(&workspace));
    assert_eq!(at.answers, ["yes", "i-take-it", "no"]);
    assert!(!at.asks_for_wares);
    assert!(shop.bag().is_empty());
    let sold = shop.say(&carmen, "Ok, sí.", "purchase warm-loaf");
    assert!(did(&sold, DeedKind::Purchase, "warm-loaf", 8));
    assert!(matches!(sold.cue, Cue::Say(_)));
    assert_eq!(shop.bag(), ["warm-loaf"]);
    let world = look_around(&workspace);
    // Two messages at five coins each came in on the way.
    assert_eq!(world.coin_balance, 10 - 8 + 10);
    assert_eq!(world.behavioral_state.onboarding_step, "completed");
    // The next yes buys nothing.
    assert!(!has(&shop.asks(&carmen), "priced:warm-loaf"));

    // What costs more than there is stays on the shelf.
    let dear = shop.say(&carmen, "Quiero el farol de papel", "request paper-lantern");
    assert_eq!(dear.deeds()[0].refusal, Some(Refusal::Short));
    assert!(did(&dear, DeedKind::Refused, "paper-lantern", 18));
    assert_eq!(dear.heard.as_ref().unwrap().coins, 12);
    assert!(!has(&shop.asks(&carmen), "priced:paper-lantern"));
    assert_eq!(shop.bag(), ["warm-loaf"]);
}

#[test]
fn in_the_cafe_what_is_ordered_is_served_and_paid() {
    let (_dir, workspace) = world();
    let shop = Shop::open(&workspace, "oaxaca-valley");
    save_up(&workspace, 5);
    let diego = shop.with("barista", true);
    let (text, does) = (
        "Un café, por favor. ¿Cómo estás?",
        "order coffee, answers_and_asks",
    );
    let ordered = shop.say(&diego, text, does);
    assert!(did(&ordered, DeedKind::Order, "coffee", 4));
    // The order is no question, and how he is one.
    assert!(ordered.asks() && matches!(ordered.cue, Cue::Say(_)));
    let next = shop.say(&diego, "Con leche", "");
    let served = "In front of the learner, where you have put it down at this visit: coffee.";
    assert!(next.facts.iter().any(|fact| fact == served));
    // Whoever only asks what something costs is told, and has not bought it.
    let price = shop.say(&diego, "¿Cuánto cuesta el helado?", "price ice-cream, asks");
    let asked = &price.heard.as_ref().unwrap().prices[0];
    assert_eq!((asked.item.as_str(), asked.price), ("ice-cream", 6));
    assert!(price.deeds().is_empty() && matches!(price.cue, Cue::Say(_)));
    let both = shop.say(
        &diego,
        "Pan y otro café, por favor",
        "order bread, order coffee",
    );
    let served: Vec<_> = both.deeds().iter().map(|deed| deed.item.as_str()).collect();
    assert_eq!(served, ["coffee", "bread"]);
    let world = look_around(&workspace);
    assert_eq!(world.coin_balance, 5 + 20 - 4 - 4 - 3);
    assert!(world.inventory.is_empty(), "it is drunk there");
}

/// What goes on his sign is on the menu as well.
#[test]
fn whatever_there_is_to_decide_about_is_not_ordered() {
    let (_dir, workspace) = world();
    let shop = Shop::open(&workspace, "oaxaca-valley");
    let sign = shop.with("barista", false);
    assert!(!sign.inside);
    let asked = shop.asks(&sign);
    assert!(has(&asked, "choice") && has(&asked, "ware:tea"));
    for option in ["ware:coffee", "ware:chocolate", "ware:ice-cream"] {
        assert!(!has(&asked, option), "{option}");
    }
    // Inside there is nothing to decide, and everything to be had.
    let counter = shop.asks(&shop.with("barista", true));
    assert!(!has(&counter, "choice") && has(&counter, "ware:coffee"));
}

#[test]
fn nobody_goes_thirsty_for_want_of_coins() {
    let (_dir, workspace) = world();
    let shop = Shop::open(&workspace, "oaxaca-valley");
    let diego = shop.with("barista", true);
    let treat = shop.say(&diego, "Chocolate", "order chocolate");
    let deed = &treat.deeds()[0];
    assert_eq!((deed.kind, deed.price), (DeedKind::Order, 0));
    let world = look_around(&workspace);
    assert_eq!((world.coin_balance, world.recent_deeds.len()), (5, 1));
    // And what somebody drinks is not what goes on the sign.
    assert!(world.villages[0].wishes.is_empty());
}

/// The other half of the complaint: a goodbye was a button.
#[test]
fn whoever_says_goodbye_ends_the_visit_and_gets_something_for_it() {
    let (_dir, workspace) = world();
    let shop = Shop::open(&workspace, "oaxaca-valley");
    let chat = shop.with("greeter-neighbor", false);
    shop.say(&chat, "Flores", "choose flowers");
    let bye = shop.say(&chat, "Muchas gracias, me retiro", "goodbye");
    assert!(did(&bye, DeedKind::Goodbye, "", 0));
    assert_eq!((&bye.cue, bye.named.len()), (&Cue::Carry(None), 0));
    let world = look_around(&workspace);
    let goodbyes = |world: &WorldSnapshot| {
        let entries = world.recent_ledger.iter();
        entries
            .filter(|entry| entry.metadata["kind"] == "goodbye")
            .map(|entry| entry.delta)
            .sum::<i32>()
    };
    assert_eq!(goodbyes(&world), 5);
    // It is over, however many replies there might have been.
    assert!(!role(&world.villages[0], "greeter-neighbor").talk.open);
    let next = shop.with("greeter-neighbor", false);
    assert_ne!(next.conversation_id, chat.conversation_id);
    // Staying after all is possible, and pays nothing more.
    shop.say(&chat, "Una cosa más: ¡adiós!", "goodbye");
    assert_eq!(goodbyes(&look_around(&workspace)), 5);
    // Turning round at once is not taking leave of anybody.
    shop.say(&next, "Adiós", "goodbye");
    assert_eq!(goodbyes(&look_around(&workspace)), 5);
}

#[test]
fn whoever_is_left_among_the_thorns_asks_them_to_come_back() {
    let (_dir, workspace) = world();
    let shop = Shop::open(&workspace, "levant-hills");
    let stuck = shop.with("artisan", false);
    shop.say(&stuck, "نعم", "");
    let bye = shop.say(&stuck, "بخاطرك", "goodbye");
    let back = "ask them to come back soon";
    assert!(bye.ending(&workspace).contains(back));
    let again = shop.with("artisan", false);
    assert_ne!(again.conversation_id, stuck.conversation_id);
    let back = (&workspace.config.stories().back).into();
    assert_eq!(beginning(&workspace, &again).cue, Cue::Say(back));
}

/// Whoever says something else in place of a message has done what they did, once.
#[test]
fn saying_it_differently_does_not_do_it_again() {
    let (_dir, workspace) = world();
    let shop = Shop::open(&workspace, "oaxaca-valley");
    shop.put_in_the_bag("warm-loaf");
    let mateo = shop.with("greeter-neighbor", false);
    exchange(
        &workspace,
        &mateo,
        "first",
        "Un pan para ti",
        "gift warm-loaf",
    );
    assert!(shop.bag().is_empty());
    shop.put_in_the_bag("warm-loaf");
    let text = "Este pan es para ti";
    let again = visit(&workspace, &mateo, Some("first"), Some(text));
    let again = listened(again, "gift warm-loaf");
    assert_eq!(again.deeds()[0].kind, DeedKind::Gift);
    answer_with(&workspace, &mateo.conversation_id, "better", text);
    let replace = "UPDATE turns SET replaces_turn_id='first' WHERE id='better'";
    workspace.connection.execute(replace, []).unwrap();
    keep(&workspace, "better", &again);
    assert_eq!(shop.bag(), ["warm-loaf"]);
}

/// Nothing comes true that nobody has answered.
#[test]
fn what_got_no_answer_was_not_done() {
    let (_dir, workspace) = world();
    let shop = Shop::open(&workspace, "oaxaca-valley");
    shop.put_in_the_bag("warm-loaf");
    let mateo = shop.with("greeter-neighbor", false);
    let given = coming(&workspace, &mateo, "Un pan para ti", "gift warm-loaf");
    say(&workspace, &mateo.conversation_id, "lost");
    keep(&workspace, "lost", &given);
    assert_eq!(shop.bag(), ["warm-loaf"]);
    assert!(look_around(&workspace).recent_deeds.is_empty());
}
