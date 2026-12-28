//! How somebody's place in a language moves with how their talks go. Arithmetic only: no storage, no language,
//! no screen. No single message moves anything, and nothing moves in the middle of a talk. So many talks that
//! went well take a step forward, and so many in which more went wrong than right take one back; how many is the
//! learner's to set [@levitt1971]. Help is never counted against anybody.

use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// Following a language and speaking it are two abilities, and each moves on its own.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(rename = "PacingSide")]
pub enum Side {
    Understanding,
    Speaking,
}

impl Side {
    pub(crate) const BOTH: [Self; 2] = [Self::Understanding, Self::Speaking];

    pub(crate) const fn key(self) -> &'static str {
        match self {
            Self::Understanding => "understanding",
            Self::Speaking => "speaking",
        }
    }

    /// The highest step: five levels of talk, three ways of asking.
    pub(crate) const fn top(self) -> u8 {
        match self {
            Self::Understanding => 4,
            Self::Speaking => 2,
        }
    }
}

/// What a message showed on one side.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Shown {
    Good,
    Hard,
    /// Something has helped, or nobody can tell. It says nothing about how hard that was.
    Nothing,
}

/// How a talk went on one side.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Went {
    Well,
    Badly,
    Neither,
}

/// Fewer messages than this say nothing about a talk.
const LEAST: u32 = 2;

/// What the messages of one talk have shown on one side.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) struct Tally {
    pub good: u32,
    pub hard: u32,
    pub nothing: u32,
    /// Ready-made phrasebook/coach turns counted within `nothing` (used for Speaking offer).
    pub ready_used: u32,
    /// Among the good ones was a whole sentence of their own.
    pub whole: bool,
}

impl Tally {
    pub(crate) fn add(&mut self, shown: Shown, whole: bool, ready_used: bool) {
        match shown {
            Shown::Good => {
                self.good += 1;
                self.whole |= whole;
            }
            Shown::Hard => self.hard += 1,
            Shown::Nothing => {
                self.nothing += 1;
                if ready_used {
                    self.ready_used += 1;
                }
            }
        }
    }

    /// It went well when nothing in it went wrong, and at least half of it without help. It went badly when more
    /// went wrong than right.
    pub(crate) const fn went(self) -> Went {
        if self.hard >= LEAST && self.hard > self.good {
            Went::Badly
        } else if self.hard == 0 && self.good >= LEAST && self.good >= self.nothing {
            Went::Well
        } else {
            Went::Neither
        }
    }
}

/// So many talks in a row are worth a step, one way and the other.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct Enough {
    pub up: u8,
    pub down: u8,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct Place {
    pub step: u8,
    /// Talks that went well, one after the other, since they came to this step.
    pub well: u8,
    /// They have said that this is their step, or talks have shown it. Until then it is a guess.
    pub found: bool,
    /// How much easier the talk going on is than where they stand.
    pub below: u8,
}

impl Place {
    pub(crate) const fn at(step: u8) -> Self {
        Self {
            step,
            well: 0,
            found: false,
            below: 0,
        }
    }

    /// The step that messages are written at.
    pub(crate) const fn now(self) -> u8 {
        self.step.saturating_sub(self.below)
    }

    /// After a long time away the first talk is easier than where they stand.
    pub(crate) fn begin(self, easier: u8) -> Self {
        Self {
            below: easier.min(self.step),
            ..self
        }
    }

    /// Where they stand after all the talks that were held at this step, the oldest first. However many there are, it
    /// is one step at most. While their place is still a guess, one talk with a whole sentence is enough to go on.
    pub(crate) fn after(
        self,
        side: Side,
        talks: impl IntoIterator<Item = Tally>,
        enough: Enough,
        guess: bool,
    ) -> Self {
        let (mut well, mut badly, mut whole) = (0u8, 0u8, false);
        for talk in talks {
            match talk.went() {
                Went::Well => (well, badly, whole) = (well.saturating_add(1), 0, talk.whole),
                Went::Badly => (well, badly, whole) = (0, badly.saturating_add(1), false),
                Went::Neither => {}
            }
        }
        // Nothing is harder than the hardest, so there is nothing to count toward either.
        if self.step >= side.top() {
            well = 0;
        }
        if well >= enough.up || (well > 0 && guess && whole) {
            Self {
                step: self.step + 1,
                well: 0,
                ..self
            }
        } else if badly >= enough.down || (badly > 0 && guess) {
            Self {
                step: self.step.saturating_sub(1),
                well: 0,
                found: true,
                ..self
            }
        } else {
            Self {
                well,
                found: self.found || badly > 0,
                ..self
            }
        }
    }
}
