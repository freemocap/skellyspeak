use super::evidence::{Cause, LookupPolicy, Message, Words, is_sentence, speaking, understanding};
use super::record::{
    Numbers, Said, Source, Spot, count, days_away, in_talk, latest_talk, lines, place, write,
};
use super::rule::{Enough, Place, Shown, Side, Tally, Went};
use rusqlite::{Connection, params};

const TWO: Enough = Enough { up: 2, down: 2 };
const LOOKUP: LookupPolicy = LookupPolicy {
    free_min_units: 4,
    free_max_percent: 10,
    heavy_min_words: 3,
    heavy_min_percent: 25,
};
const NUMBERS: Numbers<'_> = Numbers {
    enough: TWO,
    lent: 2,
    start: [0, 0],
    policy: "test",
};
const HEARING: Side = Side::Understanding;

const fn talk(good: u32, hard: u32, nothing: u32) -> Tally {
    Tally {
        good,
        hard,
        nothing,
        ready_used: 0,
        whole: false,
    }
}
const WELL: Tally = talk(3, 0, 1);
const BADLY: Tally = talk(1, 2, 0);

#[test]
fn how_a_talk_went() {
    for (talk, went) in [
        (talk(2, 0, 0), Went::Well),
        (talk(3, 0, 3), Went::Well),
        // More of it was done with help than without: no reason to go on, and none to go back.
        (talk(2, 0, 3), Went::Neither),
        (talk(0, 0, 9), Went::Neither),
        // One message says nothing about a talk.
        (talk(1, 0, 0), Went::Neither),
        (talk(0, 1, 0), Went::Neither),
        (talk(5, 1, 0), Went::Neither),
        (talk(2, 2, 0), Went::Neither),
        (talk(1, 2, 0), Went::Badly),
        (talk(0, 2, 5), Went::Badly),
    ] {
        assert_eq!(talk.went(), went, "{talk:?}");
    }
}

#[test]
fn it_takes_several_talks_and_it_is_one_step_at_most() {
    let known = Place {
        found: true,
        ..Place::at(2)
    };
    let after = |talks: &[Tally]| {
        let place = known.after(HEARING, talks.iter().copied(), TWO, false);
        (place.step, place.well)
    };
    assert_eq!(after(&[]), (2, 0));
    assert_eq!(after(&[WELL]), (2, 1));
    assert_eq!(after(&[WELL, WELL]), (3, 0));
    assert_eq!(after(&[WELL; 9]), (3, 0));
    assert_eq!(after(&[BADLY]), (2, 0));
    assert_eq!(after(&[BADLY, BADLY]), (1, 0));
    // One of a kind undoes the other, and a talk that says nothing changes nothing.
    assert_eq!(after(&[WELL, BADLY, WELL]), (2, 1));
    assert_eq!(after(&[WELL, talk(0, 0, 4), WELL]), (3, 0));
    // How many it takes is for the learner to say.
    let fast = Enough { up: 1, down: 1 };
    assert_eq!(known.after(HEARING, [WELL], fast, false).step, 3);
    assert_eq!(known.after(HEARING, [BADLY], fast, false).step, 1);
    // There is an end at the top and at the bottom.
    let top = Place { step: 4, ..known };
    assert_eq!(top.after(HEARING, [WELL; 3], TWO, false), top);
    let bottom = Place { step: 0, ..known };
    assert_eq!(bottom.after(HEARING, [BADLY; 3], TWO, false), bottom);
}

#[test]
fn a_guess_is_put_right_by_one_talk_with_a_whole_sentence_or_one_strained_talk() {
    let whole = Tally {
        whole: true,
        ..WELL
    };
    let step = |talk, from, guess| Place::at(from).after(HEARING, [talk], TWO, guess).step;
    assert_eq!(
        (
            step(whole, 0, true),
            step(whole, 0, false),
            step(WELL, 0, true),
            step(BADLY, 2, true),
            step(BADLY, 2, false),
        ),
        (1, 0, 0, 1, 2)
    );
}

fn message() -> Message {
    Message {
        made_out: Some(true),
        units: 20,
        ..Default::default()
    }
}

