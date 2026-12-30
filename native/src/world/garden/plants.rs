//! What grows in the gardens of a language: how each word stands, what a whole garden looks like, and what the learner does
//! with a plant besides playing.
use super::super::dice::Dice;
use super::super::games::{Town, missing, refuse, today, town_with};
use super::super::gym::standing;
use super::super::people::speaker;
use super::super::{earnings, named, snapshot, store};
use super::{GardenBests, GardenPickedView, GardenPlantInput, GardenPlantView, GardenView};
use super::{challenge, words};
use crate::configuration::garden::STEPS;
use crate::configuration::world::LocationRole;
use crate::configuration::{LanguageContext, Registry};
use crate::drill::comparison::matching_view;
use crate::model::{Preferences, Result};
use rusqlite::{Connection, OptionalExtension, Row, params};

/// So many plants are shown at most.
const SHOWN: usize = 48;
/// How far a plant has grown that has a flower, and how far it is once that was picked.
pub(super) const FLOWER: u32 = STEPS as u32 - 1;
const BUD: u32 = FLOWER - 1;

/// A word that grows, or could be planted.
#[derive(Debug, Clone, Default)]
pub(super) struct Plant {
    /// None until it is planted.
    pub id: Option<i64>,
    pub text: String,
    /// As words are compared.
    pub view: String,
    pub variety: String,
    /// What it means, and in which language that is said.
    pub gloss: Option<(String, String)>,
    /// The same as interface text.
    pub label: Option<String>,
    pub thing: Option<String>,
    pub npc: Option<String>,
    pub message: Option<String>,
    pub looked_up: bool,
    pub step: u32,
    /// The day from which on it can grow again. None as long as it never came up.
    pub due_on: Option<i64>,
}

impl Plant {
    const COLUMNS: &'static str = "id,text,view,variety_id,gloss,gloss_language_id,label,thing,npc_id,message_id,looked_up,step,due_on,left_out";

    /// The plant, and whether it was left out.
    fn read(r: &Row<'_>) -> rusqlite::Result<(Self, bool)> {
        let gloss: Option<String> = r.get(4)?;
        let language: Option<String> = r.get(5)?;
        let plant = Self {
            id: Some(r.get(0)?),
            text: r.get(1)?,
            view: r.get(2)?,
            variety: r.get(3)?,
            gloss: gloss.zip(language),
            label: r.get(6)?,
            thing: r.get(7)?,
            npc: r.get(8)?,
            message: r.get(9)?,
            looked_up: r.get(10)?,
            step: r.get(11)?,
            due_on: r.get(12)?,
        };
        Ok((plant, r.get(13)?))
    }

    /// Every plant of a language, with those that were left out.
    pub fn all(db: &Connection, learner: &str, language: &str) -> Result<Vec<(Self, bool)>> {
        let sql = format!(
            "SELECT {} FROM garden_plants WHERE learner_id=?1 AND language_id=?2 ORDER BY id",
            Self::COLUMNS
        );
        Ok(db
            .prepare(&sql)?
            .query_map([learner, language], Self::read)?
            .collect::<rusqlite::Result<_>>()?)
    }

    pub fn find(db: &Connection, learner: &str, language: &str, id: i64) -> Result<Self> {
        let sql = format!(
            "SELECT {} FROM garden_plants WHERE id=?1 AND learner_id=?2 AND language_id=?3",
            Self::COLUMNS
        );
        let found = db
            .query_row(&sql, params![id, learner, language], Self::read)
            .optional()?;
        let (plant, _) = found.ok_or_else(|| missing("That plant could not be found."))?;
        Ok(plant)
    }

    pub fn is_explained_in(&self, language: &str) -> bool {
        let in_it = |(_, own): &(String, String)| own == language;
        self.label.is_some() || self.gloss.as_ref().is_some_and(in_it)
    }

    /// What it means, as meanings are compared.
    pub fn meanings(&self) -> Vec<String> {
        let label = self.label.as_deref().map(named::meaning);
        let gloss = self.gloss.as_ref().map(|(gloss, _)| gloss.clone());
        let both = label.into_iter().chain(gloss);
        both.map(|meaning| matching_view(&meaning)).collect()
    }

