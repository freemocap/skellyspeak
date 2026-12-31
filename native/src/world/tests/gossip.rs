//! What people hear of the games, who writes about it and who mentions it.
use super::boxing;
use super::lifting::{self, named, raise_a, take, with_gym};
use super::reaching::online;
use super::serving::{self, other_than, serve, with_cafe};
use super::*;
use crate::world::board::ai::{WavePromptContext, fallback_wave};
use crate::world::board::games::{Done, Played, Word, tell};
use crate::world::board::storyteller::SparkDirective;
use crate::world::board::{self, BoardThreadView, PreparedWave, TriggerBoardWaveInput};
use serde_json::Value;

/// Everything the ledger has of one kind, the oldest first: its town, whoever knows it best, and what it says.
fn news(workspace: &Store, kind: &str) -> Vec<(String, Option<String>, Value)> {
    let db = &workspace.connection;
    let mut rows = db
        .prepare(
            "SELECT village_id,npc_id,args_json FROM world_news_ledger WHERE event_kind=?1 ORDER BY rowid",
        )
        .unwrap();
    rows.query_map([kind], |r| {
        let args: String = r.get(2)?;
        Ok((r.get(0)?, r.get(1)?, serde_json::from_str(&args).unwrap()))
    })
    .unwrap()
    .collect::<rusqlite::Result<_>>()
    .unwrap()
}

/// Somebody of a town has been talked with. Returns who that is.
fn meet(workspace: &Store, village: &str, who: &str) -> String {
    let npc = role(&named(workspace, village), who).id.clone();
    let chat = talk(workspace, village, &npc).conversation_id;
    answer(workspace, &chat, &format!("met-{npc}"));
    npc
}

pub(super) fn told(workspace: &Store, played: &Played<'_>) {
    let learner = store::learner_id(&workspace.connection).unwrap();
    tell(&workspace.connection, &learner, played).unwrap();
}

pub(super) fn served(village: &str, guests: u32) -> Played<'_> {
    Played {
        village: Some(village),
        done: Done::Served {
            guests,
            at_once: guests,
            full: false,
        },
        worth: guests * 100,
        words: Vec::new(),
    }
}

/// So many days go by.
fn sleep(workspace: &Store, days: i64) {
    workspace
        .connection
        .execute(
            "UPDATE world_news_ledger SET args_json=json_set(args_json,'$.day',json_extract(args_json,'$.day')-?1)
             WHERE json_extract(args_json,'$.day') IS NOT NULL",
            [days],
        )
        .unwrap();
}

#[test]
fn a_shift_is_told_with_who_was_there_and_what_went_wrong() {
    let (_dir, workspace) = world();
    let village = with_cafe(&workspace);
    let guide = meet(&workspace, &village.id, "guide");
    let shift = serving::begin(&workspace, &village, false).unwrap();
    // The first one had to say it again, and the last one was never served.
    let (first, last) = (&shift.guests[0], shift.guests.last().unwrap());
    let wrong = other_than(&first.wants);
    assert!(!serve(&workspace, &shift, 0, &wrong, false).unwrap().right);
    for guest in shift.guests.iter().filter(|guest| guest.nth != last.nth) {
        serve(&workspace, &shift, guest.nth, &guest.wants, false).unwrap();
    }
    serving::finish(&workspace, &shift);
    let all = news(&workspace, "game_played");
    let [(town, witness, told)] = &all[..] else {
        panic!("one shift is one piece of news")
    };
    assert_eq!((town, witness.as_ref()), (&village.id, Some(&guide)));
    assert_eq!(
        told["what"]["played"],
        serde_json::json!({
            "kind": "served", "guests": 5, "atOnce": 4, "full": false,
        })
    );
    let words = told["words"].as_array().unwrap();
    assert_eq!(words[0]["text"], first.back.as_str());
    assert_eq!(words[0]["who"]["name"], first.who.name.as_str());
    assert_eq!(
        (&words[0]["hard"], &words[1]["hard"]),
        (&true.into(), &false.into())
    );
    // It is told however often the result is looked at, and once.
    serving::finish(&workspace, &shift);
    look_around(&workspace);
    assert_eq!(news(&workspace, "game_played").len(), 1);
}

#[test]
fn whoever_went_in_and_out_again_is_no_news() {
    let (_dir, workspace) = world();
    let village = with_cafe(&workspace);
    let shift = serving::begin(&workspace, &village, false).unwrap();
    serving::finish(&workspace, &shift);
    assert!(news(&workspace, "game_played").is_empty());
}