/// Free light lookups (~1 word in 10) keep full credit; moderate lookups (10–25%), permanent subtitles,
/// and Pick/Build never mark a turn strained; heavy reliance (full translation, all-words, >=25% lookup,
/// or "I don't understand") marks strain cleanly.
#[test]
fn free_light_lookups_vs_assisted_vs_strained() {
    assert_eq!(LOOKUP.free_cap(3), 0);
    assert_eq!(LOOKUP.free_cap(8), 1);
    assert_eq!(LOOKUP.free_cap(20), 2);
    assert_eq!(LOOKUP.free_cap(30), 3);
    assert_eq!(LOOKUP.free_cap(44), 4);
    assert_eq!(LOOKUP.free_cap(60), 6);

    // Light lookups stay free and count as Good.
    let two_of_twenty = Message {
        looked_up: 2,
        units: 20,
        ..message()
    };
    assert_eq!(understanding(&two_of_twenty, LOOKUP), Some(Cause::Answered));

    // Moderate lookups (10–25%) are Assisted (Nothing) and never Hard.
    let four_of_twenty = Message {
        looked_up: 4,
        units: 20,
        ..message()
    };
    assert_eq!(
        understanding(&four_of_twenty, LOOKUP),
        Some(Cause::LookedUp)
    );
    assert_eq!(Cause::LookedUp.shown(), Some(Shown::Nothing));

    // Heavy lookups (>=25% and >=3 words) are Strained (Hard).
    let five_of_twenty = Message {
        looked_up: 5,
        units: 20,
        ..message()
    };
    assert_eq!(
        understanding(&five_of_twenty, LOOKUP),
        Some(Cause::HeavyLookup)
    );
    assert_eq!(Cause::HeavyLookup.shown(), Some(Shown::Hard));

    // Tiny messages (<4 units) with 2 lookups (<3 min_words) stay Assisted, not HeavyLookup.
    let two_of_three = Message {
        looked_up: 2,
        units: 3,
        ..message()
    };
    assert_eq!(understanding(&two_of_three, LOOKUP), Some(Cause::LookedUp));
}

#[test]
fn what_a_message_shows() {
    let own = message();
    let both = |said: Message| (understanding(&said, LOOKUP), speaking(&said));
    let good = Some(Cause::Answered);
    assert_eq!(both(own), (good, good));
    for (said, shows) in [
        (
            Message {
                looked_up: 2,
                units: 20,
                ..own
            },
            (good, good),
        ),
        (
            Message {
                looked_up: 3,
                units: 20,
                ..own
            },
            (Some(Cause::LookedUp), good),
        ),
        (
            Message {
                looked_up: 5,
                units: 20,
                ..own
            },
            (Some(Cause::HeavyLookup), good),
        ),
        (
            Message {
                translated: true,
                ..own
            },
            (Some(Cause::Translated), good),
        ),
        (
            Message {
                all_words: true,
                ..own
            },
            (Some(Cause::AllWords), good),
        ),
        (
            Message {
                always_translated: true,
                ..own
            },
            (Some(Cause::AlwaysTranslated), good),
        ),
        (Message { lost: true, ..own }, (Some(Cause::Lost), None)),
        // What goes wrong: nobody can make it out, or it answers nothing.
        (
            Message {
                made_out: Some(false),
                ..own
            },
            (None, Some(Cause::NotMadeOut)),
        ),
        (
            Message {
                words: Words::Chosen,
                missed: true,
                ..own
            },
            (Some(Cause::Missed), Some(Cause::Given)),
        ),
        // Whoever puts given words together, or picks the line that answers, has followed. They are not
        // their own words.
        (
            Message {
                words: Words::Chosen,
                ..own
            },
            (good, Some(Cause::Given)),
        ),
        (
            Message {
                words: Words::Ready,
                ..own
            },
            (Some(Cause::Given), Some(Cause::ReadyUsed)),
        ),
        // What nobody knows counts for nothing.
        (
            Message {
                made_out: None,
                ..own
            },
            (None, None),
        ),
    ] {
        assert_eq!(both(said), shows, "{said:?}");
    }
}

#[test]
fn a_sentence_in_any_writing_system() {
    let whole = |text| is_sentence(text, 5, 12);
    for sentence in [
        "Hoy quiero comprar pan y té.",
        "بدي أشتري خبز وشاي من هون",
        "今天我想去商店买一些面包",
    ] {
        assert!(whole(sentence), "{sentence}");
    }
    for short in [
        "Te damos la bienvenida",
        "Sí, sí, sí, sí, sí",
        "我叫大卫。",
        "",
    ] {
        assert!(!whole(short), "{short}");
    }
}

