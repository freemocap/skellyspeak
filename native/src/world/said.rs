//! What somebody has said, taken apart: into its words, and into the parts that its marks make.
use crate::drill::comparison::matching_view;
use unicode_normalization::char::is_combining_mark;
use unicode_segmentation::UnicodeSegmentation;

/// The words of a text as they are compared: whatever the writing system, without marks,
/// capitals and punctuation.
pub(super) fn words(text: &str) -> Vec<String> {
    text.unicode_words()
        .map(matching_view)
        .filter(|word| !word.is_empty())
        .collect()
}

/// What holds a word together rather than ending something.
const JOINS: [char; 7] = [
    '\'', '-', '\u{2018}', '\u{2019}', '\u{2010}', '\u{2011}', '\u{b7}',
];

fn breaks(at: char) -> bool {
    !at.is_alphanumeric() && !at.is_whitespace() && !is_combining_mark(at) && !JOINS.contains(&at)
}

/// The stretches between the marks of a text, as they were put, leaving out those without a word.
pub(super) fn parts(text: &str) -> Vec<&str> {
    text.split(breaks)
        .map(str::trim)
        .filter(|part| part.unicode_words().next().is_some())
        .collect()
}

/// The sentences of a text, as they were put, leaving out those without a word.
pub(super) fn sentences(text: &str) -> Vec<&str> {
    text.unicode_sentences().map(str::trim).collect()
}

/// What somebody has said, in one line, without the sentences that have this name in them. Where nothing else was said
/// it is all there.
pub(super) fn without_name(text: &str, name: &str) -> String {
    let name = words(name);
    let named = |sentence: &str| {
        let said = words(sentence);
        !name.is_empty() && name.iter().all(|word| said.contains(word))
    };
    let rest = text.split_sentence_bounds().filter(|part| !named(part));
    let rest: String = rest.collect();
    let kept = if words(&rest).is_empty() { text } else { &rest };
    kept.split_whitespace().collect::<Vec<_>>().join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_sentence_with_a_name_in_it_can_be_left_out_in_any_writing() {
        for (text, name, rest) in [
            (
                "¡Buenas noches! Soy Lucía.\n¿Quieres un mapa?",
                "Lucía",
                "¡Buenas noches! ¿Quieres un mapa?",
            ),
            (
                "أَنَا إِلْيَاسُ. هُوَ لَا يَأْتِي هُنَا. هَلْ تُسَاعِدُنِي؟",
                "إلياس",
                "هُوَ لَا يَأْتِي هُنَا. هَلْ تُسَاعِدُنِي؟",
            ),
            (
                "太好了。我是桂芳。你能帮我吗？",
                "桂芳",
                "太好了。你能帮我吗？",
            ),
            // Part of a name is not the name, and somebody who says nothing else has said that.
            (
                "La luz es buena. ¿La ves?",
                "Luz Marina",
                "La luz es buena. ¿La ves?",
            ),
            ("Me llamo Lucía.", "Lucía", "Me llamo Lucía."),
            ("Hola.", "", "Hola."),
        ] {
            assert_eq!(without_name(text, name), rest, "{text}");
        }
        assert_eq!(sentences("Hola. ¿Lo ves?"), ["Hola.", "¿Lo ves?"]);
    }

    #[test]
    fn a_text_falls_apart_at_its_marks_in_any_writing() {
        for (text, apart) in [
            (
                "No, gracias. ¿Me das un pan?",
                vec!["No", "gracias", "Me das un pan"],
            ),
            ("أَيْوَه، بِدِّي قَهْوِة. بْقَدِّيش؟", vec!["أَيْوَه", "بِدِّي قَهْوِة", "بْقَدِّيش"]),
            ("好、咖啡。", vec!["好", "咖啡"]),
            // What holds a word together does not part it.
            ("I’ll take it", vec!["I’ll take it"]),
            ("un café por favor", vec!["un café por favor"]),
            (" … ¡! ", vec![]),
        ] {
            assert_eq!(parts(text), apart, "{text}");
        }
    }
}
