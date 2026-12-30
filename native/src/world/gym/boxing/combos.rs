//! Several things said in one go: what there is to say, and what came of each of them.
use super::super::endings::middle;
use super::super::judge::Judgement;
use super::super::takes::{Take, heard};
use super::super::{GymOutcome, judge, missing, refuse, standing};
use super::bouts::Bout;
use super::{
    GymComboView, GymHitView, GymLandedView, GymStation, LandGymComboInput, ThrowGymComboInput,
};
use crate::configuration::Registry;
use crate::configuration::gym::GymPolicy;
use crate::model::{AppError, ErrorCode, Result};
use crate::world::cards::joined;
use crate::world::store;
use rusqlite::{Connection, OptionalExtension, params};

/// So long one may take for something, in seconds.
const LONGEST: f64 = 600.0;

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

pub(super) fn throw(db: &Connection, input: &ThrowGymComboInput) -> Result<GymComboView> {
    let learner = store::learner_id(db)?;
    let mut bout = Bout::open(db, &learner, &input.bout_id)?;
    if bout.station == GymStation::SpeedBag {
        return Err(refuse("At the speed bag every word comes by itself."));
    }
    let order = bout.places(&input.order)?;
    bout.come_up(db, &order)?;
    let texts = bout.texts(db)?;
    let said = || order.iter().map(|place| texts[*place].as_str());
    bout.expects(db, said())?;
    let text = joined(said());
    let order = serde_json::to_string(&order)?;
    // One that nothing was heard for is still that one when it comes again, so that it counts once. So is the last one, asked for
    // again before anything was said.
    let nth: u32 = db.query_row(
        "SELECT COALESCE(MAX(nth) FILTER (WHERE recording_id IS NULL AND order_json=?2 AND nth IN (?3,last)),last+1,0)
         FROM (SELECT nth,recording_id,order_json,MAX(nth) OVER () AS last FROM gym_combos WHERE bout_id=?1)",
        params![bout.id, order, input.again],
        |r| r.get(0),
    )?;
    db.execute(
        "INSERT INTO gym_combos(bout_id,nth,order_json) VALUES(?1,?2,?3) ON CONFLICT(bout_id,nth) DO NOTHING",
        params![bout.id, nth, order],
    )?;
    let number = |many: usize| u32::try_from(many).unwrap_or(u32::MAX);
    Ok(GymComboView {
        nth,
        item_id: bout.card()?.to_owned(),
        words: standing::words(&text),
        ends: ends(said()).into_iter().map(number).collect(),
        text,
    })
}

/// What was called in one go, and the best that was said for it, as far as anything was.
#[derive(Default)]
pub(super) struct Combo {
    pub nth: u32,
    pub order: Vec<usize>,
    pub recording: Option<String>,
    pub score: u32,
    pub seconds: Option<f64>,
    pub coins: u32,
}

/// Something that was said for one, and what came of it.
pub(super) struct Said<'a> {
    pub recording: &'a str,
    /// How much of each of its things came across, of a hundred, and the middle of them.
    pub scores: Vec<u32>,
    pub score: u32,
    pub parts: &'a [Judgement],
    pub seconds: Option<f64>,
}

impl Combo {
    const COLUMNS: &'static str =
        "nth,order_json,recording_id,COALESCE(score,0),seconds,coins FROM gym_combos";

    /// What there was to say, if that was only one thing.
    pub fn only(&self) -> Option<usize> {
        match self.order.as_slice() {
            [place] => Some(*place),
            _ => None,
        }
    }

    /// The one that this is so of, among all of a bout.
    pub fn find(
        db: &Connection,
        bout: &Bout,
        is: &str,
        value: &dyn rusqlite::ToSql,
    ) -> Result<Option<Self>> {
        let sql = format!("SELECT {} WHERE bout_id=?1 AND {is}=?2", Self::COLUMNS);
        let found: Option<(Self, String)> = db
            .query_row(&sql, params![bout.id, value], |r| {
                let combo = Self {
                    nth: r.get(0)?,
                    order: Vec::new(),
                    recording: r.get(2)?,
                    score: r.get(3)?,
                    seconds: r.get(4)?,
                    coins: r.get(5)?,
                };
                Ok((combo, r.get(1)?))
            })
            .optional()?;
        found
            .map(|(combo, order)| {
                Ok(Self {
                    order: serde_json::from_str(&order)?,
                    ..combo
                })
            })
            .transpose()
    }

