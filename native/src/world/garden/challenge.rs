//! How hard it should be now in each game of the garden. That goes by how the rounds before went, as in the gym.
use super::super::games::{Played, climb};
use super::{GardenFollows, GardenGame};
use crate::configuration::Registry;
use crate::model::Result;
use rusqlite::Connection;

/// How hard it is as long as nobody chooses anything else.
pub(super) fn follows(
    db: &Connection,
    config: &Registry,
    learner: &str,
    language: &str,
) -> Result<GardenFollows> {
    let policy = config.behavioral_shaping();
    let mut rounds = db.prepare(
        "SELECT challenge,chosen,came_off FROM garden_rounds
         WHERE learner_id=?1 AND language_id=?2 AND game=?3 AND came_off IS NOT NULL ORDER BY finished_at,id",
    )?;
    let mut now = |game: GardenGame, begins: u8| -> Result<u8> {
        let played = rounds
            .query_map([learner, language, game.key()], |r| {
                Ok(Played {
                    challenge: r.get(0)?,
                    chosen: r.get(1)?,
                    came_off: r.get(2)?,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(climb(&policy.gym.challenge, begins, &played))
    };
    let begins = &policy.garden.begins_at;
    Ok(GardenFollows {
        slingshot: now(GardenGame::Slingshot, begins.slingshot)?,
        megaphone: now(GardenGame::Megaphone, begins.megaphone)?,
        watering: now(GardenGame::Watering, begins.watering)?,
    })
}

impl GardenFollows {
    pub(super) fn at(self, game: GardenGame) -> u8 {
        match game {
            GardenGame::Slingshot => self.slingshot,
            GardenGame::Megaphone => self.megaphone,
            GardenGame::Watering => self.watering,
        }
    }
}
