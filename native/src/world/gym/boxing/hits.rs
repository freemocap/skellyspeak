//! Words at the speed bag. The microphone stays on for a whole bout, and whatever was said into one recording should have been
//! one of the words that were there at that moment. Each word is a combination of one.
use super::super::takes::{Take, heard};
use super::super::{judge, refuse};
use super::bouts::Bout;
use super::combos::{Combo, Said, can_take, outcomes};
use super::{GymStation, GymWordHitView, HitGymWordInput};
use crate::configuration::Registry;
use crate::model::Result;
use crate::world::{closed_set, store};
use rusqlite::{Connection, params};

/// The combination of one word, which begins with the first thing that is said for it.
fn combo(db: &Connection, bout: &mut Bout, place: usize) -> Result<Combo> {
    let order = serde_json::to_string(&[place])?;
    if let Some(combo) = Combo::find(db, bout, "order_json", &order)? {
        return Ok(combo);
    }
    bout.come_up(db, &[place])?;
    let nth = db.query_row(
        "SELECT COALESCE(MAX(nth)+1,0) FROM gym_combos WHERE bout_id=?1",
        [&bout.id],
        |r| r.get(0),
    )?;
    db.execute(
        "INSERT INTO gym_combos(bout_id,nth,order_json) VALUES(?1,?2,?3)",
        params![bout.id, nth, order],
    )?;
    Ok(Combo {
        nth,
        ..Combo::default()
    })
}

/// A word was there, and something else was said. That took its time as well.
fn missed(db: &Connection, bout: &mut Bout, place: usize, seconds: Option<f64>) -> Result<()> {
    let combo = combo(db, bout, place)?;
    if combo.recording.is_none() {
        db.execute(
            "UPDATE gym_combos SET seconds=?3 WHERE bout_id=?1 AND nth=?2",
            params![bout.id, combo.nth, seconds],
        )?;
    }
    Ok(())
}

pub(super) fn hit(
    db: &Connection,
    config: &Registry,
    input: &HitGymWordInput,
) -> Result<GymWordHitView> {
    let learner = store::learner_id(db)?;
    let mut bout = Bout::open(db, &learner, &input.bout_id)?;
    if bout.station != GymStation::SpeedBag {
        return Err(refuse("Words come one by one at the speed bag only."));
    }
    let places = bout.places(&input.places)?;
    can_take(input.seconds)?;
    let take = Take::of(db, &input.recording_id, bout.card()?, &bout.session)?;
    let policy = &config.behavioral_shaping().gym;
    let texts = bout.texts(db)?;
    // The same recording is the same word, whatever else is there by now.
    let known = Combo::find(db, &bout, "recording_id", &input.recording_id)?;
    let place = match known.as_ref().and_then(Combo::only) {
        Some(place) => Some(place),
        None => closed_set::find(texts.iter().map(String::as_str), &places, &take.transcript),
    };
    let found = place
        .map(|place| (place, judge::judge(&texts[place], &take.transcript)))
        .filter(|(_, judged)| heard(policy, take.reason.as_deref(), judged));
    let Some((place, judged)) = found else {
        let heard = take.speaks();
        if heard {
            missed(db, &mut bout, places[0], input.seconds)?;
        }
        return Ok(GymWordHitView {
            heard,
            transcript: take.transcript,
            place: None,
            score: 0,
            words: Vec::new(),
            coins: 0,
        });
    };
    let score = judge::share(&judged.parts);
    let said = Said {
        recording: &input.recording_id,
        scores: vec![score],
        score,
        parts: &judged.parts,
        seconds: input.seconds,
    };
    let coins = combo(db, &mut bout, place)?.keep(db, policy, &bout, &said)?;
    Ok(GymWordHitView {
        heard: true,
        transcript: take.transcript,
        place: Some(u32::try_from(place).unwrap_or(u32::MAX)),
        score,
        words: outcomes(&judged.parts),
        coins,
    })
}
