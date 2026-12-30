//! The gym: how a round at the bar and a bout at one of the bags go, and what comes of them (`behavioral-shaping.yaml`).
use super::{Result, error};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// So many lamps there are for every lift.
pub const LAMPS: u32 = 3;
/// So many punches there are: jab, cross, the two hooks and the two uppercuts.
pub const PUNCHES: usize = 6;

/// What a round in the gym is worth from some score on.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct MedalPolicy {
    pub from_percent: u32,
    pub coins: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct MedalsPolicy {
    pub bronze: MedalPolicy,
    pub silver: MedalPolicy,
    pub gold: MedalPolicy,
}

/// How long lines are, from so many words to so many.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct GymLengthsPolicy {
    pub short: [u32; 2],
    pub middle: [u32; 2],
    pub long: [u32; 2],
}

/// What it costs to put something into a gym.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct GymEquipmentPolicy {
    pub bag: u32,
    pub speed_bag: u32,
}

/// Where it begins at each station, from 0 to 100.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct GymBeginsPolicy {
    pub bar: u8,
    pub bag: u8,
    pub speed_bag: u8,
}

/// How hard lines are, and how that follows the learner from one round to the next.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct GymChallengePolicy {
    pub begins_at: GymBeginsPolicy,
    /// So much of a hundred should come off well. Where it does, nothing changes.
    pub comes_off_percent: u32,
    /// So far it goes up after a round in which everything came off, and so far down at most.
    pub up: u32,
    pub down_at_most: u32,
    /// So many times as far up, as long as nothing has led down yet.
    pub faster_at_first: u32,
    /// One line of so many is easier than that, and by so much.
    pub one_easier_in: u32,
    pub easier_by: u32,
}

/// Combinations at the bag.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct GymBagPolicy {
    /// So many are called out in a bout, and so many one can choose from.
    pub combos: u32,
    pub combos_to_choose: Vec<u32>,
    /// Those there are, from easy to hard, as the numbers of the punches with a space between them.
    pub calls: Vec<String>,
    /// From so much of a combination on it pays, of a hundred, and from so much on it was a clean one.
    pub from_percent: u32,
    pub coins_per_combo: u32,
    pub clean_from_percent: u32,
    pub coins_per_clean_combo: u32,
    pub coins_for_a_record: u32,
}

/// Words at the speed bag.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct GymSpeedBagPolicy {
    /// So many come in a bout, and so many one can choose from.
    pub words: u32,
    pub words_to_choose: Vec<u32>,
    /// From so much of it on something was right, of a hundred.
    pub right_from_percent: u32,
    /// So many right ones pay one coin.
    pub right_per_coin: u32,
    pub coins_for_a_record: u32,
}

/// The gym: how a round goes, how long lines rest, what else can stand there, and what comes of it.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct GymPolicy {
    /// What it costs on an empty lot.
    pub price: u32,
    pub equipment: GymEquipmentPolicy,
    /// So many lines there are in a round, and so many one can choose from.
    pub lines_per_round: u32,
    pub lines_to_choose: Vec<u32>,
    /// How often each of them is lifted.
    pub lifts_per_line: u32,
    pub lengths: GymLengthsPolicy,
    /// From this score on a line holds with as many of its words covered as there were.
    pub holds_from_percent: u32,
    pub coins_per_lift: u32,
    pub coins_per_rested_lift: u32,
    /// So many coins are in the purse of a round for each of its lines. What is left of them is paid.
    pub purse_per_line: u32,
    /// What it takes out of the purse to open a covered word, and to hear a line of which some is covered.
    pub coins_per_opened_word: u32,
    pub coins_per_hearing: u32,
    /// Days a line rests, one step further each time that it went well.
    pub rest_days: Vec<u32>,
    /// From which score of a line in a round on it rests one step longer, and from which on as long as the last time.
    pub longer_rest_from_percent: u32,
    pub same_rest_from_percent: u32,
    /// How much of a line has to come across for each lamp, of a hundred.
    pub lamps_from_percent: Vec<u32>,
    /// By the score of a round.
    pub medals: MedalsPolicy,
    pub challenge: GymChallengePolicy,
    pub bag: GymBagPolicy,
    pub speed_bag: GymSpeedBagPolicy,
}

fn rises(numbers: &[u32]) -> bool {
    !numbers.is_empty() && numbers.windows(2).all(|pair| pair[0] < pair[1])
}

impl GymBagPolicy {
    /// The combinations as the places of the punches, from 0. Nothing where one of them is no combination.
    pub fn combinations(&self) -> Option<Vec<Vec<usize>>> {
        let punch = |number: &str| {
            let number: usize = number.parse().ok()?;
            (1..=PUNCHES).contains(&number).then(|| number - 1)
        };
        self.calls
            .iter()
            .map(|call| call.split(' ').map(punch).collect())
            .collect()
    }
}

impl GymChallengePolicy {
    fn validate(&self, base: &str) -> Result<()> {
        let begins = &self.begins_at;
        let begins = [begins.bar, begins.bag, begins.speed_bag];
        if begins.iter().any(|begins| *begins > 100)
            || !(50..100).contains(&self.comes_off_percent)
            || self.up == 0
            || self.down_at_most < self.up
            || self.faster_at_first == 0
            || self.one_easier_in < 2
            || self.easier_by > 100
        {
            return Err(error(
                base,
                "invalid_gym_challenge",
                "It begins somewhere from 0 to 100, more than half of it should come off, and no round leads further up than another can lead down.",
            ));
        }
        Ok(())
    }
}

