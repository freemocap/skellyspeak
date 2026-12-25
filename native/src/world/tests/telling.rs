//! What somebody says next: one thing after the other, as long as the learner goes along with it.
use super::*;
use crate::conversations::visit_prompt::Cue;

/// What a scene has in store.
fn told(workspace: &Store, villager: &str, scene: &str) -> Vec<String> {
    let story = workspace.config.stories().of(villager).unwrap();
    let mut scenes = story
        .first
        .iter()
        .chain(&story.thorns)
        .chain(&story.freed)
        .chain(&story.later);
    let scene = scenes.find(|known| known.id == scene).unwrap();
    scene.beats.iter().map(|beat| beat.say.clone()).collect()
}

struct Talk<'a> {
    workspace: &'a Store,
    chat: OpenNpcConversationResult,
    said: u32,
}

impl<'a> Talk<'a> {
    fn with(workspace: &'a Store, village: &VillageView, villager: &str) -> Self {
        Self {
            workspace,
            chat: talk(workspace, &village.id, &role(village, villager).id),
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
fn a_scene_comes_one_beat_at_a_time_and_ends_with_the_visit() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    let told = told(&workspace, "guide", "guide-arrival");
    let mut talk = Talk::with(&workspace, &village, "guide");
    let hello = beginning(&workspace, &talk.chat).cue;
    assert_eq!(hello, Cue::Say(told[0].clone()));
    assert_eq!(talk.say("Sí", ""), Cue::Say(told[1].clone()));
    assert_eq!(talk.say("Me llamo Skelly", ""), Cue::Say(told[2].clone()));
    let last = Cue::Goodbye(Some(told[3].clone()));
    assert_eq!(talk.say("Te ayudo", ""), last);
    assert_eq!(talk.say("Sí", ""), Cue::Staying);
    // The learner's own goodbye is about nothing else.
    assert_eq!(talk.say("Adiós", "goodbye"), Cue::Carry(None));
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
    let still = Cue::Asked(told[0].clone());
    assert_eq!(talk.say("¿Quién es?", "asks"), still);
    assert_eq!(talk.say("Estoy aquí", ""), Cue::Say(told[1].clone()));
    // Whoever answers and asks back has answered.
    let (both, does) = ("Me llamo Skelly. ¿Y tú?", "answers_and_asks");
    assert!(coming(&workspace, &talk.chat, both, does).asks());
    assert_eq!(talk.say(both, does), Cue::Say(told[2].clone()));
    assert!(!coming(&workspace, &talk.chat, "Sí", "").asks());
}

#[test]
fn a_question_is_waited_with_until_the_learner_has_chosen() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let told = told(&workspace, "shopkeeper", "shop-awning");
    let mut first = Talk::with(&workspace, &village, "shopkeeper");
    for (vague, does) in [
        ("Hola", ""),
        ("No sé", ""),
        ("¿Rojo o verde?", "asks"),
        ("No entiendo", "lost"),
    ] {
        let still = Cue::Undecided(told[0].clone());
        assert_eq!(first.say(vague, does), still, "{vague}");
    }
    // They part without it, and the shop still needs one the next time.
    assert_eq!(first.say("Sí", ""), Cue::Goodbye(None));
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
    let first = "The learner named more than one thing. There is room for one only, so it is the first: flowers.";
    assert_eq!(next.doing, [flowers, first]);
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
    for (nth, text) in ["Sí", "Te ayudo", "Skelly", "No"].into_iter().enumerate() {
        assert_eq!(talk.say_well(text), Cue::Say(told[nth + 1].clone()));
        let keeper = now(&workspace, "shopkeeper");
        assert_eq!((keeper.talk.replies, keeper.talk.open), (None, true));
    }
    assert!(finished(&look_around(&workspace)).is_empty());
    assert_eq!(talk.say_well("Sí"), Cue::Say(told[5].clone()));
    let keeper = now(&workspace, "shopkeeper");
    assert!(keeper.free);
    assert_eq!((keeper.talk.replies, keeper.talk.open), (Some(5), false));
    assert_eq!(finished(&look_around(&workspace)).len(), 1);
    // They have not had a chance to say so yet.
    let rescued = workspace.config.stories().rescued.say.clone();
    let last = talk.say("¡Felicidades!", "");
    assert_eq!(last, Cue::Goodbye(Some(rescued)));
    assert_eq!(talk.say("Sí", ""), Cue::Staying);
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
    let waiting = workspace.config.stories().waiting.say.clone();
    let mut talk = Talk::with(&workspace, &village, "shopkeeper");
    for beat in &told[1..] {
        assert_eq!(talk.say("Sí", ""), Cue::Say(beat.clone()));
    }
    // Nobody judged any of it. After as many replies as a visit has, three patches let go all the same.
    for _ in told.len()..10 {
        assert_eq!(talk.say("Sí", ""), Cue::Say(waiting.clone()));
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
    assert_eq!(
        hello.as_deref(),
        Some("¡Hola! ¡Estoy en la tienda! ¿Me oyes?")
    );
    let mut first = Talk::with(&workspace, &village, "shopkeeper");
    first.say_well("Sí");
    first.say_well("Te ayudo");
    wait(&workspace, 13 * 60);

    let mut second = Talk::with(&workspace, &village, "shopkeeper");
    assert_ne!(second.chat.conversation_id, first.chat.conversation_id);
    let back = workspace.config.stories().back.clone();
    let hello = beginning(&workspace, &second.chat).cue;
    assert_eq!(hello, Cue::Say(back.say.clone()));
    let keeper = now(&workspace, "shopkeeper");
    assert_eq!(
        (keeper.talk.first_line, keeper.talk.answers),
        (None, back.answers)
    );
    // The third beat was the last one they heard.
    assert_eq!(second.say_well("Te ayudo"), Cue::Say(told[3].clone()));
    assert_eq!(second.say_well("Sí"), Cue::Say(told[4].clone()));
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
    assert_eq!(answers("guide"), ["yes", "a-little", "no"]);
    let mut talk = Talk::with(&workspace, &village, "guide");
    // Whoever writes the villager's message knows them as people here say them.
    let next = coming(&workspace, &talk.chat, "Sí", "");
    assert_eq!(next.answers, ["Me llamo …", "Mucho gusto"]);
    talk.say("Sí", "");
    assert_eq!(answers("guide"), ["my-name", "nice-to-meet-you"]);
    talk.say("No entiendo", "lost");
    assert_eq!(answers("guide"), ["my-name", "nice-to-meet-you"]);
    // Once it is over, they are for what the next visit begins with.
    talk.say("Adiós", "goodbye");
    assert_eq!(
        now(&workspace, "guide").talk.scene,
        "{name} knows who is still stuck."
    );
    assert_eq!(answers("guide"), ["yes", "a-little", "no"]);
}

#[test]
fn whoever_writes_sentences_is_not_answered_as_if_they_could_not() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let mut talk = Talk::with(&workspace, &village, "guide");
    let writes = |talk: &Talk, text: &str| coming(&workspace, &talk.chat, text, "").in_sentences;
    // Not even with the longest phrase they were given.
    for given in ["Sí", "Más despacio, por favor", "Te damos la bienvenida"] {
        assert!(!writes(&talk, given), "{given}");
    }
    let own = "Hoy quiero comprar pan y té.";
    assert!(writes(&talk, own));
    talk.say(own, "");
    // It stays that way for the rest of the visit.
    assert!(writes(&talk, "Sí"));
}
