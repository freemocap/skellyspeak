//! How much of a line came off. It goes by the words that came across, and never by how they sounded.
use super::GymOutcome;
use crate::drill::comparison::{matching_view, similarity};
use unicode_segmentation::UnicodeSegmentation;

/// From here on a word that was written down in another way is nearly the one that was wanted.
const NEARLY: f64 = 0.6;
/// Two words that ran together, or one that fell apart, have to be this much alike, and more so than either is by itself. A
/// long word is still much like itself with a short one behind it.
const TOGETHER: f64 = 0.8;

/// What of a line comes off as one, and where in it that is.
#[derive(Debug, Clone, PartialEq)]
pub(super) struct Part {
    pub start: usize,
    pub end: usize,
    /// As words are compared.
    words: Vec<String>,
}

/// The parts of a line, which are its words. A script without spaces between them does not show where one ends, so
/// there two signs that follow one another are a part, and three at an odd end.
pub(super) fn parts(line: &str) -> Vec<Part> {
    let words = line
        .unicode_word_indices()
        .map(|(start, word)| (start, word, matching_view(word)))
        .filter(|(.., view)| !view.is_empty());
    let mut runs: Vec<Vec<Part>> = Vec::new();
    let mut before = None;
    for (start, word, view) in words {
        let sign = word.graphemes(true).nth(1).is_none();
        let part = Part {
            start,
            end: start + word.len(),
            words: vec![view],
        };
        match runs.last_mut() {
            Some(run) if sign && before == Some(start) => run.push(part),
            _ => runs.push(vec![part]),
        }
        before = sign.then_some(start + word.len());
    }
    let mut parts: Vec<Part> = Vec::new();
    for run in runs {
        let signs = run.len();
        for (at, sign) in run.into_iter().enumerate() {
            let ends_odd = at + 1 == signs && signs > 1;
            match parts.last_mut() {
                Some(part) if at % 2 == 1 || (ends_odd && at > 0) => {
                    part.end = sign.end;
                    part.words.extend(sign.words);
                }
                _ => parts.push(sign),
            }
        }
    }
    parts
}

/// What became of one part of a line.
pub(super) struct Judgement {
    pub outcome: GymOutcome,
    /// How much of it came across, from 0 to 1. What did not come close is nothing.
    pub came: f64,
}

pub(super) struct Judged {
    pub parts: Vec<Judgement>,
}

/// How much of some parts came across, of a hundred. It is all of them only if every one came.
pub(super) fn share(parts: &[Judgement]) -> u32 {
    if parts.is_empty() {
        return 0;
    }
    if parts.iter().all(|part| part.outcome == GymOutcome::Came) {
        return 100;
    }
    let came: f64 = parts.iter().map(|part| part.came).sum();
    let share = came / parts.len() as f64 * 100.0;
    (share.round().clamp(0.0, 100.0) as u32).min(99)
}

impl Judged {
    pub fn count(&self, wanted: GymOutcome) -> u32 {
        let parts = self.parts.iter().filter(|part| part.outcome == wanted);
        u32::try_from(parts.count()).unwrap_or(u32::MAX)
    }

    /// In the order of the parts.
    pub fn outcomes(&self) -> Vec<GymOutcome> {
        self.parts.iter().map(|part| part.outcome).collect()
    }

    /// How much of the line it was, of a hundred. What nearly came counts half.
    pub fn percent(&self) -> u32 {
        let all = u32::try_from(self.parts.len()).unwrap_or(u32::MAX);
        let came = 2 * self.count(GymOutcome::Came) + self.count(GymOutcome::Nearly);
        (came * 50).checked_div(all).unwrap_or(0)
    }
}