#[test]
fn of_every_game_a_town_hears_once_a_day_and_the_best_of_it() {
    let (_dir, workspace) = world();
    let copan = online(&workspace, "copan");
    let flores = online(&workspace, "flores");
    let guests = |village: &str| -> Vec<Value> {
        let all = news(&workspace, "game_played").into_iter();
        let here = all.filter(|(town, ..)| town == village);
        here.map(|(.., told)| told["what"]["played"].clone())
            .collect()
    };
    for many in [3, 6, 4] {
        told(&workspace, &served(&copan, many));
    }
    assert_eq!(guests(&copan).len(), 1);
    assert_eq!(guests(&copan)[0]["guests"], 6);
    // Another town, another game and another day are news of their own.
    told(&workspace, &served(&flores, 2));
    let lifted = Played {
        done: Done::Lifted { lines: 4 },
        ..served(&copan, 1)
    };
    told(&workspace, &lifted);
    assert_eq!((guests(&copan).len(), guests(&flores).len()), (2, 1));
    sleep(&workspace, 1);
    told(&workspace, &served(&copan, 2));
    assert_eq!(guests(&copan).len(), 3);
    // What somebody has written about already stays as it was.
    workspace
        .connection
        .execute("UPDATE world_news_ledger SET times_referenced=1", [])
        .unwrap();
    told(&workspace, &served(&copan, 6));
    assert_eq!(guests(&copan).last().unwrap()["guests"], 2);
    // Nobody talks about a round in a village that is gone.
    told(
        &workspace,
        &Played {
            village: None,
            ..served(&copan, 6)
        },
    );
    assert_eq!(news(&workspace, "game_played").len(), 4);
}

#[test]
fn a_round_at_the_bar_is_told_with_the_lines_that_were_hard_and_who_had_said_them() {
    let (_dir, workspace) = world();
    let said = [
        "¿Tienes un poco más de tiempo?",
        "Los pescadores traen cosas ricas para la cena.",
        "¿Te gusta la comida con picante?",
        "Allí hay una luz en medio del mar.",
    ];
    let village = with_gym(&workspace, &said);
    let round = lifting::begin(&workspace, &village).unwrap();
    for (at, line) in round.lines.iter().enumerate() {
        for nth in 0..3 {
            // All but the first line come across only in part.
            let whole = line.text.as_str();
            let half = whole
                .split_whitespace()
                .take(3)
                .collect::<Vec<_>>()
                .join(" ");
            let heard = if at == 0 { whole } else { &half };
            let take = take(&workspace, &round, &line.item_id, heard, "accepted");
            lifting::lift(&workspace, &round, &line.item_id, nth, &take).unwrap();
        }
    }
    lifting::finish(&workspace, &round);
    let (_, _, told) = news(&workspace, "game_played").remove(0);
    let played = &told["what"]["played"];
    assert_eq!(played["lines"], 4);
    let guide = role(&village, "guide");
    let words = told["words"].as_array().unwrap();
    let hard: Vec<&Value> = words.iter().filter(|word| word["hard"] == true).collect();
    assert_eq!(hard.len(), 3);
    assert!(
        words
            .iter()
            .all(|word| word["who"]["name"] == guide.display_name.as_str())
    );
    assert!(
        hard.iter()
            .all(|word| word["text"] != round.lines[0].text.as_str())
    );
}

#[test]
fn a_bout_is_told_with_what_did_not_land_and_whoever_had_said_it() {
    let (_dir, workspace) = world();
    let village = boxing::with_bags(&workspace);
    let texts = ["el mercado", boxing::TOLD[4], "un té"];
    let bout = boxing::begin(
        &workspace,
        &village,
        gym::GymStation::Bag,
        gym::boxing::GymKind::Phrases,
        &texts,
    )
    .unwrap();
    let combo = boxing::throw(&workspace, &bout, &[0, 1, 2]).unwrap();
    boxing::land(&workspace, &bout, &combo, "el mercado", None).unwrap();
    boxing::finish(&workspace, &bout);
    let (_, _, told) = news(&workspace, "game_played").remove(0);
    let played = serde_json::json!({ "kind": "boxed", "combinations": 1 });
    assert_eq!(told["what"]["played"], played);
    let words = told["words"].as_array().unwrap().iter();
    let words: Vec<(&str, &str, bool)> = words
        .map(|word| {
            let name = word["who"]["name"].as_str().unwrap_or_default();
            (word["text"].as_str().unwrap(), name, word["hard"] == true)
        })
        .collect();
    let guide = role(&village, "guide").display_name.as_str();
    assert_eq!(words, [(texts[1], guide, true), (texts[2], "", true)]);
}

