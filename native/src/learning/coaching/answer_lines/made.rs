//! What comes back, and what is made of it. A line that does not hold up is left out; what is shown is
//! the rest, in an order that gives nothing away.
use super::{
    asked::{ASKS, Asked},
    cut,
};
use crate::ai::{decisions, transport::provider};
use crate::configuration::lines::{LineEnough, label};
use crate::drill::comparison::matching_view;
use crate::model::{AppError, ErrorCode, Result};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sha2::{Digest, Sha256};
use std::collections::BTreeSet;
use ts_rs::TS;

/// Longer than anybody would read before choosing, or press together.
const LINE: usize = 300;
const PIECE: usize = 80;
const PIECES: usize = 12;
/// As many other forms as fit beside each other on a phone.
const OTHERS: usize = 2;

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

/// Another form of a word, which would be wrong where the word stands.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WordForm {
    pub text: String,
    pub romanized: Option<String>,
    pub meaning: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LinePiece {
    pub text: String,
    pub romanized: Option<String>,
    pub meaning: String,
    /// What follows it in its line stands right beside it, without a space.
    pub glued: bool,
    pub others: Vec<WordForm>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LineToBuild {
    /// The whole line, with its marks.
    pub text: String,
    pub romanized: Option<String>,
    pub meaning: String,
    pub pieces: Vec<LinePiece>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LinesToBuild {
    /// The language puts spaces between its words.
    pub spaced: bool,
    pub lines: Vec<LineToBuild>,
}

fn unusable(path: &str, expected: &str) -> AppError {
    AppError::new(
        ErrorCode::Validation,
        "The lines to answer with could not be used.",
    )
    .with_diagnostics(json!({
        "validation": {"stage": "answer_lines", "path": path, "expected": expected}
    }))
}

fn decoded<T: serde::de::DeserializeOwned>(completion: &provider::Completion) -> Result<T> {
    if completion.finish_reason == "error" {
        return Err(unusable("$", "a complete answer"));
    }
    serde_json::from_str(&completion.text).map_err(|cause| {
        crate::diagnostics::response::json_context(
            &cause,
            "answer_lines",
            unusable("$", "lines in the asked form"),
        )
    })
}

/// A text as it is shown, if there is something in it and not too much.
fn shown(text: &str, at_most: usize) -> Option<String> {
    let text = text.trim();
    let fits = (1..=at_most).contains(&text.chars().count()) && !text.contains(['\0', '\n']);
    fits.then(|| text.to_owned())
}

/// A line with a place for the learner to fill in has one mark for it, however it was put, and nothing
/// after it where it stands at the end.
fn open(text: &str) -> String {
    let marked = text.replace("...", "…");
    let Some((before, after)) = marked.split_once('…') else {
        return marked;
    };
    let after = after.trim_start_matches(['…', '.']);
    let said = after.contains(char::is_alphanumeric);
    format!("{before}…{}", if said { after } else { "" })
}

fn romanized(text: Option<&String>, at_most: usize) -> Option<String> {
    text.and_then(|text| shown(text, at_most))
}

// ── To pick from ───────────────────────────────────────────────────────────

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
pub(super) fn drafted(completion: &provider::Completion, said: &str) -> Result<Vec<Drafted>> {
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
            romanized: romanized(latin.as_ref(), LINE).map(|latin| open(&latin)),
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
fn mixed<T>(lines: &mut [T], message: &str, text: impl Fn(&T) -> &str) {
    lines.sort_by_cached_key(|line| {
        let mut hash = Sha256::new();
        hash.update(message.as_bytes());
        hash.update([0]);
        hash.update(text(line).as_bytes());
        hash.finalize().to_vec()
    });
}

/// What is shown to pick from. A line does what it was written to do, unless the decision model says
/// otherwise; one that nobody can be sure of is left out, and so is one the model would not judge.
pub(super) fn judged(
    drafted: Vec<Drafted>,
    answers: &decisions::Answers,
    enough: LineEnough,
    message: &str,
) -> Result<LinesToPick> {
    let judged = drafted.into_iter().enumerate().filter_map(|(nth, line)| {
        let answer = answers.get(&Asked::question(nth))?.as_ref()?;
        let likely = answer.of(label::ANSWERS);
        let instead = match line.instead {
            None if likely >= enough.answers => None,
            Some(_) if likely >= enough.answers_after_all => None,
            Some(instead) if likely < enough.answers => Some(instead),
            _ => return None,
        };
        Some(LineToPick {
            text: line.text,
            romanized: line.romanized,
            meaning: line.meaning,
            answers: instead.is_none(),
            instead,
        })
    });
    let mut lines: Vec<_> = judged.collect();
    if !lines.iter().any(|line| line.answers) {
        return Err(unusable("lines", "at least one line that answers"));
    }
    mixed(&mut lines, message, |line| &line.text);
    Ok(LinesToPick { lines })
}

// ── To build with ──────────────────────────────────────────────────────────

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
struct WrittenForm {
    form: String,
    #[serde(default)]
    romanized: Option<String>,
    meaning: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
struct WrittenPiece {
    form: String,
    #[serde(default)]
    romanized: Option<String>,
    meaning: String,
    others: Vec<WrittenForm>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
struct WrittenLine {
    line: String,
    #[serde(default)]
    romanized: Option<String>,
    meaning: String,
    pieces: Vec<WrittenPiece>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
struct WrittenBuild {
    lines: Vec<WrittenLine>,
}

/// The other forms of a word: each once, and none that is the word itself.
fn others(word: &str, written: Vec<WrittenForm>) -> Vec<WordForm> {
    let mut seen = BTreeSet::from([word.to_lowercase()]);
    written
        .into_iter()
        .filter_map(|form| {
            let text = shown(&form.form, PIECE)?;
            let meaning = shown(&form.meaning, PIECE)?;
            seen.insert(text.to_lowercase()).then(|| WordForm {
                romanized: romanized(form.romanized.as_ref(), PIECE),
                text,
                meaning,
            })
        })
        .take(OTHERS)
        .collect()
}

fn line(written: WrittenLine) -> Option<LineToBuild> {
    let text = shown(&written.line, LINE)?;
    let words: Vec<_> = written
        .pieces
        .iter()
        .map(|piece| piece.form.as_str())
        .collect();
    let glued = cut::joints(&text, &words).filter(|_| words.len() <= PIECES)?;
    let pieces = written
        .pieces
        .into_iter()
        .zip(glued)
        .map(|(piece, glued)| {
            let text = shown(&piece.form, PIECE)?;
            Some(LinePiece {
                romanized: romanized(piece.romanized.as_ref(), PIECE),
                meaning: shown(&piece.meaning, PIECE)?,
                others: others(&text, piece.others),
                text,
                glued,
            })
        })
        .collect::<Option<Vec<_>>>()?;
    Some(LineToBuild {
        romanized: romanized(written.romanized.as_ref(), LINE),
        meaning: shown(&written.meaning, LINE)?,
        text,
        pieces,
    })
}

/// The lines whose pieces make them up. One is enough to build with.
pub(super) fn pieces(
    completion: &provider::Completion,
    asked: &Asked,
    message: &str,
) -> Result<LinesToBuild> {
    let written: WrittenBuild = decoded(completion)?;
    let mut lines: Vec<_> = written.lines.into_iter().filter_map(line).collect();
    if lines.is_empty() {
        return Err(unusable(
            "lines[].pieces",
            "pieces that make up their line, with nothing left out",
        ));
    }
    mixed(&mut lines, message, |line| &line.text);
    lines.truncate(ASKS);
    Ok(LinesToBuild {
        spaced: asked.spaced,
        lines,
    })
}
