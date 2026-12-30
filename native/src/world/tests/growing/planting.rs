//! Which words come up in a garden, and which are no good for it.
use super::*;
use std::collections::BTreeSet;

fn pairs(words: &[(&str, &str)]) -> Vec<(String, String)> {
    let words = words.iter();
    words
        .map(|(word, gloss)| ((*word).to_owned(), (*gloss).to_owned()))
        .collect()
}

#[test]
fn words_come_out_of_talks_if_they_are_one_thing_by_themselves() {
    let garden = Garden::new("oaxaca-valley");
    let guide = role(&garden.village, "guide").display_name.clone();
    garden.tell(
        "Hola, amiga. El mercado abre temprano.",
        &[
            ("Hola", "hello"),
            ("amiga", "friend"),
            ("El", "the"),
            ("mercado", "market"),
            ("abre", "opens"),
            ("temprano", "early"),
        ],
    );
    garden.tell(
        "¿Quieres pescado? El pescado es fresco.",
        &[
            ("Quieres", "do you want"),
            ("pescado", "fish"),
            ("El", "the"),
            ("pescado", "fish"),
            ("es", "is"),
            ("fresco", "fresh"),
        ],
    );
    // What is written small somewhere is small, and what is the same in both languages is a name.
    garden.tell(
        "Mercado nuevo, barcos y hotel.",
        &[
            ("Mercado", "market"),
            ("nuevo", "new"),
            ("barcos", "boats"),
            ("hotel", "hotel"),
        ],
    );
    // One word that means two things here is no good.
    garden.tell(
        "La llave está aquí. Toma la llave.",
        &[
            ("La", "the"),
            ("llave", "key"),
            ("está", "is"),
            ("aquí", "here"),
            ("Toma", "take"),
            ("la", "the"),
            ("llave", "wrench"),
        ],
    );
    garden.tell(&format!("Soy {guide}."), &[(&guide, "somebody")]);
    garden.tell(
        "Vendemos «tazas» y 1000 cosas.",
        &[
            ("Vendemos", "sell"),
            ("«tazas»", "(cups)"),
            ("1000", "many"),
        ],
    );
    // What is in one message after the other holds sentences together.
    for _ in 0..4 {
        garden.tell("Yo también.", &[("Yo", "I"), ("también", "also")]);
    }
    // This was explained in another language, and that is not the one things are explained in now.
    garden.tell_in("Barcos rojos.", &[("rojos", "rot")], "german");
    assert_eq!(
        garden.words(),
        pairs(&[
            ("Vendemos", "sell"),
            ("tazas", "cups"),
            ("está", "is"),
            ("aquí", "here"),
            ("Toma", "take"),
            ("mercado", "market"),
            ("nuevo", "new"),
            ("barcos", "boats"),
            ("pescado", "fish"),
            ("fresco", "fresh"),
            ("Hola", "hello"),
            ("amiga", "friend"),
            ("abre", "opens"),
            ("temprano", "early"),
        ])
    );
    // Those are the ones that one boxes with as well.
    let (db, config) = (&garden.workspace.connection, &garden.workspace.config);
    let learner = store::learner_id(db).unwrap();
    let variety = Some(garden.village.variety_id.as_str());
    let context = config.resolve_pair("spanish", variety, "english", None);
    let good = garden::good_words(db, &learner, &context.unwrap()).unwrap();
    assert!(good.contains("mercado") && good.contains("barcos"));
    assert!(!good.contains("llave") && !good.contains("tambien"));
}

