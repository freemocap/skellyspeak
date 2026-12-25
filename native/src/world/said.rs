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

#[cfg(test)]
mod tests {
    use super::*;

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
