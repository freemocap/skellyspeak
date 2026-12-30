//! What the games of a village have in common, which are the gym, the café and the garden: whether one can be played there,
//! what day it is, how hard it should be, and how something is refused.
use super::{guests, store};
use crate::configuration::Registry;
use crate::configuration::gym::GymChallengePolicy;
use crate::configuration::world::LocationRole;
use crate::model::{AppError, ErrorCode, Result};
use rusqlite::Connection;

pub(super) struct Town {
    pub language: String,
    pub variety: String,
}

pub(super) fn refuse(message: impl Into<String>) -> AppError {
    AppError::new(ErrorCode::Validation, message)
}

pub(super) fn missing(message: &str) -> AppError {
    AppError::new(ErrorCode::NotFound, message)
}

/// One round of a game, once it is over.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct Played {
    /// How hard it was to be, from 0 to 100, and whether the learner had chosen that.
    pub challenge: u8,
    pub chosen: bool,
    /// So much of a hundred came off without any help.
    pub came_off: u32,
}

/// How hard the next round should be after these, the oldest first. Whatever comes off leads up a little, and whatever does not
/// leads down so much further that both are even where as much comes off as should [@kaernbach1991] [@wilson_et_al2019]. It goes
/// on from where the last round was, whoever wanted it there, and gently: only as long as nothing has led down yet and nobody
/// has chosen anything it is still a guess, and goes up faster.
pub(super) fn climb(policy: &GymChallengePolicy, begins: u8, rounds: &[Played]) -> u8 {
    let even = f64::from(policy.comes_off_percent);
    let (mut now, mut guess) = (f64::from(begins), true);
    for round in rounds {
        guess &= !round.chosen;
        let over = f64::from(round.came_off.min(100)) - even;
        let mut step = f64::from(policy.up) * over / (100.0 - even);
        if guess && step > 0.0 {
            step *= f64::from(policy.faster_at_first);
        }
        guess &= step >= 0.0;
        now = f64::from(round.challenge) + step.max(-f64::from(policy.down_at_most));
        now = now.round().clamp(0.0, 100.0);
    }
    now as u8
}

/// The learner's day, which is the same as everywhere else in a village.
pub(super) fn today(db: &Connection) -> Result<i64> {
    Ok(db.query_row(guests::DAY, [], |r| r.get(0))?)
}

/// What is spoken in a village of the learner's where such a place stands open. Nothing where there is none, or brambles still
/// have it.
pub(super) fn town_with(
    db: &Connection,
    config: &Registry,
    learner: &str,
    village: &str,
    role: LocationRole,
) -> Result<Option<Town>> {
    store::village_exists(db, learner, village)?;
    let open: Vec<String> = db
        .prepare("SELECT archetype_id FROM village_buildings WHERE village_id=?1 AND tier>0")?
        .query_map([village], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    let is_one = |id: &String| {
        let place = config.village_templates().archetype(id);
        place.is_some_and(|place| place.role == role)
    };
    if !open.iter().any(is_one) {
        return Ok(None);
    }
    Ok(Some(db.query_row(
        "SELECT language_id,variety_id FROM villages WHERE id=?1",
        [village],
        |r| {
            Ok(Town {
                language: r.get(0)?,
                variety: r.get(1)?,
            })
        },
    )?))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn policy() -> GymChallengePolicy {
        let config = Registry::bundled().unwrap();
        config.behavioral_shaping().gym.challenge.clone()
    }

    fn played(challenge: u8, came_off: u32) -> Played {
        Played {
            challenge,
            chosen: false,
            came_off,
        }
    }

    #[test]
    fn it_goes_on_from_the_last_round_and_gently() {
        let policy = policy();
        assert_eq!(climb(&policy, 40, &[]), 40);
        // As long as it is a guess it goes up faster, and after the first time that it led down it does not any more.
        assert_eq!(climb(&policy, 40, &[played(40, 100)]), 52);
        let mut rounds = vec![played(40, 100), played(52, 100), played(64, 50)];
        assert_eq!(climb(&policy, 40, &rounds), 52);
        rounds.push(played(52, 100));
        assert_eq!(climb(&policy, 40, &rounds), 58);
        // Where as much comes off as should it stays, and nothing leads further down than so much.
        assert_eq!(
            climb(&policy, 40, &[played(60, policy.comes_off_percent)]),
            60
        );
        assert_eq!(climb(&policy, 40, &[played(60, 0)]), 48);
        assert_eq!(climb(&policy, 40, &[played(5, 0)]), 0);
        assert_eq!(climb(&policy, 40, &[played(99, 100)]), 100);
        // Whoever has chosen something themself is there, and goes on from there.
        let chosen = Played {
            chosen: true,
            ..played(80, 100)
        };
        assert_eq!(climb(&policy, 40, &[played(40, 100), chosen]), 86);
    }

    #[test]
    fn it_settles_where_as_much_comes_off_as_should() {
        let policy = policy();
        let mut dice = crate::world::dice::Dice::of("staircase");
        // The harder it is the less comes off, and half of it does where somebody stands.
        for stands in [30.0, 55.0, 80.0] {
            for steep in [8.0, 12.0] {
                let mut rounds: Vec<Played> = Vec::new();
                let mut all = Vec::new();
                for nth in 0..400 {
                    let challenge = climb(&policy, 40, &rounds);
                    let chance = 1.0 / (1.0 + ((f64::from(challenge) - stands) / steep).exp());
                    let came = (0..12)
                        .filter(|_| dice.times_in_a_hundred((chance * 100.0).round() as usize))
                        .count();
                    let came_off = (came * 100 / 12) as u32;
                    rounds.push(played(challenge, came_off));
                    // The way there does not count.
                    if nth >= 50 {
                        all.push(came_off);
                    }
                }
                let share = all.iter().sum::<u32>() / all.len() as u32;
                assert!(
                    (80..=86).contains(&share),
                    "{share} of 100 came off at {stands}"
                );
                // From one round to the next it never goes far.
                let steps = rounds
                    .windows(2)
                    .map(|two| two[0].challenge.abs_diff(two[1].challenge));
                assert!(steps.max().unwrap() <= 12);
            }
        }
    }
}
