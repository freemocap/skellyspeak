//! How hard it should be now on the squares of a language. That goes by how the rounds before went, as in the gym, and begins where
//! talks are by now: whoever talks about anything already does not begin with four people and a cat.
use crate::configuration::Registry;
use crate::learning::learner::pacing::record::Spot;
use crate::model::Result;
use crate::world::games::{Played, Town, climb};
use crate::world::pace;
use rusqlite::Connection;

/// How hard it is as long as nobody chooses anything else.
pub(super) fn follows(
    db: &Connection,
    config: &Registry,
    learner: &str,
    town: &Town,
) -> Result<u8> {
    let policy = config.behavioral_shaping();
    let played = db
        .prepare(
            "SELECT challenge,chosen,came_off FROM square_rounds
             WHERE learner_id=?1 AND language_id=?2 AND came_off IS NOT NULL ORDER BY finished_at,id",
        )?
        .query_map([learner, &town.language], |r| {
            Ok(Played {
                challenge: r.get(0)?,
                chosen: r.get(1)?,
                came_off: r.get(2)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let spot = Spot {
        learner,
        language: &town.language,
        variety: &town.variety,
    };
    let level = pace::now(db, config, spot, None)?.level;
    let begins = policy.square.begins_at.at(&level);
    Ok(climb(&policy.gym.challenge, begins, &played))
}
