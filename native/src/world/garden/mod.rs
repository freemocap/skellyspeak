//! The garden. Words that the learner has met grow there, one step each time that they are known, and beetles sit on them that
//! are freed by whoever knows what they mean or can say them. Which words there are is in `words.rs`, which of them come up in
//! `rounds.rs`, how hard they are to be in `challenge.rs`, what was found in a round in `finds.rs`, and what grows of it and
//! what it pays in `growth.rs`. How the games go is up to the interface: the core is told what happened, and decides what was
//! said. A round lasts as long as its session of Practice does, and what was found by then counts, however it ended.
mod challenge;
mod finds;
mod growth;
mod plants;
mod rounds;
mod seeds;
mod words;

use super::WorldSnapshot;
use super::gym::{GymOutcome, GymWord};
use super::people::Speaker;
use crate::configuration::{LanguageContext, Registry};
use crate::model::Result;
pub(super) use growth::settle;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use ts_rs::TS;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum GardenGame {
    /// A word is called, and the beetle that carries its meaning has to be hit.
    Slingshot,
    /// The learner calls the words of the beetles, and the microphone stays on for all of it.
    Megaphone,
    /// One word after the other is said aloud, and nobody is in a hurry.
    Watering,
}

/// A word that grows.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GardenPlantView {
    #[ts(type = "number")]
    pub id: i64,
    /// Its card in Practice, where a recording of it belongs to one of its own.
    pub item_id: Option<String>,
    pub text: String,
    pub words: Vec<GymWord>,
    pub variety_id: String,
    /// What it means: in the language that it was explained in, or as interface text.
    pub gloss: Option<String>,
    pub label: Option<String>,
    /// What there is a picture of, as in “thing:lamp”, “item:warm-loaf”, “cafe:tea” and “phrase:soup”.
    pub thing: Option<String>,
    /// Who has said it to the learner.
    pub who: Option<Speaker>,
    /// 0 is a seed, 1 a sprout, 2 are leaves, 3 is a bud and 4 a flower.
    pub step: u32,
    /// In how many days it can grow again. Now if there are none.
    pub due_in_days: u32,
    /// The learner has asked what it means.
    pub looked_up: bool,
    /// It has never come up in a round.
    pub is_new: bool,
}

/// The most beetles that were freed in one round.
#[derive(Debug, Clone, Default, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GardenBests {
    pub slingshot: Option<u32>,
    pub megaphone: Option<u32>,
}

/// How hard it is for the learner in each game, from 0 to 100, going by how the rounds before went.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GardenFollows {
    pub slingshot: u8,
    pub megaphone: u8,
    pub watering: u8,
}

/// How things stand in the gardens of a language. All of them show the same plants.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GardenView {
    pub language_id: String,
    /// Flowers, then those that can grow now, and then the ones that have grown furthest.
    pub plants: Vec<GardenPlantView>,
    /// Plants that can grow now and have been in a round before.
    pub due: u32,
    pub flowers: u32,
    /// Words that could be planted, with the seeds that never came up in a round.
    pub words: u32,
    pub bests: GardenBests,
    /// Rounds in which something was found.
    pub rounds: u32,
    /// How hard it is here now if nobody chooses anything else.
    pub follows: GardenFollows,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct StartGardenRoundInput {
    pub village_id: String,
    pub game: GardenGame,
    /// How hard it should be, from 0 to 100. None goes by how things went for the learner.
    pub challenge: Option<u8>,
    /// The language things are explained in.
    pub explanation: String,
    pub explanation_variety: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GardenRoundView {
    pub id: String,
    /// The session of Practice that its recordings belong to.
    pub session_id: String,
    /// The card in it that everything belongs to that is called through the megaphone.
    pub item_id: Option<String>,
    pub game: GardenGame,
    /// How hard it is to be, from 0 to 100.
    pub challenge: u8,
    pub plants: Vec<GardenPlantView>,
}

/// A word was called, and something was hit or nothing.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NoteGardenCallInput {
    pub round_id: String,
    /// The plant whose word was called.
    #[ts(type = "number")]
    pub plant: i64,
    /// The one whose beetle was hit.
    #[ts(type = "number | null")]
    pub taken: Option<i64>,
    /// The word was there to read.
    pub helped: bool,
    pub seconds: f64,
}

