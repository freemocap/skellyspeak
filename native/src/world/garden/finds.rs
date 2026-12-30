//! What was found in a round: a word was called and a beetle hit, or the learner has said one aloud.
use super::super::games::{refuse, today};
use super::super::gym::judge::{self, Judged};
use super::super::gym::takes::{Take, heard};
use super::super::{closed_set, store};
use super::plants::FLOWER;
use super::rounds::Round;
use super::{
    GardenGame, GardenHeardView, GardenWateredView, HearGardenWordInput, NoteGardenCallInput,
    WaterGardenPlantInput,
};
use crate::configuration::Registry;
use crate::model::Result;
use rusqlite::{Connection, OptionalExtension, params};

/// Nobody thinks about a word for longer than that, in seconds.
const LONGEST: f64 = 600.0;

/// One find, before it is written down.
#[derive(Default)]
struct Find<'a> {
    plant: i64,
    was_right: bool,
    taken: Option<i64>,
    helped: bool,
    recording: Option<&'a str>,
    score: Option<u32>,
    seconds: Option<f64>,
    coins: u32,
}

impl Find<'_> {
    fn keep(&self, db: &Connection, round: &Round) -> Result<()> {
        db.execute(
            "INSERT INTO garden_finds(round_id,nth,plant_id,was_right,taken_id,helped,recording_id,score,seconds,coins,day)
             SELECT ?1,COALESCE(MAX(nth)+1,0),?2,?3,?4,?5,?6,?7,?8,?9,?10 FROM garden_finds WHERE round_id=?1",
            params![
                round.id,
                self.plant,
                self.was_right,
                self.taken,
                self.helped,
                self.recording,
                self.score,
                self.seconds,
                self.coins,
                today(db)?,
            ],
        )?;
        Ok(())
    }
}

pub(super) fn note_call(db: &Connection, input: &NoteGardenCallInput) -> Result<()> {
    let learner = store::learner_id(db)?;
    let round = Round::open(db, &learner, &input.round_id, GardenGame::Slingshot)?;
    round.carried(input.plant)?;
    if let Some(taken) = input.taken {
        round.carried(taken)?;
    }
    if !(0.0..=LONGEST).contains(&input.seconds) {
        return Err(refuse("Nobody takes that long, or so little."));
    }
    let find = Find {
        plant: input.plant,
        was_right: input.taken == Some(input.plant),
        taken: input.taken.filter(|taken| *taken != input.plant),
        helped: input.helped,
        seconds: Some(input.seconds),
        ..Find::default()
    };
    find.keep(db, &round)
}

/// What came of a word that was said, if the recording can be relied on.
fn judged(config: &Registry, text: &str, take: &Take) -> Option<Judged> {
    let judged = judge::judge(text, &take.transcript);
    let policy = &config.behavioral_shaping().gym;
    heard(policy, take.reason.as_deref(), &judged).then_some(judged)
}

pub(super) fn hear(
    db: &Connection,
    config: &Registry,
    input: &HearGardenWordInput,
) -> Result<GardenHeardView> {
    let learner = store::learner_id(db)?;
    let round = Round::open(db, &learner, &input.round_id, GardenGame::Megaphone)?;
    let card = round.card.as_deref();
    let card = card.ok_or_else(|| refuse("The card of this round is no longer there."))?;
    let take = Take::of(db, &input.recording_id, card, &round.session)?;
    let place = |plant: &i64| round.plants.iter().position(|one| one.plant == *plant);
    let there: Vec<usize> = input.there.iter().filter_map(place).collect();
    if there.len() < input.there.len() {
        return Err(refuse("That plant is not part of this round."));
    }
    // The same recording is the same find, whatever else is there by now.
    let known: Option<i64> = db
        .query_row(
            "SELECT plant_id FROM garden_finds WHERE round_id=?1 AND recording_id=?2",
            [&round.id, &input.recording_id],
            |r| r.get(0),
        )
        .optional()?;
    let texts = round.texts(db)?;
    let found = known
        .as_ref()
        .and_then(place)
        .or_else(|| closed_set::find(texts.iter().map(String::as_str), &there, &take.transcript));
    let found = found.and_then(|place| Some((place, judged(config, &texts[place], &take)?)));
    let Some((place, judged)) = found else {
        return Ok(GardenHeardView {
            heard: take.speaks(),
            transcript: take.transcript,
            plant: None,
            score: 0,
        });
    };
    let plant = round.plants[place].plant;
    let score = judge::share(&judged.parts);
    if known.is_none() {
        // Whoever was understood has known the word, however they said it.
        let find = Find {
            plant,
            was_right: true,
            helped: input.helped.contains(&plant),
            recording: Some(&input.recording_id),
            score: Some(score),
            ..Find::default()
        };
        find.keep(db, &round)?;
    }
    Ok(GardenHeardView {
        heard: true,
        transcript: take.transcript,
        plant: Some(plant),
        score,
    })
}

