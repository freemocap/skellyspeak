//! For somebody who answers without speaking and without writing a line of their own: four lines to pick
//! from (`picks`), or words that lie in front of them, can be turned to every form they have, and are put
//! together (`words`). The model that plays the partner writes both for one message (`moment`), and none
//! of it is shown before it has been made sure of. It is never evidence of anything about the learner.
pub mod graph;
pub(crate) mod moment;
pub(crate) mod picks;
#[cfg(test)]
mod tests;
mod text;
pub(crate) mod words;

pub use picks::made::{LineToPick, LinesToPick};
pub use words::{LineIdea, LineMarks, WordForm, WordForms, WordKind, WordToBuild, WordsToBuild};

use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// Which of the two is wanted.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum AnswerLines {
    Pick,
    Build,
}

impl AnswerLines {
    pub const ALL: [Self; 2] = [Self::Pick, Self::Build];

    /// Where they are kept with the message they answer.
    pub fn field(self) -> &'static str {
        match self {
            Self::Pick => "linesToPick",
            Self::Build => "wordsToBuild",
        }
    }
}
