//! The garden: how many words come up in a round, how long they rest while they grow, and what it pays
//! (`behavioral-shaping.yaml`).
use super::{Result, error};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// How far a word can grow: a seed, a sprout, leaves, a bud and a flower.
pub const STEPS: usize = 5;
/// With fewer words than this there is nothing to tell apart.
pub const LEAST_WORDS: u32 = 4;

/// So many freed beetles pay one coin, in each of the two games that have any.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct GardenFreedPolicy {
    pub slingshot: u32,
    pub megaphone: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct GardenCoinsPolicy {
    /// A word that has grown.
    pub grown: u32,
    /// Picking a flower.
    pub flower: u32,
    /// More beetles freed than in any round before.
    pub record: u32,
    /// A word that was said right while watering, once in a round.
    pub per_watered: u32,
    pub freed_per_coin: GardenFreedPolicy,
}

/// Where it begins in each game, from 0 to 100.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct GardenBeginsPolicy {
    pub slingshot: u8,
    pub megaphone: u8,
    pub watering: u8,
}

/// So many words there are for a round, and so many new ones at most.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct GardenRoundPolicy {
    pub words: u32,
    pub new: u32,
}

/// How large a round is in each game.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct GardenRoundsPolicy {
    pub slingshot: GardenRoundPolicy,
    pub megaphone: GardenRoundPolicy,
    pub watering: GardenRoundPolicy,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct GardenPolicy {
    pub rounds: GardenRoundsPolicy,
    /// How many days a word rests once it has come so far, from a seed to a flower.
    pub rest_days: Vec<u32>,
    /// From so much of it on a word that is watered was right, of a hundred.
    pub right_from_percent: u32,
    /// How hard it is at first. How that follows the learner from there on is the same as in the gym.
    pub begins_at: GardenBeginsPolicy,
    pub coins: GardenCoinsPolicy,
}

impl GardenPolicy {
    pub fn validate(&self, base: &str) -> Result<()> {
        let refuse = |code: &str, message: &str| Err(error(base, code, message));
        // Whoever begins has nothing but new words.
        let rounds = [
            self.rounds.slingshot,
            self.rounds.megaphone,
            self.rounds.watering,
        ];
        if rounds
            .iter()
            .any(|round| round.new < LEAST_WORDS || round.new > round.words)
        {
            return refuse(
                "invalid_garden_words",
                "A round has at least four words, all of them can be new, and there are no more new ones than words.",
            );
        }
        if self.rest_days.len() != STEPS
            || self.rest_days[0] == 0
            || self.rest_days.windows(2).any(|pair| pair[0] >= pair[1])
        {
            return refuse(
                "invalid_garden_rest",
                "A word rests for some days at each of its five steps, and longer from step to step.",
            );
        }
        if self.right_from_percent == 0 || self.right_from_percent > 100 {
            return refuse(
                "invalid_garden_right",
                "A word was right from some share of a hundred on.",
            );
        }
        let begins = &self.begins_at;
        let begins = [begins.slingshot, begins.megaphone, begins.watering];
        if begins.iter().any(|begins| *begins > 100) {
            return refuse(
                "invalid_garden_challenge",
                "It begins somewhere from 0 to 100 in each game.",
            );
        }
        let coins = &self.coins;
        if coins.flower == 0
            || coins.freed_per_coin.slingshot == 0
            || coins.freed_per_coin.megaphone == 0
        {
            return refuse(
                "invalid_garden_coins",
                "A flower pays something when it is picked, and some number of freed beetles pays a coin.",
            );
        }
        Ok(())
    }
}
