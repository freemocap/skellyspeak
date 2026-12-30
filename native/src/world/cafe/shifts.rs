//! Shifts behind the counter: who comes, what they were brought, and what it paid.
use super::super::cards::{self, card};
use super::super::dice::Dice;
use super::super::games::{Town, missing, refuse, town_with};
use super::super::people::speaker;
use super::super::{earnings, pace, snapshot, store};
use super::orders::{Menu, Order, order};
use super::{
    CafeGoodView, CafeGuestView, CafeItem, CafeResultView, CafeSaidView, CafeServedView,
    CafeShiftView, CafeView, SayCafeOrderInput, ServeCafeGuestInput, StartCafeShiftInput,
};
use crate::configuration::Registry;
use crate::configuration::behavioral_shaping::{CafePolicy, CafeStep};
use crate::configuration::cafe::{Counter, Wanted};
use crate::configuration::world::LocationRole;
use crate::drill::previews::DrillSource;
use crate::drill::sessions;
use crate::learning::learner::pacing::record::Spot;
use crate::model::{AppError, Difficulty, ErrorCode, Result};
use crate::world::board::games::{self, Done, Played, Word};
use crate::world::gym::understood;
use rusqlite::{Connection, OptionalExtension, params};
use std::collections::{BTreeMap, BTreeSet};

/// What was brought wrong in so many of the last shifts comes up more often.
const LATELY: u32 = 3;
/// So many people can come by, those the learner has talked with last first.
const KNOWN_PEOPLE: u32 = 24;

fn number(many: usize) -> u32 {
    u32::try_from(many).unwrap_or(u32::MAX)
}

/// Whether there is an open café in a village of the learner's, and what is spoken there.
fn stands(db: &Connection, config: &Registry, learner: &str, village: &str) -> Result<Town> {
    town_with(db, config, learner, village, LocationRole::Cafe)?
        .ok_or_else(|| refuse("There is no open café here yet."))
}

fn counter<'c>(config: &'c Registry, town: &Town) -> Result<Counter<'c>> {
    let counter = config.cafe().counter(&town.language, &town.variety);
    counter.ok_or_else(|| refuse("Nobody can order anything in this language yet."))
}

/// A step that there is.
fn step(policy: &CafePolicy, step: u32) -> &CafeStep {
    let last = policy.steps.len() - 1;
    &policy.steps[(step.max(1) as usize - 1).min(last)]
}

fn menu(config: &Registry, counter: &Counter<'_>, step: &CafeStep) -> Vec<CafeGoodView> {
    let goods = config.cafe().goods.iter().take(step.menu as usize);
    goods
        .filter_map(|good| {
            let one = Wanted {
                good: &good.id,
                count: 1,
            };
            Some(CafeGoodView {
                id: good.id.clone(),
                label: good.label.clone(),
                name: counter.say(&one)?.to_owned(),
            })
        })
        .collect()
}

/// How long orders are by now, going by the last shift in which somebody was served, whoever wanted it that way. Whoever begins
/// does not begin with one coffee if they have been talking about other things for a long time.
fn stood(db: &Connection, config: &Registry, learner: &str, town: &Town) -> Result<u32> {
    let last: Option<u32> = db
        .query_row(
            "SELECT leads_to FROM cafe_shifts s
             WHERE learner_id=?1 AND language_id=?2 AND leads_to IS NOT NULL
               AND EXISTS(SELECT 1 FROM cafe_guests g WHERE g.shift_id=s.id AND g.served_at IS NOT NULL)
             ORDER BY finished_at DESC,rowid DESC LIMIT 1",
            [learner, &town.language],
            |r| r.get(0),
        )
        .optional()?;
    let steps = number(config.behavioral_shaping().cafe.steps.len());
    if let Some(last) = last {
        return Ok(last.clamp(1, steps));
    }
    let spot = Spot {
        learner,
        language: &town.language,
        variety: &town.variety,
    };
    let first = match pace::now(db, config, spot, None)?.level {
        Difficulty::AbsoluteZero | Difficulty::Beginner => 1,
        Difficulty::Intermediate => 3,
        Difficulty::Advanced | Difficulty::Fluent => 5,
    };
    Ok(first.min(steps))
}