/// What came of every part of a line when this was understood.
pub(super) fn judge(line: &str, said: &str) -> Judged {
    let parts = parts(line);
    let wanted: Vec<&str> = parts
        .iter()
        .flat_map(|part| part.words.iter().map(String::as_str))
        .collect();
    let said: Vec<String> = said
        .unicode_words()
        .map(matching_view)
        .filter(|word| !word.is_empty())
        .collect();
    let mut alike = alike(&wanted, &said).into_iter();
    let parts = parts.into_iter().map(|part| {
        let words: Vec<f64> = alike.by_ref().take(part.words.len()).collect();
        let good = words.iter().filter(|alike| **alike >= NEARLY).count();
        let outcome = if words.iter().all(|alike| *alike >= 1.0) {
            GymOutcome::Came
        } else if good * 2 >= words.len() {
            GymOutcome::Nearly
        } else {
            GymOutcome::Missed
        };
        let close = words.iter().filter(|alike| **alike >= NEARLY);
        Judgement {
            outcome,
            came: close.sum::<f64>() / words.len() as f64,
        }
    });
    Judged {
        parts: parts.collect(),
    }
}

#[derive(Clone, Copy)]
enum Step {
    /// One word for one word.
    Same(f64),
    /// One of the line was written down as two.
    Apart(f64),
    /// Two of the line were written down as one.
    Joined(f64),
    Missing,
    Extra,
}

/// How much alike one word is to two that follow one another, where those are the same word in two pieces.
fn together(one: &str, two: [&str; 2]) -> Option<f64> {
    let alike = similarity(one, &two.concat());
    let alone = two.into_iter().map(|part| similarity(one, part));
    (alike >= TOGETHER && alone.into_iter().all(|alone| alone < alike)).then_some(alike)
}

/// How much alike every word of the line is to what was said in its place, from 0 to 1. Whatever was said besides, such as
/// a word that was begun twice, takes nothing away.
fn alike(wanted: &[&str], said: &[String]) -> Vec<f64> {
    let (rows, columns) = (wanted.len(), said.len());
    let mut costs = vec![vec![0.0_f64; columns + 1]; rows + 1];
    let mut steps = vec![vec![Step::Extra; columns + 1]; rows + 1];
    for row in 0..=rows {
        for column in 0..=columns {
            if row == 0 && column == 0 {
                continue;
            }
            let mut best = (f64::INFINITY, Step::Extra);
            let mut offer = |cost: f64, step: Step| {
                if cost < best.0 - 1e-9 {
                    best = (cost, step);
                }
            };
            if row > 0 && column > 0 {
                let alike = similarity(wanted[row - 1], &said[column - 1]);
                offer(costs[row - 1][column - 1] + 1.0 - alike, Step::Same(alike));
            }
            if row > 0 && column > 1 {
                let two = [said[column - 2].as_str(), said[column - 1].as_str()];
                if let Some(alike) = together(wanted[row - 1], two) {
                    offer(costs[row - 1][column - 2] + 1.0 - alike, Step::Apart(alike));
                }
            }
            if row > 1 && column > 0 {
                let two = [wanted[row - 2], wanted[row - 1]];
                if let Some(alike) = together(&said[column - 1], two) {
                    let cost = costs[row - 2][column - 1] + 2.0 * (1.0 - alike);
                    offer(cost, Step::Joined(alike));
                }
            }
            if row > 0 {
                offer(costs[row - 1][column] + 1.0, Step::Missing);
            }
            if column > 0 {
                offer(costs[row][column - 1] + 1.0, Step::Extra);
            }
            (costs[row][column], steps[row][column]) = best;
        }
    }
    let mut result = vec![0.0; rows];
    let (mut row, mut column) = (rows, columns);
    while row > 0 || column > 0 {
        match steps[row][column] {
            Step::Same(alike) => {
                result[row - 1] = alike;
                (row, column) = (row - 1, column - 1);
            }
            Step::Apart(alike) => {
                result[row - 1] = alike;
                (row, column) = (row - 1, column - 2);
            }
            Step::Joined(alike) => {
                result[row - 1] = alike;
                result[row - 2] = alike;
                (row, column) = (row - 2, column - 1);
            }
            Step::Missing => row -= 1,
            Step::Extra => column -= 1,
        }
    }
    result
}

