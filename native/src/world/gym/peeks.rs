//! Help at the bar: a covered word that is opened, and a line that is heard once more. It takes a coin out of the purse of the
//! round as long as there is one, and nothing after that, so that nobody is ever stuck. What was opened is kept, because it says
//! what the learner does not know yet.
use super::rounds::{Carried, Round};
use super::{GymPeekView, PeekGymLineInput, judge, refuse};
use crate::configuration::Registry;
use crate::model::Result;
use crate::world::store;
use rusqlite::{Connection, OptionalExtension, params};

/// What goes into the purse of a round: something for every line, as far as lifting it still pays today.
pub(super) fn filled(
    db: &Connection,
    config: &Registry,
    lines: &[Carried],
    today: i64,
) -> Result<u32> {
    let policy = config.behavioral_shaping();
    let mut paid =
        db.prepare("SELECT COUNT(*) FROM gym_lifts WHERE line_id=?1 AND day=?2 AND coins>0")?;
    lines.iter().try_fold(0, |sum, carried| {
        let paid: u32 = paid.query_row(params![carried.line, today], |r| r.get(0))?;
        let pays = policy.economy_rewards.paid_takes_per_line_a_day;
        Ok(sum + policy.gym.purse_per_line.min(pays.saturating_sub(paid)))
    })
}

/// What is left in it.
pub(super) fn left(db: &Connection, round: &str) -> Result<u32> {
    let (purse, spent): (u32, u32) = db.query_row(
        "SELECT purse,(SELECT COALESCE(SUM(cost),0) FROM gym_peeks p WHERE p.round_id=r.id) FROM gym_rounds r WHERE r.id=?1",
        [round],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    Ok(purse.saturating_sub(spent))
}

/// What of it is paid once the round is over: a coin for every lift that paid, as far as there are any left.
pub(super) fn paid(db: &Connection, round: &str) -> Result<u32> {
    let lifts: u32 = db.query_row(
        "SELECT COUNT(*) FROM gym_lifts WHERE round_id=?1 AND coins>0",
        [round],
        |r| r.get(0),
    )?;
    Ok(left(db, round)?.min(lifts))
}

/// So many words of a line can be read by now that were covered when its turn began, or nothing where all of it was heard.
pub(super) fn opened(db: &Connection, round: &str, line: i64, nth: u32) -> Result<Option<u32>> {
    let (words, heard): (u32, bool) = db.query_row(
        "SELECT COUNT(word),COUNT(*)>COUNT(word) FROM gym_peeks WHERE round_id=?1 AND line_id=?2 AND nth=?3",
        params![round, line, nth],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    Ok((!heard).then_some(words))
}

pub(super) fn peek(
    db: &Connection,
    config: &Registry,
    input: &PeekGymLineInput,
) -> Result<GymPeekView> {
    let learner = store::learner_id(db)?;
    let round = Round::open(db, &learner, &input.round_id)?;
    let line = round.line(db, &input.item_id)?.line;
    round.has_a_turn(input.nth)?;
    let purse = left(db, &round.id)?;
    let policy = &config.behavioral_shaping().gym;
    let mut price = policy.coins_per_hearing;
    if let Some(word) = input.word {
        price = policy.coins_per_opened_word;
        let text: String = db.query_row(
            "SELECT text FROM drill_items WHERE id=?1",
            [&input.item_id],
            |r| r.get(0),
        )?;
        if word as usize >= judge::parts(&text).len() {
            return Err(refuse("That line has no such word."));
        }
        let is_open = db
            .query_row(
                "SELECT 1 FROM gym_peeks WHERE round_id=?1 AND line_id=?2 AND nth=?3 AND word=?4",
                params![round.id, line, input.nth, word],
                |_| Ok(()),
            )
            .optional()?;
        if is_open.is_some() {
            return Ok(GymPeekView { purse, cost: 0 });
        }
    }
    let cost = price.min(purse);
    db.execute(
        "INSERT INTO gym_peeks(round_id,peek,line_id,nth,word,cost)
         SELECT ?1,COALESCE(MAX(peek)+1,0),?2,?3,?4,?5 FROM gym_peeks WHERE round_id=?1",
        params![round.id, line, input.nth, input.word, cost],
    )?;
    Ok(GymPeekView {
        purse: purse - cost,
        cost,
    })
}