#[test]
fn words_come_out_of_talks_in_any_script() {
    type Words<'a> = &'a [(&'a str, &'a str)];
    /// Where it is said, what is said there and what it means, and which words of it are any good.
    type Case<'a> = (&'a str, &'a [(&'a str, Words<'a>)], Words<'a>);
    let cases: [Case; 4] = [
        (
            "bavaria-alpine",
            &[
                (
                    "Guten Morgen! Der Tisch ist neu.",
                    &[
                        ("Guten", "good"),
                        ("Morgen", "morning"),
                        ("Der", "the"),
                        ("Tisch", "table"),
                        ("neu", "new"),
                    ],
                ),
                (
                    "Einen guten Stuhl?",
                    &[("guten", "good"), ("Stuhl", "chair")],
                ),
            ],
            // A noun is never written small.
            &[
                ("guten", "good"),
                ("Stuhl", "chair"),
                ("Morgen", "morning"),
                ("Tisch", "table"),
            ],
        ),
        (
            "levant-hills",
            &[
                (
                    "بِدِّي قَهْوِة وَكَاسِة مَي.",
                    &[
                        ("بِدِّي", "want"),
                        ("قَهْوِة", "coffee"),
                        ("وَكَاسِة", "glass"),
                        ("مَي", "water"),
                    ],
                ),
                ("جَاهْزِة!", &[("جَاهْزِة", "ready")]),
            ],
            &[("جَاهْزِة", "ready"), ("قَهْوِة", "coffee"), ("وَكَاسِة", "glass")],
        ),
        (
            "sichuan-tea-hills",
            &[
                (
                    "你想喝咖啡吗？",
                    &[("你", "you"), ("想", "want"), ("咖啡", "coffee")],
                ),
                (
                    "我的朋友在这里。",
                    &[("朋友", "friend"), ("在", "at"), ("这里", "here")],
                ),
            ],
            &[("朋友", "friend"), ("这里", "here"), ("咖啡", "coffee")],
        ),
        (
            "chiang-mai-old-town",
            &[("ฉันชอบแมว", &[("ชอบ", "like"), ("แมว", "cat")])],
            &[("ชอบ", "like"), ("แมว", "cat")],
        ),
    ];
    for (region, told, words) in cases {
        let garden = Garden::new(region);
        for (text, glosses) in told {
            garden.tell(text, glosses);
        }
        assert_eq!(garden.words(), pairs(words), "{region}");
        // Some of them are in a first round, beside three words at least that have a picture. A cat has one, whoever speaks of it.
        let without = |round: &GardenRoundView| -> usize {
            let plants = round.plants.iter();
            plants.filter(|plant| plant.thing.is_none()).count()
        };
        let round = garden.start(GardenGame::Slingshot);
        assert_eq!(round.plants.len(), 8, "{region}");
        assert!((1..=5).contains(&without(&round)), "{region}");
        for plant in &round.plants {
            let said = words.iter().find(|(word, _)| *word == plant.text);
            assert_eq!(plant.who.is_some(), said.is_some(), "{region}");
            assert_eq!(plant.gloss.as_deref(), said.map(|(_, gloss)| *gloss));
        }
        // There are more of them once there are more words in one.
        garden.know_all(&round);
        garden.finish(&round, 4, &[]);
        let round = garden.start(GardenGame::Slingshot);
        assert!(round.plants.len() > 6, "{region}");
        assert!(without(&round) > 1 || words.len() < 3, "{region}");
    }
}

#[test]
fn a_word_that_was_looked_up_becomes_a_seed_once() {
    let garden = Garden::new("oaxaca-valley");
    let text = "¡Mira! Me gusta la cometa roja. 😀 Una bufanda.";
    let at = |word: &str| text[..text.find(word).unwrap()].encode_utf16().count() as u32;
    let message = garden.tell(
        text,
        &[
            ("gusta", "it pleases"),
            ("la", "the"),
            ("cometa", "kite"),
            ("roja", "red"),
            ("bufanda", "scarf"),
        ],
    );
    // Not every word is any good for it, and there has to be one.
    for start in [at("gusta"), at("la "), at("cometa") + 1, 900] {
        assert!(!garden.drop(&message, start), "{start}");
    }
    assert!(!garden.drop("nothing", 0));
    assert!(garden.drop(&message, at("bufanda")));
    assert!(garden.drop(&message, at("cometa")));
    assert!(!garden.drop(&message, at("cometa")), "it is there already");
    let seeds = garden.view().plants;
    let texts: Vec<&str> = seeds.iter().map(|plant| plant.text.as_str()).collect();
    assert_eq!(texts, ["bufanda", "cometa"]);
    let kite = &seeds[1];
    assert_eq!(
        (kite.gloss.as_deref(), kite.label.as_ref()),
        (Some("kite"), None)
    );
    assert!(kite.looked_up && kite.is_new && kite.step == 0 && kite.item_id.is_none());
    let guide = role(&garden.village, "guide");
    assert_eq!(kite.who.as_ref().unwrap().npc_id, guide.id);

    // What the learner has written themself was not said by anybody else.
    garden.explain("told-0", "user", "…", &[], "english");
    let own = "Quiero una servilleta";
    let said = [("user", own), ("assistant", "Claro.")];
    write_down(
        &garden.workspace,
        &garden.chat,
        "own",
        "persona_reply",
        &said,
    );
    garden.explain("own", "user", own, &[("servilleta", "napkin")], "english");
    assert!(garden.drop("own-user", 11));
    let napkin = garden.view().plants.into_iter().nth(2).unwrap();
    assert_eq!(
        (napkin.text.as_str(), napkin.who.is_none()),
        ("servilleta", true)
    );

    // They come before anything else that is new, and one that was thrown out never comes back.
    let gone = kite.id;
    let left = garden::leave_out(
        &garden.workspace.connection,
        &garden.workspace.config,
        &garden.input(gone),
    )
    .unwrap();
    assert_eq!(left.plants.len(), 2);
    assert!(!garden.drop(&message, at("cometa")));
    let round = garden.start(GardenGame::Slingshot);
    let looked_up = round.plants.iter().filter(|plant| plant.looked_up);
    assert_eq!(looked_up.count(), 2);
    assert!(round.plants.iter().all(|plant| plant.id != gone));
}

