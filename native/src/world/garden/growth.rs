//! What a round in the garden comes to: which of its plants have grown, how long they rest now, what it pays, and how much of
//! it came off, which the next one goes by.
use super::super::games::{Town, today};
use super::super::{cards, earnings, snapshot, store};
use super::plants::{FLOWER, garden};
use super::rounds::{Carried, Round};
use super::{FinishGardenRoundInput, GardenGame, GardenPlantResult, GardenResultView};
use crate::configuration::Registry;
use crate::configuration::garden::{GardenPolicy, LEAST_WORDS};
use crate::drill::sessions;
use crate::model::Result;
use crate::world::board::games::{self, Done, Played, Word};
use rusqlite::{Connection, OptionalExtension, params};

/// Beetles come in swarms, and so many pay at most for each time that somebody knew a word.
const PAID_FOR_EACH: u32 = 3;

/// A word that was called or said in a round.
struct Find {
    plant: i64,
    was_right: bool,
    helped: bool,
    /// How much of it came across, of a hundred. The right beetle is all of a word.
    came: u32,
    coins: u32,
}

/// All of them, one after the other.
fn finds(db: &Connection, round: &str) -> Result<Vec<Find>> {
    Ok(db
        .prepare(
            "SELECT plant_id,was_right,helped,COALESCE(score,was_right*100),coins FROM garden_finds WHERE round_id=?1 ORDER BY nth",
        )?
        .query_map([round], |r| {
            Ok(Find {
                plant: r.get(0)?,
                was_right: r.get(1)?,
                helped: r.get(2)?,
                came: r.get(3)?,
                coins: r.get(4)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?)
}

/// What all of them come to for one plant.
#[derive(Default, Clone, Copy)]
struct Tally {
    right: u32,
    wrong: u32,
    /// The last time it was right, with nothing there to help.
    knew_it: bool,
}

fn tally(finds: &[Find], plant: i64) -> Tally {
    let mut tally = Tally::default();
    for find in finds.iter().filter(|find| find.plant == plant) {
        tally.right += u32::from(find.was_right);
        tally.wrong += u32::from(!find.was_right);
        tally.knew_it = find.was_right && !find.helped;
    }
    tally
}

/// The middle of so many numbers that come to this together.
fn middle(sum: u32, many: usize) -> u32 {
    let many = u32::try_from(many).unwrap_or(u32::MAX);
    (sum + many / 2).checked_div(many).unwrap_or(0)
}

/// How much of everything came across, of a hundred. Nothing did of a word that nobody knew before its beetle had come.
fn score(finds: &[Find], eaten: usize) -> u32 {
    let came = finds.iter().map(|find| find.came).sum();
    middle(came, finds.len() + eaten)
}

/// How much came off without any help, of a hundred. That is what the next round goes by. A plant that beetles have eaten from is
/// a word that nobody knew in time. Whoever meets a seed has to be told first what it is called, so help with one says nothing,
/// and neither does a round in which too little came up.
fn came_off(finds: &[Find], plants: &[Carried], eaten: usize) -> Option<u32> {
    let is_seed = |plant: i64| plants.iter().any(|one| one.plant == plant && one.step == 0);
    let up_to_them = finds
        .iter()
        .filter(|find| !(find.helped && is_seed(find.plant)));
    let came = up_to_them
        .clone()
        .filter(|find| find.was_right && !find.helped);
    let all = up_to_them.count() + eaten;
    let came = u32::try_from(came.count() * 100).unwrap_or(u32::MAX);
    (all >= LEAST_WORDS as usize).then(|| middle(came, all))
}

/// Lets a plant grow by one step, if it could and somebody knew its word. One that was not known is there again tomorrow, and one
/// that rests or never came up stays as it is.
fn grow(
    db: &Connection,
    policy: &GardenPolicy,
    carried: &mut Carried,
    tally: Tally,
    eaten: bool,
    today: i64,
) -> Result<()> {
    let step = db
        .query_row(
            "SELECT step FROM garden_plants WHERE id=?1",
            [carried.plant],
            |r| r.get(0),
        )
        .optional()?;
    carried.step = step.unwrap_or(carried.step);
    if !carried.due || (tally.right + tally.wrong == 0 && !eaten) {
        return Ok(());
    }
    let known = tally.knew_it && tally.right >= tally.wrong && !eaten;
    let rests = if known {
        carried.grew = carried.step < FLOWER;
        carried.step = (carried.step + 1).min(FLOWER);
        policy.rest_days[carried.step as usize]
    } else {
        policy.rest_days[0]
    };
    db.execute(
        "UPDATE garden_plants SET step=?2,due_on=?3 WHERE id=?1",
        params![carried.plant, carried.step, today + i64::from(rests)],
    )?;
    Ok(())
}

/// The most beetles of any round of this game before this one. The first one has nothing to be better than.
fn best_before(db: &Connection, learner: &str, round: &Round) -> Result<Option<u32>> {
    Ok(db.query_row(
        "SELECT MAX(freed) FROM garden_rounds WHERE learner_id=?1 AND language_id=?2 AND game=?3 AND freed>0
           AND rowid<(SELECT rowid FROM garden_rounds WHERE id=?4)",
        params![learner, round.language, round.game.key(), round.id],
        |r| r.get(0),
    )?)
}

fn is_a_record(db: &Connection, learner: &str, round: &Round, freed: u32) -> Result<bool> {
    Ok(best_before(db, learner, round)?.is_some_and(|best| freed > best))
}

/// What only whoever plays knows of a round.
struct Told<'a> {
    freed: u32,
    chain: u32,
    /// The plants whose words beetles got through with, one after the other.
    eaten: &'a [i64],
}

/// Pays for every round that is over and has not paid yet, and lets its plants grow. One is over when its session of Practice
/// is, whoever ended that: the learner, another round, or the app that was closed.
pub(in crate::world) fn settle(db: &Connection, learner: &str, config: &Registry) -> Result<()> {
    let over = db
        .prepare(&format!(
            "SELECT {} FROM garden_rounds WHERE learner_id=?1 AND finished_at IS NULL
               AND EXISTS(SELECT 1 FROM drill_sessions s WHERE s.id=session_id AND s.ended_at IS NOT NULL)
             ORDER BY rowid",
            Round::COLUMNS
        ))?
        .query_map([learner], Round::read)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for round in over {
        end(db, learner, config, Round::with_plants(round)?, None)?;
    }
    Ok(())
}

/// The one place where a round ends, whoever ended it. Nothing was told of one that was broken off.
fn end(
    db: &Connection,
    learner: &str,
    config: &Registry,
    mut round: Round,
    told: Option<Told<'_>>,
) -> Result<()> {
    let policy = &config.behavioral_shaping().garden;
    let finds = finds(db, &round.id)?;
    let right = finds.iter().filter(|find| find.was_right).count();
    let right = u32::try_from(right).unwrap_or(u32::MAX);
    // Whoever was right has freed one at least.
    let (freed, chain, eaten) = match &told {
        Some(told) => (told.freed, told.chain, told.eaten),
        None => (right, 0, &[][..]),
    };
    // How many beetles came through is not known of a round that was broken off, so the next one does not go by it.
    let came_off = told
        .as_ref()
        .and_then(|told| came_off(&finds, &round.plants, told.eaten.len()));
    let today = today(db)?;
    // What came up in it, whose word that is, and what of it was hard. The others hear of nothing else.
    let mut plant = db.prepare("SELECT text,npc_id FROM garden_plants WHERE id=?1")?;
    let mut words = Vec::with_capacity(round.plants.len());
    let mut watered = 0;
    for carried in &mut round.plants {
        let tally = tally(&finds, carried.plant);
        let eaten = eaten.contains(&carried.plant);
        grow(db, policy, carried, tally, eaten, today)?;
        watered += u32::from(tally.right > 0);
        if tally.right + tally.wrong > 0 || eaten {
            let hard = tally.wrong > 0 || eaten;
            let word = plant.query_row([carried.plant], |r| {
                let (text, npc) = (r.get(0)?, r.get(1)?);
                Ok(Word { text, npc, hard })
            });
            words.extend(word.optional()?);
        }
    }
    let (freed, per_coin) = match round.game {
        GardenGame::Slingshot => (freed, policy.coins.freed_per_coin.slingshot),
        GardenGame::Megaphone => (freed, policy.coins.freed_per_coin.megaphone),
        // Nothing sits on what is watered.
        GardenGame::Watering => (0, 1),
    };
    let grown = round.plants.iter().filter(|carried| carried.grew).count();
    let mut coins = finds.iter().map(|find| find.coins).sum::<u32>()
        + u32::try_from(grown).unwrap_or(u32::MAX) * policy.coins.grown
        + freed.min(right * PAID_FOR_EACH) / per_coin;
    if is_a_record(db, learner, &round, freed)? {
        coins += policy.coins.record;
    }
    let score = score(&finds, eaten.len());
    db.execute(
        "UPDATE garden_rounds SET plants_json=?2,freed=?3,chain=?4,score=?5,came_off=?6,coins=?7,
           finished_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?1",
        params![
            round.id,
            serde_json::to_string(&round.plants)?,
            freed,
            chain,
            score,
            came_off,
            coins,
        ],
    )?;
    cards::put_away(db, round.own_cards())?;
    if coins > 0 {
        earnings::record(
            db,
            learner,
            config,
            earnings::Entry {
                village: round.village.as_deref(),
                delta: i64::from(coins),
                reason: "favor_completed",
                source_kind: "bonus_drop",
                source: &format!("garden:{}", round.id),
                details: serde_json::json!({
                    "kind": "gardenRound", "game": round.game, "freed": freed, "score": score,
                }),
            },
        )?;
    }
    games::tell(
        db,
        learner,
        &Played {
            village: round.village.as_deref(),
            done: match round.game {
                GardenGame::Watering => Done::Watered { plants: watered },
                GardenGame::Slingshot | GardenGame::Megaphone => Done::Freed { beetles: freed },
            },
            worth: freed.saturating_add(watered).saturating_add(score),
            words,
        },
    )
}

pub(super) fn finish(
    db: &Connection,
    session: &str,
    config: &Registry,
    input: &FinishGardenRoundInput,
) -> Result<GardenResultView> {
    let learner = store::learner_id(db)?;
    let round = Round::find(db, &learner, &input.round_id)?;
    for plant in &input.eaten {
        round.carried(*plant)?;
    }
    sessions::close(db, &round.session, "left")?;
    // However often it is asked for, it ends once.
    if !round.over {
        let told = Told {
            freed: input.freed,
            chain: input.chain,
            eaten: &input.eaten,
        };
        end(db, &learner, config, round, Some(told))?;
    }
    earnings::settle(db, &learner, config)?;
    let round = Round::find(db, &learner, &input.round_id)?;
    let (freed, chain, score, coins) = db.query_row(
        "SELECT freed,chain,score,coins FROM garden_rounds WHERE id=?1",
        [&round.id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
    )?;
    let finds = finds(db, &round.id)?;
    let plants = round.plants.iter().map(|carried| {
        let tally = tally(&finds, carried.plant);
        GardenPlantResult {
            id: carried.plant,
            right: tally.right,
            wrong: tally.wrong,
            grew: carried.grew,
            step: carried.step,
        }
    });
    let variety: String = db.query_row(
        "SELECT variety_id FROM villages WHERE id=?1",
        [&round.village],
        |r| r.get(0),
    )?;
    let town = Town {
        language: round.language.clone(),
        variety,
    };
    Ok(GardenResultView {
        plants: plants.collect(),
        snapshot: snapshot::read_world_snapshot(db, session, config)?,
        garden: garden(db, config, &learner, &town)?,
        score,
        freed,
        chain,
        coins,
        record: is_a_record(db, &learner, &round, freed)?,
    })
}