#[test]
fn whoever_writes_gets_a_word_to_use_and_a_line_only_as_what_somebody_said() {
    let (_dir, workspace) = world();
    let copan = online(&workspace, "copan");
    let guide = meet(&workspace, &copan, "guide");
    save_up(&workspace, 1_000);
    let (db, session) = (&workspace.connection, &workspace.session_id);
    board::open_board(db, session, &workspace.config).unwrap();
    let word = |text: &str, npc: Option<&String>| Word {
        text: text.into(),
        npc: npc.cloned(),
        hard: true,
    };
    told(
        &workspace,
        &Played {
            done: Done::Boxed { combinations: 8 },
            words: vec![
                word("la campana", None),
                word("¿Vienes conmigo?", Some(&guide)),
            ],
            ..served(&copan, 1)
        },
    );
    let ctx = prepared(&workspace).ctx;
    let story = about_a_game(&ctx).unwrap().story.as_ref().unwrap();
    assert_eq!(story.words, ["la campana"]);
    let quoted =
        "One of these lines was yours, because you had once said to Skelly: “¿Vienes conmigo?”";
    assert_eq!(story.happened[1], quoted);
}

#[test]
fn a_place_with_a_game_is_news_as_soon_as_one_can_go_in() {
    let (_dir, workspace) = world();
    let copan = online(&workspace, "copan");
    let guide = meet(&workspace, &copan, "guide");
    save_up(&workspace, 1_000);
    for kind in ["home", "gym", "garden"] {
        raise_a(&workspace, &named(&workspace, &copan), kind).unwrap();
    }
    let input = gym::AddGymEquipmentInput {
        village_id: copan.clone(),
        station: gym::GymStation::Bag,
    };
    let (db, session) = (&workspace.connection, &workspace.session_id);
    gym::add(db, session, &workspace.config, &input).unwrap();
    // Nobody plays anything in a house.
    let opened = news(&workspace, "game_opened");
    let games: Vec<&Value> = opened.iter().map(|(.., told)| &told["game"]).collect();
    assert_eq!(games, ["gym", "garden"]);
    assert!(opened.iter().all(|(town, witness, told)| {
        *town == copan && witness.as_ref() == Some(&guide) && told["what"] == "built"
    }));
    let added = news(&workspace, "gym_equipped");
    assert_eq!(added.len(), 1);
    assert_eq!(added[0].2["what"]["added"]["called"], "punching bag");

    // Where brambles have let go of one, whoever was held there knows it best.
    let oaxaca = found_asleep(&workspace, "oaxaca-valley", None);
    let barista = role(&oaxaca, "barista").clone();
    let chat = talk(&workspace, &oaxaca.id, &barista.id).conversation_id;
    for nth in 0..3 {
        let turn = format!("understood-{nth}");
        answer(&workspace, &chat, &turn);
        effort(&workspace, &chat, "partner_understood", &turn);
    }
    look_around(&workspace);
    let opened = news(&workspace, "game_opened");
    let (town, witness, told) = opened.last().unwrap();
    assert_eq!((town, witness.as_ref()), (&oaxaca.id, Some(&barista.id)));
    assert_eq!(
        told["what"]["cleared"]["out"]["name"],
        barista.display_name.as_str()
    );
}

/// The next wave of posts, before anybody has written them.
fn prepared(workspace: &Store) -> PreparedWave {
    let paid = TriggerBoardWaveInput { paid: true };
    let (db, config) = (&workspace.connection, &workspace.config);
    board::prepare_board_wave(db, config, &paid)
        .unwrap()
        .unwrap()
}

/// The same with what came of it.
fn wave(workspace: &Store) -> (WavePromptContext, Vec<BoardThreadView>) {
    let (db, session, config) = (
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
    );
    let prepared = prepared(workspace);
    let generated = fallback_wave(config, &prepared.ctx);
    let after = board::adopt_board_wave(db, session, config, &prepared, &generated).unwrap();
    // There is only so much post for coins in a day.
    db.execute("UPDATE board_state SET paid_refreshes_count=0", [])
        .unwrap();
    moment();
    (prepared.ctx, after.threads)
}

fn about_a_game(ctx: &WavePromptContext) -> Option<&SparkDirective> {
    ctx.sparks.iter().find(|spark| spark.story.is_some())
}