#[test]
fn a_first_round_has_new_words_that_can_be_told_apart() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let start = |challenge| {
        garden::start(
            &workspace.connection,
            &workspace.config,
            &StartGardenRoundInput {
                village_id: village.id.clone(),
                game: GardenGame::Slingshot,
                challenge,
                explanation: "english".into(),
                explanation_variety: None,
            },
        )
    };
    let refused = start(None).unwrap_err();
    assert_eq!(refused.message, "There is no open garden here yet.");
    let garden = Garden::new("oaxaca-valley");
    assert_eq!((garden.view().plants.len(), garden.view().due), (0, 0));
    let there = garden.view().words;
    assert!(there > 40, "{there}");
    for game in [
        GardenGame::Slingshot,
        GardenGame::Megaphone,
        GardenGame::Watering,
    ] {
        let garden = Garden::new("oaxaca-valley");
        let round = garden.start(game);
        let many = match game {
            GardenGame::Slingshot => 8,
            GardenGame::Megaphone => 6,
            GardenGame::Watering => 4,
        };
        assert_eq!((round.plants.len(), round.challenge), (many, 40));
        for plant in &round.plants {
            assert!(plant.is_new && plant.step == 0 && plant.due_in_days == 0);
            assert!(plant.thing.is_some() && plant.label.is_some() && plant.who.is_none());
            assert_eq!(plant.item_id.is_some(), game == GardenGame::Watering);
            assert!(!plant.words.is_empty());
        }
        let meanings: BTreeSet<_> = round.plants.iter().map(|plant| &plant.label).collect();
        assert_eq!(meanings.len(), many);
        assert_eq!(round.item_id.is_some(), game == GardenGame::Megaphone);
        if let Some(card) = &round.item_id {
            let sql = "SELECT text FROM drill_items WHERE id=?1";
            let db = &garden.workspace.connection;
            let text: String = db.query_row(sql, [card], |r| r.get(0)).unwrap();
            assert!(round.plants.iter().all(|plant| text.contains(&plant.text)));
        }
        // One that was broken off before anything was found begins with the same words again.
        let again = garden.start(game);
        let ids = |round: &GardenRoundView| -> BTreeSet<i64> {
            round.plants.iter().map(|plant| plant.id).collect()
        };
        assert_eq!(ids(&again), ids(&round));
        assert_eq!(garden.view().words, there);
        garden.finish(&again, 0, &[]);
        assert_eq!(
            garden.open_cards(),
            0,
            "what was only made for it is put away"
        );
    }
}

