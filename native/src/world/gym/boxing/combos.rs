//! Several things said in one go: what there is to say, and what came of each of them.
use super::super::endings::middle;
use super::super::judge::{Judgement, share};
use super::super::takes::{Take, heard};
use super::super::{GymOutcome, judge, missing, refuse, standing};
use super::bouts::Bout;
use super::{
    GymComboView, GymHitView, GymLandedView, GymStation, LandGymComboInput, ThrowGymComboInput,
};
use crate::configuration::Registry;
use crate::configuration::gym::GymPolicy;
use crate::drill::previews::DrillSource;
use crate::model::Result;
use crate::world::cards::card;
use crate::world::store;
use regex::Regex;
use rusqlite::{Connection, OptionalExtension, params};
use std::sync::LazyLock;

/// So many things can be said in one go, and so long one may take for them, in seconds.
const MOST: usize = 40;
const LONGEST: f64 = 600.0;

/// All of them as one text. Each is in it exactly as it is and stands for itself, so that whoever writes down what was said
/// does not make one sentence of it.
fn joined<'a>(texts: impl IntoIterator<Item = &'a str>) -> String {
    static ENDS: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"\p{Sentence_Terminal}[\p{Pe}\p{Pf}\p{Quotation_Mark}]*$")
            .expect("a valid pattern")
    });
    let parts: Vec<String> = texts
        .into_iter()
        .map(|text| {
            if ENDS.is_match(text.trim_end()) {
                text.to_owned()
            } else {
                format!("{text}.")
            }
        })
        .collect();
    parts.join(" ")
}

/// After how many of the words each of them ends.
fn ends<'a>(texts: impl IntoIterator<Item = &'a str>) -> Vec<usize> {
    texts
        .into_iter()
        .scan(0, |sum, text| {
            *sum += judge::parts(text).len();
            Some(*sum)
        })
        .collect()
}

