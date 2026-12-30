//! What a recognizer is told before it hears a recording. It takes that for something that was said already, so it leaves out what it
//! was told and hears again: the first of several lines, or the beginning of a long one. What does best was measured in several
//! languages (docs/notes/town-game-transition/48-what-a-recognizer-is-told.md), and is the same for all of them.
use std::collections::BTreeSet;
use unicode_segmentation::UnicodeSegmentation;

/// So much of a text it is told at most, in bytes. A service reads little more.
const MOST: usize = 200;

/// A line that is repeated, or everything that a single word can be. It is told whole or not at all.
pub(super) fn line(tag: &str, text: &str) -> Option<String> {
    (text.len() <= MOST).then(|| format!("{tag}\n{text}"))
}

/// The sentences at the end of what somebody else has said, because those are the ones that are answered.
pub(super) fn answer(tag: &str, message: &str) -> Option<String> {
    let message = message.trim();
    let mut starts = message
        .split_sentence_bound_indices()
        .map(|(start, _)| start);
    let from = starts.find(|start| message.len() - start <= MOST)?;
    line(tag, message[from..].trim()).filter(|_| from < message.len())
}

/// Several of these lines in one go. Told their words one by one, and the language after them, it leaves out nothing.
pub(super) fn several(tag: &str, lines: &[String]) -> Option<String> {
    let mut seen = BTreeSet::new();
    let mut words = String::new();
    let all = lines.iter().flat_map(|line| line.unicode_words());
    for word in all.map(str::to_lowercase) {
        if words.len() + 2 + word.len() > MOST {
            break;
        }
        if seen.contains(&word) {
            continue;
        }
        if !words.is_empty() {
            words.push_str(", ");
        }
        words.push_str(&word);
        seen.insert(word);
    }
    (!words.is_empty()).then(|| format!("{words}\n{tag}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_line_is_told_whole_or_not_at_all() {
        assert_eq!(line("es", "¿Vienes?").as_deref(), Some("es\n¿Vienes?"));
        assert_eq!(line("es", &"Vienes a casa. ".repeat(14)), None);
    }

    #[test]
    fn of_a_long_message_it_is_told_the_end_and_never_a_part_of_a_sentence() {
        let question = "¿Qué te gustaría llevar?";
        let before = "Hoy tengo pan de trigo y pan de maíz. ".repeat(9);
        let told = answer("es", &format!("{before}{question}")).unwrap();
        assert!(told.starts_with("es\nHoy tengo") && told.ends_with(question));
        assert!((120..=203).contains(&told.len()), "{}", told.len());
        assert_eq!(answer("es", question), line("es", question));
        let told = answer(
            "zh",
            &format!("{}你想要什么？", "今天我有小麦面包。".repeat(20)),
        );
        let told = told.unwrap();
        assert!(told.starts_with("zh\n今天") && told.ends_with("你想要什么？"));
        for nothing in ["", " ", &"面包".repeat(90)] {
            assert_eq!(answer("zh", nothing), None);
        }
    }

    #[test]
    fn of_several_lines_it_is_told_the_words_and_the_language_after_them() {
        let lines = ["Au revoir !", "Je vois le café.", "le marché"].map(str::to_owned);
        let told = several("fr", &lines).unwrap();
        assert_eq!(told, "au, revoir, je, vois, le, café, marché\nfr");
        let many: Vec<String> = (100..200).map(|nth| format!("palabra{nth}")).collect();
        let told = several("es", &many).unwrap();
        assert!(told.ends_with("\nes") && told.len() <= 203, "{told}");
        // It ends where a word ends.
        assert!(
            told.lines()
                .next()
                .unwrap()
                .split(", ")
                .all(|word| word.len() == 10)
        );
        assert_eq!(several("es", &["…".to_owned()]), None);
    }
}
