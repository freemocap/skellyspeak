//! Whether a villager asks something with a message: never with two in a row. On one morning 30 messages out of 30 ended in
//! a question, and every talk was a survey.
use super::*;
use crate::conversations::visit_prompt::Line;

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

    /// Whether the next message may ask something.
    fn may_ask(&self) -> bool {
        !self.coming("Sí", "").organic.as_ref().unwrap().asks_nothing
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

#[test]
fn nobody_asks_twice_in_a_row_in_any_writing() {
    for (spoken, asks, tells) in [
        (
            ("spanish", "spanish-mexico"),
            ["¿Le gusta el pan?", "¿Viene con amigos? 😊"],
            ["Hoy hay mucha gente.", "¡El horno está caliente!"],
        ),
        (
            ("arabic", "arabic-levantine"),
            ["بِتْحِبّ الْقَهْوِة؟", "إِجِيت مَع حَدَا؟"],
            ["الْيَوْم فِي نَاس كْتِير.", "الْفُرُن سُخُن."],
        ),
        (
            ("mandarin", "mandarin-mainland-china"),
            ["你喜欢喝茶吗？", "你跟朋友一起来的吗？”"],
            ["今天人很多。", "炉子很热。"],
        ),
        (
            ("greek", "greek-greece"),
            ["Σας αρέσει το ψωμί;", "Ήρθατε με φίλους;"],
            ["Σήμερα έχει πολύ κόσμο.", "Ο φούρνος είναι ζεστός."],
        ),
        // Nothing shows a question here, so the messages are counted.
        (
            THAI,
            ["ชอบขนมปังไหม", "มากับเพื่อนหรือเปล่า"],
            ["วันนี้คนเยอะมาก", "เตาอบร้อนแล้ว"],
        ),
    ] {
        let (_dir, workspace) = world();
        let village = found(&workspace, "oaxaca-valley", Some(spoken));
        let mut talk = Talk::opens(&workspace, &village, "guide", asks[0]);
        // Like a small model, they ask whenever they may.
        let mut asked = vec![true];
        for nth in 1..9 {
            let may = talk.may_ask();
            let words = if may { asks } else { tells };
            talk.said("Sí", "", words[nth / 2 % 2]);
            asked.push(may);
        }
        let every_other: Vec<bool> = (0..9).map(|nth| nth % 2 == 0).collect();
        assert_eq!(asked, every_other, "{spoken:?}");
    }
}

/// Whoever is told to ask nothing asks again all the same where they were not understood: that stands in the list of what
/// a message can be. And after that they tell something.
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
        let at = |text: &str| told.find(text).unwrap_or_else(|| panic!("{text}: {told}"));
        assert!(at(&words.again.replace("{said}", asks)) < at(&words.asks_nothing));
        assert!(told.ends_with(&words.asks_nothing));
        talk.said("¿Cómo?", "lost", again);
        assert!(!talk.may_ask(), "{spoken:?}");
        talk.said("Sí", "", "Hoy hay mucha gente.");
        assert!(talk.may_ask(), "{spoken:?}");
    }
}

#[test]
fn what_was_answered_to_a_message_that_is_said_differently_does_not_count() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let hello = "¿Le gusta el pan?";
    let mut talk = Talk::opens(&workspace, &village, "greeter-neighbor", hello);
    let turn = talk.said("Si", "", "Hoy hay mucha gente.");
    assert!(talk.may_ask());
    let again = visit(&workspace, &talk.chat, Some(&turn), Some("Sí"));
    assert!(again.organic.unwrap().asks_nothing);
    // Whoever speaks first asks, whatever was said at the end of the last visit.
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
        assert_eq!(organic.asks_nothing, !asks);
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
