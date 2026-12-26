//! The rules by which something follows from the answers.
use super::sentences::moment;
use super::*;

const MODEL: &str = "model";

fn hear(moment: &Moment, does: &str) -> Heard {
    moment.hear(&answers(moment, does), MODEL)
}

/// Changes how likely the answers to one question are.
fn likely(answers: &mut Answers, question: &str, likely: &[(&str, f64)]) {
    let answer = answers.get_mut(question).unwrap().as_mut().unwrap();
    for (label, p) in answer.probabilities.iter_mut() {
        let given = likely.iter().find(|(given, _)| given == label);
        *p = given.map_or(0.0, |(_, p)| *p);
    }
    let best = likely.iter().max_by(|a, b| a.1.total_cmp(&b.1)).unwrap();
    answer.choice = best.0.to_owned();
}

#[test]
fn everything_within_reach_is_asked_about_and_nothing_else() {
    let cafe = moment("cafe-asked", "Un café, por favor");
    let ids: Vec<_> = cafe.questions.keys().map(String::as_str).collect();
    for id in [
        "leaving",
        "turn",
        "held:warm-loaf",
        "missing:painted-mug",
        "ware:coffee",
        "ware:bread",
        "part:0",
        "part:1",
    ] {
        assert!(ids.contains(&id), "{id}");
    }
    for id in ["missing:warm-loaf", "choice", "several", "part:2"] {
        assert!(!ids.contains(&id), "{id}");
    }
    let coffee = &cafe.questions["ware:coffee"].instructions;
    assert_eq!(
        coffee,
        "Diego has just asked what the learner would like, and serves this: coffee (“Café”). \
         Does `message` ask for it?"
    );
    let scene = &cafe.scene;
    assert_eq!(scene.message, "Un café, por favor");
    assert!(scene.villager_says.starts_with("¡Hola! Bienvenido"));
    assert!(
        scene.setting.contains("Spanish (Mexico)")
            && scene.setting.contains("inside the small café")
    );
    assert_eq!(scene.with_the_learner, ["loaf of bread (“un pan”)"]);
    // French is open in the phrasebook, so the question names the local word alongside English.
    let french = moment("le-cafe", "Un café");
    assert!(
        french.questions["ware:coffee"]
            .instructions
            .contains("this: coffee (“Un café”).")
    );
    let written: Vec<_> = [&cafe, &french]
        .into_iter()
        .flat_map(|moment| moment.questions.values())
        .flat_map(|question| question.criteria.values().chain([&question.instructions]))
        .filter(|text| text.contains('{'))
        .collect();
    assert!(written.is_empty(), "{written:?}");

    // What waits for a yes is asked about as that, and not as something new.
    let shop = moment("bread-costs-eight", "Sí");
    assert!(shop.questions.contains_key("priced:warm-loaf"));
    assert!(!shop.questions.contains_key("ware:warm-loaf"));
    let square = moment("bread-for-me", "Sí");
    assert!(square.questions.contains_key("offered:warm-loaf"));
    assert!(!square.questions.contains_key("held:warm-loaf"));
    let awning = moment("awning", "Azul");
    let options: Vec<_> = awning.questions["choice"].criteria.keys().collect();
    assert_eq!(options, ["blue", "green", "none", "red"]);
    assert!(
        awning.questions["choice"]
            .instructions
            .contains("what color the new awning")
    );
}

#[test]
fn a_long_message_is_judged_by_its_beginning() {
    let long = format!(
        "Quiero un café. {}",
        "Me gusta mucho, de verdad. ".repeat(900)
    );
    let moment = moment("cafe-asked", &long);
    assert_eq!(moment.scene.message.chars().count(), 1_200);
    let parts = moment.questions.keys().filter(|id| id.starts_with("part:"));
    assert_eq!(parts.count(), 12);
    assert!(crate::ai::decisions::request(MODEL, &moment.scene, &moment.questions).is_ok());
}

#[test]
fn a_yes_that_is_likely_enough_settles_what_was_just_asked() {
    let square = moment("bread-for-me", "Es tuyo");
    let heard = |gives, keeps, neither| {
        let mut answers = answers(&square, "");
        let of = [("gives", gives), ("keeps", keeps), ("neither", neither)];
        likely(&mut answers, "offered:warm-loaf", &of);
        notation(&square.hear(&answers, MODEL))
    };
    assert_eq!(heard(0.95, 0.01, 0.04), ["gift warm-loaf"]);
    // Little speaks for no, so that a hesitant yes is one.
    assert_eq!(heard(0.4, 0.1, 0.5), ["gift warm-loaf"]);
    assert!(heard(0.4, 0.5, 0.1).is_empty());
    assert!(heard(0.2, 0.0, 0.8).is_empty());
    assert_eq!(hear(&square, "keep warm-loaf").turn, Turn::Answered);
}

