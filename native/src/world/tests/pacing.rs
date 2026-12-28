//! Talks follow whoever is talking: what moves somebody, when, and what they can do about it.
use super::*;
use crate::learning::coaching::{AnswerWay, InputEvidence, LookedUp};
use crate::learning::learner::pacing::{record::Spot, rule::Side};
use pace::{Now, PaceCount, PaceEvent, PaceReport, Steer};

/// Somebody who talks with one villager.
struct Talking {
    _dir: TempDir,
    workspace: Store,
    village: VillageView,
    chat: OpenNpcConversationResult,
    next: u32,
}

/// What was looked up before a message was sent.
fn looked(words: u32, translation: bool) -> InputEvidence {
    looked_units(words, 20, translation, false)
}

fn looked_units(words: u32, units: u32, translation: bool, all_words: bool) -> InputEvidence {
    InputEvidence {
        looked_up: Some(LookedUp {
            words,
            translation,
            units: Some(units),
            all_words: all_words.then_some(true),
        }),
        ..Default::default()
    }
}

const LEVEL: [Difficulty; 5] = crate::configuration::difficulty::LEVELS;

impl Talking {
    fn to(region: &str, villager: &str) -> Self {
        let (dir, workspace) = world();
        let village = found(&workspace, region, None);
        let chat = talk(&workspace, &village.id, &role(&village, villager).id);
        Self {
            _dir: dir,
            workspace,
            village,
            chat,
            next: 0,
        }
    }

