//! Calibrated turn-taking and rescue-turn question tracking across writing systems.
use super::*;
use crate::conversations::visit_prompt::{DIRECTOR_FORMAT_HEADER, Line};

/// A talk, word for word.
struct Talk<'a> {
    workspace: &'a Store,
    chat: OpenNpcConversationResult,
    turns: u32,
}

impl<'a> Talk<'a> {
    /// The villager speaks first.
    fn opens(workspace: &'a Store, village: &VillageView, villager: &str, hello: &str) -> Self {
        let chat = talk(workspace, &village.id, &role(village, villager).id);
        let said = [("assistant", hello)];
        write_down(
            workspace,
            &chat.conversation_id,
            "hello",
            "persona_opening",
            &said,
        );
        Self {
            workspace,
            chat,
            turns: 0,
        }
    }

    /// What whoever answers is given, once the learner has said something that does this.
    fn coming(&self, text: &str, does: &str) -> Coming {
        coming(self.workspace, &self.chat, text, does)
    }

    /// The learner says something that does this, and the villager says that. The turn it was said in goes by a number.
    fn said(&mut self, text: &str, does: &str, answer: &str) -> String {
        self.turns += 1;
        let (turn, coming) = (self.turns.to_string(), self.coming(text, does));
        let said = [("user", text), ("assistant", answer)];
        let conversation = &self.chat.conversation_id;
        write_down(self.workspace, conversation, &turn, "persona_reply", &said);
        keep(self.workspace, &turn, &coming);
        turn
    }
}

const THAI: (&str, &str) = ("thai", "thai-thailand");

/// Organic visits use calibrated turn-taking and the Director JSON contract across all writing
/// systems instead of hard-locking every other turn against asking a follow-up question.
#[test]
fn calibrated_turn_taking_applies_across_writing_systems() {
    for (spoken, asks, tells) in [
        (
            ("spanish", "spanish-mexico"),
            "¿Le gusta el pan?",
            "Hoy hay mucha gente.",
        ),
        (
            ("arabic", "arabic-levantine"),
            "بِتْحِبّ الْقَهْوِة؟",
            "الْيَوْم فِي نَاس كْتِير.",
        ),
        (
            ("mandarin", "mandarin-mainland-china"),
            "你喜欢喝茶吗？",
            "今天人很多。",
        ),
        (
            ("greek", "greek-greece"),
            "Σας αρέσει το ψωμί;",
            "Σήμερα έχει πολύ κόσμο.",
        ),
        (THAI, "ชอบขนมปังไหม", "วันนี้คนเยอะมาก"),
    ] {
        let (_dir, workspace) = world();
        let village = found(&workspace, "oaxaca-valley", Some(spoken));
        let mut talk = Talk::opens(&workspace, &village, "guide", asks);
        let after_q = talk.coming("Sí", "");
        let org_q = after_q.organic.as_ref().unwrap();
        assert!(!org_q.asks_nothing, "{spoken:?}");
        assert!(org_q.followup_directive.contains("CALIBRATED TURN-TAKING"));
        let prompt = after_q.ending(&workspace);
        assert!(prompt.contains(DIRECTOR_FORMAT_HEADER));
        assert!(!prompt.contains(&workspace.config.conversation_prompt().visit.asks_nothing));
        talk.said("Sí", "", tells);
        let after_s = talk.coming("Sí", "");
        assert!(
            !after_s.organic.as_ref().unwrap().asks_nothing,
            "{spoken:?}"
        );
    }
}

/// Whoever was not understood still receives the `again` clarification branch before the Director
/// JSON footer.
#[test]
fn a_question_that_was_not_understood_comes_again() {
    for (spoken, asks, again) in [
        (
            ("spanish", "spanish-mexico"),
            "¿Le gusta el pan de aquí?",
            "Este pan. ¿Le gusta el pan?",
        ),
        (THAI, "ชอบขนมปังที่นี่ไหม", "ขนมปังนี้ ชอบขนมปังไหม"),
    ] {
        let (_dir, workspace) = world();
        let village = found(&workspace, "oaxaca-valley", Some(spoken));
        let mut talk = Talk::opens(&workspace, &village, "guide", asks);
        let words = &workspace.config.conversation_prompt().visit;
        let told = talk.coming("¿Cómo?", "lost").ending(&workspace);
        assert!(
            told.contains(&words.again.replace("{said}", asks)),
            "{spoken:?}"
        );
        assert!(told.contains(DIRECTOR_FORMAT_HEADER), "{spoken:?}");
        talk.said("¿Cómo?", "lost", again);
        assert!(!talk.coming("Sí", "").organic.as_ref().unwrap().asks_nothing);
    }
}

/// Replacing a turn keeps calibrated turn-taking active without locking out questions.
#[test]
fn what_was_answered_to_a_message_that_is_said_differently_does_not_count() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let hello = "¿Le gusta el pan?";
    let mut talk = Talk::opens(&workspace, &village, "greeter-neighbor", hello);
    let turn = talk.said("Si", "", "Hoy hay mucha gente.");
    let again = visit(&workspace, &talk.chat, Some(&turn), Some("Sí"));
    assert!(!again.organic.unwrap().asks_nothing);
    let first = visit(&workspace, &talk.chat, None, None);
    assert!(!first.organic.unwrap().asks_nothing);
}

/// They say that they are free, and tell about a friend. Whether the learner can go there is asked by whoever has not just
/// asked something else.
#[test]
fn whoever_is_freed_after_a_question_only_tells() {
    for (last, asks) in [("¿Me ayuda?", false), ("Gracias.", true)] {
        let (_dir, workspace) = world();
        let village = found_asleep(&workspace, "oaxaca-valley", None);
        thorns::clear(&workspace.connection, &village.id, &["plaza"]);
        look_around(&workspace);
        let mut talk = Talk::opens(&workspace, &village, "shopkeeper", "¡Hola!");
        for answer in ["Gracias.", "Gracias.", last] {
            let turn = talk.said("Le ayudo", "", answer);
            let conversation = &talk.chat.conversation_id;
            effort(&workspace, conversation, "partner_understood", &turn);
            moment();
            look_around(&workspace);
        }
        let coming = talk.coming("¡Felicidades!", "");
        let organic = coming.organic.as_ref().unwrap();
        assert!(organic.mechanical_reply);
        assert!(!organic.asks_nothing);
        let Cue::Say(line) = &coming.cue else {
            panic!("{:?}", coming.cue)
        };
        let rescued = Line::from(&workspace.config.stories().rescued);
        assert!(line.say.starts_with(&rescued.say), "{}", line.say);
        assert!(line.say.contains("somebody you know elsewhere"));
        assert_eq!(line.say.contains("Ask whether"), asks, "{}", line.say);
        // The words for somebody who knows almost nothing of the language stay as they were.
        assert!(line.short.ends_with("Can you go there?"), "{}", line.short);
    }
}