#[test]
fn what_is_held_out_goes_over_only_where_nothing_is_in_the_way() {
    let square = moment("square-music", "Toma, un pan");
    let gift = hear(&square, "gift warm-loaf");
    assert_eq!(
        (gift.turn, gift.deeds[0].words.as_str()),
        (Turn::Done, "Toma")
    );
    let shown = hear(&square, "offer warm-loaf");
    assert_eq!(
        (shown.turn, notation(&shown)),
        (Turn::Offer, vec!["offer warm-loaf".into()])
    );
    // Somewhere between showing and giving, whoever sees it asks.
    let mut unsure = answers(&square, "");
    likely(
        &mut unsure,
        "held:warm-loaf",
        &[("gives", 0.35), ("shows", 0.25), ("no", 0.4)],
    );
    assert_eq!(square.hear(&unsure, MODEL).turn, Turn::Offer);
    likely(
        &mut unsure,
        "held:warm-loaf",
        &[("gives", 0.65), ("no", 0.35)],
    );
    let nearly = square.hear(&unsure, MODEL).turn;
    assert_eq!(nearly, Turn::Offer, "nothing is lost by mistake");
    let mut again = square.clone();
    again.reach.offered = true;
    assert!(
        again.hear(&unsure, MODEL).deeds.is_empty(),
        "nobody asks twice"
    );

    let stuck = moment("diego-stuck", "Te traje pan");
    let through = hear(&stuck, "thorns warm-loaf");
    assert_eq!(through.deeds[0].refusal, Some(Refusal::Thorns));
    assert!(
        hear(&stuck, "offer warm-loaf").deeds.is_empty(),
        "it would not fit through"
    );
    let none = hear(&square, "none painted-mug");
    assert_eq!(none.deeds[0].refusal, Some(Refusal::EmptyHanded));
}

#[test]
fn coins_go_as_far_as_they_go() {
    let mut cafe = moment("cafe-asked", "Un café y un helado");
    cafe.reach.coins = 5;
    let served = hear(&cafe, "order coffee, order ice-cream");
    let paid: Vec<_> = served.deeds.iter().map(|deed| deed.price).collect();
    // Nobody in the café goes without for want of a few coins.
    assert_eq!(
        (paid, served.coins, served.turn),
        (vec![4, 0], 1, Turn::Answered)
    );

    let mut shop = moment("bread-costs-eight", "Sí, y también la taza");
    shop.reach.coins = 12;
    let both = hear(&shop, "purchase warm-loaf, request painted-mug");
    assert_eq!(notation(&both), ["purchase warm-loaf", "short painted-mug"]);
    assert_eq!(both.coins, 4);
    shop.reach.coins = 7;
    let poor = hear(&shop, "purchase warm-loaf");
    assert_eq!(
        (notation(&poor), poor.coins),
        (vec!["short warm-loaf".to_owned()], 7)
    );

    // Asking what something costs is no order where it would be served at once, not even in doubt.
    let mut unsure = answers(&cafe, "asks");
    likely(
        &mut unsure,
        "ware:coffee",
        &[("wants", 0.5), ("price", 0.4), ("no", 0.1)],
    );
    assert_eq!(notation(&cafe.hear(&unsure, MODEL)), ["price coffee"]);
    let asked = hear(&cafe, "price coffee, asks");
    let price = Price {
        item: "coffee".into(),
        price: 4,
    };
    assert_eq!(
        (asked.turn, asked.prices, asked.deeds.len()),
        (Turn::Asked, vec![price], 0)
    );
    let shelf = moment("shop-asked", "¿Cuánto cuesta el farol?");
    assert_eq!(
        notation(&hear(&shelf, "price paper-lantern")),
        ["request paper-lantern"]
    );
    // The price of one thing is not the price of the next.
    likely(&mut unsure, "ware:bread", &[("price", 0.45), ("no", 0.55)]);
    assert_eq!(notation(&cafe.hear(&unsure, MODEL)), ["price coffee"]);
}

/// “Bread with my coffee”, to somebody who has brought the coffee already.
#[test]
fn a_second_one_has_to_be_ordered_clearly() {
    let mut cafe = moment("cafe-day", "Un pan con mi café, por favor");
    let heard = |cafe: &Moment, wants| {
        let mut answers = answers(cafe, "order bread");
        let coffee = [("wants", wants), ("no", 1.0 - wants)];
        likely(&mut answers, "ware:coffee", &coffee);
        notation(&cafe.hear(&answers, MODEL))
    };
    assert_eq!(cafe.reach.served, ["coffee"]);
    assert_eq!(heard(&cafe, 0.67), ["order bread"]);
    assert_eq!(heard(&cafe, 0.87), ["order bread", "order coffee"]);
    // What it costs can be asked about all the same.
    let price = hear(&cafe, "price coffee, asks");
    assert_eq!(notation(&price), ["price coffee"]);
    cafe.reach.served.clear();
    assert_eq!(heard(&cafe, 0.67), ["order bread", "order coffee"]);
}

