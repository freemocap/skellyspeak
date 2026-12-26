//! Open-book behavioral shaping policy for SkellySpeak's town game loop.
//! Every pacing threshold, shop discount, reward multiplier, and drop rate is
//! declarative, validated at startup, and inspectable in-app.
use super::{Result, difficulty::LEVELS, error};
use crate::learning::coaching::AnswerWay;
use crate::model::Difficulty;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeSet;
use ts_rs::TS;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
pub enum TurnChallengeBand {
    EasyWin,
    Flow,
    Stretch,
    Challenge,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct TransparencyCommitment {
    pub open_book: bool,
    pub no_deception: bool,
    pub learner_inspectable: bool,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct SessionArcBand {
    pub min_turn: u32,
    pub max_turn: Option<u32>,
    pub target_band: TurnChallengeBand,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct RescueTriggers {
    pub consecutive_struggle_turns: u32,
    pub discarded_recordings_in_turn: u32,
    pub hints_used_in_turn: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct StepUpTriggers {
    pub consecutive_independent_turns: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct DifficultyPacingPolicy {
    pub session_arc: Vec<SessionArcBand>,
    pub rescue_triggers: RescueTriggers,
    pub step_up_triggers: StepUpTriggers,
    pub post_repair_payoff_window_turns: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct OnboardingPolicy {
    pub scripted_arrival_enabled: bool,
    pub starting_coins: u32,
    pub arrival_steps: Vec<String>,
}

/// How long one conversation with a villager lasts, counted in their replies.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct VisitPolicy {
    pub replies: u32,
    /// For whoever runs the welcome center.
    pub guide_replies: u32,
    /// Coming back within this time continues a visit that was not over yet.
    pub resume_within_hours: u32,
    /// Finished and mostly understood visits at one level before the next is offered.
    pub next_level_after: u32,
    /// Saying goodbye after more replies than this was taking leave of a visit, and pays.
    pub goodbye_after: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct SoftReentryPolicy {
    pub gap_days_for_warmup: u32,
    pub friction_sessions_for_warmup: u32,
    pub warmup_turns: u32,
    pub warmup_target_band: TurnChallengeBand,
    pub async_event_min_hours_away: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct ShopPricingPolicy {
    pub gesture_assisted_allowed: bool,
    pub target_language_discount_percent: u32,
    pub target_language_friendship_bonus: u32,
    pub gesture_friendship_bonus: u32,
}

/// What being understood is worth. It never becomes coins.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct ThornsPolicy {
    /// Patches of thorns that a finished visit lets go of, whatever was judged of its replies.
    pub whole_visit_at_least: u32,
    /// The last patches around somebody. Only what they understand themselves lets go of those.
    pub left_for_their_own_talk: u32,
    /// So many lines that were picked let go of one patch together. The words were not the learner's.
    pub picked_lines_per_patch: u32,
}

/// What a message brings that got an answer, by how it was made. The more of it was the learner's own
/// doing, the more it is.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct MessageCoins {
    pub said: u32,
    pub typed: u32,
    pub built: u32,
    pub picked: u32,
    /// A line that was picked after one that answered nothing.
    pub picked_after_a_miss: u32,
}

impl MessageCoins {
    /// A message from before there was more than one way counts as one that was said.
    pub fn for_a_message(&self, way: Option<AnswerWay>, missed: bool) -> u32 {
        match way {
            None | Some(AnswerWay::Said) => self.said,
            Some(AnswerWay::Typed) => self.typed,
            Some(AnswerWay::Built) => self.built,
            Some(AnswerWay::Picked) if missed => self.picked_after_a_miss,
            Some(AnswerWay::Picked) => self.picked,
        }
    }

    /// From the most work to the least.
    fn in_order(&self) -> [u32; 5] {
        [
            self.said,
            self.typed,
            self.built,
            self.picked,
            self.picked_after_a_miss,
        ]
    }
}

/// Coins, for everything else that is practice.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct EconomyRewardsPolicy {
    /// A message that got an answer, whoever it was from.
    pub coins_per_message: MessageCoins,
    /// Sending a changed version of an earlier message.
    pub coins_per_self_repair: u32,
    /// Asking what something means, how it works or how to say it.
    pub coins_per_lookup: u32,
    /// Looking into what the AI did.
    pub coins_per_inspection: u32,
    /// Saying something aloud in practice.
    pub coins_per_practice: u32,
    /// Deciding something for a villager by saying it.
    pub coins_per_wish: u32,
    /// Saying goodbye oneself, once at every visit.
    pub coins_per_goodbye: u32,
    /// Handing something over by saying so.
    pub coins_per_gift: u32,
    pub coins_per_new_heart: u32,
    pub coins_per_finished_visit: u32,
    /// Added to a finished visit for each level above the easiest.
    pub coins_per_level_step: u32,
}

/// How quickly friendships grow.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct GrowthPolicy {
    pub friendship_xp_per_heart: u32,
    pub friendship_xp_per_understood_turn: u32,
    pub friendship_xp_per_finished_visit: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct NearMissPolicy {
    pub surface_when_within_percent: u32,
}

/// A chance of extra coins for a message to a villager.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct VariableRewardDrop {
    pub id: String,
    pub label: String,
    pub probability: f64,
    pub coin_amount: u32,
}

/// Each message to a villager draws once.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct VariableRewardsPolicy {
    pub enabled: bool,
    pub drop_table: Vec<VariableRewardDrop>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct QuietModePolicy {
    pub enabled: bool,
    pub allow_text_and_listening_checkin: bool,
    pub counts_toward_streak: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct BehavioralShapingPolicy {
    pub schema_version: u32,
    pub revision: String,
    pub policy_id: String,
    pub transparency: TransparencyCommitment,
    pub difficulty_pacing: DifficultyPacingPolicy,
    pub onboarding: OnboardingPolicy,
    pub visits: VisitPolicy,
    pub soft_reentry: SoftReentryPolicy,
    pub shop_pricing: ShopPricingPolicy,
    pub thorns: ThornsPolicy,
    pub economy_rewards: EconomyRewardsPolicy,
    pub growth: GrowthPolicy,
    pub near_miss: NearMissPolicy,
    pub variable_rewards: VariableRewardsPolicy,
    pub quiet_mode: QuietModePolicy,
}

impl BehavioralShapingPolicy {
    pub fn validate(&self) -> Result<()> {
        let base = "policies/behavioral-shaping.yaml";
        if self.schema_version != 1 {
            return Err(error(base, "schema_version", "Expected schema_version 1."));
        }
        if self.revision.trim().is_empty() || self.policy_id.trim().is_empty() {
            return Err(error(
                base,
                "empty_identity",
                "Revision and policy_id must be non-empty.",
            ));
        }
        if !self.transparency.open_book
            || !self.transparency.no_deception
            || !self.transparency.learner_inspectable
            || self.transparency.summary.trim().is_empty()
        {
            return Err(error(
                base,
                "transparency_required",
                "Open-book behavioral shaping requires open_book, no_deception, learner_inspectable, and a summary.",
            ));
        }
        let arc = &self.difficulty_pacing.session_arc;
        if arc.is_empty() {
            return Err(error(
                base,
                "empty_session_arc",
                "Define at least one difficulty_pacing.session_arc band.",
            ));
        }
        let mut expected_turn = 1u32;
        for (idx, band) in arc.iter().enumerate() {
            if band.min_turn != expected_turn {
                return Err(error(
                    base,
                    "session_arc_gap",
                    format!(
                        "Expected session_arc band starting at turn {expected_turn}, got {}.",
                        band.min_turn
                    ),
                ));
            }
            let is_last = idx + 1 == arc.len();
            match band.max_turn {
                Some(max) => {
                    if max < band.min_turn {
                        return Err(error(
                            base,
                            "session_arc_bounds",
                            "max_turn must be >= min_turn.",
                        ));
                    }
                    if is_last {
                        return Err(error(
                            base,
                            "session_arc_unbounded",
                            "Final session_arc band must leave max_turn null.",
                        ));
                    }
                    expected_turn = max + 1;
                }
                None => {
                    if !is_last {
                        return Err(error(
                            base,
                            "session_arc_early_unbounded",
                            "Only the final session_arc band may leave max_turn null.",
                        ));
                    }
                }
            }
        }
        if self
            .difficulty_pacing
            .rescue_triggers
            .consecutive_struggle_turns
            == 0
            || self
                .difficulty_pacing
                .step_up_triggers
                .consecutive_independent_turns
                == 0
        {
            return Err(error(
                base,
                "invalid_pacing_triggers",
                "Rescue and step-up turn thresholds must be positive.",
            ));
        }
        if self.onboarding.arrival_steps.is_empty()
            || self
                .onboarding
                .arrival_steps
                .iter()
                .any(|step| step.trim().is_empty())
        {
            return Err(error(
                base,
                "invalid_arrival_steps",
                "Provide non-empty onboarding.arrival_steps.",
            ));
        }
        if self.visits.replies < 2
            || self.visits.guide_replies < 2
            || self.visits.resume_within_hours == 0
        {
            return Err(error(
                base,
                "invalid_visits",
                "A visit needs at least two replies, to say something and to say goodbye, and some time to come back to it.",
            ));
        }
        if self.visits.next_level_after == 0 {
            return Err(error(
                base,
                "invalid_next_level",
                "The next level is offered for visits that went well, so visits.next_level_after must be positive.",
            ));
        }
        if self.economy_rewards.coins_per_finished_visit == 0 {
            return Err(error(
                base,
                "invalid_visit_reward",
                "A finished visit must pay something: its line in the ledger is what keeps it from being counted twice.",
            ));
        }
        let messages = self.economy_rewards.coins_per_message.in_order();
        if messages.contains(&0) || messages.windows(2).any(|pair| pair[0] < pair[1]) {
            return Err(error(
                base,
                "invalid_message_coins",
                "Every message pays something, which is how it is known to have counted, and none more than one that took more doing.",
            ));
        }
        if self.thorns.picked_lines_per_patch == 0 {
            return Err(error(
                base,
                "invalid_picked_lines",
                "At least one picked line lets go of a patch, so thorns.picked_lines_per_patch must be positive.",
            ));
        }
        if self.shop_pricing.target_language_discount_percent > 100 {
            return Err(error(
                base,
                "invalid_shop_discount",
                "target_language_discount_percent must be between 0 and 100.",
            ));
        }
        if self.growth.friendship_xp_per_heart == 0 {
            return Err(error(
                base,
                "invalid_growth",
                "friendship_xp_per_heart must be positive.",
            ));
        }
        if self.near_miss.surface_when_within_percent > 100 {
            return Err(error(
                base,
                "invalid_near_miss_threshold",
                "near_miss.surface_when_within_percent must be between 0 and 100.",
            ));
        }
        let mut seen_drops = BTreeSet::new();
        let mut total_probability = 0.0f64;
        for drop in &self.variable_rewards.drop_table {
            let path = format!("{base}#variable_rewards.drop_table.{}", drop.id);
            if drop.id.trim().is_empty() || drop.label.trim().is_empty() {
                return Err(error(
                    &path,
                    "empty_drop_identity",
                    "Drop id and label must be non-empty.",
                ));
            }
            if !seen_drops.insert(drop.id.as_str()) {
                return Err(error(&path, "duplicate_drop_id", "Duplicate drop id."));
            }
            if !drop.probability.is_finite() || drop.probability <= 0.0 || drop.probability > 1.0 {
                return Err(error(
                    &path,
                    "invalid_drop_probability",
                    "Drop probability must be finite and in (0.0, 1.0].",
                ));
            }
            if drop.coin_amount == 0 {
                return Err(error(
                    &path,
                    "invalid_bonus_coins",
                    "A drop must award a positive coin_amount.",
                ));
            }
            total_probability += drop.probability;
        }
        if total_probability > 1.0 + 1e-9 {
            return Err(error(
                base,
                "drop_probability_exceeds_one",
                "Sum of variable_rewards.drop_table probabilities must not exceed 1.0.",
            ));
        }
        Ok(())
    }

    /// What a visit at this level pays once it has got as far as its goodbye.
    pub fn finished_visit_coins(&self, level: &Difficulty) -> u32 {
        let rewards = &self.economy_rewards;
        let steps = LEVELS.iter().take_while(|known| *known != level).count();
        rewards.coins_per_finished_visit
            + rewards.coins_per_level_step * u32::try_from(steps).unwrap_or(u32::MAX)
    }

    /// The bonus a message earns, if any. The turn's own identity decides,
    /// so settling twice or on another screen cannot reroll it.
    pub fn bonus_for_turn(&self, turn_id: &str) -> Option<&VariableRewardDrop> {
        if !self.variable_rewards.enabled {
            return None;
        }
        let digest = Sha256::digest(format!("{}\0{turn_id}", self.policy_id).as_bytes());
        let draw = u64::from_le_bytes(digest[..8].try_into().expect("eight bytes")) as f64
            / u64::MAX as f64;
        let mut reached = 0.0;
        self.variable_rewards.drop_table.iter().find(|drop| {
            reached += drop.probability;
            draw < reached
        })
    }

    /// Computes effective shop price in coins for a given base item cost and purchase mode.
    /// Gesture-assisted purchases pay `base_cost`; target-language requests earn the declared discount.
    pub fn effective_shop_price(&self, base_cost: u32, via_target_language: bool) -> u32 {
        if !via_target_language {
            return base_cost;
        }
        let keep_percent =
            100u32.saturating_sub(self.shop_pricing.target_language_discount_percent);
        let discounted = (u64::from(base_cost) * u64::from(keep_percent)).div_ceil(100) as u32;
        discounted.max(1).min(base_cost)
    }
}