#[cfg(test)]
mod tests {
    use super::GymOutcome::{Came, Missed, Nearly};
    use super::*;

    fn pieces(line: &str) -> Vec<&str> {
        parts(line)
            .iter()
            .map(|part| &line[part.start..part.end])
            .collect()
    }

    fn outcomes(line: &str, said: &str) -> Vec<GymOutcome> {
        let judged = judge(line, said);
        judged.outcomes()
    }

    #[test]
    fn a_line_has_as_many_parts_as_words_in_any_script() {
        for (line, apart) in [
            (
                "¿Tú también puedes verla?",
                vec!["Tú", "también", "puedes", "verla"],
            ),
            ("بِدِّي قَهْوِة، لَوْ سَمَحْت.", vec!["بِدِّي", "قَهْوِة", "لَوْ", "سَمَحْت"]),
            ("C’est l’amie de Zoé.", vec!["C’est", "l’amie", "de", "Zoé"]),
            // No spaces, so two signs at a time.
            ("你想喝咖啡吗？", vec!["你想", "喝咖", "啡吗"]),
            ("我们走吧！", vec!["我们", "走吧"]),
            ("好吃，谢谢你。", vec!["好吃", "谢谢你"]),
            // One word of a script with spaces is never put together with the next.
            ("A o E", vec!["A", "o", "E"]),
            (" … ¡! ", vec![]),
        ] {
            assert_eq!(pieces(line), apart, "{line}");
        }
        // Whatever a reader counts as one sign stays whole.
        for piece in pieces("คุณอยากดื่มกาแฟไหม") {
            assert!(piece.graphemes(true).count() >= 2, "{piece}");
        }
    }

    #[test]
    fn every_word_is_judged_by_itself() {
        let line = "Mi tienda ya está abierta para todos.";
        let all = |outcome| vec![outcome; 7];
        assert_eq!(
            outcomes(line, "mi tienda ya esta abierta para todos"),
            all(Came)
        );
        assert_eq!(outcomes(line, ""), all(Missed));
        assert_eq!(
            outcomes(line, "Mi tienda está abierto para todos"),
            [Came, Came, Missed, Came, Nearly, Came, Came]
        );
        // What was begun twice or said besides takes nothing away.
        assert_eq!(
            outcomes(line, "Mi, eh, mi tienda ya está abierta para todos, sí"),
            all(Came)
        );
        assert_eq!(judge(line, "tienda abierta").percent(), 28);
    }

    #[test]
    fn words_that_run_together_or_fall_apart_are_still_the_same() {
        assert_eq!(
            outcomes("Pan, por favor.", "pan porfavor"),
            [Came, Came, Came]
        );
        assert_eq!(outcomes("والقهوة جاهزة", "و القهوة جاهزة"), [Came, Came]);
        assert_eq!(
            outcomes("Das Wohnzimmer ist hell.", "das Wohn Zimmer ist hell"),
            [Came; 4]
        );
        // Two words that have nothing to do with it are not taken for one of the line.
        assert_eq!(outcomes("La cena", "la casa blanca"), [Came, Missed]);
        // A long word does not bring a short one along, neither one that was not said nor one that was said besides.
        assert_eq!(
            outcomes("El martillo. La campana.", "el martillo"),
            [Came, Came, Missed, Missed]
        );
        assert_eq!(
            outcomes("Quiero supermercados.", "quiero los supermercados"),
            [Came, Came]
        );
    }

    #[test]
    fn scripts_without_spaces_are_judged_sign_by_sign() {
        let line = "你想喝咖啡吗？";
        assert_eq!(outcomes(line, "你想喝咖啡吗"), [Came; 3]);
        // The rest does not shift when one sign is missing.
        assert_eq!(outcomes(line, "想喝咖啡吗"), [Nearly, Came, Came]);
        assert_eq!(outcomes(line, "你想喝茶吗"), [Came, Nearly, Nearly]);
        assert_eq!(judge(line, "你想喝咖啡吗").percent(), 100);
    }
}