#[test]
fn whoever_hands_something_over_has_to_order_clearly() {
    let cafe = moment("cafe-asked", "Este pan es para ti");
    let heard = |wants| {
        let mut answers = answers(&cafe, "gift warm-loaf");
        likely(
            &mut answers,
            "ware:bread",
            &[("wants", wants), ("no", 1.0 - wants)],
        );
        notation(&cafe.hear(&answers, MODEL))
    };
    assert_eq!(heard(0.6), ["gift warm-loaf"]);
    assert_eq!(heard(0.9), ["gift warm-loaf", "order bread"]);
    let mut alone = answers(&cafe, "");
    likely(&mut alone, "ware:bread", &[("wants", 0.45), ("no", 0.55)]);
    assert_eq!(notation(&cafe.hear(&alone, MODEL)), ["order bread"]);
}

#[test]
fn the_part_that_did_it_is_quoted_as_it_was_put() {
    let words = |text: &str, does: &str, rated: &[(&str, &[(&str, f64)])]| {
        let moment = moment("cafe-asked", text);
        let mut answers = answers(&moment, does);
        for (part, of) in rated {
            likely(&mut answers, part, of);
        }
        moment.hear(&answers, MODEL).deeds[0].words.clone()
    };
    let bye = "¡Gracias! Ya me tengo que ir. ¡Hasta luego!";
    let near: [(&str, &[(&str, f64)]); 3] = [
        ("part:0", &[("leaving", 0.2), ("none", 0.8)]),
        ("part:1", &[("leaving", 1.0)]),
        ("part:2", &[("leaving", 0.95), ("none", 0.05)]),
    ];
    // The last of several is the word for it.
    assert_eq!(words(bye, "goodbye", &near), "Hasta luego");
    let order: [(&str, &[(&str, f64)]); 2] = [
        ("part:0", &[("none", 1.0)]),
        ("part:1", &[("coffee", 0.9), ("none", 0.1)]),
    ];
    assert_eq!(
        words("Hola. ¿Me das un café?", "order coffee", &order),
        "Me das un café"
    );
    assert_eq!(
        words("  un café por favor ", "order coffee", &[]),
        "un café por favor"
    );
    // What they have not got is nothing that a part was asked about.
    let cup: [(&str, &[(&str, f64)]); 2] = [
        ("part:0", &[("none", 0.9), ("tea", 0.1)]),
        ("part:1", &[("none", 0.3), ("tea", 0.7)]),
    ];
    assert_eq!(
        words("Mira. Una taza", "none painted-mug", &cup),
        "Una taza"
    );
}

#[test]
fn how_the_talk_goes_on_depends_on_the_most_that_was_done() {
    let cafe = moment("cafe-asked", "¿Qué? Un café. Adiós");
    for (does, turn, asks) in [
        ("", Turn::Answered, false),
        ("answers_and_asks", Turn::Answered, true),
        ("asks", Turn::Asked, true),
        ("lost", Turn::Lost, false),
        // A question that was a wish has its answer with that.
        ("order coffee, asks", Turn::Answered, false),
        ("order coffee, answers_and_asks", Turn::Answered, true),
        ("gift warm-loaf, asks", Turn::Done, false),
        ("order coffee, goodbye", Turn::Leaving, false),
        ("offer warm-loaf, goodbye", Turn::Leaving, false),
    ] {
        let heard = hear(&cafe, does);
        assert_eq!((heard.turn, heard.asks), (turn, asks), "{does}");
        assert_eq!(heard.model, MODEL);
    }
}

#[test]
fn a_decision_moves_the_story_on_whatever_else_was_said() {
    let awning = moment("awning", "Azul y rojo");
    assert_eq!(hear(&awning, "").turn, Turn::Undecided);
    assert_eq!(hear(&awning, "asks").turn, Turn::Undecided);
    let blue = |several| Decided {
        wish: "awning".into(),
        option: "blue".into(),
        several,
    };
    let chosen = hear(&awning, "choose blue");
    assert_eq!(
        (chosen.turn, chosen.decided),
        (Turn::Answered, Some(blue(false)))
    );
    let both = hear(&awning, "choose blue, several, gift painted-mug");
    assert_eq!(
        (both.turn, &both.decided),
        (Turn::Answered, &Some(blue(true)))
    );
    assert_eq!(notation(&both), ["gift painted-mug"]);
    // Naming two and choosing none decides nothing.
    assert_eq!(hear(&awning, "several").decided, None);
    // They were asked for nothing else, so that little doubt is no reason to ask once more.
    let decides = |blue, red, none| {
        let mut answers = answers(&awning, "");
        likely(
            &mut answers,
            "choice",
            &[("blue", blue), ("red", red), ("none", none)],
        );
        let decided = awning.hear(&answers, MODEL).decided;
        decided.map(|decided| decided.option)
    };
    assert_eq!(decides(0.35, 0.05, 0.6).as_deref(), Some("blue"));
    assert_eq!(decides(0.1, 0.1, 0.8), None);
}

#[test]
fn what_the_model_declines_to_judge_has_not_happened() {
    let cafe = moment("cafe-asked", "Un café. Adiós");
    let mut declined = answers(&cafe, "order coffee, goodbye");
    for answer in declined.values_mut() {
        *answer = None;
    }
    let heard = cafe.hear(&declined, MODEL);
    assert_eq!(
        (heard.turn, heard.deeds.len(), heard.asks),
        (Turn::Answered, 0, false)
    );
}