fn view(db: &Connection, config: &Registry, learner: &str, town: &Town) -> Result<CafeView> {
    let policy = &config.behavioral_shaping().cafe;
    let now = stood(db, config, learner, town)?;
    let (shifts, best_rush, served): (u32, Option<u32>, u32) = db.query_row(
        "WITH over AS (
           SELECT s.rush,(SELECT COUNT(*) FROM cafe_guests g WHERE g.shift_id=s.id AND g.served_at IS NOT NULL) AS served
           FROM cafe_shifts s WHERE s.learner_id=?1 AND s.language_id=?2 AND s.finished_at IS NOT NULL)
         SELECT COUNT(*) FILTER (WHERE rush=0 AND served>0),MAX(served) FILTER (WHERE rush=1),COALESCE(SUM(served),0) FROM over",
        [learner, &town.language],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;
    Ok(CafeView {
        language_id: town.language.clone(),
        step: now,
        steps: number(policy.steps.len()),
        menu: menu(config, &counter(config, town)?, step(policy, now)),
        shifts,
        served,
        rush_open: shifts >= policy.rush.opens_after_shifts,
        best_rush: best_rush.filter(|best| *best > 0),
    })
}

pub(super) fn read(db: &Connection, config: &Registry, village: &str) -> Result<CafeView> {
    let learner = store::learner_id(db)?;
    let town = stands(db, config, &learner, village)?;
    view(db, config, &learner, &town)
}