#[test]
fn every_cause_can_be_read_back() {
    for cause in Cause::ALL {
        assert_eq!(Cause::parse(cause.key()), Some(cause));
        let about_a_message = !matches!(cause, Cause::Began | Cause::Chosen);
        assert_eq!(cause.shown().is_some(), about_a_message, "{cause:?}");
    }
    assert_eq!(Cause::parse("luck"), None);
}

fn workspace() -> Connection {
    let db = Connection::open_in_memory().unwrap();
    db.execute_batch(
        "PRAGMA foreign_keys=ON;
         CREATE TABLE learner(id TEXT PRIMARY KEY);
         CREATE TABLE conversations(id TEXT PRIMARY KEY,language_id TEXT NOT NULL,last_used INTEGER NOT NULL DEFAULT 0);
         CREATE TABLE conversation_settings(conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,settings TEXT NOT NULL);
         CREATE TABLE messages(id TEXT PRIMARY KEY,conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,role TEXT NOT NULL,created_at TEXT NOT NULL);
         INSERT INTO learner VALUES('me');",
    )
    .unwrap();
    db.execute_batch(include_str!("../../../storage/schemas/pacing.sql"))
        .unwrap();
    db
}

fn chat(db: &Connection, id: &str, spot: Spot<'_>, level: &str, used: i64, days_ago: Option<u32>) {
    db.execute(
        "INSERT INTO conversations VALUES(?1,?2,?3)",
        params![id, spot.language, used],
    )
    .unwrap();
    db.execute(
        "INSERT INTO conversation_settings VALUES(?1,json_object('varietyId',?2,'difficulty',?3))",
        params![id, spot.variety, level],
    )
    .unwrap();
    if let Some(days) = days_ago {
        db.execute(
            "INSERT INTO messages VALUES(?1||'-m',?1,'user',strftime('%Y-%m-%dT%H:%M:%fZ','now',?2))",
            params![id, format!("-{days} days")],
        )
        .unwrap();
    }
}

const fn spot<'a>(language: &'a str, variety: &'a str) -> Spot<'a> {
    Spot {
        learner: "me",
        language,
        variety,
    }
}
const MEXICO: Spot<'_> = spot("spanish", "spanish-mexico");
const SPAIN: Spot<'_> = spot("spanish", "spanish-spain");
const LEVANT: Spot<'_> = spot("arabic", "arabic-levantine");

const GOOD: Cause = Cause::Answered;
const HARD: Cause = Cause::Missed;

fn says(db: &Connection, at: Spot<'_>, talk: &str, turn: &str, cause: Cause) -> bool {
    let said = Said {
        talk,
        turn,
        cause,
        looked_up: 0,
        units: 20,
    };
    count(db, at, HEARING, &said, &NUMBERS).unwrap()
}
fn begins(db: &Connection, at: Spot<'_>, talk: &str, easier: u8) {
    let from = place(db, at, HEARING, &NUMBERS).unwrap().begin(easier);
    let (source, cause) = (Source::Talk(talk), (Cause::Began, 0, 0));
    assert!(write(db, at, HEARING, source, cause, from, "test").unwrap());
}
/// A whole talk with these messages, one after the other.
fn has(db: &Connection, at: Spot<'_>, talk: &str, causes: &[Cause]) {
    begins(db, at, talk, 0);
    for (nth, cause) in causes.iter().enumerate() {
        assert!(says(db, at, talk, &format!("{talk}-{nth}"), *cause));
    }
}
fn chooses(db: &Connection, at: Spot<'_>, step: u8) {
    let there = Place {
        found: true,
        ..Place::at(step)
    };
    let id = format!("chosen-{step}");
    let (source, cause) = (Source::Choice(&id), (Cause::Chosen, 0, 0));
    assert!(write(db, at, HEARING, source, cause, there, "test").unwrap());
}
fn step(db: &Connection, at: Spot<'_>) -> u8 {
    place(db, at, HEARING, &NUMBERS).unwrap().step
}
fn held(db: &Connection, at: Spot<'_>, talk: &str) -> u8 {
    in_talk(db, at, HEARING, &NUMBERS, talk).unwrap().now()
}