impl GymPolicy {
    pub fn validate(&self, base: &str) -> Result<()> {
        let refuse = |code: &str, message: &str| Err(error(base, code, message));
        if self.price == 0 || self.equipment.bag == 0 || self.equipment.speed_bag == 0 {
            return refuse(
                "invalid_gym_price",
                "A gym costs something to build, and so does everything that is put into it.",
            );
        }
        if !rises(&self.lines_to_choose)
            || self.lines_to_choose[0] == 0
            || !self.lines_to_choose.contains(&self.lines_per_round)
            || self.lifts_per_line == 0
        {
            return refuse(
                "invalid_gym_lines",
                "A round has as many lines as one can choose, and each of them is lifted at least once.",
            );
        }
        let lengths = [self.lengths.short, self.lengths.middle, self.lengths.long];
        if lengths.iter().any(|[from, to]| *from == 0 || from > to)
            || lengths
                .windows(2)
                .any(|pair| pair[0][0] >= pair[1][0] || pair[0][1] >= pair[1][1])
        {
            return refuse(
                "invalid_gym_lengths",
                "Short lines are shorter than middle ones, and those are shorter than long ones.",
            );
        }
        if self.holds_from_percent == 0 || self.holds_from_percent > 100 {
            return refuse(
                "invalid_gym_hold",
                "A line holds from some score of a hundred on.",
            );
        }
        if self.coins_per_lift == 0 || self.coins_per_rested_lift < self.coins_per_lift {
            return refuse(
                "invalid_gym_coins",
                "Every lift that came off pays, and a rested line never less than one that is not.",
            );
        }
        if self.rest_days.first().is_none_or(|days| *days == 0) || !rises(&self.rest_days) {
            return refuse(
                "invalid_rest",
                "Lines rest for at least a day, and longer from step to step.",
            );
        }
        let (same, longer) = (self.same_rest_from_percent, self.longer_rest_from_percent);
        if same == 0 || same >= longer || longer > 100 {
            return refuse(
                "invalid_rest_scores",
                "The same rest is earned with some score, and a longer one with a higher score of a hundred at most.",
            );
        }
        let from = &self.lamps_from_percent;
        if from.len() != LAMPS as usize
            || from[0] == 0
            || !rises(from)
            || from.last().is_some_and(|last| *last > 100)
        {
            return refuse(
                "invalid_lamps",
                "There are three lamps, and each takes more of a line than the one before.",
            );
        }
        let MedalsPolicy {
            bronze,
            silver,
            gold,
        } = &self.medals;
        let better = |one: &MedalPolicy, next: &MedalPolicy| {
            one.from_percent < next.from_percent && one.coins <= next.coins
        };
        if !better(bronze, silver) || !better(silver, gold) || gold.from_percent > 100 {
            return refuse(
                "invalid_medals",
                "Bronze, silver and gold take a higher score each, and none pays less than the one before.",
            );
        }
        if self.purse_per_line == 0
            || self.coins_per_opened_word == 0
            || self.coins_per_hearing == 0
        {
            return refuse(
                "invalid_gym_purse",
                "There is something in the purse for every line, and help takes something out of it.",
            );
        }
        self.challenge.validate(base)?;
        self.validate_bags(base)
    }

    fn validate_bags(&self, base: &str) -> Result<()> {
        let refuse = |code: &str, message: &str| Err(error(base, code, message));
        let bag = &self.bag;
        let calls = bag.combinations().unwrap_or_default();
        if !rises(&bag.combos_to_choose)
            || bag.combos_to_choose[0] == 0
            || !bag.combos_to_choose.contains(&bag.combos)
        {
            return refuse(
                "invalid_gym_combos_to_choose",
                "A bout has as many combinations as one can choose.",
            );
        }
        if calls.is_empty() || calls.windows(2).any(|pair| pair[0].len() > pair[1].len()) {
            return refuse(
                "invalid_gym_calls",
                "Combinations are the numbers of punches from 1 to 6, and none is shorter than the one before it.",
            );
        }
        // Whoever has put only two things on the numbers can box as well.
        if !calls.iter().any(|call| call.iter().all(|punch| *punch < 2)) {
            return refuse(
                "invalid_gym_calls",
                "There has to be a combination of the first two punches alone.",
            );
        }
        if bag.from_percent == 0
            || bag.from_percent >= bag.clean_from_percent
            || bag.clean_from_percent > 100
            || bag.coins_per_combo == 0
            || bag.coins_per_clean_combo < bag.coins_per_combo
        {
            return refuse(
                "invalid_gym_combos",
                "A combination pays from some score on, and a clean one never less than another.",
            );
        }
        let speed = &self.speed_bag;
        if !rises(&speed.words_to_choose)
            || speed.words_to_choose[0] == 0
            || !speed.words_to_choose.contains(&speed.words)
            || speed.right_from_percent == 0
            || speed.right_from_percent > 100
            || speed.right_per_coin == 0
        {
            return refuse(
                "invalid_speed_bag",
                "As many words come as one can choose, and some number of right ones pays a coin.",
            );
        }
        Ok(())
    }
}