    /// Whoever says it once more keeps the better of both: the one of which more came, and then the quicker one. Returns what
    /// it pays that was not paid for it before.
    pub fn keep(
        &self,
        db: &Connection,
        policy: &GymPolicy,
        bout: &Bout,
        said: &Said<'_>,
    ) -> Result<u32> {
        // The same recording is the same combination, however often it is asked about.
        if self.recording.as_deref() == Some(said.recording) {
            return Ok(self.coins);
        }
        let quicker = match (said.seconds, self.seconds) {
            (Some(now), Some(before)) => now < before,
            _ => false,
        };
        let better = self.recording.is_none()
            || said.score > self.score
            || (said.score == self.score && quicker);
        if !better {
            return Ok(0);
        }
        let coins = pays(db, policy, bout, self.nth, said)?.max(self.coins);
        let right = f64::from(policy.speed_bag.right_from_percent) / 100.0;
        let words = said.parts.iter().filter(|part| part.came >= right);
        db.execute(
            "UPDATE gym_combos SET recording_id=?3,hits_json=?4,words_right=?5,seconds=?6,score=?7,coins=?8,
               landed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE bout_id=?1 AND nth=?2",
            params![
                bout.id,
                self.nth,
                said.recording,
                serde_json::to_string(&said.scores)?,
                u32::try_from(words.count()).unwrap_or(u32::MAX),
                said.seconds,
                said.score,
                coins,
            ],
        )
        .map_err(|cause| match cause.sqlite_error_code() {
            Some(rusqlite::ErrorCode::ConstraintViolation) => AppError::new(
                ErrorCode::Conflict,
                "That recording was another combination already.",
            ),
            _ => cause.into(),
        })?;
        Ok(coins - self.coins)
    }
}

/// What a combination pays altogether. At the bag it goes by how much of it came across, and at the speed bag so many right
/// ones pay a coin, wherever in the bout they were.
fn pays(
    db: &Connection,
    policy: &GymPolicy,
    bout: &Bout,
    nth: u32,
    said: &Said<'_>,
) -> Result<u32> {
    if bout.station != GymStation::SpeedBag {
        let bag = &policy.bag;
        return Ok(if said.score >= bag.clean_from_percent {
            bag.coins_per_clean_combo
        } else if said.score >= bag.from_percent {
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
    let (mut all, mut paid) = (right(&said.scores), 0);
    for (hits, coins) in &others {
        all += right(&serde_json::from_str::<Vec<u32>>(hits)?);
        paid += coins;
    }
    Ok((all / speed.right_per_coin).saturating_sub(paid))
}

/// Whether somebody can have taken so long for something, in seconds.
pub(super) fn can_take(seconds: Option<f64>) -> Result<()> {
    if seconds.is_none_or(|seconds| seconds > 0.0 && seconds <= LONGEST) {
        Ok(())
    } else {
        Err(refuse("Nobody takes that long, or so little."))
    }
}

pub(super) fn land(
    db: &Connection,
    config: &Registry,
    input: &LandGymComboInput,
) -> Result<GymLandedView> {
    let learner = store::learner_id(db)?;
    let bout = Bout::open(db, &learner, &input.bout_id)?;
    let combo = Combo::find(db, &bout, "nth", &input.nth)?
        .ok_or_else(|| missing("That combination was never called."))?;
    can_take(input.seconds)?;
    let take = Take::of(db, &input.recording_id, bout.card()?, &bout.session)?;
    let policy = &config.behavioral_shaping().gym;
    let texts = bout.texts(db)?;
    let called = || combo.order.iter().map(|place| texts[*place].as_str());
    let judged = judge::judge(&joined(called()), &take.transcript);
    let heard = heard(policy, take.reason.as_deref(), &judged);
    let mut from = 0;
    let hits: Vec<GymHitView> = combo
        .order
        .iter()
        .zip(ends(called()))
        .map(|(place, to)| {
            let parts = &judged.parts[from..to];
            from = to;
            GymHitView {
                item: u32::try_from(*place).unwrap_or(u32::MAX),
                score: if heard { judge::share(parts) } else { 0 },
                words: outcomes(parts),
            }
        })
        .collect();
    let scores: Vec<u32> = hits.iter().map(|hit| hit.score).collect();
    let score = middle(
        scores.iter().sum(),
        u32::try_from(scores.len()).unwrap_or(u32::MAX),
    );
    let coins = if heard {
        let said = Said {
            recording: &input.recording_id,
            scores,
            score,
            parts: &judged.parts,
            seconds: input.seconds,
        };
        combo.keep(db, policy, &bout, &said)?
    } else {
        0
    };
    Ok(GymLandedView {
        heard,
        transcript: take.transcript,
        hits,
        score,
        coins,
    })
}

pub(super) fn outcomes(parts: &[Judgement]) -> Vec<GymOutcome> {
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
