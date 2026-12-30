//! How much farther a town reaches by what is cleared and built in it (`behavioral-shaping.yaml`).
use super::world::LocationRole;
use super::{Result, error};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// A place that not every town has.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct RangePlacePolicy {
    pub role: LocationRole,
    /// So much it adds as soon as one can go in there.
    pub percent: u32,
}

/// What a town reaches by its people and its rank is multiplied by one and by so many percent more.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct TownRangePolicy {
    /// For every patch of brambles but those on the square, and less for a part of them.
    pub cleared: u32,
    /// In the order in which they are listed for the learner.
    pub places: Vec<RangePlacePolicy>,
    /// For each step that a place was improved by, and for each thing that was put into the gym.
    pub improvement: u32,
}

impl TownRangePolicy {
    pub fn validate(&self, base: &str) -> Result<()> {
        let refuse = |code: &str, message: &str| Err(error(base, code, message));
        let in_every_town = |role: LocationRole| {
            use LocationRole::{Camp, Lot, Plaza, Shop, Welcome};
            matches!(role, Welcome | Plaza | Shop | Camp | Lot)
        };
        let twice = |nth: usize| {
            let role = self.places[nth].role;
            self.places[..nth].iter().any(|place| place.role == role)
        };
        if (0..self.places.len()).any(|nth| twice(nth) || in_every_town(self.places[nth].role)) {
            return refuse(
                "invalid_range_places",
                "Each place that adds to the range of a town is there once, and is one that a town can be without.",
            );
        }
        let places: u32 = self.places.iter().map(|place| place.percent).sum();
        if self.cleared == 0
            || self.improvement == 0
            || self.places.iter().any(|place| place.percent == 0)
            || self.cleared + places > 100
        {
            return refuse(
                "invalid_range_percent",
                "Whatever is cleared or built in a town adds to its range, and all of it but its improvements at most doubles it.",
            );
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::configuration::Registry;

    #[test]
    fn every_part_counts_for_something_and_no_place_twice() {
        let config = Registry::bundled().unwrap();
        let policy = &config.behavioral_shaping().town_range;
        policy.validate("policy").unwrap();
        let refused = |change: &dyn Fn(&mut TownRangePolicy)| {
            let mut other = policy.clone();
            change(&mut other);
            other.validate("policy").unwrap_err().code
        };
        let twice = refused(&|other| other.places.push(other.places[0].clone()));
        // Every town has a square, so there is nothing to win with one.
        let everywhere = refused(&|other| other.places[0].role = LocationRole::Plaza);
        assert_eq!([twice, everywhere], ["invalid_range_places"; 2]);
        let changes: [&dyn Fn(&mut TownRangePolicy); 4] = [
            &|other| other.cleared = 0,
            &|other| other.improvement = 0,
            &|other| other.places[1].percent = 0,
            &|other| other.cleared = 90,
        ];
        for change in changes {
            assert_eq!(refused(change), "invalid_range_percent");
        }
    }
}
