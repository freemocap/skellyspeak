use super::super::conversation_prompt::system;
use super::super::direction::TopicChoice;
use super::*;
use crate::configuration::{
    LanguageContext, Registry,
    difficulty::{self, ASKS, Asks, LEVELS},
};
use crate::model::{PersonaDetails, PracticeSettings};
use crate::world::deeds::Ware;
use crate::world::hearing::{Deciding, Pending, Reach, Scene};

/// Somebody in Oaxaca, and a learner who has got as far as `Beginner`.
struct Given {
    registry: Registry,
    language: LanguageContext,
    settings: PracticeSettings,
    persona: PersonaDetails,
}

impl Given {
    fn speaking(language: &str, variety: &str) -> Self {
        let registry = Registry::bundled().unwrap();
        let mut settings = registry.defaults(language, "english").unwrap();
        settings.variety_id = variety.into();
        settings.direction.topic = Some(TopicChoice::Custom {
            text: "The learner walks in".into(),
        });
        Self {
            language: registry
                .resolve(language, Some(variety), "english")
                .unwrap(),
            persona: registry.starter_persona(language).unwrap(),
            registry,
            settings,
        }
    }

    fn words(&self) -> &VisitPrompt {
        &self.registry.conversation_prompt().visit
    }

    /// Everything the villager is given as the message is sent.
    fn system(&self, visit: &Visit) -> String {
        let opening = matches!(visit.purpose, Purpose::First(_));
        let (registry, language) = (&self.registry, &self.language);
        let (settings, persona) = (&self.settings, &self.persona);
        system(
            registry,
            language,
            settings,
            persona,
            opening,
            "one",
            Some(visit),
        )
        .unwrap()
    }

    fn spoken(&self) -> String {
        format!(
            "{} ({})",
            self.language.target_name, self.language.variety_name
        )
    }

    /// What it all ends with.
    fn ending(&self, visit: &Visit) -> String {
        let content = self.registry.conversation_prompt();
        visit
            .ending(content, &self.spoken(), &self.settings.difficulty)
            .unwrap()
    }

    /// How a message is to be written: how hard it may be to follow, and what it may ask for, if anything.
    fn manner(&self, asks: Option<Asks>) -> String {
        let spoken = self.spoken();
        let content = self.registry.conversation_prompt();
        let level = &self.settings.difficulty;
        let talk = self.words().talk.at(level);
        let steps = match asks {
            Some(asks) => format!("{talk}\n\n{}", self.words().ask.at(asks)),
            None => talk.to_owned(),
        };
        difficulty::described(content, &spoken, level, &steps)
    }
}

fn visit(purpose: Purpose) -> Visit {
    Visit {
        purpose,
        asks: Asks::Sentence,
        earlier: 0,
        hearts: 0,
        remembered: vec![],
        facts: vec![],
        address: None,
    }
}

/// Something to say, and the same in short.
fn line(say: &str) -> Line {
    Line {
        say: say.into(),
        short: format!("In short: {say}"),
    }
}

fn first(cue: Cue) -> Purpose {
    Purpose::First(Direction {
        cue,
        named: vec![],
        choice: false,
    })
}

/// Whatever the message does, it is for this.
fn next(cue: &Cue, named: &[(&str, &str)]) -> Purpose {
    let owned = |(meaning, text): &(&str, &str)| ((*meaning).to_owned(), (*text).to_owned());
    let direction = Direction {
        cue: cue.clone(),
        named: named.iter().map(owned).collect(),
        choice: false,
    };
    let registry = Registry::bundled().unwrap();
    Purpose::Next(Box::new(Next {
        moment: Moment {
            scene: Scene {
                setting: String::new(),
                earlier: vec![],
                villager_says: String::new(),
                message: "Sí".into(),
                with_the_learner: vec![],
                to_be_had_here: vec![],
            },
            questions: Default::default(),
            reach: Reach {
                bag: vec![],
                missing: vec![],
                wares: vec![],
                served: vec![],
                pending: vec![],
                deciding: None,
                coins: 0,
                reachable: true,
                offered: false,
                enough: registry.conversation_prompt().hearing.enough,
            },
        },
        after: Turn::ALL.map(|turn| (turn, direction.clone())).into(),
        names: BTreeMap::from([
            ("warm-loaf".to_owned(), "loaf of bread".to_owned()),
            ("blue".to_owned(), "blue".to_owned()),
        ]),
        stuck: false,
        goodbye_tip: None,
        said: None,
    }))
}

