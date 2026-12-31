//! Who is it? On the square of a town somebody says whom they are looking for, and the learner finds that person in the crowd: a
//! game for the ear. Who stands there and what is said of whom is thrown in `crowd.rs`, out of what can be seen of somebody
//! (`seen.rs`). A model puts it into words and a second one reads them, and only a line that clearly fits the one who is meant is
//! kept (`lines.rs`, `reading.rs`). All of that happens before a round begins (`waiting.rs`). How a round goes and what it pays
//! is in `rounds.rs`. It lasts as long as its session of Practice does, and whoever was found by then has paid, however it ended.
mod challenge;
mod crowd;
pub(crate) mod graph;
mod lines;
mod reading;
mod rounds;
mod seen;
#[cfg(test)]
mod tests;
mod waiting;

use super::WorldSnapshot;
use super::people::Speaker;
use crate::configuration::Registry;
use crate::configuration::world_look::PersonLook;
use crate::model::Result;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use ts_rs::TS;
pub(crate) use waiting::{Ready, Waiting, prepare};

/// Something that somebody in the crowd has with them.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum SquareThing {
    Cat,
    Dog,
    Hen,
    Parrot,
    Book,
    Letter,
    Map,
    Cup,
    Bread,
    Cake,
    IceCream,
    Flowers,
    Umbrella,
    Guitar,
    Balloon,
    Ball,
    Present,
    Clock,
}

/// Somebody in the crowd, with everything that can be seen of them. They have no name, and nobody has met them.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct SquarePersonView {
    pub look: PersonLook,
    pub mustache: bool,
    pub earrings: bool,
    pub tie: bool,
    /// A flower in the hair.
    pub flower: bool,
    pub holds: Option<SquareThing>,
    /// How their hair falls, and when they blink.
    pub seed: u32,
}

/// Somebody who is looking for a person in the crowd.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct SquareCallView {
    pub nth: u32,
    pub who: Speaker,
    /// What they say, all of it.
    pub text: String,
    /// Who is meant, by their number among the people of the round.
    pub person: u32,
    /// Who comes to the square once that person has gone with them. Nobody at the end.
    pub comes: Option<u32>,
}

/// A round, with everything that is said in it. It is ready before it begins.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct SquareRoundView {
    pub id: String,
    pub language_id: String,
    pub variety_id: String,
    /// How hard it is to be, from 0 to 100.
    pub challenge: u8,
    /// Everybody who is there at some time. Their numbers go by this.
    pub people: Vec<SquarePersonView>,
    /// Those who stand there when it begins.
    pub there: Vec<u32>,
    pub calls: Vec<SquareCallView>,
}

/// How things stand on the squares of a language.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct SquareView {
    pub language_id: String,
    /// How hard it is here now if nobody chooses anything else, from 0 to 100.
    pub follows: u8,
    /// Rounds in which somebody was found.
    pub rounds: u32,
    /// The most that one round has come to, without what a record pays on top.
    pub best: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PrepareSquareRoundInput {
    pub village_id: String,
    /// How hard it should be, from 0 to 100. None goes by how things went for the learner.
    pub challenge: Option<u8>,
    /// The language things are explained in.
    pub explanation: String,
    pub explanation_variety: Option<String>,
}

/// Somebody in the crowd was pressed.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PickSquarePersonInput {
    pub round_id: String,
    pub nth: u32,
    pub person: u32,
    /// Whoever is looking for them was still speaking.
    pub early: bool,
    /// The words were there to read. That costs nothing, but does not make it harder either.
    pub read: bool,
    /// How long it took, from the first word on.
    pub seconds: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct SquarePickedView {
    /// They are the one.
    pub right: bool,
    pub coins: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct SquareResultView {
    pub snapshot: WorldSnapshot,
    pub square: SquareView,
    /// Everybody who was looked for, those of them who were found, and those who were found with the first press.
    pub calls: u32,
    pub found: u32,
    pub at_once: u32,
    /// And those who were found before everything was said.
    pub early: u32,
    /// All it paid, and what of that was for finding all of them at once, or for more than in any round before.
    pub coins: u32,
    pub bonus: u32,
    pub record: bool,
}

/// The kinds of things that can be said of somebody, and what there is of each, by the names that `world/square.yaml` has for them.
pub(crate) fn names() -> BTreeMap<&'static str, Vec<&'static str>> {
    seen::names()
}

pub(super) fn read(db: &Connection, config: &Registry, village: &str) -> Result<SquareView> {
    rounds::read(db, config, village)
}

/// A round that is ready begins.
pub(super) fn begin(db: &Connection, config: &Registry, ready: &Ready) -> Result<()> {
    rounds::begin(db, config, ready)
}

pub(super) fn pick(
    db: &Connection,
    config: &Registry,
    input: &PickSquarePersonInput,
) -> Result<SquarePickedView> {
    rounds::pick(db, config, input)
}

pub(super) fn finish(
    db: &Connection,
    session: &str,
    config: &Registry,
    round: &str,
) -> Result<SquareResultView> {
    rounds::finish(db, session, config, round)
}

pub(super) fn settle(db: &Connection, learner: &str, config: &Registry) -> Result<()> {
    rounds::settle(db, learner, config)
}
