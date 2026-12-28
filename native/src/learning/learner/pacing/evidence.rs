//! What one message shows about each side. Only this decides what counts; the rule decides what follows
//! from it.
//!
//! Asking for help is never held against anybody: words that are looked up, a translation, “I do not
//! understand”, lines and words that are given. All it says is that a message was not done without. What goes
//! wrong is only a message that nobody can make out, and a picked line that does not answer.
use super::rule::Shown;
use serde::{Deserialize, Serialize};
use ts_rs::TS;
use unicode_segmentation::UnicodeSegmentation;

/// What was special about a message. Written down with every one of them.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(rename = "PacingCause")]
pub enum Cause {
    /// They answered in their own words, and were understood.
    Answered,
    /// The same with a whole sentence.
    WholeSentence,
    /// They said that they did not understand.
    Lost,
    /// They looked something up.
    LookedUp,
    /// They read the translation.
    Translated,
    /// They first picked a line that does not answer.
    Missed,
    /// Nobody could make out what they said.
    NotMadeOut,
    /// They looked up a word or so. Only lines from before 27 December 2026 say so.
    FewWords,
    /// The words were given to them, so they show nothing of their speaking.
    Given,
    /// Translations are shown with every message, so nobody can tell.
    AlwaysTranslated,
    /// A talk began.
    Began,
    /// They put it there themselves.
    Chosen,
}

impl Cause {
    pub(crate) const ALL: [Self; 12] = [
        Self::Answered,
        Self::WholeSentence,
        Self::Lost,
        Self::LookedUp,
        Self::Translated,
        Self::Missed,
        Self::NotMadeOut,
        Self::FewWords,
        Self::Given,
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
            Self::Missed => "missed",
            Self::NotMadeOut => "not_made_out",
            Self::FewWords => "few_words",
            Self::Given => "given",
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
            Self::Missed | Self::NotMadeOut => Some(Shown::Hard),
            Self::Lost
            | Self::LookedUp
            | Self::Translated
            | Self::FewWords
            | Self::Given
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
    /// How many words were looked up in what had just been said, and whether all of it was translated.
    pub looked_up: u32,
    pub translated: bool,
    /// Translations are shown without asking for them.
    pub always_translated: bool,
    /// They said that they did not understand.
    pub lost: bool,
    /// Whether it could be made out; `None` where nobody can tell.
    pub made_out: Option<bool>,
}

/// How well somebody has followed. Nothing where nobody can tell.
pub(crate) const fn understanding(said: &Message) -> Option<Cause> {
    if said.lost {
        return Some(Cause::Lost);
    }
    if said.missed {
        return Some(Cause::Missed);
    }
    if said.translated {
        return Some(Cause::Translated);
    }
    if said.looked_up > 0 {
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
        _ => Some(Cause::Given),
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