/// What stands before the words of a story, where the villager speaks first or `answers`.
fn now(words: &VisitPrompt, answers: bool) -> String {
    let begins = if answers {
        &words.now.answers
    } else {
        &words.now.begins
    };
    format!("{begins} {}", words.now.own_words)
}

/// The same for somebody who knows almost nothing of the language yet.
fn whole(words: &VisitPrompt, answers: bool) -> String {
    let begins = if answers {
        &words.in_short.answers
    } else {
        &words.in_short.begins
    };
    format!("{begins} {}", words.in_short.whole)
}

#[test]
fn a_visit_is_face_to_face_and_begins_with_what_is_going_on() {
    let mut given = Given::speaking("spanish", "spanish-mexico");
    given.persona.current_situation = "Something from another day".into();
    given.persona.interests = vec!["Collecting roosters".into()];
    let words = given.words();
    // What a beginner is told in a village leaves room to answer as well.
    assert_eq!(given.settings.difficulty, Difficulty::Beginner);
    let manner = given.manner(Some(Asks::Sentence));
    let hello = given.system(&Visit {
        facts: vec!["The shop is open.".into(), "It is evening.".into()],
        ..visit(first(Cue::Say(line("Ask for\nbread."))))
    });
    for part in [&words.persona, &words.interaction, &words.stranger] {
        assert!(hello.contains(part.as_str()));
    }
    let ending = format!(
        "{}\n\n{}\n> Ask for\n> bread.\n\n{}\n> In short: Ask for\n> bread.\n\n{manner}",
        words.opening,
        now(words, false),
        words.in_short.least
    );
    assert!(hello.ends_with(&ending));
    assert!(hello.contains(&format!("{}\n> The learner walks in", words.scene)));
    // Whatever is known of a villager besides would come up out of nowhere.
    for stray in [
        "Something from another day",
        "Collecting roosters",
        "not physically together",
        words.remembered.as_str(),
    ] {
        assert!(!hello.contains(stray), "{stray}");
    }
    let facts = format!(
        "{}\n> The shop is open.\n> It is evening.",
        words.facts.intro
    );
    assert!(hello.contains(&facts));
}

#[test]
fn how_well_they_know_each_other_is_told_before_what_the_message_does() {
    let given = Given::speaking("spanish", "spanish-mexico");
    let words = given.words();
    let said = |role: &str, content: &str| PromptMessage {
        role: role.into(),
        content: content.into(),
    };
    let again = |earlier, hearts, remembered| Visit {
        earlier,
        hearts,
        remembered,
        ..visit(next(&Cue::Staying, &[]))
    };
    let last_time = vec![
        said("user", "Quiero pan"),
        said("assistant", "Aquí\ntienes"),
    ];
    let back = given.system(&again(1, 1, last_time));
    assert!(back.contains(&words.acquaintance) && !back.contains(&words.stranger));
    let remembered = format!(
        "{}\n> Learner: Quiero pan\n> You: Aquí\n> tienes",
        words.remembered
    );
    assert!(back.contains(&remembered));
    assert!(given.system(&again(9, 3, vec![])).contains(&words.friend));
    // Parallel reply renders the default beat and difficulty manner directly into the system prompt.
    let response = &given.registry.conversation_prompt().response;
    let manner = given.manner(None);
    assert!(back.contains(response.as_str()));
    assert!(back.ends_with(&format!("{}\n\n{manner}", words.staying)));
}

