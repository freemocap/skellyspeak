//! What one message shows about each side. Only this decides what counts; the rule decides what follows
//! from it.
//!
//! Light targeted word lookup (~1 word in 10) is productive vocabulary acquisition and stays completely
//! free, preserving upward credit [@nation2006; @vanzeeland_schmitt2013; @yanagisawa_webb_uchihara2020].
//! Moderate lookups (10–25%) and permanent subtitles count as assisted (no upward credit, never a drop).
//! Heavy comprehension signals—pressing "I do not understand", revealing a full per-message translation,
//! toggling all inline word glosses, or looking up >=25% of a message (min 3 words)—mark turn-level strain
//! [@laufer_hulstijn2001; @frommel_et_al2018], buffered at the talk level so one occasional lookup never drops.
use super::rule::Shown;
use serde::{Deserialize, Serialize};
use ts_rs::TS;
use unicode_segmentation::UnicodeSegmentation;

/// Lookup density thresholds from `behavioral-shaping.yaml`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct LookupPolicy {
    pub free_min_units: u32,
    pub free_max_percent: u8,
    pub heavy_min_words: u32,
    pub heavy_min_percent: u8,
}

impl Default for LookupPolicy {
    fn default() -> Self {
        Self {
            free_min_units: 4,
            free_max_percent: 10,
            heavy_min_words: 3,
            heavy_min_percent: 25,
        }
    }
}

impl LookupPolicy {
    /// How many distinct looked-up words remain completely free for a message of `units` lexical units.
    pub(crate) const fn free_cap(self, units: u32) -> u32 {
        if units < self.free_min_units {
            0
        } else {
            let scaled = units.saturating_mul(self.free_max_percent as u32) / 100;
            if scaled == 0 { 1 } else { scaled }
        }
    }

    /// Whether `looked_up` words out of `units` crosses the heavy-lookup comprehension strain threshold.
    pub(crate) const fn is_heavy(self, looked_up: u32, units: u32) -> bool {
        if looked_up < self.heavy_min_words || units == 0 {
            return false;
        }
        looked_up.saturating_mul(100) >= units.saturating_mul(self.heavy_min_percent as u32)
    }
}

/// What was special about a message. Written down with every one of them.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(rename = "PacingCause")]
pub enum Cause {
    /// They answered in their own words, and were understood (including within free lookup allowance).
    Answered,
    /// The same with a whole sentence.
    WholeSentence,
    /// They said that they did not understand.
    Lost,
    /// They looked up more than the free allowance, below heavy strain.
    LookedUp,
    /// They read the per-message full translation.
    Translated,
    /// They toggled all inline word glosses on that message.
    AllWords,
    /// They looked up a high share of the message (>=25%, min 3 words).
    HeavyLookup,
    /// They first picked a line that does not answer.
    Missed,
    /// Nobody could make out what they said.
    NotMadeOut,
    /// They looked up a word or so. Legacy cause retained for historical saves.
    FewWords,
    /// The words were built or picked from given lines, showing nothing of own-word speaking.
    Given,
    /// A ready-made phrasebook or coach line was used.
    ReadyUsed,
    /// Translations are shown with every message, so nobody can tell.
    AlwaysTranslated,
    /// A talk began.
    Began,
    /// They put it there themselves.
    Chosen,
}

impl Cause {
    pub(crate) const ALL: [Self; 15] = [
        Self::Answered,
        Self::WholeSentence,
        Self::Lost,
        Self::LookedUp,
        Self::Translated,
        Self::AllWords,
        Self::HeavyLookup,
        Self::Missed,
        Self::NotMadeOut,
        Self::FewWords,
        Self::Given,
        Self::ReadyUsed,
        Self::AlwaysTranslated,
        Self::Began,
        Self::Chosen,
    ];

