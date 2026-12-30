//! What a bout comes to: how much of everything came across, how fast it was said, and what that pays.
use super::super::endings::middle;
use super::super::standing;
use super::bouts::Bout;
use super::{GymBoutResultView, GymItemResult, GymStation};
use crate::configuration::Registry;
use crate::configuration::gym::GymPolicy;
use crate::drill::sessions;
use crate::model::Result;
use crate::world::board::games::{self, Done, Played, Word};
use crate::world::cards;
use crate::world::{earnings, snapshot, store};
use rusqlite::{Connection, OptionalExtension, params};

/// Something that was said in one go in a bout, once it is over.
struct Said {
    order: Vec<usize>,
    /// How much of each part came across. Nothing where nothing was said.
    hits: Option<Vec<u32>>,
    score: u32,
    words: u32,
    seconds: Option<f64>,
    coins: u32,
    /// Its card, where that was only made for this. There is one for the whole bout by now.
    card: Option<String>,
}

fn said(db: &Connection, bout: &str) -> Result<Vec<Said>> {
    let rows = db
        .prepare(
            "SELECT order_json,hits_json,COALESCE(score,0),words_right,seconds,coins,
                    CASE WHEN own_card=1 THEN drill_item_id END
             FROM gym_combos WHERE bout_id=?1 ORDER BY nth",
        )?
        .query_map([bout], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, Option<String>>(1)?,
                r.get(2)?,
                r.get(3)?,
                r.get(4)?,
                r.get(5)?,
                r.get(6)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    rows.into_iter()
        .map(|(order, hits, score, words, seconds, coins, card)| {
            Ok(Said {
                order: serde_json::from_str(&order)?,
                hits: hits.map(|hits| serde_json::from_str(&hits)).transpose()?,
                score,
                words,
                seconds,
                coins,
                card,
            })
        })
        .collect()
}

/// What a bout comes to, as far as it went.
struct Sum {
    score: u32,
    /// Right words to the minute, once there were enough of them to say so.
    words_per_minute: Option<u32>,
    coins: u32,
}

fn sum(policy: &GymPolicy, bout: &Bout, said: &[Said]) -> Sum {
    let many = u32::try_from(said.len()).unwrap_or(u32::MAX);
    let score = middle(
        said.iter().map(|said| said.score).sum(),
        many.max(bout.combos.unwrap_or(0)),
    );
    let timed: Vec<(&Said, f64)> = said
        .iter()
        .filter_map(|said| Some((said, said.seconds?)))
        .collect();
    let things: usize = timed.iter().map(|(said, _)| said.order.len()).sum();
    let seconds: f64 = timed.iter().map(|(_, seconds)| seconds).sum();
    let words: u32 = timed.iter().map(|(said, _)| said.words).sum();
    // Of ten words somebody may have been silent at two.
    let enough = things * 5 >= policy.speed_bag.words_to_choose[0] as usize * 4;
    let fast = bout.station == GymStation::SpeedBag && enough && seconds > 0.0;
    Sum {
        score,
        words_per_minute: fast.then(|| (f64::from(words) * 60.0 / seconds).round() as u32),
        coins: said.iter().map(|said| said.coins).sum(),
    }
}

/// The best bout at this station before this one. The first one has nothing to be better than.
fn best_before(
    db: &Connection,
    learner: &str,
    policy: &GymPolicy,
    bout: &Bout,
) -> Result<Option<u32>> {
    let measure = match bout.station {
        GymStation::SpeedBag => "words_per_minute",
        GymStation::Bar | GymStation::Bag => "score",
    };
    let whole = standing::whole_bout(policy);
    Ok(db.query_row(
        &format!(
            "SELECT MAX({measure}) FROM gym_bouts WHERE learner_id=?1 AND language_id=?2 AND station=?3 AND {measure}>0
               AND {whole} AND rowid<(SELECT rowid FROM gym_bouts WHERE id=?4)"
        ),
        params![learner, bout.language, bout.station.key(), bout.id],
        |r| r.get(0),
    )?)
}

/// Whether it was better than any before, and what that pays. One that was broken off is not.
fn record(
    db: &Connection,
    learner: &str,
    policy: &GymPolicy,
    bout: &Bout,
    sum: &Sum,
) -> Result<Option<u32>> {
    let whole: bool = db.query_row(
        &format!(
            "SELECT {} FROM gym_bouts WHERE id=?1",
            standing::whole_bout(policy)
        ),
        [&bout.id],
        |r| r.get(0),
    )?;
    let Some(best) = best_before(db, learner, policy, bout)?.filter(|_| whole) else {
        return Ok(None);
    };
    let (now, coins) = match bout.station {
        GymStation::SpeedBag => (
            sum.words_per_minute.unwrap_or(0),
            policy.speed_bag.coins_for_a_record,
        ),
        GymStation::Bar | GymStation::Bag => (sum.score, policy.bag.coins_for_a_record),
    };
    Ok((now > best).then_some(coins))
}

/// Pays for every bout that is over and has not paid yet. One is over when its session of Practice is, whoever ended that.
pub(in crate::world::gym) fn settle(
    db: &Connection,
    learner: &str,
    config: &Registry,
) -> Result<()> {
    let over = db
        .prepare(&format!(
            "SELECT {} FROM gym_bouts WHERE learner_id=?1 AND finished_at IS NULL
               AND EXISTS(SELECT 1 FROM drill_sessions s WHERE s.id=session_id AND s.ended_at IS NOT NULL)
             ORDER BY rowid",
            Bout::COLUMNS
        ))?
        .query_map([learner], Bout::read)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for bout in over {
        end(db, learner, config, &mut Bout::with_items(bout)?)?;
    }
    Ok(())
}

fn end(db: &Connection, learner: &str, config: &Registry, bout: &mut Bout) -> Result<()> {
    let policy = &config.behavioral_shaping().gym;
    let said = said(db, &bout.id)?;
    let sum = sum(policy, bout, &said);
    let bonus = record(db, learner, policy, bout, &sum)?;
    let coins = sum.coins + bonus.unwrap_or(0);
    db.execute(
        "UPDATE gym_bouts SET score=?2,words_per_minute=?3,coins=?4,finished_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?1",
        params![bout.id, sum.score, sum.words_per_minute, coins],
    )?;
    // Its own card says in the end what has come up in it, and nothing is kept of what never did.
    let mut came_up: Vec<usize> = said.iter().flat_map(|said| said.order.clone()).collect();
    came_up.sort_unstable();
    came_up.dedup();
    let texts = came_up
        .into_iter()
        .filter_map(|place| bout.items.get(place)?.text(db).ok());
    let texts: Vec<String> = texts.collect();
    if !texts.is_empty() {
        bout.expects(db, texts.iter().map(String::as_str))?;
    }
    bout.forget_the_rest(db)?;
    // Cards that were only made for this are put away with it.
    let own = said.iter().filter_map(|said| said.card.as_deref());
    cards::put_away(db, bout.own_cards().chain(own))?;
    if coins > 0 {
        earnings::record(
            db,
            learner,
            config,
            earnings::Entry {
                village: bout.village.as_deref(),
                delta: i64::from(coins),
                reason: "favor_completed",
                source_kind: "bonus_drop",
                source: &format!("bout:{}", bout.id),
                details: serde_json::json!({
                    "kind": "gymBout", "station": bout.station, "score": sum.score, "wordsPerMinute": sum.words_per_minute,
                }),
            },
        )?;
    }
    let many = said.iter().filter(|said| said.hits.is_some()).count();
    let many = u32::try_from(many).unwrap_or(u32::MAX);
    let words = boxed_with(db, policy, bout, &said)?;
    let played = Played {
        village: bout.village.as_deref(),
        done: match bout.station {
            GymStation::SpeedBag => Done::Hurried {
                words: u32::try_from(words.len()).unwrap_or(u32::MAX),
            },
            GymStation::Bar | GymStation::Bag => Done::Boxed { combinations: many },
        },
        worth: sum.score,
        words,
    };
    games::tell(db, learner, &played)
}

/// Everything that came up in a bout and was said, what went worst first.
fn boxed_with(
    db: &Connection,
    policy: &GymPolicy,
    bout: &Bout,
    said: &[Said],
) -> Result<Vec<Word>> {
    let right = match bout.station {
        GymStation::SpeedBag => policy.speed_bag.right_from_percent,
        GymStation::Bar | GymStation::Bag => policy.bag.from_percent,
    };
    let landed = |place: usize| {
        let mut said = said.iter().filter(|said| said.hits.is_some());
        said.any(|said| said.order.contains(&place))
    };
    let mut items: Vec<GymItemResult> = items(bout, said)
        .into_iter()
        .enumerate()
        .filter(|(place, _)| landed(*place))
        .map(|(_, item)| item)
        .collect();
    items.sort_by_key(|item| item.score);
    // Whoever it was that has said something in a talk is known by the card that it is on.
    let mut card = db.prepare(
        "SELECT i.text,(SELECT n.id FROM conversations c JOIN village_npcs n ON n.contact_id=c.contact_id
                WHERE c.id=json_extract(i.source,'$.sourceRef.conversationId'))
         FROM drill_items i WHERE i.id=?1",
    )?;
    let words = items.into_iter().map(|item| {
        let card = card
            .query_row([&item.item_id], |r| Ok((r.get(0)?, r.get(1)?)))
            .optional()?;
        let (text, npc) = card.unwrap_or_default();
        Ok(Word {
            text,
            npc,
            hard: item.score < right,
        })
    });
    words.collect()
}

