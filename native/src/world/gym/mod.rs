//! The gym. Lines that people in the villages have said to the learner are lifted at its bar, several times around and with
//! fewer and fewer of their words there to read. What else stands in a gym was put in by the learner: a bag and a speed bag
//! for boxing (`boxing/`). How it pays is in `behavioral-shaping.yaml`. A round lasts as long as its session of Practice
//! does, and what was lifted by then counts, however it ended.
pub mod boxing;
mod challenge;
mod choice;
mod endings;
mod equipment;
pub(super) mod heard;
pub(super) mod judge;
mod lines;
mod meanings;
mod peeks;
mod rounds;
pub(super) mod standing;
pub(super) mod takes;
mod voice;

use super::WorldSnapshot;
use super::games::{missing, refuse};
use super::people::Speaker;
use crate::configuration::Registry;
use crate::model::Result;
use crate::speech::alignment::SpeechAudio;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// What one can train at in a gym. The bar is in every one of them.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum GymStation {
    Bar,
    /// Lines on the numbers of six punches, called out in combinations.
    Bag,
    /// One word after the other, as quick as they come.
    SpeedBag,
}

/// How long lines are that are lifted. The words of each are in `behavioral-shaping.yaml`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum GymLength {
    Short,
    Middle,
    Long,
    Any,
}

/// What became of one word of a line.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum GymOutcome {
    Came,
    Nearly,
    Missed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum GymMedal {
    Bronze,
    Silver,
    Gold,
}

/// How things stand in the gym for one language. The lines of all its towns come together there.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GymView {
    pub language_id: String,
    /// Lines that have rested for long enough, those that have not, and those out of talks that were never lifted.
    pub rested: u32,
    pub resting: u32,
    pub fresh: u32,
    /// In how many days the next one is rested, where none is now.
    pub rested_in_days: Option<u32>,
    /// Lines of which everything came once with nothing there to read.
    pub from_memory: u32,
    pub rounds: u32,
    pub medals: GymMedals,
    /// What stands in the gym of this village, the bar first.
    pub equipment: Vec<GymStation>,
    /// The best score of a round at the bar, of a hundred.
    pub best_round: Option<u32>,
    /// How often somebody has boxed here to the end, at either bag.
    pub bouts: u32,
    /// The best score at the bag, of a hundred, and the most words a minute at the speed bag.
    pub best_bag: Option<u32>,
    pub best_speed: Option<u32>,
    /// How hard lines are here now if nobody chooses anything else.
    pub follows: GymFollows,
}

/// How hard things are for the learner at each station, from 0 to 100, going by how the rounds before went.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GymFollows {
    pub bar: u8,
    pub bag: u8,
    pub speed_bag: u8,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GymMedals {
    pub bronze: u32,
    pub silver: u32,
    pub gold: u32,
}

