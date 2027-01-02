//! What somebody says next: one thing after the other, as long as the learner goes along with it.
use super::*;
use crate::configuration::stories::Beat;
use crate::conversations::visit_prompt::{Cue, Line};

/// Which of the things that anybody would like to know they ask, by itself or `after` the end of their story.
fn curious(workspace: &Store, cue: &Cue, after: Option<&Line>) -> usize {
    let Cue::Say(line) = cue else {
        panic!("{cue:?}")
    };
    let stories = workspace.config.stories();
    let asked = |beat: &Beat| {
        let own = Line::from(beat);
        after.map_or(*line == own, |after| {
            line.say == format!("{} {} {}", after.say, stories.onward, own.say)
                && line.short == format!("{} {}", after.short, own.short)
        })
    };
    let known = after.map_or(&stories.more, |_| &stories.then);
    let known = known.iter().position(asked);
    known.unwrap_or_else(|| panic!("{line:?}"))
}

/// What a scene has in store.
fn told(workspace: &Store, villager: &str, scene: &str) -> Vec<Line> {
    let story = workspace.config.stories().of(villager).unwrap();
    let mut scenes = story
        .first
        .iter()
        .chain(&story.thorns)
        .chain(&story.freed)
        .chain(&story.later);
    let scene = scenes.find(|known| known.id == scene).unwrap();
    scene.beats.iter().map(Line::from).collect()
}

struct Talk<'a> {
    workspace: &'a Store,
    chat: OpenNpcConversationResult,
    said: u32,
}

impl<'a> Talk<'a> {
    fn with(workspace: &'a Store, village: &VillageView, villager: &str) -> Self {
        Self::at(workspace, village, villager, None)
    }

    fn at(
        workspace: &'a Store,
        village: &VillageView,
        villager: &str,
        level: Option<Difficulty>,
    ) -> Self {
        let npc = &role(village, villager).id;
        Self {
            workspace,
            chat: talk_at(workspace, &village.id, npc, level),
            said: 0,
        }
    }

    /// The learner says something that does this, and this is what the answer is for.
    fn say(&mut self, text: &str, does: &str) -> Cue {
        self.said += 1;
        let turn = format!("{}-{}", self.chat.conversation_id, self.said);
        exchange(self.workspace, &self.chat, &turn, text, does).cue
    }

    /// They answer, and are understood.
    fn say_well(&mut self, text: &str) -> Cue {
        let cue = self.say(text, "");
        moment();
        let turn = format!("{}-{}", self.chat.conversation_id, self.said);
        effort(
            self.workspace,
            &self.chat.conversation_id,
            "partner_understood",
            &turn,
        );
        look_around(self.workspace);
        cue
    }
}

/// A village that is awake, with everybody still in their place.
fn awake(workspace: &Store) -> VillageView {
    let village = found_asleep(workspace, "oaxaca-valley", None);
    thorns::clear(&workspace.connection, &village.id, &["plaza"]);
    look_around(workspace).villages.remove(0)
}

fn now(workspace: &Store, villager: &str) -> VillageNpcView {
    let village = look_around(workspace).villages.remove(0);
    role(&village, villager).clone()
}

#[test]
fn a_scene_comes_one_beat_at_a_time_and_nobody_says_goodbye_before_the_learner() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    let told = told(&workspace, "guide", "guide-arrival");
    let mut talk = Talk::with(&workspace, &village, "guide");
    let hello = beginning(&workspace, &talk.chat).cue;
    assert_eq!(hello, Cue::Say(told[0].clone()));
    assert_eq!(talk.say("Sí", ""), Cue::Say(told[1].clone()));
    assert_eq!(talk.say("Me llamo Skelly", ""), Cue::Say(told[2].clone()));
    assert_eq!(talk.say("Te ayudo", ""), Cue::Say(told[3].clone()));
    // Their story has been told, and there is always something they would like to know, never the same thing twice.
    let mut asked = std::collections::BTreeSet::new();
    for _ in 0..workspace.config.stories().more.len() {
        assert!(asked.insert(curious(&workspace, &talk.say("Sí", ""), None)));
    }
    // The learner's own goodbye is about nothing else, and whoever stays after that is only answered.
    assert_eq!(talk.say("Adiós", "goodbye"), Cue::Carry(None));
    assert_eq!(talk.say("Sí", ""), Cue::Staying);
}

