use super::super::conversation_prompt::{script, system};
use super::super::direction::TopicChoice;
use super::*;
use crate::configuration::{LanguageContext, Registry, difficulty};
use crate::model::{PersonaDetails, PracticeSettings};
use crate::world::hearing::{Decided, Price, Reach, Scene};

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

    fn script(&self, visit: &Visit) -> Option<Script> {
        script(&self.registry, &self.language, &self.settings, visit)
    }

    /// How a message is to be written at a level that the visit has words of its own for.
    fn manner(&self, steps: &str) -> String {
        let spoken = format!(
            "{} ({})",
            self.language.target_name, self.language.variety_name
        );
        let content = self.registry.conversation_prompt();
        difficulty::described(content, &spoken, &self.settings.difficulty, steps)
    }
}

fn visit(purpose: Purpose) -> Visit {
    Visit {
        purpose,
        in_sentences: false,
        earlier: 0,
        hearts: 0,
        remembered: vec![],
        facts: vec![],
    }
}

fn first(cue: Cue) -> Purpose {
    Purpose::First(Direction {
        cue,
        answers: vec![],
    })
}

/// Whatever the message does, it is for this.
fn next(cue: &Cue, answers: &[&str]) -> Purpose {
    let direction = Direction {
        cue: cue.clone(),
        answers: answers.iter().map(|answer| (*answer).to_owned()).collect(),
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
        decision: Some("The awning is {item} now.".into()),
        stuck: false,
        goodbye_tip: None,
    }))
}

fn heard(turn: Turn) -> Heard {
    Heard {
        turn,
        deeds: vec![],
        prices: vec![],
        decided: None,
        asks: false,
        coins: 12,
        model: "model".into(),
    }
}