#[test]
fn a_talk_stays_where_it_began_and_the_next_one_may_be_a_step_on() {
    let db = workspace();
    chooses(&db, MEXICO, 1);
    has(&db, MEXICO, "carmen", &[GOOD; 4]);
    assert_eq!(step(&db, MEXICO), 1);
    has(&db, MEXICO, "mateo", &[GOOD, Cause::LookedUp, GOOD]);
    // The second good talk makes a step, for whoever is talked with next.
    assert_eq!((step(&db, MEXICO), held(&db, MEXICO, "mateo")), (2, 1));
    begins(&db, MEXICO, "diego", 0);
    assert_eq!(held(&db, MEXICO, "diego"), 2);
    // Going on with the one before is as it was, and counts for the step that it is held at.
    says(&db, MEXICO, "mateo", "late", GOOD);
    assert_eq!((held(&db, MEXICO, "mateo"), step(&db, MEXICO)), (1, 2));
    // It takes two more to go on from there, and two bad ones to go back.
    assert_eq!(place(&db, MEXICO, HEARING, &NUMBERS).unwrap().well, 0);
    for turn in ["a", "b"] {
        says(&db, MEXICO, "diego", turn, HARD);
    }
    assert_eq!(step(&db, MEXICO), 2);
    has(&db, MEXICO, "lucia", &[HARD, HARD, GOOD]);
    assert_eq!((held(&db, MEXICO, "lucia"), step(&db, MEXICO)), (2, 1));
}

/// Moderate lookups and one occasional translation never step somebody down, while sustained
/// heavy reliance across two consecutive talks steps down calmly.
#[test]
fn looking_words_up_leaves_somebody_where_they_have_put_themselves_until_sustained_strain() {
    let db = workspace();
    chooses(&db, MEXICO, 2);
    // Moderate lookups + 1 occasional translation never step down.
    for talk in ["carmen", "mateo"] {
        has(
            &db,
            MEXICO,
            talk,
            &[Cause::LookedUp, Cause::LookedUp, Cause::Translated, GOOD],
        );
    }
    assert_eq!(step(&db, MEXICO), 2);
    // Two consecutive strained talks step down cleanly by 1.
    has(
        &db,
        MEXICO,
        "diego",
        &[Cause::Translated, Cause::Lost, GOOD],
    );
    assert_eq!(step(&db, MEXICO), 2);
    let last = latest_talk(&db, MEXICO, HEARING, "test").unwrap().unwrap();
    assert_eq!(last.conversation_id, "diego");
    assert_eq!(last.tally.went(), Went::Badly);
    has(
        &db,
        MEXICO,
        "lucia",
        &[Cause::Translated, Cause::HeavyLookup, GOOD],
    );
    assert_eq!(step(&db, MEXICO), 1);
}

#[test]
fn whoever_puts_themselves_somewhere_is_there_at_once_and_counts_anew() {
    let db = workspace();
    has(&db, MEXICO, "carmen", &[GOOD; 3]);
    chooses(&db, MEXICO, 3);
    assert_eq!((held(&db, MEXICO, "carmen"), step(&db, MEXICO)), (3, 3));
    has(&db, MEXICO, "mateo", &[GOOD; 3]);
    assert_eq!(
        (
            step(&db, MEXICO),
            place(&db, MEXICO, HEARING, &NUMBERS).unwrap().well
        ),
        (3, 1)
    );
}

/// Under the rule before, a message took a step back when it was only asking for help. Nobody stays there.
#[test]
fn steps_that_the_rule_before_took_back_are_given_back() {
    let db = workspace();
    let old = |source: Source<'_>, cause, step| {
        let there = Place {
            found: true,
            ..Place::at(step)
        };
        write(&db, MEXICO, HEARING, source, (cause, 0, 0), there, "before").unwrap();
    };
    let turn = |id| Source::Turn { id, talk: "carmen" };
    old(Source::Talk("carmen"), Cause::Began, 0);
    old(turn("a"), Cause::WholeSentence, 1);
    old(turn("b"), Cause::LookedUp, 0);
    assert_eq!(step(&db, MEXICO), 1);
    old(Source::Choice("x"), Cause::Chosen, 3);
    old(Source::Choice("y"), Cause::Chosen, 1);
    old(turn("c"), Cause::LookedUp, 0);
    // What they have chosen last holds, and nothing from before it.
    assert_eq!((step(&db, MEXICO), held(&db, MEXICO, "carmen")), (1, 1));
    has(&db, MEXICO, "mateo", &[GOOD; 3]);
    has(&db, MEXICO, "diego", &[GOOD; 3]);
    assert_eq!(step(&db, MEXICO), 2);
}