/// “Can you help me?” was asked twice in a row, because the villager had gone on and the app had not.
#[test]
fn what_was_asked_once_is_not_asked_again_after_a_question_of_the_learners() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    let told = told(&workspace, "greeter-neighbor", "square-stuck");
    let mut talk = Talk::with(&workspace, &village, "greeter-neighbor");
    assert_eq!(talk.say("¿Quién eres?", "asks"), Cue::Say(told[1].clone()));
    let answers = |workspace: &Store| now(workspace, "greeter-neighbor").talk.answers;
    // Free-flowing turns clear static story chips so dynamic answer lines take over.
    assert!(answers(&workspace).is_empty());
    assert_eq!(talk.say("¿Qué es esto?", "asks"), Cue::Say(told[2].clone()));
    assert_eq!(talk.say("Sí", ""), Cue::Say(told[3].clone()));
}

#[test]
fn a_beat_waits_until_it_was_understood_and_answered() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    let told = told(&workspace, "greeter-neighbor", "square-stuck");
    let mut talk = Talk::with(&workspace, &village, "greeter-neighbor");
    for _ in 0..3 {
        assert_eq!(talk.say("¿Puede repetir?", "lost"), Cue::Again);
    }
    assert_eq!(talk.say("Estoy aquí", ""), Cue::Say(told[1].clone()));
    // Whoever answers and asks back has answered.
    let (both, does) = ("Me llamo Skelly. ¿Y tú?", "answers_and_asks");
    assert!(coming(&workspace, &talk.chat, both, does).asks());
    assert_eq!(talk.say(both, does), Cue::Say(told[2].clone()));
    assert!(!coming(&workspace, &talk.chat, "Sí", "").asks());
}

/// “A little” was heard as “I did not understand”, and the villager had gone on all the same. Then they asked it twice.
#[test]
fn whoever_was_heard_as_lost_is_not_asked_again_what_they_have_answered() {
    // What is said back to a turn has its name in it here, so that these are alike, or not at all.
    let alike = "two";
    let other = "something that has nothing to do with whatever was said before";
    for (answer, next) in [(alike, 2), (other, 3)] {
        let (_dir, workspace) = world();
        let village = found_asleep(&workspace, "oaxaca-valley", None);
        let told = told(&workspace, "greeter-neighbor", "square-stuck");
        let greeter = role(&village, "greeter-neighbor").id.clone();
        let chat = talk(&workspace, &village.id, &greeter);
        exchange(&workspace, &chat, "one", "No", "");
        exchange(&workspace, &chat, answer, "Un poco", "lost");
        let cue = coming(&workspace, &chat, "Sí", "").cue;
        assert_eq!(cue, Cue::Say(told[next].clone()), "{answer}");
    }
}

/// Somebody who had “I am Macarena.” in front of her gave that for an answer, whatever she was asked.
#[test]
fn what_is_to_be_said_again_is_there_without_the_name() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    let greeter = role(&village, "greeter-neighbor").clone();
    let chat = talk(&workspace, &village.id, &greeter.id);
    let said = || match visit(&workspace, &chat, None, Some("¿Qué?")).purpose {
        Purpose::Next(next) => next.said,
        Purpose::First(_) => panic!("the learner has said something"),
    };
    // Nobody has to say again what they have not said yet.
    assert_eq!(said(), None);
    // What is said back to a turn has its name in it here.
    let turn = format!("one. Soy {}. ¿Lo ve?", greeter.display_name);
    exchange(&workspace, &chat, &turn, "Hola", "");
    assert_eq!(said().unwrap(), "assistant in one. ¿Lo ve?");
}