/// Nobody waits until it is known what a message does. So whoever answers is told what it can be, and only what is
/// possible at that moment.
#[test]
fn whoever_answers_is_told_what_the_message_can_be() {
    let given = Given::speaking("spanish", "spanish-mexico");
    let words = given.words();
    let told = |change: &dyn Fn(&mut Next)| {
        let Purpose::Next(mut next) = next(&Cue::Say(line("Ask for bread.")), &[]) else {
            unreachable!()
        };
        change(&mut next);
        given.system(&visit(Purpose::Next(next)))
    };
    let (bye, other) = (&words.deeds.goodbye, &words.anything_else);
    // Anybody can take leave at any time, and be lost once something was said to them. Then everything else waits.
    let (list, answer) = (&words.choose, &words.answer);
    let plain = told(&|_| ());
    assert!(plain.contains(&format!("{list}\n1. {bye}\n2. {other}\n\n{answer}\n\n")));
    assert!(!plain.contains(&words.first) && !plain.contains(&words.undecided));
    let manner = given.manner(Some(Asks::Sentence));
    assert!(plain.ends_with(&manner));
    let lost = told(&|next| next.said = Some("¿Ve el autobús?".into()));
    let again = words.again.replace("{said}", "¿Ve el autobús?");
    assert!(again.contains("“¿Ve el autobús?”"));
    assert!(lost.contains(&format!(
        "{list}\n1. {bye}\n2. {again}\n3. {other}\n\n{answer}"
    )));
    // Whoever has somebody to be greeted says so with their goodbye, and whoever is stuck asks the learner to come back.
    let greets = told(&|next| next.goodbye_tip = Some(line("Greet somebody.")));
    assert!(greets.contains(&format!("{bye} Greet somebody.")));
    let stuck = told(&|next| {
        next.stuck = true;
        next.goodbye_tip = Some(line("Greet somebody."));
    });
    assert!(stuck.contains(&words.deeds.goodbye_stuck));
    assert!(!stuck.contains(bye) && !stuck.contains("Greet somebody."));

    let ware = |id: &str, price, served| Ware {
        id: id.into(),
        price,
        served,
    };
    let shop = told(&|next| {
        let reach = &mut next.moment.reach;
        reach.wares = vec![ware("warm-loaf", 8, false), ware("blue", 14, false)];
        reach.coins = 12;
        next.said = Some("¿Ve el pan?".into());
    });
    // A wish counts before not having understood, as it does for the app.
    let order = [
        "1. The learner is saying goodbye",
        "2. The learner would like to have something you sell: loaf of bread (8 coins).",
        "3. The learner would like to have something you sell: blue (14 coins). They have only 12 coins.",
        "4. The learner did not understand you",
        "5. Anything else.",
        answer.as_str(),
        "\n> Ask for bread.",
    ];
    let order = order.map(|says| shop.find(says).unwrap_or_else(|| panic!("{says}")));
    assert!(order.is_sorted(), "{order:?}");
    // What is served stands there with the answer, and the talk goes on.
    let cafe = told(&|next| {
        let reach = &mut next.moment.reach;
        reach.wares = vec![ware("warm-loaf", 3, true), ware("blue", 14, true)];
        reach.coins = 12;
    });
    let at = |says: &str| cafe.find(says).unwrap_or_else(|| panic!("{says}"));
    assert!(at(answer) < at(&words.first));
    for says in [
        "has ordered this: loaf of bread (3 coins).",
        "has no coins left for it: blue (14 coins).",
    ] {
        assert!(at(&words.first) < at(says) && at(says) < at("\n> Ask for bread."));
    }
    let taken = told(&|next| {
        next.moment.reach.pending = vec![Pending {
            kind: Waiting::Request,
            item: "warm-loaf".into(),
            price: Some(8),
        }];
    });
    assert!(taken.contains("has paid for it: loaf of bread (8 coins)."));

    // Of several things in the bag it can be any, and nothing fits through the brambles.
    let bag = |reachable| {
        told(&move |next| {
            next.moment.reach.bag = vec!["warm-loaf".into(), "blue".into()];
            next.moment.reach.reachable = reachable;
        })
    };
    let given_away = "had with them: one of these: loaf of bread, blue.";
    assert!(bag(true).contains(given_away) && bag(true).contains("Ask whether it is for you."));
    assert!(bag(false).contains("The brambles hold your arms"));
    assert!(!bag(false).contains("Ask whether it is for you."));

    let choice = told(&|next| {
        next.moment.reach.deciding = Some(Deciding {
            wish: "awning".into(),
            options: vec!["blue".into()],
        });
        let asks = Direction {
            cue: Cue::Undecided(line("Ask for a color.")),
            named: vec![],
            choice: true,
        };
        next.after.insert(Turn::Undecided, asks);
    });
    let undecided = format!("\n2. {} “Ask for a color.”\n3. {other}", words.undecided);
    assert!(choice.contains(&undecided));
}

/// A small model that has read its next line says it, whatever the learner has said: “I don’t understand” got the next
/// thing of a story four times out of four. So what the learner has just done comes first, and the story last.
#[test]
fn what_the_learner_has_said_comes_before_the_story() {
    let given = Given::speaking("spanish", "spanish-mexico");
    let Purpose::Next(mut next) = next(&Cue::Say(line("Ask for bread.")), &[]) else {
        unreachable!()
    };
    next.said = Some("¿Ve el autobús?".into());
    let told = |visit: &Visit| given.system(visit);
    let answers = told(&visit(Purpose::Next(next)));
    let words = given.words();
    let at = |text: &str| answers.find(text).unwrap_or_else(|| panic!("{text}"));
    let story = at("\n> Ask for bread.");
    assert!(at(&words.deeds.goodbye) < at("The learner did not understand you"));
    // Whoever is to say it again is told what that was.
    assert!(at("“¿Ve el autobús?”") < at(&words.answer));
    // Only told that right before the line does a small model leave room for its answer.
    assert!(at(&words.answer) < at(&now(words, true)) && at(&now(words, true)) < story);
    assert!(!answers.contains(&words.now.begins));
    // Nobody who speaks first has anything to answer.
    let begins = told(&visit(first(Cue::Say(line("Ask for bread.")))));
    assert!(begins.contains(&now(words, false)));
    for none in [&words.choose, &words.answer, &words.now.answers] {
        assert!(!begins.contains(none), "{none}");
    }
}

