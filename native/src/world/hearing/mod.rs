//! What a message does. The app knows everything that can come of one at that moment: whom the learner
//! talks with, what can be had there, what they have with them, what they have just been asked. All of
//! that is laid out as questions (`questions`), and a small decision model says which of it the message
//! does. What follows from its answers is settled here (`outcome`), by the same rules every time.
//!
//! Nothing is known here about any language. Something new that can be done by saying it needs its
//! question, a line for whoever answers, and what it changes in the world (`deeds`).
use super::deeds::{Deed, Ware};
use crate::ai::decisions::Questions;
use crate::configuration::hearing::HearingEnough;
use serde::{Deserialize, Serialize};

mod outcome;
mod questions;
pub(crate) mod record;
#[cfg(test)]
pub(crate) mod tests;

pub(super) use questions::Circumstances;

/// What whoever judges a message has to know. The questions go by these names.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Scene {
    pub setting: String,
    /// What was said before that, oldest first.
    pub earlier: Vec<String>,
    pub villager_says: String,
    pub message: String,
    pub with_the_learner: Vec<String>,
    pub to_be_had_here: Vec<String>,
}

/// Something that was said back to the learner a moment ago, and waits for a yes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Pending {
    pub kind: Waiting,
    pub item: String,
    pub price: Option<u32>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Waiting {
    /// Whether something in the bag is for whoever has seen it.
    Offer,
    /// Whether the learner takes something at its price.
    Request,
}

/// What the learner can decide with the message.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Deciding {
    pub wish: String,
    pub options: Vec<String>,
}

/// What can follow from the answers.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Reach {
    /// What the learner has with them, one entry for each kind of thing.
    pub bag: Vec<String>,
    /// Other things there are, which they have not.
    pub missing: Vec<String>,
    pub wares: Vec<Ware>,
    /// What the learner has been served at this visit.
    pub served: Vec<String>,
    pub pending: Vec<Pending>,
    pub deciding: Option<Deciding>,
    pub coins: i64,
    /// Nothing stands between the two of them.
    pub reachable: bool,
    /// Something in the bag has come up already, and nobody asks twice whether it is for them.
    pub offered: bool,
    pub enough: HearingEnough,
}

/// Everything that decides what a message does, as it was when it was said.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Moment {
    pub scene: Scene,
    pub questions: Questions,
    pub reach: Reach,
}

/// How the talk goes on after a message.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Turn {
    /// The learner has answered, or said something of their own.
    Answered,
    /// They have only asked something.
    Asked,
    /// They have not understood.
    Lost,
    /// They have not decided what they were asked to.
    Undecided,
    /// They have done something, and that comes first.
    Done,
    /// They would like to have something, and hear what it costs.
    Request,
    /// They have shown something, and are asked whether it is for whoever saw it.
    Offer,
    /// They are leaving.
    Leaving,
}

impl Turn {
    pub const ALL: [Self; 8] = [
        Self::Answered,
        Self::Asked,
        Self::Lost,
        Self::Undecided,
        Self::Done,
        Self::Request,
        Self::Offer,
        Self::Leaving,
    ];

    /// Whether the villager has gone on with their next line. Nobody waits to hear what a message does before they
    /// answer it, so that is what they do, unless the message is one that they leave everything else for: those stand
    /// in the list that `choose` introduces in prompts/conversation/visit.yaml, before the last of it.
    pub fn goes_on(self) -> bool {
        matches!(self, Self::Answered | Self::Asked | Self::Done)
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Answered => "answered",
            Self::Asked => "asked",
            Self::Lost => "lost",
            Self::Undecided => "undecided",
            Self::Done => "done",
            Self::Request => "request",
            Self::Offer => "offer",
            Self::Leaving => "leaving",
        }
    }

    pub fn parse(raw: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|turn| turn.as_str() == raw)
    }
}

/// What the learner has decided with a message.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Decided {
    pub wish: String,
    pub option: String,
    /// They named more than one, and there is room for one only.
    pub several: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Price {
    pub item: String,
    pub price: u32,
}

/// What a message turned out to do.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Heard {
    pub turn: Turn,
    pub deeds: Vec<Deed>,
    /// What is served here and they have asked the price of.
    pub prices: Vec<Price>,
    pub decided: Option<Decided>,
    /// There is a question in it that wants an answer.
    pub asks: bool,
    /// The coins that are left after it.
    pub coins: i64,
    /// The version of the model that judged it.
    pub model: String,
}