#[test]
fn a_question_is_waited_with_until_the_learner_has_chosen() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let told = told(&workspace, "shopkeeper", "shop-awning");
    let mut first = Talk::with(&workspace, &village, "shopkeeper");
    for (vague, does) in [("Hola", ""), ("No sé", ""), ("¿Rojo o verde?", "asks")] {
        let still = Cue::Undecided(told[0].clone());
        assert_eq!(first.say(vague, does), still, "{vague}");
    }
    // Whoever has not understood hears it once more in other words, and it is still to be decided.
    assert_eq!(first.say("No entiendo", "lost"), Cue::Again);
    // They part without it, and the shop still needs one the next time.
    let still = Cue::Undecided(told[0].clone());
    assert_eq!(first.say("Sí", ""), still);
    assert_eq!(first.say("Adiós", "goodbye"), Cue::Carry(None));
    assert!(now(&workspace, "shopkeeper").asks);
    let mut second = Talk::with(&workspace, &village, "shopkeeper");
    assert_ne!(second.chat.conversation_id, first.chat.conversation_id);
    let hello = beginning(&workspace, &second.chat).cue;
    assert_eq!(hello, Cue::Say(told[0].clone()));
    let red = second.say("¡Rojo!", "choose red");
    assert_eq!(red, Cue::Say(told[1].clone()));
    // The village shows it by now, and the talk about it goes on.
    moment();
    assert!(!now(&workspace, "shopkeeper").asks);
    assert_eq!(second.say("Me gusta", ""), Cue::Say(told[2].clone()));
}

#[test]
fn a_decision_is_told_to_whoever_asked_for_it_and_known_from_then_on() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let told = told(&workspace, "greeter-neighbor", "square-party");
    let mut talk = Talk::with(&workspace, &village, "greeter-neighbor");
    let flowers = "There is something new in the square, and the learner chose it: flowers.";
    let (text, does) = ("Flores y música.", "choose flowers, several");
    let next = coming(&workspace, &talk.chat, text, does);
    assert_eq!(next.cue, Cue::Say(told[1].clone()));
    let decided = next.heard.as_ref().unwrap().decided.as_ref().unwrap();
    assert_eq!(
        (decided.option.as_str(), decided.several),
        ("flowers", true)
    );
    talk.say(text, does);
    // Before the village shows it, and after.
    let known = || {
        let facts = coming(&workspace, &talk.chat, "Sí", "").facts.clone();
        facts.iter().filter(|fact| *fact == flowers).count()
    };
    assert_eq!(known(), 1);
    moment();
    look_around(&workspace);
    assert_eq!(known(), 1);
}

#[test]
fn somebody_who_is_stuck_is_talked_with_until_they_are_free() {
    let (_dir, workspace) = world();
    let village = awake(&workspace);
    assert_eq!(role(&village, "shopkeeper").talk.replies, None);
    let told = told(&workspace, "shopkeeper", "shop-stuck");
    let mut talk = Talk::with(&workspace, &village, "shopkeeper");
    for (nth, text) in ["Sí", "Te ayudo"].into_iter().enumerate() {
        assert_eq!(talk.say_well(text), Cue::Say(told[nth + 1].clone()));
        let keeper = now(&workspace, "shopkeeper");
        assert_eq!((keeper.talk.replies, keeper.talk.open), (None, true));
    }
    assert!(finished(&look_around(&workspace)).is_empty());
    assert_eq!(talk.say_well("Sí"), Cue::Say(told[3].clone()));
    let keeper = now(&workspace, "shopkeeper");
    assert!(keeper.free);
    assert_eq!((keeper.talk.replies, keeper.talk.open), (Some(3), false));
    assert_eq!(finished(&look_around(&workspace)).len(), 1);
    // They have not had a chance to say so yet. Whoever is freed first knows somebody elsewhere, and tells about them.
    let rescued = Line::from(&workspace.config.stories().rescued);
    let Cue::Say(line) = talk.say("¡Felicidades!", "") else {
        panic!("they are free")
    };
    assert!(line.say.starts_with(&rescued.say) && line.short.starts_with(&rescued.short));
    assert!(line.short.ends_with("Can you go there?"), "{}", line.short);
    // What the next visit would be about is known already, and what there is to answer now as well.
    let keeper = now(&workspace, "shopkeeper").talk;
    assert_eq!(keeper.onward, ["yes", "later", "no"]);
    assert_eq!(keeper.answers, ["red", "blue", "green"]);
    let _asked = curious(&workspace, &talk.say("Sí", ""), None);
    // After the rescue celebration turn, static survey chips stay clear so dynamic answer lines fit the thread.
    assert!(now(&workspace, "shopkeeper").talk.onward.is_empty());
    // After a goodbye nobody waits for an answer.
    talk.say("Adiós", "goodbye");
    assert!(now(&workspace, "shopkeeper").talk.onward.is_empty());
    let next = Talk::with(&workspace, &village, "shopkeeper");
    assert_ne!(next.chat.conversation_id, talk.chat.conversation_id);
    assert_eq!(
        now(&workspace, "shopkeeper").talk.scene,
        "{name} needs a new awning."
    );
}

