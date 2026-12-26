//! Whether pieces make up a line. Nothing may be missing and nothing may be left over but spaces and
//! marks, whatever the language and however it writes. Marks, capitals and vowel signs do not have to
//! agree: the piece shows what its own text says.
use unicode_normalization::{UnicodeNormalization, char::is_combining_mark};

/// What a character comes down to for that; nothing for one that only modifies another.
fn plain(letter: char) -> Option<String> {
    let base: String = std::iter::once(letter)
        .nfd()
        .filter(|part| !is_combining_mark(*part))
        .flat_map(char::to_lowercase)
        .collect();
    (!base.is_empty()).then_some(base)
}

/// Belongs to a word: a letter or a digit of any writing.
fn counts(letter: char) -> bool {
    letter.is_alphanumeric()
}

/// How far into `line` this piece reaches, if it begins there.
fn reaches(line: &str, piece: &str) -> Option<usize> {
    let mut letters = line.char_indices().peekable();
    let mut end = None;
    for wanted in piece.chars().filter(|part| counts(*part)).filter_map(plain) {
        // A mark inside a piece is passed over, such as the hyphen or the apostrophe of a word.
        let (at, letter) =
            letters.find(|(_, letter)| counts(*letter) && !is_combining_mark(*letter))?;
        if plain(letter)? != wanted {
            return None;
        }
        end = Some(at + letter.len_utf8());
        while let Some((at, mark)) = letters.next_if(|(_, mark)| is_combining_mark(*mark)) {
            end = Some(at + mark.len_utf8());
        }
    }
    end
}

/// For every piece whether the next one follows it without a space, or nothing if the pieces do not
/// make up the line.
pub(super) fn joints(line: &str, pieces: &[&str]) -> Option<Vec<bool>> {
    let mut rest = line;
    let mut glued = Vec::with_capacity(pieces.len());
    for (nth, piece) in pieces.iter().enumerate() {
        let gap = rest.find(counts)?;
        if nth > 0 {
            glued.push(!rest[..gap].contains(char::is_whitespace));
        }
        rest = &rest[gap + reaches(&rest[gap..], piece)?..];
    }
    glued.push(false);
    (!pieces.is_empty() && !rest.contains(counts)).then_some(glued)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pieces_make_up_a_line_in_any_writing() {
        for (line, pieces, glued) in [
            (
                "Un café, por favor.",
                vec!["un", "café", "por favor"],
                vec![false, false, false],
            ),
            // Without spaces everything follows at once, and a comma parts nothing.
            (
                "我要一杯咖啡。",
                vec!["我", "要", "一", "杯", "咖啡"],
                vec![true, true, true, true, false],
            ),
            ("好，谢谢！", vec!["好", "谢谢"], vec![true, false]),
            // Where words lean on each other, a space would be wrong.
            (
                "L’eau est froide.",
                vec!["L’", "eau", "est", "froide"],
                vec![true, false, false, false],
            ),
            (
                "وقهوة من فضلك",
                vec!["و", "قهوة", "من فضلك"],
                vec![true, false, false],
            ),
            // One of the two has its vowel signs and the other has not, or an accent is missing.
            ("بِدِّي قَهْوِة", vec!["بدي", "قَهْوِة"], vec![false, false]),
            ("Está aquí", vec!["esta", "aqui"], vec![false, false]),
            // The same letter, written as one sign or as two.
            ("cafe\u{301} solo", vec!["café", "solo"], vec![false, false]),
            ("¿Tienes pan?", vec!["¿Tienes", "pan?"], vec![false, false]),
        ] {
            assert_eq!(joints(line, &pieces), Some(glued), "{line}");
        }
    }

    #[test]
    fn nothing_may_be_missing_or_left_over_or_out_of_place() {
        for (line, pieces) in [
            ("Un café, por favor.", vec!["un", "café"]),
            (
                "Un café, por favor.",
                vec!["un", "café", "por", "favor", "señor"],
            ),
            ("Un café, por favor.", vec!["café", "un", "por favor"]),
            ("Un café, por favor.", vec!["un", "té", "por favor"]),
            ("我要一杯咖啡。", vec!["我", "一杯", "咖啡"]),
            ("Un café", vec!["un", "", "café"]),
            ("Un café", vec!["un", "…", "café"]),
            ("Un café", vec![]),
            ("…", vec!["…"]),
        ] {
            assert_eq!(joints(line, &pieces), None, "{line} from {pieces:?}");
        }
    }
}