    fn spot<R>(&self, village: &VillageView, with: impl FnOnce(Spot<'_>) -> R) -> R {
        let learner = store::learner_id(&self.workspace.connection).unwrap();
        with(Spot {
            learner: &learner,
            language: &village.language_id,
            variety: &village.variety_id,
        })
    }

    fn steer(&self, steer: &Steer) {
        let (db, config) = (&self.workspace.connection, &self.workspace.config);
        self.spot(&self.village, |spot| pace::steer(db, config, spot, steer))
            .unwrap();
    }

    fn report(&self) -> PaceReport {
        self.report_of(&self.village)
    }

    fn report_of(&self, village: &VillageView) -> PaceReport {
        pace::report(
            &self.workspace.connection,
            "session",
            &self.workspace.config,
            &village.language_id,
            &village.variety_id,
        )
        .unwrap()
    }

    /// Where they stand: how much they follow, and how much they can say.
    fn stands(&self) -> (u8, u8) {
        let pace = self.report().pace;
        (pace.understanding.step, pace.speaking.step)
    }

    /// What the next message is held at.
    fn now(&self) -> Now {
        let (db, config) = (&self.workspace.connection, &self.workspace.config);
        let talk = Some(self.chat.conversation_id.as_str());
        self.spot(&self.village, |spot| pace::now(db, config, spot, talk))
            .unwrap()
    }

    /// Walks up to somebody else.
    fn go_on_to(&mut self, villager: &str) {
        let npc = role(&self.village, villager).id.clone();
        self.chat = talk(&self.workspace, &self.village.id, &npc);
    }

    /// The learner says how fast it goes.
    fn sets_speed(&self, speed: &str) {
        let set = "UPDATE learner SET preferences=json_set(preferences,'$.pacing',json_object('speed',?1))";
        self.workspace.connection.execute(set, [speed]).unwrap();
    }

    /// A message is sent, and with it goes whatever was looked up before. Gives back its turn and what the
    /// answer to it is held at.
    fn send(&mut self, text: &str, input: &InputEvidence) -> (String, Now) {
        self.next += 1;
        let turn = format!("message-{}", self.next);
        let db = &self.workspace.connection;
        let talk = &self.chat.conversation_id;
        let now = pace::sending(db, &self.workspace.config, talk)
            .unwrap()
            .unwrap();
        answer_with(&self.workspace, talk, &turn, text);
        db.execute(
            "UPDATE turns SET context=json_set(context,'$.input',json(?2),'$.practiceSettings',json(?3)) WHERE id=?1",
            params![turn, serde_json::to_string(input).unwrap(), "{\"translation\":false}"],
        )
        .unwrap();
        (turn, now)
    }

    /// It is found out what the message does.
    fn hear(&self, turn: &str, does: &str) {
        let db = &self.workspace.connection;
        db.execute(
            "INSERT INTO village_heard(turn_id,turn,model) VALUES(?1,?2,'model')",
            params![turn, does],
        )
        .unwrap();
        pace::known(db, &self.workspace.config, turn).unwrap();
    }

    /// Its assessment has arrived.
    fn judge(&self, turn: &str, verdict: &str) {
        let db = &self.workspace.connection;
        db.execute(
            "UPDATE turns SET context=json_set(context,'$.skillAssessment',json_object('understandability',json_object('choice',?2))) WHERE id=?1",
            params![turn, verdict],
        )
        .unwrap();
        pace::known(db, &self.workspace.config, turn).unwrap();
    }

    /// A whole message that was understood.
    fn say(&mut self, text: &str) -> Now {
        self.say_with(text, &InputEvidence::default())
    }

    /// The same with help.
    fn say_with(&mut self, text: &str, input: &InputEvidence) -> Now {
        let (turn, now) = self.send(text, input);
        self.hear(&turn, "answered");
        self.judge(&turn, "understandable");
        now
    }

    /// The levels at which these people are talked with, one after the other, when every message goes like this.
    fn visits(
        &mut self,
        villagers: &[&str],
        mut message: impl FnMut(&mut Self),
    ) -> Vec<Difficulty> {
        let mut levels = Vec::new();
        for villager in villagers {
            self.go_on_to(villager);
            levels.push(self.now().level);
            for _ in 0..3 {
                message(self);
            }
            // Nothing moves in the middle of a talk.
            assert_eq!(Some(&self.now().level), levels.last());
        }
        levels
    }
}

const SENTENCE: &str = "Hoy quiero comprar pan para mi hermana.";

const EVERYBODY: [&str; 5] = [
    "home-neighbor",
    "shopkeeper",
    "greeter-neighbor",
    "barista",
    "gardener",
];

#[test]
fn two_good_talks_make_a_step_and_never_in_the_middle_of_one() {
    let mut me = Talking::to("oaxaca-valley", "guide");
    let levels = me.visits(&EVERYBODY, |me| {
        me.say("Pan");
    });
    assert_eq!(levels, [0, 0, 1, 1, 2].map(|step| LEVEL[step].clone()));
    assert_eq!(me.stands(), (2, 2));
    // What has happened can be read, the newest first, with what the messages showed.
    let events = me.report().events;
    let steps = events.iter().filter_map(|event| match event {
        PaceEvent::Step {
            side: Side::Understanding,
            from,
            to,
            chosen,
            ..
        } => Some((*from, *to, *chosen)),
        _ => None,
    });
    assert_eq!(steps.collect::<Vec<_>>(), [(1, 2, false), (0, 1, false)]);
    let PaceEvent::Talk {
        with,
        understanding,
        speaking,
        ..
    } = &events[0]
    else {
        panic!("the last talk comes first: {events:?}")
    };
    assert_eq!(
        with.as_deref(),
        Some(&*role(&me.village, "gardener").display_name)
    );
    let three = PaceCount {
        good: 3,
        ..Default::default()
    };
    assert_eq!((*understanding, *speaking), (three, three));
}

/// Looking up 1 word in 10 stays free and keeps credit; moderate lookups never drop; sustained full
/// translations or "I don't understand" offer a gentle step down after 1 talk and auto-calibrate after 2.
#[test]
fn free_lookups_stay_free_and_sustained_strain_offers_then_steps_down() {
    let mut me = Talking::to("oaxaca-valley", "guide");
    me.steer(&Steer::Place {
        side: Side::Understanding,
        step: 2,
        finding: None,
    });
    // 1–2 lookups out of 20 units stay free -> advances smoothly after 2 talks!
    me.visits(&EVERYBODY[..2], |me| {
        me.say_with("Pan", &looked_units(2, 20, false, false));
    });
    assert_eq!(me.stands().0, 3);

    // Talk 1 at Advanced with repeated full translations -> offers Intermediate, does not drop yet.
    me.visits(&EVERYBODY[2..3], |me| {
        me.say_with("Pan", &looked_units(0, 40, true, false));
    });
    assert_eq!(me.stands().0, 3);
    let offer = me.report().pace.offer.expect("offer after 1 strained talk");
    assert_eq!(
        (offer.side, offer.from, offer.to, offer.warmup),
        (Side::Understanding, 3, 2, false)
    );

    // Talk 2 at Advanced also strained -> auto-calibrates calmly to Intermediate, clearing the offer.
    me.visits(&EVERYBODY[3..4], |me| {
        let (turn, _) = me.send("No entiendo", &InputEvidence::default());
        me.hear(&turn, "lost");
    });
    assert_eq!(me.stands().0, 2);
    assert_eq!(me.report().pace.offer, None);
}

#[test]
fn strained_warmup_after_break_offers_staying_easier() {
    let mut me = Talking::to("oaxaca-valley", "guide");
    me.steer(&Steer::Place {
        side: Side::Understanding,
        step: 3,
        finding: None,
    });
    me.say("Pan");
    wait(&me.workspace, 20 * 24 * 60);
    me.go_on_to("shopkeeper");
    assert_eq!(me.now().level, LEVEL[2]);
    for _ in 0..3 {
        me.say_with("Pan", &looked_units(0, 30, true, false));
    }
    let offer = me.report().pace.offer.expect("warmup offer");
    assert_eq!(
        (offer.side, offer.from, offer.to, offer.warmup),
        (Side::Understanding, 3, 2, true)
    );
    // Accepting the warmup offer places at 2 with finding=true, so 1 strong talk steps back up to 3.
    me.steer(&Steer::Place {
        side: Side::Understanding,
        step: 2,
        finding: Some(true),
    });
    assert_eq!(me.report().pace.offer, None);
    me.visits(&EVERYBODY[..1], |me| {
        me.say(SENTENCE);
    });
    assert_eq!(me.stands().0, 3);
}

#[test]
fn repeated_ready_phrases_offer_easier_speaking() {
    let mut me = Talking::to("oaxaca-valley", "guide");
    me.steer(&Steer::Place {
        side: Side::Speaking,
        step: 2,
        finding: None,
    });
    let ready = InputEvidence {
        way: Some(AnswerWay::Typed),
        scaffold: true,
        ..Default::default()
    };
    me.visits(&EVERYBODY[..1], |me| {
        me.say_with("Gracias", &ready);
    });
    assert_eq!(me.stands().1, 2);
    let offer = me.report().pace.offer.expect("speaking ready-phrase offer");
    assert_eq!(
        (offer.side, offer.from, offer.to, offer.warmup),
        (Side::Speaking, 2, 1, false)
    );
}

#[test]
fn whoever_cannot_be_made_out_twice_is_asked_for_less() {
    let mut me = Talking::to("oaxaca-valley", "guide");
    me.steer(&Steer::Place {
        side: Side::Speaking,
        step: 1,
        finding: None,
    });
    me.steer(&Steer::Place {
        side: Side::Understanding,
        step: 2,
        finding: None,
    });
    me.visits(&EVERYBODY[..2], |me| {
        let (turn, _) = me.send("pan jugar azul", &InputEvidence::default());
        me.hear(&turn, "answered");
        me.judge(&turn, "unrecoverable");
    });
    // Following is something else, and stays.
    assert_eq!(me.stands(), (2, 0));
}

/// The two answers can come in any order.
#[test]
fn nothing_counts_before_both_answers_are_there_and_nothing_counts_twice() {
    let mut me = Talking::to("oaxaca-valley", "guide");
    let good = |me: &Talking| match &me.report().events[..] {
        [PaceEvent::Talk { understanding, .. }, ..] => understanding.good,
        _ => 0,
    };
    let (turn, _) = me.send(SENTENCE, &InputEvidence::default());
    me.judge(&turn, "understandable");
    assert_eq!(good(&me), 0);
    me.hear(&turn, "answered");
    assert_eq!(good(&me), 1);
    let db = &me.workspace.connection;
    pace::known(db, &me.workspace.config, &turn).unwrap();
    assert_eq!(good(&me), 1);
}

#[test]
fn where_nothing_is_judged_an_answer_shows_that_somebody_has_followed() {
    let mut me = Talking::to("oaxaca-valley", "guide");
    me.sets_speed("fast");
    for _ in 0..3 {
        let (turn, _) = me.send("Pan", &InputEvidence::default());
        me.workspace
            .connection
            .execute(
                "UPDATE turns SET context=json_set(context,'$.executionPreferences',json_object('assessment','on_demand')) WHERE id=?1",
                [&turn],
            )
            .unwrap();
        me.hear(&turn, "answered");
    }
    assert_eq!(me.stands(), (1, 0));
}

/// Somebody who says whole sentences goes a step on with every talk, until they are where they belong.
#[test]
fn whoever_knows_the_language_is_found_talk_by_talk() {
    let mut me = Talking::to("oaxaca-valley", "guide");
    let levels = me.visits(&EVERYBODY, |me| {
        me.say(SENTENCE);
    });
    assert_eq!(levels, LEVEL);
    assert_eq!(me.stands(), (4, 2));
}

#[test]
fn words_that_were_given_show_that_they_were_followed_and_nothing_else() {
    let mut me = Talking::to("oaxaca-valley", "guide");
    me.sets_speed("fast");
    // As the screens send them.
    let built = InputEvidence {
        way: Some(AnswerWay::Built),
        scaffold: true,
        ..Default::default()
    };
    let picked = |missed| InputEvidence {
        way: Some(AnswerWay::Picked),
        suggestion: true,
        missed,
        ..Default::default()
    };
    me.visits(&EVERYBODY[..1], |me| {
        me.say_with(SENTENCE, &built);
    });
    assert_eq!(me.stands(), (1, 0));
    // A sentence that is always there shows nothing at all, whether it was pressed or written on.
    let ready = InputEvidence {
        way: Some(AnswerWay::Typed),
        scaffold: true,
        ..Default::default()
    };
    me.visits(&EVERYBODY[1..2], |me| {
        me.say_with("Gracias", &picked(None));
        me.say_with("Gracias", &ready);
    });
    assert_eq!(me.stands(), (1, 0));
    // Lines that do not answer, one after the other, are a sign that it was too hard.
    me.visits(&EVERYBODY[2..3], |me| {
        me.say_with("Sí", &picked(Some(1)));
    });
    assert_eq!(me.stands(), (0, 0));
}

#[test]
fn a_goodbye_and_a_message_said_differently_count_for_nothing() {
    let mut me = Talking::to("oaxaca-valley", "guide");
    let (turn, _) = me.send(SENTENCE, &InputEvidence::default());
    me.hear(&turn, "leaving");
    me.judge(&turn, "understandable");
    let (first, _) = me.send(SENTENCE, &InputEvidence::default());
    let (again, _) = me.send(SENTENCE, &InputEvidence::default());
    me.workspace
        .connection
        .execute(
            "UPDATE turns SET replaces_turn_id=?1 WHERE id=?2",
            [&first, &again],
        )
        .unwrap();
    me.hear(&again, "answered");
    me.judge(&again, "understandable");
    assert_eq!(me.report().events, []);
}

/// A talk begins where they stand. Only after a long time away the first one is a step easier.
#[test]
fn only_a_long_time_away_makes_a_talk_easier() {
    for (region, text) in [("oaxaca-valley", "Pan"), ("levant-hills", "خبز")] {
        let mut me = Talking::to(region, "guide");
        me.steer(&Steer::Place {
            side: Side::Understanding,
            step: 3,
            finding: None,
        });
        me.say(text);
        me.go_on_to("home-neighbor");
        assert_eq!(me.now().level, LEVEL[3], "{region}");
        me.say(text);
        wait(&me.workspace, 20 * 24 * 60);
        // The village shows how whoever is met next would talk.
        let village = look_around(&me.workspace).villages.remove(0);
        assert_eq!(
            (village.difficulty, village.next_difficulty),
            (LEVEL[2].clone(), None)
        );
        assert_eq!(village.pace.understanding.step, 3);
        me.go_on_to("shopkeeper");
        assert_eq!(me.now().level, LEVEL[2], "{region}");
        me.say(text);
        me.go_on_to("greeter-neighbor");
        assert_eq!((me.now().level, me.stands().0), (LEVEL[3].clone(), 3));
    }
}

#[test]
fn one_language_moves_no_other_and_varieties_lend_each_other_a_start() {
    let mut me = Talking::to("levant-hills", "guide");
    me.visits(&EVERYBODY[..4], |me| {
        me.say("بدي أشتري خبز وشاي من هون");
    });
    assert_eq!(me.stands(), (4, 2));
    let oasis = found(&me.workspace, "maghreb-oasis", None);
    assert_eq!(oasis.language_id, me.village.language_id);
    assert_ne!(oasis.variety_id, me.village.variety_id);
    let there = me.report_of(&oasis);
    assert_eq!(
        (there.pace.understanding.step, there.pace.speaking.step),
        (2, 0)
    );
    assert!(there.pace.understanding.finding);
    // The other one is in reach on the same screen.
    assert_eq!(there.others.len(), 1);
    assert_eq!(there.others[0].variety_id, me.village.variety_id);
    let mexico = found(&me.workspace, "oaxaca-valley", None);
    assert_eq!(me.report_of(&mexico).pace.understanding.step, 0);
}

#[test]
fn a_chosen_level_stays_until_it_is_let_go_and_goes_on_from_there() {
    let mut me = Talking::to("oaxaca-valley", "guide");
    let stay = |level: usize| Steer::Stay {
        level: LEVEL[level].clone(),
    };
    me.steer(&stay(2));
    let levels = me.visits(&EVERYBODY[..4], |me| {
        me.say(SENTENCE);
    });
    assert_eq!(levels, [2; 4].map(|step: usize| LEVEL[step].clone()));
    assert_eq!(me.report().pace.chosen, Some(LEVEL[2].clone()));
    assert!(!me.now().follows);
    me.steer(&Steer::Follow);
    let now = me.now();
    assert_eq!((now.level, now.follows), (LEVEL[2].clone(), true));
    assert_eq!(me.stands(), (2, 2));
}

#[test]
fn whoever_puts_themselves_somewhere_is_there_at_once() {
    let mut me = Talking::to("oaxaca-valley", "guide");
    for step in [3, 1] {
        me.steer(&Steer::Place {
            side: Side::Understanding,
            step,
            finding: None,
        });
        assert_eq!(me.now().level, LEVEL[usize::from(step)]);
        me.go_on_to("home-neighbor");
        assert_eq!(me.now().level, LEVEL[usize::from(step)]);
    }
    let last = me.report().events.remove(0);
    assert!(matches!(
        last,
        PaceEvent::Step {
            from: 3,
            to: 1,
            chosen: true,
            ..
        }
    ));
    let steps = Steer::Place {
        side: Side::Speaking,
        step: 3,
        finding: None,
    };
    let db = &me.workspace.connection;
    let refused = me.spot(&me.village, |spot| {
        pace::steer(db, &me.workspace.config, spot, &steps)
    });
    assert!(refused.is_err());
}

#[test]
fn how_fast_it_goes_is_the_learners_to_set() {
    for (speed, talks) in [("slow", 3), ("normal", 2), ("fast", 1)] {
        let mut me = Talking::to("oaxaca-valley", "guide");
        me.sets_speed(speed);
        let levels = me.visits(&EVERYBODY, |me| {
            me.say("Pan");
        });
        let first = levels.iter().position(|level| *level == LEVEL[1]);
        assert_eq!(first, Some(talks), "{speed}");
        let report = me.report();
        assert_eq!(usize::from(report.numbers.good_talks), talks);
        assert_eq!((report.talk.len(), report.ask.len()), (5, 3));
    }
}

#[test]
fn a_visit_pays_for_the_level_it_was_held_at() {
    let mut me = Talking::to("oaxaca-valley", "guide");
    me.steer(&Steer::Place {
        side: Side::Understanding,
        step: 3,
        finding: None,
    });
    for _ in 0..4 {
        me.say_with("Pan", &looked(2, false));
    }
    let world = look_around(&me.workspace);
    let paid = finished(&world);
    assert_eq!(paid[0].metadata["difficulty"], "advanced");
}

/// A word is all that somebody can be asked for who knows nothing yet, and a reason does not fit into so few.
#[test]
fn nobody_is_asked_for_reasons_in_six_words() {
    let me = Talking::to("oaxaca-valley", "guide");
    me.steer(&Steer::Place {
        side: Side::Speaking,
        step: 2,
        finding: None,
    });
    let now = me.now();
    assert_eq!(
        (now.level, now.asks),
        (
            LEVEL[0].clone(),
            crate::configuration::difficulty::Asks::Sentence
        )
    );
}

/// The level in the settings of a talk and the one that talks go by are one and the same.
#[test]
fn a_level_that_is_set_in_a_talk_is_a_chosen_one() {
    let me = Talking::to("oaxaca-valley", "guide");
    let (db, config) = (&me.workspace.connection, &me.workspace.config);
    pace::chosen_in_a_talk(db, config, &me.chat.conversation_id, &LEVEL[4]).unwrap();
    assert_eq!(me.now().level, LEVEL[4]);
    assert!(!me.now().follows);
    // Nobody else has anything to do with it.
    pace::chosen_in_a_talk(db, config, "somewhere else", &LEVEL[0]).unwrap();
    assert_eq!(me.report().pace.chosen, Some(LEVEL[4].clone()));
}

/// Whoever stands at a level is not started over by somebody outside of the villages.
#[test]
fn a_talk_outside_of_the_villages_begins_at_the_same_level() {
    let me = Talking::to("oaxaca-valley", "guide");
    let (db, config) = (&me.workspace.connection, &me.workspace.config);
    let standing = |language, variety| pace::standing(db, config, language, variety).unwrap();
    assert_eq!(standing("french", "french-france"), None);
    me.steer(&Steer::Place {
        side: Side::Understanding,
        step: 3,
        finding: None,
    });
    assert_eq!(
        standing("spanish", "spanish-mexico"),
        Some(LEVEL[3].clone())
    );
    assert_eq!(standing("spanish", "spanish-spain"), Some(LEVEL[1].clone()));
}