#[test]
fn when_a_scene_has_run_out_and_the_thorns_have_not_they_still_talk() {
    let (_dir, workspace) = world();
    let village = awake(&workspace);
    let told = told(&workspace, "shopkeeper", "shop-stuck");
    let mut talk = Talk::with(&workspace, &village, "shopkeeper");
    for beat in &told[1..] {
        assert_eq!(talk.say("Sí", ""), Cue::Say(beat.clone()));
    }
    // Nobody judged any of it. After as many replies as a visit has, three patches let go all the same.
    let mut asked = std::collections::BTreeSet::new();
    for _ in told.len()..10 {
        assert!(asked.insert(curious(&workspace, &talk.say("Sí", ""), None)));
        assert!(!now(&workspace, "shopkeeper").free);
    }
    talk.say("Sí", "");
    assert!(now(&workspace, "shopkeeper").free);
}

#[test]
fn whoever_comes_back_to_somebody_stuck_goes_on_where_they_left_off() {
    let (_dir, workspace) = world();
    let village = awake(&workspace);
    let told = told(&workspace, "shopkeeper", "shop-stuck");
    let hello = now(&workspace, "shopkeeper").talk.first_line;
    assert_eq!(hello, Some(written(&workspace, "shop-stuck")));
    let mut first = Talk::with(&workspace, &village, "shopkeeper");
    first.say_well("Sí");
    wait(&workspace, 13 * 60);

    let mut second = Talk::with(&workspace, &village, "shopkeeper");
    assert_ne!(second.chat.conversation_id, first.chat.conversation_id);
    let back = workspace.config.stories().back.clone();
    let hello = beginning(&workspace, &second.chat).cue;
    assert_eq!(hello, Cue::Say(Line::from(&back)));
    let keeper = now(&workspace, "shopkeeper");
    assert_eq!(
        (keeper.talk.first_line, keeper.talk.answers),
        (None, vec![])
    );
    // The second beat was the last one they heard.
    assert_eq!(second.say_well("Te ayudo"), Cue::Say(told[2].clone()));
    second.say_well("Sí");
    assert!(now(&workspace, "shopkeeper").free);
    // Only the visit that freed them was a whole one.
    let world = look_around(&workspace);
    let paid = finished(&world);
    let source = format!("visit:{}", second.chat.conversation_id);
    assert_eq!(
        (paid.len(), paid[0].source_id.as_str()),
        (1, source.as_str())
    );
}

#[test]
fn the_phrases_at_hand_answer_what_was_said_last() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let answers = |villager: &str| now(&workspace, villager).talk.answers;
    // Written starter arrival opener provides matching chips before the learner speaks.
    assert_eq!(answers("guide"), ["yes", "a-little", "no"]);
    let mut talk = Talk::with(&workspace, &village, "guide");
    talk.say("Sí", "");
    // Once the conversation flows freely, stale static beat chips are cleared for dynamic answer lines.
    assert!(answers("guide").is_empty());
    talk.say("No entiendo", "lost");
    assert!(answers("guide").is_empty());
    // After goodbye, the next non-mechanical visit shows the clean guide role status.
    talk.say("Adiós", "goodbye");
    assert_eq!(
        now(&workspace, "guide").talk.scene,
        "{name} runs the welcome center."
    );
    assert!(answers("guide").is_empty());
}

