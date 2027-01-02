//! What comes back, and what is made of it. A line that does not hold up is left out; what is shown is
//! the rest, in an order that gives nothing away.
use super::super::text::{decoded, open, shown, unusable};
use super::Asked;
use crate::ai::{decisions, transport::provider};
use crate::configuration::lines::{LineEnough, label};
use crate::drill::comparison::matching_view;
use crate::model::Result;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeSet;
use ts_rs::TS;

/// Longer than anybody would read before choosing.
const LINE: usize = 300;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LineToPick {
    pub text: String,
    /// The same in Latin letters, where the language is written in others.
    pub romanized: Option<String>,
    pub meaning: String,
    /// It answers what has just been said.
    pub answers: bool,
    /// Which question it answers instead, for one that does not.
    pub instead: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LinesToPick {
    pub lines: Vec<LineToPick>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
struct WrittenFitting {
    line: String,
    #[serde(default)]
    romanized: Option<String>,
    meaning: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
struct WrittenOther {
    answers_instead: String,
    line: String,
    #[serde(default)]
    romanized: Option<String>,
    meaning: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
struct WrittenPick {
    fitting: Vec<WrittenFitting>,
    not_fitting: Vec<WrittenOther>,
}

/// A line before it is known what it does, with the question it was meant to answer instead.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Drafted {
    pub text: String,
    pub romanized: Option<String>,
    pub meaning: String,
    pub instead: Option<String>,
}

/// The lines that were written to pick from. The same line twice is one.
pub(crate) fn drafted(completion: &provider::Completion, said: &str) -> Result<Vec<Drafted>> {
    let written: WrittenPick = decoded(completion)?;
    let fitting = written
        .fitting
        .into_iter()
        .map(|line| (line.line, line.romanized, line.meaning, None));
    let others = written.not_fitting.into_iter().map(|line| {
        (
            line.line,
            line.romanized,
            line.meaning,
            Some(line.answers_instead),
        )
    });
    let mut seen = BTreeSet::from([matching_view(said)]);
    let mut lines = Vec::new();
    for (text, latin, meaning, instead) in fitting.chain(others) {
        let (Some(text), Some(meaning)) = (shown(&text, LINE), shown(&meaning, LINE)) else {
            continue;
        };
        let view = matching_view(&text);
        if view.is_empty() || !seen.insert(view) {
            continue;
        }
        lines.push(Drafted {
            romanized: latin
                .and_then(|latin| shown(&latin, LINE))
                .map(|latin| open(&latin)),
            text: open(&text),
            meaning,
            instead: instead.and_then(|instead| shown(&instead, LINE)),
        });
    }
    if lines.is_empty() {
        return Err(unusable("fitting", "at least one line"));
    }
    Ok(lines)
}

/// The same order every time for the same message, and one that says nothing about the lines.
fn mixed(lines: &mut [LineToPick], message: &str) {
    lines.sort_by_cached_key(|line| {
        let mut hash = Sha256::new();
        hash.update(message.as_bytes());
        hash.update([0]);
        hash.update(line.text.as_bytes());
        hash.finalize().to_vec()
    });
}

/// What is shown to pick from. A line does what it was written to do, unless the decision model says
/// otherwise; one that nobody can be sure of is left out, and so is one the model would not judge.
/// When the decision model rejects every candidate (for example on an open-ended declarative reply),
/// degrade gracefully to the writer's drafted fitting lines rather than failing the Pick panel.
pub(crate) fn judged(
    drafted: Vec<Drafted>,
    answers: &decisions::Answers,
    enough: LineEnough,
    message: &str,
) -> Result<LinesToPick> {
    let mut lines: Vec<_> = drafted
        .iter()
        .enumerate()
        .filter_map(|(nth, line)| {
            let answer = answers.get(&Asked::question(nth))?.as_ref()?;
            let likely = answer.of(label::ANSWERS);
            let instead = match &line.instead {
                None if likely >= enough.answers => None,
                Some(_) if likely >= enough.answers_after_all => None,
                Some(instead) if likely < enough.answers => Some(instead.clone()),
                _ => return None,
            };
            Some(LineToPick {
                text: line.text.clone(),
                romanized: line.romanized.clone(),
                meaning: line.meaning.clone(),
                answers: instead.is_none(),
                instead,
            })
        })
        .collect();
    if !lines.iter().any(|line| line.answers) {
        let mut fallback: Vec<_> = drafted
            .into_iter()
            .filter(|line| line.instead.is_none())
            .map(|line| LineToPick {
                text: line.text,
                romanized: line.romanized,
                meaning: line.meaning,
                answers: true,
                instead: None,
            })
            .collect();
        if fallback.is_empty() {
            return Err(unusable("lines", "at least one line that answers"));
        }
        // Keep any cleanly judged distractors alongside the recovered fitting lines.
        let kept_texts: BTreeSet<String> = fallback
            .iter()
            .map(|line| matching_view(&line.text))
            .collect();
        for distractor in lines.into_iter().filter(|line| !line.answers) {
            if !kept_texts.contains(&matching_view(&distractor.text)) {
                fallback.push(distractor);
            }
        }
        lines = fallback;
    }
    mixed(&mut lines, message);
    Ok(LinesToPick { lines })
}