    /// The same word was met somewhere else, and more is known of it now.
    pub fn learn(&mut self, other: Self) {
        let theirs = other.gloss.as_ref().map(|(_, language)| language.clone());
        let mine = self.gloss.as_ref().map(|(_, language)| language.clone());
        if theirs.is_some() && mine != theirs {
            self.gloss = other.gloss;
        }
        self.label = self.label.take().or(other.label);
        self.thing = self.thing.take().or(other.thing);
        self.npc = self.npc.take().or(other.npc);
        self.message = self.message.take().or(other.message);
        self.looked_up |= other.looked_up;
    }

    /// Plants it, or writes down what is known of it now. Returns its number.
    pub fn keep(&self, db: &Connection, learner: &str, language: &str) -> Result<i64> {
        let (gloss, gloss_language) = self.gloss.clone().unzip();
        db.execute(
            "INSERT INTO garden_plants(learner_id,language_id,view,text,variety_id,gloss,gloss_language_id,label,thing,npc_id,message_id,looked_up)
             VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)
             ON CONFLICT(learner_id,language_id,view) DO UPDATE SET gloss=excluded.gloss,gloss_language_id=excluded.gloss_language_id,
               label=excluded.label,thing=excluded.thing,npc_id=excluded.npc_id,message_id=excluded.message_id,looked_up=excluded.looked_up",
            params![
                learner,
                language,
                self.view,
                self.text,
                self.variety,
                gloss,
                gloss_language,
                self.label,
                self.thing,
                self.npc,
                self.message,
                self.looked_up,
            ],
        )?;
        Ok(db.query_row(
            "SELECT id FROM garden_plants WHERE learner_id=?1 AND language_id=?2 AND view=?3",
            [learner, language, &self.view],
            |r| r.get(0),
        )?)
    }

    /// `item` is its card in Practice, where it has one of its own.
    pub fn view(
        &self,
        db: &Connection,
        config: &Registry,
        today: i64,
        item: Option<String>,
    ) -> Result<GardenPlantView> {
        let who = self.npc.as_deref().map(|npc| speaker(db, config, npc));
        let rests = self.due_on.map_or(0, |due| (due - today).max(0));
        Ok(GardenPlantView {
            id: self
                .id
                .ok_or_else(|| missing("That word was not planted yet."))?,
            item_id: item,
            words: standing::words(&self.text),
            text: self.text.clone(),
            variety_id: self.variety.clone(),
            gloss: self.gloss.as_ref().map(|(gloss, _)| gloss.clone()),
            label: self.label.clone(),
            thing: self.thing.clone(),
            who: who.transpose()?.flatten(),
            step: self.step,
            due_in_days: u32::try_from(rests).unwrap_or(u32::MAX),
            looked_up: self.looked_up,
            is_new: self.due_on.is_none(),
        })
    }
}

/// What is spoken in a village of the learner's where a garden is open.
pub(super) fn stands(
    db: &Connection,
    config: &Registry,
    learner: &str,
    village: &str,
) -> Result<Town> {
    town_with(db, config, learner, village, LocationRole::Garden)?
        .ok_or_else(|| refuse("There is no open garden here yet."))
}

/// The language of a town with the one that things are explained in now.
fn context(db: &Connection, config: &Registry, town: &Town) -> Result<LanguageContext> {
    let preferences: String = db.query_row(
        "SELECT preferences FROM learner WHERE singleton=1",
        [],
        |r| r.get(0),
    )?;
    let preferences: Preferences = serde_json::from_str(&preferences)?;
    Ok(config.resolve_pair(
        &town.language,
        Some(&town.variety),
        &preferences.explanation_language,
        Some(&preferences.explanation_variety_id),
    )?)
}