/// “Small” was at hand as an answer to whether one would like to walk to the square: from the second level on villagers ask
/// what comes to their mind, and the phrases were still those of the story.
#[test]
fn where_the_talk_goes_anywhere_only_what_the_game_is_about_has_phrases_at_hand() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let level = || Some(Difficulty::Beginner);
    let answers = |villager: &str| now(&workspace, villager).talk.answers;
    let mut guide = Talk::at(&workspace, &village, "guide", level());
    // The first line that somebody ever hears is one that is written.
    assert!(now(&workspace, "guide").talk.first_line.is_some());
    assert_eq!(answers("guide"), ["yes", "a-little", "no"]);
    guide.say("Sí", "");
    assert!(answers("guide").is_empty());
    guide.say("No entiendo", "lost");
    assert!(answers("guide").is_empty());
    // What costs something waits for a yes, wherever the talk has gone.
    let keeper = &role(&village, "shopkeeper").id;
    let counter = talk_from(&workspace, &village.id, keeper, true, level());
    exchange(&workspace, &counter, "bread", "Pan", "request warm-loaf");
    let room = || now(&workspace, "shopkeeper").room.unwrap();
    assert_eq!(
        room().answers,
        workspace.config.phrasebook().suggestions.buying
    );
    exchange(&workspace, &counter, "no", "No", "");
    assert!(room().answers.is_empty());
}

#[test]
fn whoever_has_just_got_free_waits_for_a_promise_at_any_level() {
    let (_dir, workspace) = world();
    let village = awake(&workspace);
    let mut keeper = Talk::at(
        &workspace,
        &village,
        "shopkeeper",
        Some(Difficulty::Beginner),
    );
    for text in ["Sí", "Te ayudo", "Sí"] {
        keeper.say_well(text);
    }
    keeper.say("¡Felicidades!", "");
    let keeper_now = now(&workspace, "shopkeeper").talk;
    assert_eq!(keeper_now.onward, ["yes", "later", "no"]);
    // What the next visit begins with is something to decide.
    assert_eq!(keeper_now.answers, ["red", "blue", "green"]);
    keeper.say("Sí", "");
    assert!(now(&workspace, "shopkeeper").talk.onward.is_empty());
}

/// “Can you help me?” came back as “Let me help you” from a model that had been shown “I’ll help you” as an answer to it.
#[test]
fn whoever_asks_for_help_is_given_the_sentence_and_not_what_could_be_answered() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    let mateo = Talk::with(&workspace, &village, "greeter-neighbor");
    let next = coming(&workspace, &mateo.chat, "No", "");
    let help = ("Can you help me?".to_owned(), "¿Me ayudas?".to_owned());
    assert_eq!(next.named, [help]);
    // Nobody names a “yes”, and what there is to choose from is called the same on both sides.
    let book = workspace.config.phrasebook();
    let named = |line: &str, answers: &[&str]| {
        let answers: Vec<String> = answers.iter().map(|id| (*id).to_owned()).collect();
        let named = book.named("spanish", "spanish-mexico", line, &answers);
        named.into_iter().map(|(_, text)| text).collect::<Vec<_>>()
    };
    let roof = "Our market has no roof. Is there rain tomorrow?";
    assert!(named(roof, &["yes", "no", "i-dont-know"]).is_empty());
    assert!(named("Do you like fruit?", &["yes", "a-little"]).is_empty());
    let coffee = "I have bread too. Do you want coffee or a cup of tea?";
    let had = [
        book.line("spanish", "spanish-mexico", "coffee").unwrap(),
        book.line("spanish", "spanish-mexico", "tea").unwrap(),
    ];
    assert_eq!(named(coffee, &["coffee", "tea", "no"]), had);
}