#[test]
fn one_language_never_moves_another_and_varieties_lend_a_start() {
    let db = workspace();
    const WHOLE: Cause = Cause::WholeSentence;
    for (nth, talk) in ["one", "two", "three"].into_iter().enumerate() {
        has(&db, MEXICO, talk, &[WHOLE, GOOD]);
        assert_eq!(usize::from(step(&db, MEXICO)), nth + 1);
    }
    assert_eq!(step(&db, LEVANT), 0);
    // A new variety begins two below, and one talk with a whole sentence is worth a step until it has caught up.
    assert_eq!(step(&db, SPAIN), 1);
    for (talk, reached) in [("four", 2), ("five", 3), ("six", 4), ("seven", 4)] {
        has(&db, SPAIN, talk, &[WHOLE, GOOD]);
        assert_eq!(step(&db, SPAIN), reached, "{talk}");
    }
    // Hard days there leave Mexico where it was.
    has(&db, SPAIN, "eight", &[HARD, HARD]);
    has(&db, SPAIN, "nine", &[HARD, HARD]);
    assert_eq!((step(&db, MEXICO), step(&db, SPAIN)), (3, 3));
}

/// Whoever has set a level before anything was counted begins there, on both sides as far as they go.
#[test]
fn a_language_that_nothing_is_known_of_begins_where_it_was_set() {
    let db = workspace();
    let set = Numbers {
        start: [3, 3],
        ..NUMBERS
    };
    assert_eq!(place(&db, LEVANT, HEARING, &set).unwrap(), Place::at(3));
    assert_eq!(
        place(&db, LEVANT, Side::Speaking, &set).unwrap(),
        Place::at(2)
    );
}

#[test]
fn a_message_counts_once_and_a_deleted_talk_takes_nobody_back() {
    let db = workspace();
    chat(&db, "carmen", MEXICO, "beginner", 1, Some(0));
    begins(&db, MEXICO, "carmen", 0);
    assert!(says(&db, MEXICO, "carmen", "one", Cause::WholeSentence));
    assert!(!says(&db, MEXICO, "carmen", "one", Cause::WholeSentence));
    assert_eq!(step(&db, MEXICO), 0);
    says(&db, MEXICO, "carmen", "two", GOOD);
    assert_eq!(step(&db, MEXICO), 1);
    db.execute("DELETE FROM conversations", []).unwrap();
    assert_eq!(step(&db, MEXICO), 1);
}

#[test]
fn a_talk_after_a_long_time_away_is_easier_and_says_nothing_about_them() {
    let db = workspace();
    chooses(&db, MEXICO, 3);
    for talk in ["carmen", "mateo"] {
        begins(&db, MEXICO, talk, 1);
        assert_eq!(held(&db, MEXICO, talk), 2);
        for turn in 0..4 {
            says(&db, MEXICO, talk, &format!("{talk}-{turn}"), HARD);
        }
        assert_eq!(step(&db, MEXICO), 3);
    }
    let known = lines(&db, MEXICO, 100).unwrap();
    assert_eq!(known.len(), 11);
    assert!(known[0].chosen && !known[1].message && known[10].message);
    assert!(known.iter().all(|line| line.step == 3));
}

#[test]
fn days_away_are_counted_in_the_variety_itself() {
    let db = workspace();
    assert_eq!(days_away(&db, MEXICO).unwrap(), None);
    chat(&db, "old", MEXICO, "beginner", 1, Some(40));
    chat(&db, "newer", MEXICO, "beginner", 2, Some(20));
    chat(&db, "today", SPAIN, "beginner", 3, Some(0));
    chat(&db, "silent", MEXICO, "beginner", 4, None);
    assert_eq!(days_away(&db, MEXICO).unwrap(), Some(20));
    assert_eq!(days_away(&db, SPAIN).unwrap(), Some(0));
}
