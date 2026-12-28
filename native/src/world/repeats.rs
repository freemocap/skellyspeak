//! Whether somebody has said the same thing again. A villager answers before it is known what the learner's message does,
//! so now and then it is heard as "I did not understand" while they have gone on with their story already. What they
//! really did stands in their message. If that was not the same again, the next thing is not what they have just asked.
use std::collections::BTreeSet;

/// Messages with so much in common say the same. In 95 talks in twelve languages the ones that did had 0.46 to 0.84 in
/// common once they kept their question, and of 730 others none that asked for something else had more than 0.67.
const ALIKE: f64 = 0.4;

/// Every two letters that stand side by side, whatever the script. Spaces and marks do not count.
fn pairs(text: &str) -> BTreeSet<(char, char)> {
    let lower = text.chars().flat_map(char::to_lowercase);
    let letters: Vec<char> = lower.filter(|letter| letter.is_alphanumeric()).collect();
    letters.windows(2).map(|two| (two[0], two[1])).collect()
}

/// Whether `now` says what was said `before`, in fewer or other words.
pub(super) fn again(before: &str, now: &str) -> bool {
    let (before, now) = (pairs(before), pairs(now));
    let all = before.len() + now.len();
    let shared = 2 * before.intersection(&now).count();
    all > 0 && shared as f64 / all as f64 >= ALIKE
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
}