/// Something was called through the megaphone.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct HearGardenWordInput {
    pub round_id: String,
    pub recording_id: String,
    /// The plants whose beetles were there, the likeliest first.
    #[ts(type = "number[]")]
    pub there: Vec<i64>,
    /// Those whose word was there to read or had just been heard.
    #[ts(type = "number[]")]
    pub helped: Vec<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GardenHeardView {
    /// Somebody said something, whatever it was.
    pub heard: bool,
    pub transcript: String,
    /// Whose word it was. None if it was none of them, or could have been several.
    #[ts(type = "number | null")]
    pub plant: Option<i64>,
    /// How much of it came across, of a hundred.
    pub score: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WaterGardenPlantInput {
    pub round_id: String,
    #[ts(type = "number")]
    pub plant: i64,
    pub recording_id: String,
    /// The word was there to read, or had just been heard.
    pub helped: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GardenWateredView {
    /// Without this it does not count, and can be said again.
    pub heard: bool,
    pub transcript: String,
    pub words: Vec<GymOutcome>,
    /// How much of it came across, of a hundred: what Practice says of the same recording.
    pub score: u32,
    /// The best score of this plant before.
    pub best: Option<u32>,
    /// What it pays that was not paid for it in this round before.
    pub coins: u32,
    /// They have known it by themselves, so it is one step farther once the round is over.
    pub grows: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FinishGardenRoundInput {
    pub round_id: String,
    /// So many beetles were freed, and so many of them one after the other at most.
    pub freed: u32,
    pub chain: u32,
    /// The plants whose words beetles got through with, because nobody knew them in time.
    #[ts(type = "number[]")]
    pub eaten: Vec<i64>,
}

/// How a plant did in a round.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GardenPlantResult {
    #[ts(type = "number")]
    pub id: i64,
    pub right: u32,
    pub wrong: u32,
    pub grew: bool,
    /// How far it has grown now.
    pub step: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GardenResultView {
    pub snapshot: WorldSnapshot,
    pub garden: GardenView,
    pub plants: Vec<GardenPlantResult>,
    /// How much of everything that was called or said came across, of a hundred. The right beetle is all of a word, and a
    /// wrong one nothing, like a plant that was eaten from.
    pub score: u32,
    pub freed: u32,
    pub chain: u32,
    pub coins: u32,
    /// More beetles were freed than in any round before.
    pub record: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GardenPlantInput {
    pub village_id: String,
    #[ts(type = "number")]
    pub plant: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GardenPickedView {
    pub snapshot: WorldSnapshot,
    pub garden: GardenView,
    pub coins: u32,
}

/// A word that the learner has looked up in a talk.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DropGardenSeedInput {
    pub message_id: String,
    /// Where the word begins in the message, in UTF-16 units.
    pub start: u32,
}

/// Words out of talks that are any good without the rest of what was said, as words are compared.
pub(super) fn good_words(
    db: &Connection,
    learner: &str,
    context: &LanguageContext,
) -> Result<BTreeSet<String>> {
    words::that_stand_alone(db, learner, context)
}

pub(super) fn read(db: &Connection, config: &Registry, village: &str) -> Result<GardenView> {
    plants::read(db, config, village)
}

pub(super) fn start(
    db: &Connection,
    config: &Registry,
    input: &StartGardenRoundInput,
) -> Result<GardenRoundView> {
    rounds::start(db, config, input)
}

pub(super) fn note_call(db: &Connection, input: &NoteGardenCallInput) -> Result<()> {
    finds::note_call(db, input)
}

pub(super) fn hear(
    db: &Connection,
    config: &Registry,
    input: &HearGardenWordInput,
) -> Result<GardenHeardView> {
    finds::hear(db, config, input)
}

pub(super) fn water(
    db: &Connection,
    config: &Registry,
    input: &WaterGardenPlantInput,
) -> Result<GardenWateredView> {
    finds::water(db, config, input)
}

pub(super) fn finish(
    db: &Connection,
    session: &str,
    config: &Registry,
    input: &FinishGardenRoundInput,
) -> Result<GardenResultView> {
    growth::finish(db, session, config, input)
}

/// Picks the flower of a plant, which pays. The plant stays.
pub(super) fn pick(
    db: &Connection,
    session: &str,
    config: &Registry,
    input: &GardenPlantInput,
) -> Result<GardenPickedView> {
    plants::pick(db, session, config, input)
}

/// The learner does not want a word. It never comes back.
pub(super) fn leave_out(
    db: &Connection,
    config: &Registry,
    input: &GardenPlantInput,
) -> Result<GardenView> {
    plants::leave_out(db, config, input)
}

/// Words out of talks, and what each of them means.
#[cfg(test)]
pub(super) fn out_of_talks(
    db: &Connection,
    language: &str,
    explanation: &str,
) -> Result<Vec<(String, String)>> {
    let learner = super::store::learner_id(db)?;
    let words = words::of_talks(db, &learner, language, explanation)?;
    let words = words.into_iter();
    Ok(words
        .filter_map(|word| Some((word.text, word.gloss?.0)))
        .collect())
}

/// Makes a seed of a word that was looked up in a talk, if it is any good for one. Returns whether there is one now that was not
/// there before.
pub(super) fn drop_seed(db: &Connection, input: &DropGardenSeedInput) -> Result<bool> {
    seeds::drop(db, input)
}
