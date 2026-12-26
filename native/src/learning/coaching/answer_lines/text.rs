//! How far what a writer sent can be used.
use crate::ai::transport::provider;
use crate::model::{AppError, ErrorCode, Result};
use serde_json::json;

pub(super) fn unusable(path: &str, expected: &str) -> AppError {
    AppError::new(
        ErrorCode::Validation,
        "What was written to answer with could not be used.",
    )
    .with_diagnostics(json!({
        "validation": {"stage": "answer_lines", "path": path, "expected": expected}
    }))
}

pub(super) fn decoded<T: serde::de::DeserializeOwned>(
    completion: &provider::Completion,
) -> Result<T> {
    if completion.finish_reason == "error" {
        return Err(unusable("$", "a complete answer"));
    }
    serde_json::from_str(&completion.text).map_err(|cause| {
        crate::diagnostics::response::json_context(
            &cause,
            "answer_lines",
            unusable("$", "an answer in the asked form"),
        )
    })
}

/// A text as it is shown, if there is something in it and not too much.
pub(super) fn shown(text: &str, at_most: usize) -> Option<String> {
    let text = text.trim();
    let fits = (1..=at_most).contains(&text.chars().count()) && !text.contains(['\0', '\n']);
    fits.then(|| text.to_owned())
}

/// A line with a place for the learner to fill in has one mark for it, however it was put, and nothing
/// after it where it stands at the end. A comma or a full stop never has a space before it.
pub(super) fn open(text: &str) -> String {
    let marked = text.replace("...", "…");
    let marked = marked.replace(" ,", ",").replace(" .", ".");
    let Some((before, after)) = marked.split_once('…') else {
        return marked;
    };
    let after = after.trim_start_matches(['…', '.']);
    let said = after.contains(char::is_alphanumeric);
    format!("{before}…{}", if said { after } else { "" })
}