/// “¿Usted lo ve?” and “¿Me ayudas?” came in one talk, because nobody had said which of the two people say there.
#[test]
fn everybody_in_a_village_says_you_in_the_same_way() {
    let given = Given::speaking("spanish", "spanish-mexico");
    let told = |word: Option<&str>| {
        given.system(&Visit {
            address: word.map(str::to_owned),
            ..visit(next(&Cue::Say(line("Ask for bread.")), &[]))
        })
    };
    let says = given.words().address.replace("{address}", "tú");
    assert!(says.contains("“tú”"));
    assert!(told(Some("tú")).contains(&says) && !told(None).contains("“tú”"));
}

#[test]
fn every_message_has_one_purpose_right_before_the_level() {
    let given = Given::speaking("spanish", "spanish-mexico");
    let words = given.words();
    let purposes = [
        &words.now.own_words,
        &words.undecided,
        &words.goodbye,
        &words.staying,
        &words.deeds.carry,
    ];
    let bread = "\n> Ask for bread.";
    let say = || line("Ask for bread.");
    // What goes on names what it is about, whatever words are found for it.
    let whole = format!(
        "{bread}\n\n{}\n> In short: Ask for bread.",
        words.in_short.least
    );
    let sentence = Some(Asks::Sentence);
    let answering = given.ending(&visit(next(&Cue::Say(say()), &[])));
    let manner = given.manner(sentence);
    assert!(answering.ends_with(&format!("\n\n{}{whole}\n\n{manner}", now(words, true))));
    for (cue, own, rest, asks) in [
        (Cue::Undecided(say()), &words.undecided, bread, sentence),
        // Whoever says goodbye asks nothing.
        (Cue::Goodbye, &words.goodbye, "", None),
        (Cue::Staying, &words.staying, "", None),
        (Cue::Carry(Some(say())), &words.deeds.carry, bread, sentence),
    ] {
        let manner = given.manner(asks);
        let told = given.ending(&visit(next(&cue, &[])));
        // What it can be is only there where the story goes on.
        assert_eq!(told, format!("{own}{rest}\n\n{manner}"), "{cue:?}");
        let there = purposes.iter().filter(|text| told.contains(text.as_str()));
        assert_eq!(there.count(), 1, "{cue:?}");
    }
}

#[test]
fn whoever_talks_with_somebody_starting_from_zero_is_given_the_words_for_it() {
    let mut given = Given::speaking("arabic", "arabic-levantine");
    given.settings.difficulty = Difficulty::AbsoluteZero;
    let told = |given: &Given, visit: &Visit| given.ending(visit);
    let color = Cue::Say(line("Ask for a color."));
    let newcomer = visit(next(&color, &[("Red", "أحمر"), ("Blue", "أزرق")]));
    let zero = told(&given, &newcomer);
    let content = given.registry.conversation_prompt().clone();
    let (steps, usual) = (
        &content.visit.talk.absolute_zero,
        &content.difficulty["absolute_zero"],
    );
    assert!(zero.contains(steps) && !zero.contains(usual));
    let words = "\n> “Red” is “أحمر”\n> “Blue” is “أزرق”";
    assert!(zero.contains(&format!("{}{words}", content.visit.named)));
    assert!(zero.ends_with(&content.ceiling));
    // Where it names nothing, nothing is said about it.
    let silent = told(&given, &visit(next(&color, &[])));
    assert!(silent.contains(steps) && !silent.contains(&content.visit.named));
    // One level up they are on their own.
    given.settings.difficulty = Difficulty::Beginner;
    let beginner = told(&given, &newcomer);
    assert!(!beginner.contains(steps) && !beginner.contains("أحمر"));
    // There is room to answer what was said and to go on.
    assert!(beginner.contains(&content.visit.talk.beginner));
    assert!(!beginner.contains(&content.difficulty["beginner"]));
}

