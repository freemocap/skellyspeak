//! How a line is marked. The writer names the marks, and now and then names something else instead: a whole
//! line, several kinds at once, or a word. Then they are taken from the lines that are there. Nobody loses
//! their words over a full stop.
use super::LineMarks;
use regex::Regex;
use std::{collections::BTreeMap, sync::LazyLock};
use unicode_segmentation::UnicodeSegmentation;

/// Where the words go.
const WORDS: &str = "…";
/// What a line has where there is nothing at all to go by.
const ASKS: &str = "…?";
const PAUSE: &str = ",";

/// A mark is no word, no space, and nothing that only surrounds a line, such as quotes and brackets.
const MARK: &str = r"[^\p{L}\p{M}\p{N}\p{Z}\p{C}\p{sb=Close}…]";
const AROUND: &str = r"[\p{Z}\p{C}\p{sb=Close}…]";

fn pattern(text: &str) -> Regex {
    let text = text.replace("MARK", MARK).replace("AROUND", AROUND);
    Regex::new(&text).expect("fixed pattern")
}
/// Marks with … for the words, of which the first are meant if there are more.
static NAMED: LazyLock<Regex> =
    LazyLock::new(|| pattern(r"(MARK{0,3})\s?…[\p{L}\p{M}]*((?:\s?MARK{1,3})?)"));
static LINE: LazyLock<Regex> =
    LazyLock::new(|| pattern(r"(?s)^AROUND*(MARK{0,3}).*?((?:\s?MARK{1,3})?)AROUND*$"));
static WORD: LazyLock<Regex> = LazyLock::new(|| pattern(r"[\p{L}\p{N}]"));
static SINGLE: LazyLock<Regex> = LazyLock::new(|| pattern("MARK"));
/// A mark within a line that has more to say after it.
static WITHIN: LazyLock<Regex> =
    LazyLock::new(|| pattern(r"[\p{L}\p{M}\p{N}](\p{sb=SContinue})\p{Z}+\p{L}"));
static WITHIN_UNSPACED: LazyLock<Regex> =
    LazyLock::new(|| pattern(r"[\p{L}\p{M}\p{N}](\p{sb=SContinue})\p{L}"));

fn around(before: &str, after: &str) -> String {
    format!("{before}{WORDS}{after}")
}

/// The marks of a line that is there.
fn of(line: &str) -> Option<String> {
    let said = WORD.is_match(line);
    let marks = said.then(|| LINE.captures(line)).flatten()?;
    Some(around(&marks[1], &marks[2]))
}

/// The marks the writer has named, if any can be made out.
fn named(written: &str) -> Option<String> {
    let written = written.replace("...", WORDS);
    if let Some(marks) = NAMED.captures(&written) {
        return Some(around(&marks[1], &marks[2]));
    }
    if WORD.is_match(&written) {
        return of(written.split_sentence_bounds().next()?);
    }
    // The … is left out now and then: a mark by itself ends a line, and of two different ones the first
    // begins it.
    let each: Vec<_> = SINGLE.find_iter(&written).map(|one| one.as_str()).collect();
    match each[..] {
        [] => Some(WORDS.to_owned()),
        [end] => Some(around("", end)),
        [begin, end] if begin != end => Some(around(begin, end)),
        _ => None,
    }
}

/// What is there most often, and of several the one that comes first.
fn most(all: impl Iterator<Item = String>) -> Option<String> {
    let mut counted = BTreeMap::new();
    for (nth, one) in all.enumerate() {
        counted.entry(one).or_insert((0_usize, nth)).0 += 1;
    }
    let most = counted
        .into_iter()
        .max_by_key(|(_, (times, nth))| (*times, std::cmp::Reverse(*nth)));
    most.map(|(one, _)| one)
}

