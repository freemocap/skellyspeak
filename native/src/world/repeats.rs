//! Whether somebody has said the same thing again. A villager answers before it is known what the learner's message does,
//! so now and then it is heard as "I did not understand" while they have gone on with their story already. What they
//! really did stands in their message. If that was not the same again, the next thing is not what they have just asked.
use super::said::sentences;
use std::collections::BTreeSet;

/// Messages with so much in common can say the same, and those with less do not. In 95 talks in twelve languages the ones
/// that did had 0.46 to 0.84 in common. But so did others: people go on talking about the same things.
const ALIKE: f64 = 0.4;
/// What tells them apart is the question they had ended with. In 22 messages that said something again it came back with
/// 0.43 and more in common, and in 17 that had gone on nothing in them had more than 0.31.
const ASKED_AGAIN: f64 = 0.35;
/// Where so much of the message or of its question comes back, it is the same, whatever else was left out.
const MOST_OF_IT: f64 = 0.6;

/// Every two letters that stand side by side, whatever the script. Spaces and marks do not count.
fn pairs(text: &str) -> BTreeSet<(char, char)> {
    let lower = text.chars().flat_map(char::to_lowercase);
    let letters: Vec<char> = lower.filter(|letter| letter.is_alphanumeric()).collect();
    letters.windows(2).map(|two| (two[0], two[1])).collect()
}

/// How much two texts have in common, from nothing to 1.
fn shared(one: &str, other: &str) -> f64 {
    let (one, other) = (pairs(one), pairs(other));
    let all = one.len() + other.len();
    let both = 2 * one.intersection(&other).count();
    if all == 0 {
        0.0
    } else {
        both as f64 / all as f64
    }
}

/// Whether `now` says what was said `before`, in fewer or other words: it asks the same.
pub(super) fn again(before: &str, now: &str) -> bool {
    let Some(asked) = sentences(before).pop() else {
        return false;
    };
    let back = sentences(now).into_iter().map(|said| shared(asked, said));
    let (question, all) = (back.fold(0.0, f64::max), shared(before, now));
    question.max(all) >= MOST_OF_IT || (question >= ASKED_AGAIN && all >= ALIKE)
}

#[cfg(test)]
mod tests {
    use super::again;

    #[test]
    fn the_same_question_in_easier_words_is_said_again() {
        for (before, now) in [
            (
                "Je ne peux pas aller à mes arbres. Vous pouvez m'aider ?",
                "Je ne peux pas marcher ici. Vous pouvez m'aider ?",
            ),
            (
                "太好了。我是桂芳。我不能进去。你能帮我吗？",
                "我是桂芳。我不能动。你能帮我吗？",
            ),
            (
                "¿Este pan es para usted? Está caliente.",
                "¿El pan es para usted?",
            ),
        ] {
            assert!(again(before, now), "{now}");
        }
    }

    #[test]
    fn whoever_asks_something_else_has_gone_on() {
        for (before, now) in [
            ("عِنْدِي ذْرَة هَلَّأ. بِتْحِبّ هَاد؟", "تَمَام. هَاد كْتِير. أَرُوح عَلَى السُّوق؟"),
            (
                "क्या आप कॉफ़ी पसंद करते हैं?",
                "कोई बात नहीं। मेरे पास चाय भी है। आपका नाम क्या है?",
            ),
            (
                "Это мой сад. Ты любишь цветы?",
                "Хорошо. Мои цветы хотят пить. Я не могу идти. Поможешь мне?",
            ),
        ] {
            assert!(!again(before, now), "{now}");
        }
        assert!(!again("", "") && !again("Hola", "…"));
    }

    /// Whoever says that they have not been understood can be heard as not having understood. The answer had a lot in
    /// common with the message before, but went on, and so the same thing was asked twice.
    #[test]
    fn it_is_the_question_that_comes_back() {
        for (before, now) in [
            (
                "¡Qué bien! Estamos aquí, en el centro. Este es el mapa. ¿Cómo te llamas tú?",
                "Perdona, no hago mapas. Trabajo aquí, en el centro. Esta es la plaza. ¿Quieres verla?",
            ),
            (
                "أَيْوَة، شَاي! أَنَا رِبِحِت عَلَى رَنَا! هَادَا كْتِير مْنِيح؟",
                "أَنَا رِبِحِت. رَنَا رَاح تْغَنِّي؟ أَيْوَه أَوْ لَا؟",
            ),
        ] {
            assert!(!again(before, now), "{now}");
        }
        // And whoever says little more than the question has said the same.
        for (before, now) in [
            (
                "¡Buenas noches! Llevo mucho tiempo esperando el autobús. ¿Lo ves tú en la carretera?",
                "Espero el autobús. ¿Lo ves en la carretera?",
            ),
            (
                "مَسَا الْخَيْر! مَقْعَدِي فَاضِي، إِلَك! أَنْتَ تَعْبَان؟",
                "أَنْتَ تَعْبَان؟ أَيْوَه؟ لَا؟",
            ),
        ] {
            assert!(again(before, now), "{now}");
        }
    }
}
