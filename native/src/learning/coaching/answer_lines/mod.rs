//! Lines for somebody who answers without speaking and without writing one of their own: four to pick
//! from, or two that lie in front of them in pieces, to be put together. The model that plays the
//! partner writes them (`asked`), and none of it is shown before it has been made sure of: what a line
//! to pick does is for a decision model to say, and pieces have to make up their line (`made`).
//! They are written for one message, and are never evidence of anything about the learner.
pub(crate) mod asked;
mod cut;
pub mod graph;
pub(crate) mod made;
#[cfg(test)]
mod tests;

pub use made::{LinePiece, LineToBuild, LineToPick, LinesToBuild, LinesToPick, WordForm};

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

    /// Where the lines are kept with the message they answer.
    pub fn field(self) -> &'static str {
        match self {
            Self::Pick => "linesToPick",
            Self::Build => "linesToBuild",
        }
    }
}