/// A level is a promise about how long a message is. Whatever else a message is for must not ask for more than that.
#[test]
fn nothing_asks_for_more_words_than_the_level_allows() {
    let given = Given::speaking("french", "french-france");
    let words = given.words();
    let short = [&words.in_short.whole, &words.in_short.least];
    let others = [&words.again, &words.undecided, &words.now.own_words];
    for text in others.into_iter().chain(short).chain([&words.answer]) {
        assert!(!text.contains("more words"), "{text}");
    }
    let mut zero = Given::speaking("french", "french-france");
    zero.settings.difficulty = Difficulty::AbsoluteZero;
    for cue in [
        Cue::Say(line("Ask for a color.")),
        Cue::Undecided(line("Ask for a color.")),
    ] {
        let told = zero.ending(&visit(next(&cue, &[])));
        // What the level says stands after what the message is for, and names the whole of it.
        assert!(
            told.find("and nothing else: no reason and no story.") > told.find("Ask for a color."),
            "{cue:?}"
        );
    }
}

/// “Do you want red, blue or green?” was all that a small model had left of a talk about the sign of a town, once it
/// had to say it in six words. So at absolute zero it is told what to say, whole, and nothing else that it could cut.
#[test]
fn somebody_starting_from_zero_hears_what_it_is_about() {
    let mut given = Given::speaking("arabic", "arabic-levantine");
    let sign = Line {
        say: "Say that the town needs its name back, and ask which color.".into(),
        short: "Hello! A new sign for our town! Red, blue or green?".into(),
    };
    let told = |given: &Given, cue: Cue| {
        given.system(&Visit {
            asks: Asks::Word,
            ..visit(first(cue))
        })
    };
    given.settings.difficulty = Difficulty::AbsoluteZero;
    let words = given.words().clone();
    let zero = told(&given, Cue::Say(sign.clone()));
    assert!(zero.contains(&format!("{}\n> {}", whole(&words, false), sign.short)));
    assert!(!zero.contains(&sign.say) && !zero.contains(&words.now.own_words));
    // The question is in the line. Being told once more how to put one took the sign out of it.
    assert!(!zero.contains(&words.ask.word));
    // Everybody else is told what it is for, and what may not be missing.
    given.settings.difficulty = Difficulty::Beginner;
    let beginner = told(&given, Cue::Say(sign.clone()));
    let least = format!("{}\n> {}", words.in_short.least, sign.short);
    assert!(beginner.contains(&sign.say) && beginner.contains(&least));
    assert!(beginner.contains(&words.ask.word));
}

/// Following and speaking are two abilities, and each has words of its own.
#[test]
fn a_villager_talks_at_one_level_and_asks_at_another() {
    let mut given = Given::speaking("spanish", "spanish-mexico");
    for level in LEVELS {
        given.settings.difficulty = level.clone();
        for asks in ASKS {
            let visit = Visit {
                asks,
                ..visit(next(&Cue::Say(line("Ask for bread.")), &[]))
            };
            let told = given.system(&visit);
            // At absolute zero a line has its question in it, and a word is enough to answer that.
            let put = level == Difficulty::AbsoluteZero && asks == Asks::Word;
            assert!(
                told.ends_with(&given.manner((!put).then_some(asks))),
                "{level:?} {asks:?}"
            );
            let words = given.words();
            let others = LEVELS.iter().filter(|other| **other != level);
            assert!(
                others
                    .map(|other| words.talk.at(other))
                    .all(|text| !told.contains(text))
            );
            let others = ASKS.into_iter().filter(|other| *other != asks);
            assert!(
                others
                    .map(|other| words.ask.at(other))
                    .all(|text| !told.contains(text))
            );
        }
    }
}

/// “Coffee or tea?” is a question that nobody can put so that it wants a reason.
#[test]
fn where_something_is_to_be_chosen_it_stays_a_choice() {
    let given = Given::speaking("spanish", "spanish-mexico");
    let told = |asks, choice| {
        let Purpose::Next(mut next) = next(&Cue::Say(line("Coffee or tea?")), &[]) else {
            unreachable!()
        };
        for direction in next.after.values_mut() {
            direction.choice = choice;
        }
        given.system(&Visit {
            asks,
            ..visit(Purpose::Next(next))
        })
    };
    let words = given.words();
    assert!(told(Asks::Reason, false).contains(&words.ask.reason));
    assert!(!told(Asks::Reason, true).contains(&words.ask.reason));
    for asks in [Asks::Word, Asks::Sentence] {
        assert!(told(asks, true).contains(words.ask.at(asks)));
    }
}