#[test]
fn a_visit_is_face_to_face_and_begins_with_what_is_going_on() {
    let mut given = Given::speaking("spanish", "spanish-mexico");
    given.persona.current_situation = "Something from another day".into();
    given.persona.interests = vec!["Collecting roosters".into()];
    let words = given.words();
    // What a beginner is told in a village leaves room to answer as well.
    assert_eq!(given.settings.difficulty, Difficulty::Beginner);
    let manner = given.manner(&words.next_steps);
    let hello = given.system(&Visit {
        facts: vec!["The shop is open.".into(), "It is evening.".into()],
        ..visit(first(Cue::Say("Ask for\nbread.".into())))
    });
    for part in [&words.persona, &words.interaction, &words.stranger] {
        assert!(hello.contains(part.as_str()));
    }
    let ending = format!(
        "{}\n\n{}\n> Ask for\n> bread.\n\n{manner}",
        words.opening, words.now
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
    assert!(given.script(&visit(first(Cue::Again))).is_none());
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
        ..visit(next(&Cue::Again, &[]))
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
    let manner = given.manner(&words.next_steps);
    assert!(back.contains(response.as_str()));
    assert!(back.ends_with(&manner));
}

#[test]
fn every_message_has_one_purpose_right_before_the_level() {
    let given = Given::speaking("spanish", "spanish-mexico");
    let words = given.words();
    let manner = given.manner(&words.next_steps);
    let purposes = [
        &words.now,
        &words.again,
        &words.asked,
        &words.undecided,
        &words.goodbye,
        &words.staying,
        &words.deeds.carry,
    ];
    let bread = "\n> Ask for bread.";
    let say = || "Ask for bread.".to_owned();
    for (cue, own, rest) in [
        (Cue::Say(say()), &words.now, bread),
        (Cue::Again, &words.again, ""),
        (Cue::Asked(say()), &words.asked, bread),
        (Cue::Undecided(say()), &words.undecided, bread),
        (Cue::Goodbye(Some(say())), &words.goodbye, bread),
        (Cue::Goodbye(None), &words.goodbye, ""),
        (Cue::Staying, &words.staying, ""),
        (Cue::Carry(Some(say())), &words.deeds.carry, bread),
    ] {
        let script = given.script(&visit(next(&cue, &[]))).unwrap();
        let told = script.told(&heard(Turn::Answered)).unwrap();
        assert_eq!(told, format!("{own}{rest}\n\n{manner}"), "{cue:?}");
        let there = purposes.iter().filter(|text| told.contains(text.as_str()));
        assert_eq!(there.count(), 1, "{cue:?}");
        // A question on the way comes first, unless the message is nothing else.
        for (turn, leads) in [(Turn::Answered, true), (Turn::Asked, false)] {
            let asks = Heard {
                asks: true,
                ..heard(turn)
            };
            let told = script.told(&asks).unwrap();
            assert_eq!(told.starts_with(&words.answer_first), leads, "{cue:?}");
        }
    }
}

#[test]
fn whatever_happens_with_a_message_comes_before_what_it_is_for() {
    let given = Given::speaking("spanish", "spanish-mexico");
    let words = given.words();
    let manner = given.manner(&words.next_steps);
    let script = given.script(&visit(next(&Cue::Carry(None), &[]))).unwrap();
    let deed = |kind, price, refusal| Deed {
        refusal,
        ..Deed::new(kind, "warm-loaf", price, "pan")
    };
    let line = |heard: &Heard| script.happening(heard).join(" | ");
    for (deed, says) in [
        (
            deed(DeedKind::Gift, 0, None),
            "a present that they had with them: loaf of bread.",
        ),
        (
            deed(DeedKind::Offer, 0, None),
            "you can see it: loaf of bread.",
        ),
        (
            deed(DeedKind::Request, 8, None),
            "loaf of bread. It costs 8 coins.",
        ),
        (
            deed(DeedKind::Purchase, 8, None),
            "has paid 8 coins for it: loaf of bread.",
        ),
        (deed(DeedKind::Order, 3, None), "costs 3 coins"),
        (deed(DeedKind::Order, 0, None), "do not have to pay for it"),
        (
            deed(DeedKind::Refused, 0, Some(Refusal::Thorns)),
            "does not fit between the",
        ),
        (
            deed(DeedKind::Refused, 0, Some(Refusal::EmptyHanded)),
            "do not have with them",
        ),
        (
            deed(DeedKind::Refused, 20, Some(Refusal::Short)),
            "they have only 12.",
        ),
        (deed(DeedKind::Goodbye, 0, None), "is saying goodbye"),
    ] {
        let told = line(&Heard {
            deeds: vec![deed.clone()],
            ..heard(Turn::Done)
        });
        assert!(told.contains(says), "{told}");
        assert!(!told.contains('{'), "{told}");
    }
    let all = Heard {
        prices: vec![Price {
            item: "warm-loaf".into(),
            price: 8,
        }],
        decided: Some(Decided {
            wish: "awning".into(),
            option: "blue".into(),
            several: true,
        }),
        ..heard(Turn::Answered)
    };
    let told = script.told(&all).unwrap();
    let begins = format!(
        "{}\n> The awning is blue now.\n> The learner named more",
        words.deeds.intro
    );
    assert!(told.starts_with(&begins), "{told}");
    assert!(told.contains("asking what this costs: loaf of bread. It costs 8 coins."));
    // It can be all there is to say.
    assert!(told.ends_with(&manner) && !told.contains(&words.deeds.carry));
}

#[test]
fn somebody_starting_from_zero_is_asked_what_they_have_an_answer_to() {
    let mut given = Given::speaking("arabic", "arabic-levantine");
    given.settings.difficulty = Difficulty::AbsoluteZero;
    let told = |given: &Given, visit: &Visit| {
        let script = given.script(visit).unwrap();
        script.told(&heard(Turn::Answered)).unwrap()
    };
    let color = Cue::Say("Ask for a color.".into());
    let newcomer = visit(next(&color, &["أحمر", "أزرق"]));
    let zero = told(&given, &newcomer);
    let content = given.registry.conversation_prompt().clone();
    let (steps, usual) = (
        &content.visit.first_steps,
        &content.difficulty["absolute_zero"],
    );
    assert!(zero.contains(steps) && !zero.contains(usual));
    assert!(zero.contains(&format!("{}\n> أحمر\n> أزرق", content.visit.answers)));
    assert!(zero.ends_with(&content.ceiling));
    // With nothing at hand nothing is said about it.
    let silent = told(&given, &visit(next(&Cue::Again, &[])));
    assert!(silent.contains(steps) && !silent.contains(&content.visit.answers));
    // Whoever writes sentences has left the first words behind, whatever they have chosen.
    let writer = Visit {
        in_sentences: true,
        ..newcomer.clone()
    };
    let written = told(&given, &writer);
    // One level up they are on their own.
    given.settings.difficulty = Difficulty::Beginner;
    let beginner = told(&given, &newcomer);
    assert_eq!(written, beginner);
    assert!(!beginner.contains(steps) && !beginner.contains("أحمر"));
    // There is room to answer what was said and to go on.
    assert!(beginner.contains(&content.visit.next_steps));
    assert!(!beginner.contains(&content.difficulty["beginner"]));
    given.settings.difficulty = Difficulty::Advanced;
    assert_eq!(told(&given, &writer), told(&given, &newcomer));
}

/// It is captured with the turn, and has to say the same when it is read again.
#[test]
fn a_script_comes_back_as_it_was_written() {
    let given = Given::speaking("spanish", "spanish-mexico");
    let script = given.script(&visit(next(&Cue::Staying, &["Sí"]))).unwrap();
    let written = serde_json::to_string(&script).unwrap();
    assert_eq!(serde_json::from_str::<Script>(&written).unwrap(), script);
    let turns: Vec<_> = script.after.keys().copied().collect();
    assert_eq!(turns.len(), Turn::ALL.len());
}