/// How each of the items did, wherever it came up. At the speed bag all of them do, once each.
fn items(bout: &Bout, said: &[Said]) -> Vec<GymItemResult> {
    let least = u32::from(bout.station == GymStation::SpeedBag && bout.combos.is_some());
    let all = bout.items.iter().enumerate();
    all.map(|(place, item)| {
        let (mut thrown, mut score) = (0, 0);
        for said in said {
            for (at, _) in said
                .order
                .iter()
                .enumerate()
                .filter(|(_, at)| **at == place)
            {
                thrown += 1;
                let hits = said.hits.as_ref();
                score += hits.and_then(|hits| hits.get(at)).copied().unwrap_or(0);
            }
        }
        let thrown = thrown.max(least);
        GymItemResult {
            item_id: item.item.clone(),
            thrown,
            score: middle(score, thrown),
        }
    })
    .collect()
}

pub(super) fn finish(
    db: &Connection,
    session: &str,
    config: &Registry,
    id: &str,
) -> Result<GymBoutResultView> {
    let learner = store::learner_id(db)?;
    let bout = Bout::find(db, &learner, id)?;
    sessions::close(db, &bout.session, "left")?;
    earnings::settle(db, &learner, config)?;
    let policy = &config.behavioral_shaping().gym;
    let said = said(db, id)?;
    let sum = sum(policy, &bout, &said);
    let bonus = record(db, &learner, policy, &bout, &sum)?;
    let coins = db.query_row("SELECT coins FROM gym_bouts WHERE id=?1", [id], |r| {
        r.get(0)
    })?;
    Ok(GymBoutResultView {
        snapshot: snapshot::read_world_snapshot(db, session, config)?,
        gym: standing::view(
            db,
            config,
            &learner,
            bout.village.as_deref(),
            &bout.language,
        )?,
        station: bout.station,
        score: sum.score,
        words_per_minute: sum.words_per_minute,
        coins,
        bonus: bonus.unwrap_or(0),
        record: bonus.is_some(),
        items: items(&bout, &said),
    })
}
