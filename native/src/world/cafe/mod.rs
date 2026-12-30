//! Behind the counter of a café. Guests say what they would like, and whoever serves them has to have understood it: how
//! many, and of what. What they say is in `content/world/cafe.yaml`, and how much of it at once in `behavioral-shaping.yaml`.
//! A shift lasts as long as its session of Practice does, and whoever was served by then has paid, however it ended.
mod orders;
mod shifts;

use super::WorldSnapshot;
use super::people::Speaker;
use crate::configuration::Registry;
use crate::model::Result;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
pub(super) use shifts::settle;
use ts_rs::TS;

/// So many of one thing from the menu.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CafeItem {
    pub good: String,
    pub count: u32,
}

/// Something on the menu, and what people here say who want one of it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct CafeGoodView {
    pub id: String,
    /// Interface text.
    pub label: String,
    pub name: String,
}

/// How things stand behind the counter for one language.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct CafeView {
    pub language_id: String,
    /// How long orders are the next time, from 1, and how many steps there are.
    pub step: u32,
    pub steps: u32,
    pub menu: Vec<CafeGoodView>,
    /// Shifts without a clock, and everybody who was ever served.
    pub shifts: u32,
    pub served: u32,
    pub rush_open: bool,
    /// The most guests of one rush.
    pub best_rush: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct CafeGuestView {
    pub nth: u32,
    pub who: Speaker,
    /// What they say, all of it.
    pub text: String,
    /// What they want, as one says it back to them, and the card in Practice that a recording of it belongs to. There is no
    /// card in the rush, where nobody has the time.
    pub back: String,
    pub item_id: Option<String>,
    pub wants: Vec<CafeItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct CafeShiftView {
    pub id: String,
    /// The session of Practice that its recordings belong to.
    pub session_id: String,
    pub variety_id: String,
    /// So long it lasts, or as long as it takes.
    pub seconds: Option<u32>,
    /// So many stand at the counter at a time.
    pub at_once: u32,
    pub menu: Vec<CafeGoodView>,
    pub guests: Vec<CafeGuestView>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct StartCafeShiftInput {
    pub village_id: String,
    pub rush: bool,
    /// How long the orders are, from 1. None goes by itself, and on from the one that was played last.
    pub step: Option<u8>,
    /// The language things are explained in.
    pub explanation: String,
    pub explanation_variety: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ServeCafeGuestInput {
    pub shift_id: String,
    pub nth: u32,
    /// What is on the tray.
    pub tray: Vec<CafeItem>,
    /// The words were there to read. That costs nothing, but does not lead to longer orders either.
    pub read: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct CafeServedView {
    /// It was what they wanted. If not, they are still there, and say it again.
    pub right: bool,
    pub coins: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SayCafeOrderInput {
    pub shift_id: String,
    pub nth: u32,
    pub recording_id: String,
}

/// What came of saying an order back.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct CafeSaidView {
    /// Enough of it came across for a tip. It can be said again as often as one likes.
    pub understood: bool,
    pub transcript: String,
    pub coins: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct CafeResultView {
    pub snapshot: WorldSnapshot,
    pub cafe: CafeView,
    pub rush: bool,
    /// Guests who got what they wanted, those of them who got it at once, and those who gave a tip.
    pub served: u32,
    pub at_once: u32,
    pub tips: u32,
    /// All it paid, and what of that was for everybody being served at once, or for more guests than in any rush before.
    pub coins: u32,
    pub bonus: u32,
    pub record: bool,
    /// What there is on the menu from now on that was not there before.
    pub newly: Vec<CafeGoodView>,
}

pub(super) fn read(db: &Connection, config: &Registry, village: &str) -> Result<CafeView> {
    shifts::read(db, config, village)
}

pub(super) fn start(
    db: &Connection,
    config: &Registry,
    input: &StartCafeShiftInput,
) -> Result<CafeShiftView> {
    shifts::start(db, config, input)
}

pub(super) fn serve(
    db: &Connection,
    config: &Registry,
    input: &ServeCafeGuestInput,
) -> Result<CafeServedView> {
    shifts::serve(db, config, input)
}

/// Whoever says an order back gets a tip for it, as a waiter does.
pub(super) fn say_back(
    db: &Connection,
    config: &Registry,
    input: &SayCafeOrderInput,
) -> Result<CafeSaidView> {
    shifts::say_back(db, config, input)
}

pub(super) fn finish(
    db: &Connection,
    session: &str,
    config: &Registry,
    shift: &str,
) -> Result<CafeResultView> {
    shifts::finish(db, session, config, shift)
}
