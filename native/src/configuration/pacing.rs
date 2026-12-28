//! The numbers by which talks follow the learner. The policy has the usual ones and how far each may be
//! changed; what the learner has changed is kept with their preferences.
use super::{Result, error};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// So many talks in a row that went well are worth a step up, and so many hard ones a step down.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct TalksForAStep {
    pub good_talks: u8,
    pub hard_talks: u8,
}

/// How fast the level follows. It is the learner's to set.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(rename = "PacingSpeed")]
pub enum Speed {
    Slow,
    #[default]
    Normal,
    Fast,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct Speeds {
    pub slow: TalksForAStep,
    pub normal: TalksForAStep,
    pub fast: TalksForAStep,
}

impl Speeds {
    pub const fn at(&self, speed: Speed) -> TalksForAStep {
        match speed {
            Speed::Slow => self.slow,
            Speed::Normal => self.normal,
            Speed::Fast => self.fast,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct AfterABreak {
    pub days: u32,
    pub steps: u8,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct WholeSentence {
    pub words: u32,
    pub letters: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct FreeLookup {
    pub min_message_units: u32,
    pub max_ratio_percent: u8,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct HeavyLookup {
    pub min_words: u32,
    pub min_ratio_percent: u8,
}

/// How hard talks are, by how the learner's own talks have gone.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct DifficultyPolicy {
    pub speeds: Speeds,
    pub free_lookup: FreeLookup,
    pub heavy_lookup: HeavyLookup,
    pub ready_speaking_offer_min_turns: u32,
    pub after_a_break: AfterABreak,
    pub new_variety_below: u8,
    pub whole_sentence: WholeSentence,
}

/// What the learner has changed of it, for every language. Whatever is absent is as usual. Saves of 26 December 2026
/// can still have the numbers of the rule before in here, which nobody goes by any more; they are left out when it is
/// written again.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct PacingPreferences {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub speed: Option<Speed>,
}

/// The numbers that are in force.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct PacingNumbers {
    pub speed: Speed,
    pub good_talks: u8,
    pub hard_talks: u8,
    pub free_lookup_percent: u8,
    pub heavy_lookup_percent: u8,
}

impl DifficultyPolicy {
    pub fn in_force(&self, own: Option<&PacingPreferences>) -> PacingNumbers {
        let speed = own.and_then(|own| own.speed).unwrap_or_default();
        let TalksForAStep {
            good_talks,
            hard_talks,
        } = self.speeds.at(speed);
        PacingNumbers {
            speed,
            good_talks,
            hard_talks,
            free_lookup_percent: self.free_lookup.max_ratio_percent,
            heavy_lookup_percent: self.heavy_lookup.min_ratio_percent,
        }
    }

    /// How many steps easier the first talk after so many days is. Nobody has been away who was never here.
    pub fn easier(&self, days_away: Option<u32>) -> u8 {
        let long = days_away.is_some_and(|days| days >= self.after_a_break.days);
        if long { self.after_a_break.steps } else { 0 }
    }

    pub(super) fn validate(&self, path: &str) -> Result<()> {
        let speeds = [self.speeds.slow, self.speeds.normal, self.speeds.fast];
        let some = |speed: &TalksForAStep| speed.good_talks > 0 && speed.hard_talks > 0;
        let faster = |two: &[TalksForAStep]| {
            two[0].good_talks >= two[1].good_talks && two[0].hard_talks >= two[1].hard_talks
        };
        if !speeds.iter().all(some) || !speeds.windows(2).all(faster) {
            return Err(error(
                path,
                "invalid_speed",
                "A step takes at least one talk, and no more of them at a faster speed.",
            ));
        }
        if self.free_lookup.min_message_units == 0
            || self.free_lookup.max_ratio_percent == 0
            || self.free_lookup.max_ratio_percent >= self.heavy_lookup.min_ratio_percent
            || self.heavy_lookup.min_words == 0
            || self.heavy_lookup.min_ratio_percent > 100
        {
            return Err(error(
                path,
                "invalid_lookup_thresholds",
                "Free lookup ratio must be positive and below the heavy lookup ratio.",
            ));
        }
        if self.ready_speaking_offer_min_turns == 0 {
            return Err(error(
                path,
                "invalid_ready_offer",
                "difficulty.ready_speaking_offer_min_turns must be positive.",
            ));
        }
        if self.after_a_break.days == 0 {
            return Err(error(
                path,
                "invalid_break",
                "Nobody has been away for no days: difficulty.after_a_break.days must be positive.",
            ));
        }
        if self.whole_sentence.words < 2 || self.whole_sentence.letters < self.whole_sentence.words
        {
            return Err(error(
                path,
                "invalid_whole_sentence",
                "A whole sentence has several words, and at least as many letters as words.",
            ));
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn policy() -> DifficultyPolicy {
        crate::configuration::Registry::bundled()
            .unwrap()
            .behavioral_shaping()
            .difficulty
            .clone()
    }

    #[test]
    fn the_learner_sets_how_fast_it_goes() {
        let policy = policy();
        let talks = |speed| {
            let own = PacingPreferences { speed };
            let numbers = policy.in_force(Some(&own));
            (numbers.good_talks, numbers.hard_talks)
        };
        assert_eq!(policy.in_force(None).speed, Speed::Normal);
        let all = [Speed::Slow, Speed::Normal, Speed::Fast].map(|speed| talks(Some(speed)));
        assert_eq!(all, [(3, 2), (2, 2), (1, 1)]);
        assert_eq!(talks(None), talks(Some(Speed::Normal)));
    }

    /// Whoever has turned one of the numbers of the rule before can still open their save.
    #[test]
    fn numbers_of_the_rule_before_are_left_behind() {
        let old = r#"{"goodInARow":4,"wordsLookedUp":0,"startsEasier":2}"#;
        let own: PacingPreferences = serde_json::from_str(old).unwrap();
        assert_eq!(own, PacingPreferences::default());
        assert_eq!(serde_json::to_string(&own).unwrap(), "{}");
    }

    #[test]
    fn only_a_long_time_away_makes_a_talk_easier() {
        let policy = policy();
        let steps = [None, Some(0), Some(13), Some(14), Some(400)].map(|days| policy.easier(days));
        assert_eq!(steps, [0, 0, 0, 1, 1]);
    }

    #[test]
    fn numbers_that_make_no_sense_are_refused() {
        let refused = |change: fn(&mut DifficultyPolicy)| {
            let mut policy = policy();
            change(&mut policy);
            policy.validate("policy").unwrap_err().code
        };
        policy().validate("policy").unwrap();
        for (code, change) in [
            (
                "invalid_speed",
                (|p| p.speeds.fast.good_talks = 0) as fn(&mut DifficultyPolicy),
            ),
            ("invalid_speed", |p| p.speeds.slow.hard_talks = 1),
            ("invalid_lookup_thresholds", |p| {
                p.free_lookup.max_ratio_percent = p.heavy_lookup.min_ratio_percent
            }),
            ("invalid_ready_offer", |p| {
                p.ready_speaking_offer_min_turns = 0
            }),
            ("invalid_break", |p| p.after_a_break.days = 0),
            ("invalid_whole_sentence", |p| p.whole_sentence.words = 1),
        ] {
            assert_eq!(refused(change), code);
        }
    }
}