/// Who comes by: people of this language that the learner has talked with, and the neighbors of the café.
fn people(db: &Connection, learner: &str, language: &str, village: &str) -> Result<Vec<String>> {
    Ok(db
        .prepare(
            "SELECT n.id FROM village_npcs n JOIN villages v ON v.id=n.village_id
             WHERE v.learner_id=?1 AND v.language_id=?2 AND (n.last_visited_at IS NOT NULL OR v.id=?3)
             ORDER BY n.last_visited_at IS NULL,n.last_visited_at DESC,n.rowid LIMIT ?4",
        )?
        .query_map(params![learner, language, village, KNOWN_PEOPLE], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?)
}

/// What the learner has brought somebody who wanted something else, in the last few shifts.
fn missed(db: &Connection, learner: &str, language: &str) -> Result<BTreeSet<String>> {
    let rows: Vec<String> = db
        .prepare(
            "SELECT g.wants_json FROM cafe_guests g WHERE g.misses>0 AND g.shift_id IN (
               SELECT id FROM cafe_shifts WHERE learner_id=?1 AND language_id=?2 AND finished_at IS NOT NULL
               ORDER BY rowid DESC LIMIT ?3)",
        )?
        .query_map(params![learner, language, LATELY], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    let mut goods = BTreeSet::new();
    for wants in rows {
        let wants: Vec<CafeItem> = serde_json::from_str(&wants)?;
        goods.extend(wants.into_iter().map(|item| item.good));
    }
    Ok(goods)
}

/// Everything that is ordered in a shift. It begins a little easier than it goes on, and whatever is new on the menu is
/// ordered more than once.
fn orders(
    config: &Registry,
    counter: &Counter<'_>,
    at: u32,
    missed: &BTreeSet<String>,
    rush: bool,
    dice: &mut Dice,
) -> Result<Vec<Order>> {
    let policy = &config.behavioral_shaping().cafe;
    let many = if rush {
        policy.rush.guests
    } else {
        policy.guests_per_shift
    };
    let now = step(policy, at);
    let before = step(policy, at.saturating_sub(1));
    let goods: Vec<&str> = config
        .cafe()
        .goods
        .iter()
        .map(|good| good.id.as_str())
        .collect();
    let new = (!rush && now.menu > before.menu)
        .then(|| goods.get(now.menu as usize - 1).copied())
        .flatten();
    let mut orders: Vec<Order> = Vec::with_capacity(many as usize);
    for nth in 0..many {
        let easy = !rush && nth < many / 3;
        let step = if easy { before } else { now };
        let menu = Menu {
            goods: &goods[..step.menu as usize],
            missed,
        };
        let must = new.filter(|_| !easy && nth % 2 == 0);
        // Nobody wants the same as whoever stood there before them, as far as there is something else.
        let mut next = None;
        for _ in 0..8 {
            next = order(counter, step, &menu, must, dice);
            let same = |other: &Order| next.as_ref().is_some_and(|next| next.wants == other.wants);
            if !orders.last().is_some_and(same) {
                break;
            }
        }
        orders.push(next.ok_or_else(|| {
            AppError::new(ErrorCode::Validation, "There are no words for an order.")
        })?);
    }
    Ok(orders)
}

pub(super) fn start(
    db: &Connection,
    config: &Registry,
    input: &StartCafeShiftInput,
) -> Result<CafeShiftView> {
    let learner = store::learner_id(db)?;
    let town = stands(db, config, &learner, &input.village_id)?;
    let context = config.resolve_pair(
        &town.language,
        Some(&town.variety),
        &input.explanation,
        input.explanation_variety.as_deref(),
    )?;
    let counter = counter(config, &town)?;
    // Whatever was going on ends with this, and pays before anything new begins.
    let session = sessions::begin(db, &town.language)?;
    earnings::settle(db, &learner, config)?;
    let policy = &config.behavioral_shaping().cafe;
    let now = view(db, config, &learner, &town)?;
    let chosen = input.step.map(u32::from);
    if chosen.is_some_and(|step| !(1..=now.steps).contains(&step)) {
        return Err(refuse("Orders do not get that long, or that short."));
    }
    let at = chosen.unwrap_or(now.step);
    if input.rush && !now.rush_open {
        return Err(refuse(
            "The rush begins after a first shift without a clock.",
        ));
    }
    let id = uuid::Uuid::new_v4().to_string();
    let mut dice = Dice::of(&id);
    let known = people(db, &learner, &town.language, &input.village_id)?;
    let mut waiting: Vec<String> = Vec::new();
    db.execute(
        "INSERT INTO cafe_shifts(id,learner_id,village_id,language_id,session_id,rush,step) VALUES(?1,?2,?3,?4,?5,?6,?7)",
        params![id, learner, input.village_id, town.language, session, input.rush, at],
    )?;
    let missed = missed(db, &learner, &town.language)?;
    // The clock is for what one knows already, unless somebody wants it otherwise.
    let long = if input.rush && chosen.is_none() {
        at.saturating_sub(1).max(1)
    } else {
        at
    };
    let all = orders(config, &counter, long, &missed, input.rush, &mut dice)?;
    let mut guests = Vec::with_capacity(all.len());
    for (nth, order) in all.into_iter().enumerate() {
        // Everybody comes once before anybody comes again.
        if waiting.is_empty() {
            waiting = dice.shuffled(known.clone());
        }
        let Some(npc) = waiting.pop() else {
            return Err(refuse("Nobody lives here who could come by."));
        };
        let card = (!input.rush)
            .then(|| card(db, &context, &order.back, &DrillSource::Own))
            .transpose()?;
        let (item, own) = match &card {
            Some(card) => (Some(card.id.as_str()), card.own),
            None => (None, false),
        };
        db.execute(
            "INSERT INTO cafe_guests(shift_id,nth,npc_id,text,back,wants_json,drill_item_id,own_card) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)",
            params![id, number(nth), npc, order.text, order.back, serde_json::to_string(&order.wants)?, item, own],
        )?;
        let Some(who) = speaker(db, config, &npc)? else {
            return Err(refuse("Somebody here has no face yet."));
        };
        guests.push(CafeGuestView {
            nth: number(nth),
            who,
            text: order.text,
            back: order.back,
            item_id: item.map(str::to_owned),
            wants: order.wants,
        });
    }
    db.execute("UPDATE metadata SET revision=revision+1", [])?;
    Ok(CafeShiftView {
        id,
        session_id: session,
        variety_id: town.variety,
        seconds: input.rush.then_some(policy.rush.seconds),
        at_once: if input.rush { policy.rush.at_once } else { 1 },
        menu: menu(config, &counter, step(policy, at)),
        guests,
    })
}

struct Shift {
    id: String,
    village: Option<String>,
    language: String,
    session: String,
    rush: bool,
    step: u32,
    over: bool,
}

impl Shift {
    const COLUMNS: &'static str =
        "id,village_id,language_id,session_id,rush,step,finished_at IS NOT NULL";

    fn read(r: &rusqlite::Row<'_>) -> rusqlite::Result<Self> {
        Ok(Self {
            id: r.get(0)?,
            village: r.get(1)?,
            language: r.get(2)?,
            session: r.get(3)?,
            rush: r.get(4)?,
            step: r.get(5)?,
            over: r.get(6)?,
        })
    }

    fn find(db: &Connection, learner: &str, id: &str) -> Result<Self> {
        let sql = format!(
            "SELECT {} FROM cafe_shifts WHERE id=?1 AND learner_id=?2",
            Self::COLUMNS
        );
        db.query_row(&sql, [id, learner], Self::read)
            .optional()?
            .ok_or_else(|| missing("That shift could not be found."))
    }

    /// One that is still going on.
    fn open(db: &Connection, learner: &str, id: &str) -> Result<Self> {
        let shift = Self::find(db, learner, id)?;
        let left: bool = db.query_row(
            "SELECT ended_at IS NOT NULL FROM drill_sessions WHERE id=?1",
            [&shift.session],
            |r| r.get(0),
        )?;
        if shift.over || left {
            return Err(AppError::new(ErrorCode::Conflict, "That shift is over."));
        }
        Ok(shift)
    }
}

fn counted(items: &[CafeItem]) -> BTreeMap<&str, u32> {
    let mut all = BTreeMap::new();
    for item in items.iter().filter(|item| item.count > 0) {
        *all.entry(item.good.as_str()).or_default() += item.count;
    }
    all
}

pub(super) fn serve(
    db: &Connection,
    config: &Registry,
    input: &ServeCafeGuestInput,
) -> Result<CafeServedView> {
    let learner = store::learner_id(db)?;
    let shift = Shift::open(db, &learner, &input.shift_id)?;
    let (wants, misses, coins, served): (String, u32, u32, bool) = db
        .query_row(
            "SELECT wants_json,misses,coins,served_at IS NOT NULL FROM cafe_guests WHERE shift_id=?1 AND nth=?2",
            params![shift.id, input.nth],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .optional()?
        .ok_or_else(|| missing("That guest is not here."))?;
    // Whoever has their order keeps it, however often they are asked about.
    if served {
        return Ok(CafeServedView { right: true, coins });
    }
    let wants: Vec<CafeItem> = serde_json::from_str(&wants)?;
    let right = counted(&wants) == counted(&input.tray);
    let policy = &config.behavioral_shaping().cafe;
    let coins = match (right, shift.rush, misses) {
        (false, ..) => 0,
        (true, true, _) => policy.rush.coins_per_guest,
        (true, false, 0) => policy.coins_at_once,
        (true, false, _) => policy.coins_later,
    };
    db.execute(
        "UPDATE cafe_guests SET misses=misses+?3,read=MAX(read,?4),coins=?5,
           served_at=CASE WHEN ?3=0 THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') END WHERE shift_id=?1 AND nth=?2",
        params![shift.id, input.nth, u32::from(!right), input.read, coins],
    )?;
    Ok(CafeServedView { right, coins })
}

pub(super) fn say_back(
    db: &Connection,
    config: &Registry,
    input: &SayCafeOrderInput,
) -> Result<CafeSaidView> {
    let learner = store::learner_id(db)?;
    let shift = Shift::open(db, &learner, &input.shift_id)?;
    let (back, item, tip): (String, Option<String>, u32) = db
        .query_row(
            "SELECT back,drill_item_id,tip FROM cafe_guests WHERE shift_id=?1 AND nth=?2",
            params![shift.id, input.nth],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?
        .ok_or_else(|| missing("That guest is not here."))?;
    let take = db
        .query_row(
            "SELECT a.transcript,json_extract(a.comparison,'$.reliability.reason') FROM drill_attempts a
             WHERE a.transcription_attempt_id=?1 AND a.drill_item_id=?2",
            params![input.recording_id, item],
            |r| Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?)),
        )
        .optional()?;
    let (transcript, reason) = take.ok_or_else(|| missing("That recording could not be found."))?;
    let understood = understood(config, &back, &transcript, reason.as_deref());
    let coins = config.behavioral_shaping().cafe.coins_for_a_tip;
    // There is one tip for each guest, however often it is said.
    let coins = if understood && tip == 0 { coins } else { 0 };
    if coins > 0 {
        db.execute(
            "UPDATE cafe_guests SET tip=?3 WHERE shift_id=?1 AND nth=?2",
            params![shift.id, input.nth, coins],
        )?;
    }
    Ok(CafeSaidView {
        understood,
        transcript,
        coins,
    })
}

/// What the guests of a shift add up to.
struct Sum {
    guests: u32,
    served: u32,
    at_once: u32,
    /// Those served at once with nothing there to read.
    by_ear: u32,
    tips: u32,
    coins: u32,
}

fn sum(db: &Connection, shift: &str) -> Result<Sum> {
    Ok(db.query_row(
        "SELECT COUNT(*),COUNT(served_at),COUNT(served_at) FILTER (WHERE misses=0),
                COUNT(served_at) FILTER (WHERE misses=0 AND read=0),COUNT(*) FILTER (WHERE tip>0),COALESCE(SUM(coins+tip),0)
         FROM cafe_guests WHERE shift_id=?1",
        [shift],
        |r| {
            Ok(Sum {
                guests: r.get(0)?,
                served: r.get(1)?,
                at_once: r.get(2)?,
                by_ear: r.get(3)?,
                tips: r.get(4)?,
                coins: r.get(5)?,
            })
        },
    )?)
}

/// The most guests of any rush before this one.
fn best_before(db: &Connection, learner: &str, shift: &Shift) -> Result<u32> {
    Ok(db.query_row(
        "SELECT COALESCE(MAX((SELECT COUNT(*) FROM cafe_guests g WHERE g.shift_id=s.id AND g.served_at IS NOT NULL)),0)
         FROM cafe_shifts s WHERE s.learner_id=?1 AND s.language_id=?2 AND s.rush=1
           AND s.rowid<(SELECT rowid FROM cafe_shifts WHERE id=?3)",
        [learner, &shift.language, &shift.id],
        |r| r.get(0),
    )?)
}

/// What it pays besides, and whether that is for a rush with more guests than any before.
fn bonus(
    db: &Connection,
    learner: &str,
    policy: &CafePolicy,
    shift: &Shift,
    sum: &Sum,
) -> Result<(u32, bool)> {
    if !shift.rush {
        let all = sum.guests > 0 && sum.at_once == sum.guests;
        return Ok((if all { policy.coins_for_all_at_once } else { 0 }, false));
    }
    // The first rush has nothing to be better than.
    let best = best_before(db, learner, shift)?;
    let record = best > 0 && sum.served > best;
    Ok((
        if record {
            policy.rush.coins_for_a_record
        } else {
            0
        },
        record,
    ))
}

/// Pays for every shift that is over and has not paid yet. One is over when its session of Practice is, whoever ended
/// that: the learner, another shift, or the app that was closed.
pub(crate) fn settle(db: &Connection, learner: &str, config: &Registry) -> Result<()> {
    let over = db
        .prepare(&format!(
            "SELECT {} FROM cafe_shifts WHERE learner_id=?1 AND finished_at IS NULL
               AND EXISTS(SELECT 1 FROM drill_sessions s WHERE s.id=session_id AND s.ended_at IS NOT NULL)
             ORDER BY rowid",
            Shift::COLUMNS
        ))?
        .query_map([learner], Shift::read)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for shift in over {
        end(db, learner, config, &shift)?;
    }
    Ok(())
}

fn end(db: &Connection, learner: &str, config: &Registry, shift: &Shift) -> Result<()> {
    let policy = &config.behavioral_shaping().cafe;
    let sum = sum(db, &shift.id)?;
    let (bonus, _) = bonus(db, learner, policy, shift, &sum)?;
    let coins = sum.coins + bonus;
    // It takes a whole shift to say anything about how long the orders should be.
    let leads_to = if shift.rush || sum.served < sum.guests {
        shift.step
    } else if sum.by_ear >= policy.up_from {
        (shift.step + 1).min(number(policy.steps.len()))
    } else if sum.at_once < policy.down_below {
        (shift.step - 1).max(1)
    } else {
        shift.step
    };
    db.execute(
        "UPDATE cafe_shifts SET coins=?2,leads_to=?3,finished_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?1",
        params![shift.id, coins, leads_to],
    )?;
    // Cards that were only made for saying an order back are put away with it.
    let own: Vec<String> = db
        .prepare(
            "SELECT drill_item_id FROM cafe_guests WHERE shift_id=?1 AND own_card=1 AND drill_item_id IS NOT NULL",
        )?
        .query_map([&shift.id], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    cards::put_away(db, own.iter().map(String::as_str))?;
    if coins > 0 {
        earnings::record(
            db,
            learner,
            config,
            earnings::Entry {
                village: shift.village.as_deref(),
                delta: i64::from(coins),
                reason: "favor_completed",
                source_kind: "bonus_drop",
                source: &format!("cafe:{}", shift.id),
                details: serde_json::json!({ "kind": "cafeShift", "rush": shift.rush, "served": sum.served }),
            },
        )?;
    }
    let played = Played {
        village: shift.village.as_deref(),
        done: Done::Served {
            guests: sum.served,
            at_once: sum.at_once,
            full: shift.rush,
        },
        // More guests are more of a story, and among as many those that went well.
        worth: sum.served * 100 + sum.at_once,
        words: wanted(db, &shift.id)?,
    };
    games::tell(db, learner, &played)
}

/// What everybody wanted who got it, and who had to say it again. Those who had to do so most often come first.
fn wanted(db: &Connection, shift: &str) -> Result<Vec<Word>> {
    Ok(db
        .prepare(
            "SELECT back,npc_id,misses>0 FROM cafe_guests WHERE shift_id=?1 AND served_at IS NOT NULL
             ORDER BY misses DESC,nth",
        )?
        .query_map([shift], |r| {
            Ok(Word {
                text: r.get(0)?,
                npc: r.get(1)?,
                hard: r.get(2)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?)
}

pub(super) fn finish(
    db: &Connection,
    session: &str,
    config: &Registry,
    id: &str,
) -> Result<CafeResultView> {
    let learner = store::learner_id(db)?;
    let shift = Shift::find(db, &learner, id)?;
    sessions::close(db, &shift.session, "left")?;
    earnings::settle(db, &learner, config)?;
    let policy = &config.behavioral_shaping().cafe;
    let sum = sum(db, id)?;
    let (bonus, record) = bonus(db, &learner, policy, &shift, &sum)?;
    let (coins, leads_to): (u32, u32) = db.query_row(
        "SELECT coins,leads_to FROM cafe_shifts WHERE id=?1",
        [id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let variety: String = db.query_row(
        "SELECT variety_id FROM villages WHERE id=?1",
        [&shift.village],
        |r| r.get(0),
    )?;
    let town = Town {
        language: shift.language.clone(),
        variety,
    };
    let counter = counter(config, &town)?;
    let before = menu(config, &counter, step(policy, shift.step));
    let newly = menu(config, &counter, step(policy, leads_to))
        .into_iter()
        .filter(|good| !before.contains(good))
        .collect();
    Ok(CafeResultView {
        snapshot: snapshot::read_world_snapshot(db, session, config)?,
        cafe: view(db, config, &learner, &town)?,
        rush: shift.rush,
        served: sum.served,
        at_once: sum.at_once,
        tips: sum.tips,
        coins,
        bonus,
        record,
        newly,
    })
}