/// The marks of a writing: as the writer names them, or as they are in the `lines` it wrote and in what was
/// `heard` before, which asks something nearly always.
pub(super) fn made(written: [&str; 3], lines: &[&str], heard: &str, spaced: bool) -> LineMarks {
    let [says, asks, pause] = written;
    // French has a space before a question mark, and shows it in its lines. Anywhere else it is a slip.
    let parted = |marks: &str| {
        let (_, after) = marks.split_once(WORDS)?;
        let mark = after.trim_start();
        let real = |line: &&str| {
            let shown = of(line).unwrap_or_default();
            shown.ends_with(mark) && shown.contains(char::is_whitespace)
        };
        let slip = after.len() > mark.len() && !lines.iter().chain([&heard]).any(real);
        Some(if slip {
            marks.replace(after, mark)
        } else {
            marks.to_owned()
        })
    };
    let named = |written: &str| named(written).and_then(|marks| parted(&marks));
    let named_asks = named(asks);
    let known = named_asks.clone();
    let says = named(says)
        .or_else(|| {
            let marks = lines.iter().filter_map(|line| of(line));
            most(marks.filter(|one| Some(one) != known.as_ref()))
        })
        .unwrap_or_else(|| WORDS.to_owned());
    let asks = named_asks.or_else(|| {
        let last = heard
            .split_sentence_bounds()
            .filter(|one| WORD.is_match(one));
        let all = last.last().into_iter().chain(lines.iter().copied());
        all.filter_map(of).find(|one| *one != says)
    });
    let within = if spaced { &WITHIN } else { &WITHIN_UNSPACED };
    let used = || {
        let all = lines.iter().copied().chain([heard]);
        let marks = all.flat_map(|line| within.captures_iter(line));
        most(marks.map(|mark| mark[1].to_owned())).unwrap_or_else(|| PAUSE.to_owned())
    };
    let pause = match SINGLE.find(pause) {
        Some(mark) => mark.as_str().to_owned(),
        // Nothing at all is an answer as well: there is a writing without one.
        None if pause.trim().is_empty() => String::new(),
        None => used(),
    };
    LineMarks {
        says,
        asks: asks.unwrap_or_else(|| ASKS.to_owned()),
        pause,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_marks_of_a_line_are_what_stands_around_its_words_in_any_writing() {
        for (line, marks) in [
            ("Un café, por favor.", "…."),
            ("¿Quieres un café, o un té?", "¿…?"),
            ("Tu veux un café ?", "… ?"),
            ("بِدِّي قَهْوِة.", "…."),
            ("شو اسمَكْ؟", "…؟"),
            ("我要咖啡。", "…。"),
            ("你要喝咖啡吗？", "…？"),
            ("मैं चाय पीता हूँ।", "…।"),
            // A sign over the last letter belongs to the word, and quotes belong to nobody.
            ("ใช่", "…"),
            ("“I am tired.”", "…."),
            ("Me llamo ….", "…."),
        ] {
            assert_eq!(of(line).as_deref(), Some(marks), "{line}");
        }
        assert_eq!(of(" … "), None);
    }

    #[test]
    fn whatever_the_writer_names_there_are_marks() {
        let lines = ["Un té, por favor.", "No quiero té.", "¿Hay café?"];
        let heard = "¡Hola! Soy Ana. ¿Quieres un té?";
        let marks = |says, asks, pause| {
            let LineMarks { says, asks, pause } = made([says, asks, pause], &lines, heard, true);
            [says, asks, pause]
        };
        let right = ["….", "¿…?", ","].map(str::to_owned);
        // As it was asked for, with quotes, with an explanation, and two kinds at once.
        assert_eq!(marks("….", "¿…?", ","), right);
        assert_eq!(marks("“….”", "“¿…?”", "“,”"), right);
        assert_eq!(marks("…. (statement)", "¿…? (question)", "…, …"), right);
        assert_eq!(marks("…. / …!", "¿…? / ¡…!", ", / ;"), right);
        assert_eq!(marks("… .", "¿ … ? , ¡ … !", " , "), right);
        // A whole line, and two of them.
        assert_eq!(marks("Quiero té. ¿Y tú?", "¿Qué hay?", "comma"), right);
        // Something that nobody can read, and a word.
        assert_eq!(marks(". , ; !", "? ? ?", "coma"), right);
        // A writing without them.
        assert_eq!(marks("", "", ""), ["…", "…", ""].map(str::to_owned));
        // In French there is a space before the mark, and its lines show it.
        let french = made(["… .", "… ?", ","], &["Tu veux un thé ?"], "", true);
        assert_eq!([french.says, french.asks], ["….", "… ?"]);
    }

    #[test]
    fn marks_are_taken_from_what_was_heard_where_no_line_asks() {
        let made = made(
            ["؟ . ، !", "؟ . ، !", "فاصلة"],
            &["أهلا، كيفك.", "بدي قهوة."],
            "أهلا! شو اسمك؟",
            true,
        );
        assert_eq!([made.says, made.asks, made.pause], ["….", "…؟", "،"]);
        let made = made_nothing();
        assert_eq!([made.says, made.asks, made.pause], ["…", "…?", ","]);
    }

    fn made_nothing() -> LineMarks {
        made(["; ; ;", "; ; ;", "comma"], &[], "", true)
    }

    #[test]
    fn a_pause_is_found_where_words_have_no_spaces_between_them() {
        let made = made(["…。", "…？", "逗号"], &["好，我要茶。"], "", false);
        assert_eq!([made.says, made.asks, made.pause], ["…。", "…？", "，"]);
    }
}