/// What a plant has already come to in a round.
struct Before {
    nth: u32,
    recording: Option<String>,
    score: u32,
    /// It was right, and nothing was there to help.
    knew_it: bool,
    coins: u32,
}

pub(super) fn water(
    db: &Connection,
    config: &Registry,
    input: &WaterGardenPlantInput,
) -> Result<GardenWateredView> {
    let learner = store::learner_id(db)?;
    let round = Round::open(db, &learner, &input.round_id, GardenGame::Watering)?;
    let carried = round.carried(input.plant)?;
    let card = carried.item.as_deref();
    let card = card.ok_or_else(|| refuse("The card of that plant is no longer there."))?;
    let take = Take::of(db, &input.recording_id, card, &round.session)?;
    let judged = take.judged();
    let score = take.score(&judged);
    let best = db.query_row(
        "SELECT MAX(score) FROM garden_finds WHERE plant_id=?1 AND recording_id<>?2",
        params![input.plant, input.recording_id],
        |r| r.get(0),
    )?;
    let policy = config.behavioral_shaping();
    let mut watered = GardenWateredView {
        heard: heard(&policy.gym, take.reason.as_deref(), &judged),
        words: judged.outcomes(),
        transcript: take.transcript,
        score,
        best,
        coins: 0,
        grows: false,
    };
    if !watered.heard {
        return Ok(watered);
    }
    let before: Option<Before> = db
        .query_row(
            "SELECT nth,recording_id,COALESCE(score,0),was_right AND NOT helped,coins FROM garden_finds
             WHERE round_id=?1 AND plant_id=?2",
            params![round.id, input.plant],
            |r| {
                Ok(Before {
                    nth: r.get(0)?,
                    recording: r.get(1)?,
                    score: r.get(2)?,
                    knew_it: r.get(3)?,
                    coins: r.get(4)?,
                })
            },
        )
        .optional()?;
    let was_right = score >= policy.garden.right_from_percent;
    // Whoever has known it by themselves in any of their takes has known it.
    let knew_it = before.as_ref().is_some_and(|before| before.knew_it);
    let knew_it = knew_it || (was_right && !input.helped);
    watered.grows = knew_it && carried.due && carried.step < FLOWER;
    // The same recording is the same find, however often it is asked about.
    if let Some(before) = &before
        && before.recording.as_deref() == Some(input.recording_id.as_str())
    {
        watered.coins = before.coins;
        return Ok(watered);
    }
    // Whoever says it once more keeps the better of both.
    if let Some(before) = &before
        && score <= before.score
    {
        if was_right && !input.helped {
            db.execute(
                "UPDATE garden_finds SET helped=0 WHERE round_id=?1 AND nth=?2",
                params![round.id, before.nth],
            )?;
        }
        return Ok(watered);
    }
    let earned = before.as_ref().map_or(0, |before| before.coins);
    let paid: u32 = db.query_row(
        "SELECT COUNT(*) FROM garden_finds WHERE plant_id=?1 AND day=?2 AND coins>0 AND round_id<>?3",
        params![input.plant, today(db)?, round.id],
        |r| r.get(0),
    )?;
    if was_right && paid < policy.economy_rewards.paid_takes_per_line_a_day {
        watered.coins = policy.garden.coins.per_watered.saturating_sub(earned);
    }
    let coins = earned + watered.coins;
    let Some(before) = before else {
        let find = Find {
            plant: input.plant,
            was_right,
            helped: input.helped,
            recording: Some(&input.recording_id),
            score: Some(score),
            coins,
            ..Find::default()
        };
        find.keep(db, &round)?;
        return Ok(watered);
    };
    db.execute(
        "UPDATE garden_finds SET was_right=?3,helped=?4,recording_id=?5,score=?6,coins=?7,
           found_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE round_id=?1 AND nth=?2",
        params![
            round.id,
            before.nth,
            was_right,
            input.helped && !before.knew_it,
            input.recording_id,
            score,
            coins,
        ],
    )?;
    Ok(watered)
}