#[test]
fn a_round_is_as_hard_as_somebody_wants_it_and_follows_them_otherwise() {
    let garden = Garden::new("oaxaca-valley");
    let follows = garden.view().follows;
    let begins = &garden
        .workspace
        .config
        .behavioral_shaping()
        .garden
        .begins_at;
    for (game, now, begins) in [
        (GardenGame::Slingshot, follows.slingshot, begins.slingshot),
        (GardenGame::Megaphone, follows.megaphone, begins.megaphone),
        (GardenGame::Watering, follows.watering, begins.watering),
    ] {
        assert_eq!(now, begins);
        for wanted in [None, Some(0), Some(100)] {
            let round = garden.try_start(game, wanted).unwrap();
            assert_eq!(round.challenge, wanted.unwrap_or(begins));
            let sql = "SELECT challenge,chosen FROM garden_rounds WHERE id=?1";
            let db = &garden.workspace.connection;
            let kept: (u8, bool) = db
                .query_row(sql, [&round.id], |r| Ok((r.get(0)?, r.get(1)?)))
                .unwrap();
            assert_eq!(kept, (round.challenge, wanted.is_some()));
        }
        let refused = garden.try_start(game, Some(101)).unwrap_err();
        assert_eq!(refused.message, "Nothing is harder than 100.");
    }
}

#[test]
fn a_word_comes_up_only_with_a_meaning_that_can_be_shown() {
    let garden = Garden::new("oaxaca-valley");
    let text = "Una cometa vuela.";
    let kite = |round: &GardenRoundView| -> Option<GardenPlantView> {
        let mut plants = round.plants.iter();
        plants.find(|plant| plant.text == "cometa").cloned()
    };
    // Things were explained in German then, and are explained in English now.
    let message = garden.tell_in(text, &[("cometa", "Drachen")], "german");
    assert!(garden.drop(&message, 4));
    assert!(kite(&garden.start(GardenGame::Slingshot)).is_none());
    assert_eq!(garden.view().plants[0].gloss.as_deref(), Some("Drachen"));
    // Somebody says it again, and now it is known what it means in English.
    garden.tell(text, &[("cometa", "kite")]);
    let plant = kite(&garden.start(GardenGame::Slingshot)).unwrap();
    assert_eq!(plant.gloss.as_deref(), Some("kite"));
    assert!(plant.looked_up);
}

#[test]
fn another_form_of_a_word_that_grows_already_is_not_planted_beside_it() {
    let garden = Garden::new("oaxaca-valley");
    garden.tell("Un barco nuevo.", &[("nuevo", "new")]);
    garden.tell("Mi casa nueva.", &[("nueva", "new")]);
    assert_eq!(garden.words(), pairs(&[("nueva", "new"), ("nuevo", "new")]));
    let mut seen = BTreeSet::new();
    for _ in 0..4 {
        let round = garden.start(GardenGame::Slingshot);
        seen.extend(round.plants.iter().map(|plant| plant.text.clone()));
        garden.know_all(&round);
        garden.finish(&round, 1, &[]);
        garden.sleep(3);
    }
    assert!(seen.len() > 10, "{seen:?}");
    assert!(seen.contains("nueva") && !seen.contains("nuevo"));
}

#[test]
fn how_hard_it_is_to_be_says_which_new_words_come_first() {
    let garden = Garden::new("oaxaca-valley");
    garden.tell(
        "Mi amigo y mi vecino miran los barcos.",
        &[
            ("amigo", "friend"),
            ("vecino", "neighbor"),
            ("barcos", "boats"),
        ],
    );
    // The learner says one of them now and then, and another one all the time.
    for (word, times) in [("vecino", 4), ("amigo", 16)] {
        for nth in 0..times {
            let line = format!("Hola, {word}.");
            let said = [("user", line.as_str()), ("assistant", "Claro.")];
            let turn = format!("{word}-{nth}");
            write_down(
                &garden.workspace,
                &garden.chat,
                &turn,
                "persona_reply",
                &said,
            );
        }
    }
    for (challenge, first) in [(0, "vecino"), (100, "barcos")] {
        let round = garden.try_start(GardenGame::Slingshot, Some(challenge));
        let plants = round.unwrap().plants;
        let out_of_talks: Vec<&str> = plants
            .iter()
            .filter(|plant| plant.thing.is_none())
            .map(|plant| plant.text.as_str())
            .collect();
        // Nobody needs to plant the one that they know by heart.
        assert_eq!(out_of_talks[0], first, "{challenge}");
        assert!(!out_of_talks.contains(&"amigo"), "{challenge}");
    }
}
