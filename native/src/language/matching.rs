//! One way for the whole app to tell whether two texts say the same thing.
use regex::Regex;
use std::sync::LazyLock;
use unicode_normalization::{UnicodeNormalization, char::is_combining_mark};

/// Base-text matching is intentionally insensitive to Unicode marks in every
/// script. Canonical decomposition exposes marks in precomposed characters;
/// recomposition keeps unmarked graphemes (including syllables) intact.
/// This lossy comparison is not a spelling or pronunciation assessment. Original
/// text remains in the result; only the derived matching view is normalized.
pub(crate) fn normalize(text: &str) -> (String, Vec<&'static str>) {
    static PUNCTUATION: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"[\p{P}[:punct:]]").expect("valid Unicode punctuation pattern")
    });
    let composed: String = text.nfc().collect();
    let folded = composed.to_lowercase();
    let unmarked: String = folded
        .nfd()
        .filter(|c| !is_combining_mark(*c))
        .nfc()
        .collect();
    let stripped = PUNCTUATION.replace_all(&unmarked, "");
    let collapsed = stripped.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut applied = Vec::new();
    if composed != text {
        applied.push("unicode_nfc");
    }
    if folded != composed {
        applied.push("lowercase");
    }
    if unmarked != folded {
        applied.push("strip_unicode_marks");
    }
    if stripped != unmarked {
        applied.push("strip_punctuation");
    }
    if collapsed != stripped {
        applied.push("collapse_whitespace");
    }
    (collapsed, applied)
}