#[test]
fn whoever_was_there_writes_about_it_now_and_then() {
    let (_dir, workspace) = world();
    let copan = online(&workspace, "copan");
    meet(&workspace, &copan, "guide");
    let greeter = meet(&workspace, &copan, "greeter-neighbor");
    save_up(&workspace, 1_000);
    let (db, session) = (&workspace.connection, &workspace.session_id);
    board::open_board(db, session, &workspace.config).unwrap();
    let mut shift = served(&copan, 6);
    shift.words = vec![Word {
        text: "dos tés y un pan".into(),
        npc: Some(greeter.clone()),
        hard: true,
    }];
    told(&workspace, &shift);

    let (ctx, threads) = wave(&workspace);
    let spark = about_a_game(&ctx).unwrap();
    assert_eq!(spark.author_npc_id, greeter);
    assert_eq!(
        (spark.context_kind.as_str(), spark.context_label.as_str()),
        ("cafe", "Copán")
    );
    let story = spark.story.as_ref().unwrap();
    assert_eq!(
        story.happened,
        [
            "Today Skelly worked behind the counter of the café and served 6 customers. Each of them got the right thing at the first try.",
            "You were one of the customers. You asked for “dos tés y un pan”, got something else at first, and had to say it again.",
        ]
    );
    assert_eq!(story.words, ["dos tés y un pan"]);
    let count_kind = |threads: &[BoardThreadView], kind: &str| {
        threads
            .iter()
            .filter(|thread| thread.context_kind == kind)
            .count()
    };
    assert_eq!(count_kind(&threads, "cafe"), 1);

    // It is written about once. And even with something new the next posts are about something else.
    told(
        &workspace,
        &Played {
            done: Done::Lifted { lines: 4 },
            ..served(&copan, 1)
        },
    );
    let mut waited_posts = threads
        .iter()
        .take_while(|thread| thread.context_kind != "cafe")
        .count();
    let mut waited_waves = 0;
    let gym_threads = loop {
        let (ctx, after) = wave(&workspace);
        if about_a_game(&ctx).is_some() {
            break after;
        }
        waited_posts += ctx.sparks.len();
        waited_waves += 1;
        assert!(waited_waves < 6, "nobody ever writes about it");
    };
    assert!(waited_waves >= 1);
    assert!(waited_posts >= 3);
    assert_eq!(count_kind(&gym_threads, "cafe"), 1);
    assert_eq!(count_kind(&gym_threads, "gym"), 1);
    let (_, threads) = wave(&workspace);
    assert_eq!(count_kind(&threads, "gym"), 1);
}

#[test]
fn a_town_nearby_hears_of_it_and_after_some_days_nobody_does() {
    let (_dir, workspace) = world();
    // Nobody in Tuxtla has been talked with, and a road leads there from San Cristóbal.
    let near = online(&workspace, "san-cristobal");
    let writer = meet(&workspace, &near, "guide");
    save_up(&workspace, 1_000);
    let (db, session) = (&workspace.connection, &workspace.session_id);
    board::open_board(db, session, &workspace.config).unwrap();
    let there = online(&workspace, "city-tuxtla");
    told(&workspace, &served(&there, 6));
    let (ctx, threads) = wave(&workspace);
    let spark = about_a_game(&ctx).unwrap();
    assert_eq!(spark.author_npc_id, writer);
    assert!(spark.guidance.contains("neighboring town"));

    // The next thing has gone stale by the time that anybody could write about it.
    let next = served(&there, 5);
    told(
        &workspace,
        &Played {
            done: Done::Watered { plants: 8 },
            ..next
        },
    );
    let mut quiet_posts = threads
        .iter()
        .take_while(|thread| thread.context_kind != "cafe")
        .count();
    while quiet_posts < 3 {
        let (ctx, _) = wave(&workspace);
        assert!(about_a_game(&ctx).is_none());
        quiet_posts += ctx.sparks.len();
    }
    sleep(&workspace, 4);
    assert!(about_a_game(&wave(&workspace).0).is_none());
}

/// What a villager knows while somebody talks with them.
fn facts(workspace: &Store, village: &str, npc: &str) -> Vec<String> {
    let chat = talk(workspace, village, npc);
    let coming = visit(workspace, &chat, None, Some("Hola"));
    coming.facts.clone()
}

#[test]
fn people_know_what_the_learner_has_done_in_their_town() {
    let (_dir, workspace) = world();
    let copan = online(&workspace, "copan");
    let guide = meet(&workspace, &copan, "guide");
    let greeter = meet(&workspace, &copan, "greeter-neighbor");
    let mut shift = served(&copan, 6);
    shift.words = vec![Word {
        text: "un café".into(),
        npc: Some(greeter.clone()),
        hard: false,
    }];
    told(&workspace, &shift);
    let of = |npc: &str| -> Vec<String> {
        let facts = facts(&workspace, &copan, npc).into_iter();
        facts
            .filter(|fact| fact.contains("customer") || fact.contains("un café"))
            .collect()
    };
    let known = of(&greeter);
    let begins = "Word has gone around in town. Today the learner worked behind the counter";
    assert!(known[0].starts_with(begins), "{known:?}");
    assert_eq!(
        known[1],
        "You were one of the customers. You asked for “un café”."
    );
    // Everybody else has heard of it, and of who was there.
    let known = of(&guide);
    assert_eq!(known.len(), 2);
    assert!(known[1].ends_with("asked for “un café”."), "{known:?}");
    // They are told what the learner has done, and not what somebody called Skelly has.
    assert!(
        facts(&workspace, &copan, &guide)
            .iter()
            .all(|fact| !fact.contains("Skelly"))
    );
    sleep(&workspace, 4);
    assert!(of(&guide).is_empty());
}
