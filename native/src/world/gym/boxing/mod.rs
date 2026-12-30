//! Boxing in the gym. At the bag up to six words, phrases or sentences stand on the numbers of six punches. Combinations of
//! them are called out, and the learner says what belongs to the numbers, in that order. At the speed bag one word comes
//! after the other, and is said as quick as it comes. What the learner picks from is put together in `picks.rs`, and what
//! came of it is judged as everywhere in the gym. A bout lasts as long as its session of Practice does.
mod bouts;
mod combos;
mod picks;
mod results;

use super::{GymLineView, GymOutcome, GymStation, GymView, GymWord};
use crate::configuration::Registry;
use crate::model::Result;
use crate::world::WorldSnapshot;
use crate::world::people::Speaker;
pub(super) use results::settle;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// What is said when boxing.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum GymKind {
    Words,
    Phrases,
    Sentences,
}

/// Something one could box with.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GymPick {
    pub text: String,
    pub variety_id: String,
    /// What it means, as interface text, where that came with the language.
    pub label: Option<String>,
    /// Who has said it to the learner.
    pub who: Option<Speaker>,
    /// The learner has put it into Practice themself.
    pub own: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GymPicksInput {
    pub village_id: String,
    pub kind: GymKind,
    /// The language things are explained in.
    pub explanation: String,
    pub explanation_variety: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GymPicksView {
    pub kind: GymKind,
    /// The best ones first. They are the same for a whole day.
    pub picks: Vec<GymPick>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GymPickInput {
    pub text: String,
    pub variety_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct StartGymBoutInput {
    pub village_id: String,
    /// One of the two bags, which has to stand there.
    pub station: GymStation,
    pub kind: GymKind,
    /// At the bag the first one is on the first number, and so on.
    pub picks: Vec<GymPickInput>,
    /// The language things are explained in.
    pub explanation: String,
    pub explanation_variety: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GymBoutView {
    pub id: String,
    /// The session of Practice that its recordings belong to.
    pub session_id: String,
    pub station: GymStation,
    pub kind: GymKind,
    /// In the order in which they were picked.
    pub items: Vec<GymLineView>,
    /// What one to six is called here when somebody counts aloud.
    pub numbers: Vec<String>,
    /// At the bag, the combinations that are called out, one after the other. Each number is the place of an item, from 0.
    pub calls: Vec<Vec<u32>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ThrowGymComboInput {
    pub bout_id: String,
    /// The places of the items that are to be said, from 0. The same one can come several times.
    pub order: Vec<u32>,
}

/// Several items to be said in one go.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GymComboView {
    pub nth: u32,
    /// The card in Practice that a recording of all of it belongs to.
    pub item_id: String,
    pub text: String,
    pub words: Vec<GymWord>,
    /// After so many of the words each item ends.
    pub ends: Vec<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LandGymComboInput {
    pub bout_id: String,
    pub nth: u32,
    pub recording_id: String,
    /// How long it took to say them, where that counts.
    pub seconds: Option<f64>,
}

/// What came of one item of a combination.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GymHitView {
    /// Its place among the items of the bout.
    pub item: u32,
    /// How much of it came across, of a hundred.
    pub score: u32,
    pub words: Vec<GymOutcome>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GymLandedView {
    /// Without this it does not count, and can be said again.
    pub heard: bool,
    pub transcript: String,
    /// In the order in which they were to be said.
    pub hits: Vec<GymHitView>,
    /// The middle of them.
    pub score: u32,
    /// What it pays that was not paid for this combination before.
    pub coins: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GymItemResult {
    pub item_id: String,
    /// So often it was there to be said, and the middle of how much came across.
    pub thrown: u32,
    pub score: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GymBoutResultView {
    pub snapshot: WorldSnapshot,
    pub gym: GymView,
    pub station: GymStation,
    /// The middle of all combinations.
    pub score: u32,
    /// At the speed bag, how many right words there were to the minute.
    pub words_per_minute: Option<u32>,
    /// All it paid, and what of that was for being better than ever before.
    pub coins: u32,
    pub bonus: u32,
    pub record: bool,
    pub items: Vec<GymItemResult>,
}

pub(in crate::world) fn picks(
    db: &Connection,
    config: &Registry,
    input: &GymPicksInput,
) -> Result<GymPicksView> {
    picks::read(db, config, input)
}

pub(in crate::world) fn start(
    db: &Connection,
    config: &Registry,
    input: &StartGymBoutInput,
) -> Result<GymBoutView> {
    bouts::start(db, config, input)
}

/// Gets ready what is to be said next, so that a recording has something to belong to.
pub(in crate::world) fn throw(
    db: &Connection,
    config: &Registry,
    input: &ThrowGymComboInput,
) -> Result<GymComboView> {
    combos::throw(db, config, input)
}

pub(in crate::world) fn land(
    db: &Connection,
    config: &Registry,
    input: &LandGymComboInput,
) -> Result<GymLandedView> {
    combos::land(db, config, input)
}

pub(in crate::world) fn finish(
    db: &Connection,
    session: &str,
    config: &Registry,
    bout: &str,
) -> Result<GymBoutResultView> {
    results::finish(db, session, config, bout)
}