/// Where a word stands in its line, in UTF-16 units.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GymWord {
    pub start: u32,
    pub end: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GymLineView {
    /// Its card in Practice, which is what a recording of it belongs to.
    pub item_id: String,
    pub text: String,
    pub variety_id: String,
    pub words: Vec<GymWord>,
    /// All that it means, in the language things are explained in, where that was found out before.
    pub meaning: Option<String>,
    /// Nobody, where it came with the language.
    pub who: Option<Speaker>,
    /// It pays as a rested line does. A new one counts as rested.
    pub rested: bool,
    pub fresh: bool,
    /// The best score that it was ever lifted with.
    pub best: Option<u32>,
    /// So many of its words were covered at most when it was lifted well. The next time can begin there.
    pub held: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GymRoundView {
    pub id: String,
    /// The session of Practice that its recordings belong to.
    pub session_id: String,
    pub lines: Vec<GymLineView>,
    /// How hard its lines were to be, from 0 to 100.
    pub challenge: u8,
    /// So many coins are left in its purse. With none in it, help costs nothing.
    pub purse: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct StartGymRoundInput {
    pub village_id: String,
    /// So many, of those there are to choose from.
    pub lines: u32,
    pub length: GymLength,
    /// How hard they should be, from 0 to 100. None goes by how things went for the learner.
    pub challenge: Option<u8>,
    /// The language things are explained in.
    pub explanation: String,
    pub explanation_variety: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LiftGymLineInput {
    pub round_id: String,
    pub item_id: String,
    /// Which time around it is, from 0. It can be said again for the same one, and the better of both counts.
    pub nth: u32,
    /// So many of its words were covered when its turn began. What was opened since is taken off here.
    pub covered: u32,
    pub recording_id: String,
}

/// Help with a line of which some is covered: one of its words, or all of it once more in its voice.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PeekGymLineInput {
    pub round_id: String,
    pub item_id: String,
    /// Which time around it is, from 0.
    pub nth: u32,
    /// The place of the word that is opened, from 0. None hears the line.
    pub word: Option<u32>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GymPeekView {
    /// So many coins are left in the purse, and so many this took. A word that is open already takes none.
    pub purse: u32,
    pub cost: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GymLineInput {
    pub round_id: String,
    pub item_id: String,
}

/// How a line came off.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GymLiftView {
    /// Without this it does not count, and can be said again.
    pub heard: bool,
    pub transcript: String,
    /// In the order of the line's words.
    pub words: Vec<GymOutcome>,
    /// How much of it came across, of a hundred: what Practice says of the same recording. It is all of it only if every
    /// word came.
    pub score: u32,
    /// The best score of this line before.
    pub best: Option<u32>,
    pub lamps: u32,
    /// What it pays that was not paid for this time around before.
    pub coins: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GymLineResult {
    pub item_id: String,
    /// The middle of all times around. One that was left out counts nothing.
    pub score: u32,
    /// The best score of this line, whenever that was.
    pub best: Option<u32>,
    /// It rests for so many days from now on. None if it is rested today.
    pub rests_days: u32,
    /// All of it came with nothing there to read, for the first time.
    pub from_memory: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GymResultView {
    pub snapshot: WorldSnapshot,
    pub gym: GymView,
    /// The middle of everything that could have been lifted.
    pub score: u32,
    pub medal: Option<GymMedal>,
    /// All it paid, and what of that was for the medal, and what came out of the purse.
    pub coins: u32,
    pub medal_coins: u32,
    pub purse: u32,
    /// It was better than any round before.
    pub record: bool,
    pub lines: Vec<GymLineResult>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AddGymEquipmentInput {
    pub village_id: String,
    pub station: GymStation,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GymAddedView {
    pub snapshot: WorldSnapshot,
    pub gym: GymView,
}

/// Whether so much of a line came across that somebody would have understood it, which is as much as two lamps take.
pub(super) fn understood(config: &Registry, line: &str, said: &str, reason: Option<&str>) -> bool {
    takes::understood(config, line, said, reason)
}

/// Pays for every round and every bout that is over and has not paid yet.
pub(super) fn settle(db: &Connection, learner: &str, config: &Registry) -> Result<()> {
    endings::settle(db, learner, config)?;
    boxing::settle(db, learner, config)
}

pub(super) fn read(db: &Connection, config: &Registry, village: &str) -> Result<GymView> {
    standing::read(db, config, village)
}

pub(super) fn start(
    db: &Connection,
    config: &Registry,
    input: &StartGymRoundInput,
) -> Result<GymRoundView> {
    rounds::start(db, config, input)
}

pub(super) fn lift(
    db: &Connection,
    config: &Registry,
    input: &LiftGymLineInput,
) -> Result<GymLiftView> {
    rounds::lift(db, config, input)
}

/// Opens a word of a line, or has it said once more, for a coin out of the purse of the round as long as there is one.
pub(super) fn peek(
    db: &Connection,
    config: &Registry,
    input: &PeekGymLineInput,
) -> Result<GymPeekView> {
    peeks::peek(db, config, input)
}

/// The learner does not want a line. It never comes back, and another one takes its place if there is time for it.
pub(super) fn leave_out(
    db: &Connection,
    config: &Registry,
    input: &GymLineInput,
) -> Result<GymRoundView> {
    rounds::leave_out(db, config, input)
}

pub(super) fn finish(
    db: &Connection,
    session: &str,
    config: &Registry,
    round: &str,
) -> Result<GymResultView> {
    endings::finish(db, session, config, round)
}

/// Puts something into the gym of a village, for coins.
pub(super) fn add(
    db: &Connection,
    session: &str,
    config: &Registry,
    input: &AddGymEquipmentInput,
) -> Result<GymAddedView> {
    equipment::add(db, session, config, input)
}

/// A line in the voice of whoever said it, as long as that is still there.
pub(super) fn voice(db: &Connection, item: &str) -> Result<Option<SpeechAudio>> {
    voice::of(db, item)
}