/// How things stand in the gardens of the language of a town.
pub(super) fn garden(
    db: &Connection,
    config: &Registry,
    learner: &str,
    town: &Town,
) -> Result<GardenView> {
    let today = today(db)?;
    let context = context(db, config, town)?;
    // In which order words are found does not matter here.
    let words = words::all(db, config, learner, &context, &mut Dice::of(""))?;
    let is_due = |plant: &Plant| plant.due_on.is_some_and(|due| due <= today);
    let number = |many: usize| u32::try_from(many).unwrap_or(u32::MAX);
    let new = number(words.iter().filter(|word| word.due_on.is_none()).count());
    let due = number(words.iter().filter(|word| is_due(word)).count());
    let mut plants: Vec<Plant> = Plant::all(db, learner, &town.language)?
        .into_iter()
        .filter(|(_, left_out)| !left_out)
        .map(|(plant, _)| plant)
        .collect();
    let flowers = number(plants.iter().filter(|plant| plant.step == FLOWER).count());
    plants.sort_by_key(|plant| {
        let place = match plant.step {
            FLOWER => 0,
            _ if is_due(plant) => 1,
            _ => 2,
        };
        (place, std::cmp::Reverse(plant.step), plant.id)
    });
    plants.truncate(SHOWN);
    let (slingshot, megaphone, rounds) = db.query_row(
        "SELECT MAX(freed) FILTER (WHERE game='slingshot' AND freed>0),MAX(freed) FILTER (WHERE game='megaphone' AND freed>0),
                COUNT(*) FILTER (WHERE EXISTS(SELECT 1 FROM garden_finds f WHERE f.round_id=r.id))
         FROM garden_rounds r WHERE r.learner_id=?1 AND r.language_id=?2 AND r.finished_at IS NOT NULL",
        [learner, &town.language],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;
    let plants = plants
        .iter()
        .map(|plant| plant.view(db, config, today, None));
    Ok(GardenView {
        language_id: town.language.clone(),
        plants: plants.collect::<Result<_>>()?,
        due,
        flowers,
        words: new,
        bests: GardenBests {
            slingshot,
            megaphone,
        },
        rounds,
        follows: challenge::follows(db, config, learner, &town.language)?,
    })
}

pub(super) fn read(db: &Connection, config: &Registry, village: &str) -> Result<GardenView> {
    let learner = store::learner_id(db)?;
    let town = stands(db, config, &learner, village)?;
    garden(db, config, &learner, &town)
}

pub(super) fn pick(
    db: &Connection,
    session: &str,
    config: &Registry,
    input: &GardenPlantInput,
) -> Result<GardenPickedView> {
    let learner = store::learner_id(db)?;
    let town = stands(db, config, &learner, &input.village_id)?;
    let plant = Plant::find(db, &learner, &town.language, input.plant)?;
    if plant.step != FLOWER {
        return Err(refuse("That plant has no flower yet."));
    }
    let policy = &config.behavioral_shaping().garden;
    let rests = policy.rest_days[BUD as usize];
    let picked: u32 = db.query_row(
        "UPDATE garden_plants SET step=?2,picked=picked+1,due_on=?3 WHERE id=?1 RETURNING picked",
        params![input.plant, BUD, today(db)? + i64::from(rests)],
        |r| r.get(0),
    )?;
    let coins = policy.coins.flower;
    // Plants have other numbers on every device, and a word is the same everywhere.
    earnings::record(
        db,
        &learner,
        config,
        earnings::Entry {
            village: Some(&input.village_id),
            delta: i64::from(coins),
            reason: "favor_completed",
            source_kind: "bonus_drop",
            source: &format!("flower:{}:{}:{picked}", town.language, plant.view),
            details: serde_json::json!({ "kind": "gardenFlower", "text": plant.text }),
        },
    )?;
    Ok(GardenPickedView {
        garden: garden(db, config, &learner, &town)?,
        snapshot: snapshot::read_world_snapshot(db, session, config)?,
        coins,
    })
}

pub(super) fn leave_out(
    db: &Connection,
    config: &Registry,
    input: &GardenPlantInput,
) -> Result<GardenView> {
    let learner = store::learner_id(db)?;
    let town = stands(db, config, &learner, &input.village_id)?;
    Plant::find(db, &learner, &town.language, input.plant)?;
    db.execute(
        "UPDATE garden_plants SET left_out=1 WHERE id=?1",
        [input.plant],
    )?;
    garden(db, config, &learner, &town)
}