    pub(crate) const fn key(self) -> &'static str {
        match self {
            Self::Answered => "answered",
            Self::WholeSentence => "whole_sentence",
            Self::Lost => "lost",
            Self::LookedUp => "looked_up",
            Self::Translated => "translated",
            Self::AllWords => "all_words",
            Self::HeavyLookup => "heavy_lookup",
            Self::Missed => "missed",
            Self::NotMadeOut => "not_made_out",
            Self::FewWords => "few_words",
            Self::Given => "given",
            Self::ReadyUsed => "ready_used",
            Self::AlwaysTranslated => "always_translated",
            Self::Began => "began",
            Self::Chosen => "chosen",
        }
    }

    pub(crate) fn parse(raw: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|cause| cause.key() == raw)
    }

    /// What a message with this on record has shown. Nothing where it is not about a message.
    pub(crate) const fn shown(self) -> Option<Shown> {
        match self {
            Self::Answered | Self::WholeSentence => Some(Shown::Good),
            Self::Lost
            | Self::Translated
            | Self::AllWords
            | Self::HeavyLookup
            | Self::Missed
            | Self::NotMadeOut => Some(Shown::Hard),
            Self::LookedUp
            | Self::FewWords
            | Self::Given
            | Self::ReadyUsed
            | Self::AlwaysTranslated => Some(Shown::Nothing),
            Self::Began | Self::Chosen => None,
        }
    }
}

/// Whose words a message is made of.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) enum Words {
    #[default]
    Own,
    /// Put together out of words that were given, or picked among lines that were.
    Chosen,
    /// One of the sentences that are always there, or an idea from the coach.
    Ready,
}

#[derive(Clone, Copy, Debug, Default)]
pub(crate) struct Message {
    pub words: Words,
    /// Lines that did not answer anything were picked before.
    pub missed: bool,
    /// How many distinct words were looked up in what had just been said.
    pub looked_up: u32,
    /// Total interactive lexical units in that villager message.
    pub units: u32,
    /// Whether the learner explicitly revealed the full L1 translation of that message.
    pub translated: bool,
    /// Whether the learner explicitly toggled all inline word glosses on that message.
    pub all_words: bool,
    /// Translations are shown without asking for them.
    pub always_translated: bool,
    /// They said that they did not understand.
    pub lost: bool,
    /// Whether it could be made out; `None` where nobody can tell.
    pub made_out: Option<bool>,
}

/// How well somebody has followed. Nothing where nobody can tell.
pub(crate) const fn understanding(said: &Message, policy: LookupPolicy) -> Option<Cause> {
    if said.lost {
        return Some(Cause::Lost);
    }
    if said.missed {
        return Some(Cause::Missed);
    }
    if said.translated {
        return Some(Cause::Translated);
    }
    if said.all_words {
        return Some(Cause::AllWords);
    }
    if policy.is_heavy(said.looked_up, said.units) {
        return Some(Cause::HeavyLookup);
    }
    if said.looked_up > policy.free_cap(said.units) {
        return Some(Cause::LookedUp);
    }
    if said.always_translated {
        return Some(Cause::AlwaysTranslated);
    }
    match (said.words, said.made_out) {
        (Words::Ready, _) => Some(Cause::Given),
        (_, Some(true)) => Some(Cause::Answered),
        // Somebody whose answer nobody can make out may have followed all the same.
        _ => None,
    }
}

/// How well they can say something themselves.
pub(crate) const fn speaking(said: &Message) -> Option<Cause> {
    if said.lost {
        return None;
    }
    match (said.words, said.made_out) {
        (Words::Own, None) => None,
        (Words::Own, Some(true)) => Some(Cause::Answered),
        (Words::Own, Some(false)) => Some(Cause::NotMadeOut),
        (Words::Ready, _) => Some(Cause::ReadyUsed),
        (Words::Chosen, _) => Some(Cause::Given),
    }
}

/// A whole sentence, in any writing system: enough words, and enough letters in them that a handful of
/// short sounds, or of characters that are words of their own, is not one.
pub(crate) fn is_sentence(text: &str, words: u32, letters: u32) -> bool {
    let (count, long) = text
        .unicode_words()
        .fold((0u32, 0u32), |(count, long), word| {
            let length = u32::try_from(word.chars().count()).unwrap_or(u32::MAX);
            (count + 1, long.saturating_add(length))
        });
    count >= words && long >= letters
}