pub(super) fn throw(
    db: &Connection,
    config: &Registry,
    input: &ThrowGymComboInput,
) -> Result<GymComboView> {
    let learner = store::learner_id(db)?;
    let bout = Bout::open(db, &learner, &input.bout_id)?;
    let order: Vec<usize> = input.order.iter().map(|place| *place as usize).collect();
    if order.is_empty()
        || order.len() > MOST
        || order.iter().any(|place| *place >= bout.items.len())
    {
        return Err(refuse("There is nothing at one of those numbers."));
    }
    let texts = bout.texts(db)?;
    let said = || order.iter().map(|place| texts[*place].as_str());
    let text = joined(said());
    let first = &bout.items[order[0]].item;
    let (explanation, explanation_variety, variety): (String, String, String) = db.query_row(
        "SELECT explanation_language,explanation_variety_id,variety_id FROM drill_items WHERE id=?1",
        [first],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;
    let context = config.resolve_pair(
        &bout.language,
        Some(&variety),
        &explanation,
        Some(&explanation_variety),
    )?;
    let card = card(db, &context, &text, &DrillSource::Own)?;
    let order = serde_json::to_string(&order)?;
    // The last one, asked for again before anything was said, is still that one.
    let last: Option<(u32, bool)> = db
        .query_row(
            "SELECT nth,recording_id IS NULL AND order_json=?2 FROM gym_combos WHERE bout_id=?1 ORDER BY nth DESC LIMIT 1",
            [&bout.id, &order],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let nth = last.map_or(0, |(nth, same)| nth + u32::from(!same));
    db.execute(
        "INSERT INTO gym_combos(bout_id,nth,order_json,drill_item_id,own_card) VALUES(?1,?2,?3,?4,?5)
         ON CONFLICT(bout_id,nth) DO NOTHING",
        params![bout.id, nth, order, card.id, card.own],
    )?;
    let number = |many: usize| u32::try_from(many).unwrap_or(u32::MAX);
    Ok(GymComboView {
        nth,
        item_id: card.id,
        words: standing::words(&text),
        ends: ends(said()).into_iter().map(number).collect(),
        text,
    })
}

/// What was said in one go before, as far as anything was.
struct Combo {
    order: Vec<usize>,
    item: String,
    recording: Option<String>,
    score: u32,
    seconds: Option<f64>,
    coins: u32,
}

impl Combo {
    fn find(db: &Connection, bout: &Bout, nth: u32) -> Result<Self> {
        let (combo, order): (Self, String) = db
            .query_row(
                "SELECT order_json,drill_item_id,recording_id,COALESCE(score,0),seconds,coins FROM gym_combos WHERE bout_id=?1 AND nth=?2",
                params![bout.id, nth],
                |r| {
                    let combo = Self {
                        order: Vec::new(),
                        item: r.get(1)?,
                        recording: r.get(2)?,
                        score: r.get(3)?,
                        seconds: r.get(4)?,
                        coins: r.get(5)?,
                    };
                    Ok((combo, r.get(0)?))
                },
            )
            .optional()?
            .ok_or_else(|| missing("That combination was never called."))?;
        Ok(Self {
            order: serde_json::from_str(&order)?,
            ..combo
        })
    }
}

/// What a combination pays altogether. At the bag it goes by how much of it came across, and at the speed bag so many right
/// ones pay a coin, wherever in the bout they were.
fn pays(
    db: &Connection,
    policy: &GymPolicy,
    bout: &Bout,
    nth: u32,
    hits: &[u32],
    score: u32,
) -> Result<u32> {
    if bout.station != GymStation::SpeedBag {
        let bag = &policy.bag;
        return Ok(if score >= bag.clean_from_percent {
            bag.coins_per_clean_combo
        } else if score >= bag.from_percent {
            bag.coins_per_combo
        } else {
            0
        });
    }
    let speed = &policy.speed_bag;
    let right = |hits: &[u32]| {
        let right = hits.iter().filter(|hit| **hit >= speed.right_from_percent);
        u32::try_from(right.count()).unwrap_or(u32::MAX)
    };
    let others: Vec<(String, u32)> = db
        .prepare(
            "SELECT hits_json,coins FROM gym_combos WHERE bout_id=?1 AND nth<>?2 AND hits_json IS NOT NULL",
        )?
        .query_map(params![bout.id, nth], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<_>>()?;
    let (mut all, mut paid) = (right(hits), 0);
    for (hits, coins) in &others {
        all += right(&serde_json::from_str::<Vec<u32>>(hits)?);
        paid += coins;
    }
    Ok((all / speed.right_per_coin).saturating_sub(paid))
}

pub(super) fn land(
    db: &Connection,
    config: &Registry,
    input: &LandGymComboInput,
) -> Result<GymLandedView> {
    let learner = store::learner_id(db)?;
    let bout = Bout::open(db, &learner, &input.bout_id)?;
    let combo = Combo::find(db, &bout, input.nth)?;
    if input
        .seconds
        .is_some_and(|seconds| !(seconds > 0.0 && seconds <= LONGEST))
    {
        return Err(refuse("Nobody takes that long, or so little."));
    }
    let take = Take::of(db, &input.recording_id, &combo.item, &bout.session)?;
    let policy = &config.behavioral_shaping().gym;
    let judged = take.judged();
    let texts = bout.texts(db)?;
    let ends = ends(combo.order.iter().map(|place| texts[*place].as_str()));
    if ends.last() != Some(&judged.parts.len()) {
        return Err(refuse("That recording is of another combination."));
    }
    let heard = heard(policy, take.reason.as_deref(), &judged);
    let mut from = 0;
    let hits: Vec<GymHitView> = combo
        .order
        .iter()
        .zip(&ends)
        .map(|(place, to)| {
            let parts = &judged.parts[from..*to];
            from = *to;
            GymHitView {
                item: u32::try_from(*place).unwrap_or(u32::MAX),
                score: if heard { share(parts) } else { 0 },
                words: outcomes(parts),
            }
        })
        .collect();
    let scores: Vec<u32> = hits.iter().map(|hit| hit.score).collect();
    let score = middle(
        scores.iter().sum(),
        u32::try_from(scores.len()).unwrap_or(u32::MAX),
    );
    let mut landed = GymLandedView {
        heard,
        transcript: take.transcript,
        hits,
        score,
        coins: 0,
    };
    if !heard {
        return Ok(landed);
    }
    // The same recording is the same combination, however often it is asked about.
    if combo.recording.as_deref() == Some(input.recording_id.as_str()) {
        landed.coins = combo.coins;
        return Ok(landed);
    }
    // Whoever says it once more keeps the better of both: the one of which more came, and then the quicker one.
    let quicker = match (input.seconds, combo.seconds) {
        (Some(now), Some(before)) => now < before,
        _ => false,
    };
    let better =
        combo.recording.is_none() || score > combo.score || (score == combo.score && quicker);
    if !better {
        return Ok(landed);
    }
    let coins = pays(db, policy, &bout, input.nth, &scores, score)?.max(combo.coins);
    landed.coins = coins - combo.coins;
    let right = f64::from(policy.speed_bag.right_from_percent) / 100.0;
    let words = judged.parts.iter().filter(|part| part.came >= right);
    db.execute(
        "UPDATE gym_combos SET recording_id=?3,hits_json=?4,words_right=?5,seconds=?6,score=?7,coins=?8,
           landed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE bout_id=?1 AND nth=?2",
        params![
            bout.id,
            input.nth,
            input.recording_id,
            serde_json::to_string(&scores)?,
            u32::try_from(words.count()).unwrap_or(u32::MAX),
            input.seconds,
            score,
            coins,
        ],
    )?;
    Ok(landed)
}

fn outcomes(parts: &[Judgement]) -> Vec<GymOutcome> {
    parts.iter().map(|part| part.outcome).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_part_of_a_combination_stands_for_itself() {
        for (texts, text, ends_at) in [
            (
                ["la taza", "¿Cómo estás?", "¡Hola!"],
                "la taza. ¿Cómo estás? ¡Hola!",
                [2, 4, 5],
            ),
            (["咖啡", "你好吗？", "茶"], "咖啡. 你好吗？ 茶.", [1, 2, 3]),
            (
                ["قَهْوِة", "شُو هَاد؟", "«أَهْلًا.»"],
                "قَهْوِة. شُو هَاد؟ «أَهْلًا.»",
                [1, 3, 4],
            ),
        ] {
            assert_eq!(joined(texts), text);
            assert_eq!(ends(texts), ends_at, "{text}");
            assert_eq!(judge::parts(text).len(), ends_at[2], "{text}");
            // Each of them can be found in it again, one after the other.
            let mut from = 0;
            for one in texts {
                from += text[from..].find(one).expect(one) + one.len();
            }
        }
    }
}
