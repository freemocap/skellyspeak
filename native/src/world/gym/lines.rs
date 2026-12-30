//! Which lines are lifted. They come out of the learner's own talks: whole sentences that somebody in a village has said to
//! them, the newest first. Only somebody who has hardly talked with anybody gets a few that came with the language.
use super::GymLength;
use super::heard::{self, Bounds, Found, Said};
use super::judge;
use crate::configuration::practice::PracticeSet;
use crate::configuration::{LanguageContext, Registry};
use crate::drill::comparison::matching_view;
use crate::drill::previews::DrillSource;
use crate::learning::learner::pacing::record::Spot;
use crate::model::{Difficulty, Result};
use crate::world::cards::card;
use crate::world::pace;
use rusqlite::{Connection, params};
use std::collections::BTreeSet;

/// Lines of fewer words are only taken when there are no others.
const RATHER: usize = 3;

/// A line as it stands in the round that is put together.
#[derive(Debug, Clone, PartialEq)]
pub(super) struct Picked {
    pub line: i64,
    pub rested: bool,
}

/// All lines that were in a round before, as lines are compared.
fn lifted(db: &Connection, learner: &str, language: &str) -> Result<BTreeSet<String>> {
    Ok(db
        .prepare("SELECT view FROM gym_lines WHERE learner_id=?1 AND language_id=?2")?
        .query_map([learner, language], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?)
}

/// Every line out of the learner's talks in a language that was never lifted, the newest first.
pub(super) fn never_lifted(
    db: &Connection,
    config: &Registry,
    learner: &str,
    language: &str,
    length: GymLength,
) -> Result<Vec<Found>> {
    let bounds = Bounds::of(&config.behavioral_shaping().gym, length);
    let seen = lifted(db, learner, language)?;
    heard::lines(db, learner, language, bounds, seen)
}

/// Takes the next line out of these: with a voice if there is one, from another message, another town and another person
/// than those that were taken before it, and otherwise the newest.
fn next(found: &mut Vec<Found>, taken: &[Found]) -> Option<Found> {
    let before = |same: &dyn Fn(&Said) -> bool| {
        let taken = taken.iter().filter_map(|other| other.said.as_ref());
        taken.filter(|other| same(other)).count()
    };
    let place = |found: &Found| {
        let short = found.words < RATHER;
        match &found.said {
            Some(said) => (
                before(&|other| other.message == said.message),
                !said.voice,
                before(&|other| other.village == said.village),
                short,
                before(&|other| other.npc == said.npc),
            ),
            None => (0, true, 0, short, 0),
        }
    };
    let (at, _) = found.iter().enumerate().min_by_key(|(_, one)| place(one))?;
    Some(found.remove(at))
}

/// The sets of phrases that came with a language, those at about the level of the learner first.
pub(super) fn sets(
    db: &Connection,
    config: &Registry,
    learner: &str,
    context: &LanguageContext,
) -> Result<[PracticeSet; 3]> {
    let spot = Spot {
        learner,
        language: &context.language_id,
        variety: &context.variety_id,
    };
    let set = match pace::now(db, config, spot, None)?.level {
        Difficulty::AbsoluteZero => PracticeSet::AbsoluteZero,
        Difficulty::Beginner => PracticeSet::Beginner,
        Difficulty::Intermediate => PracticeSet::Intermediate,
        Difficulty::Advanced | Difficulty::Fluent => PracticeSet::Advanced,
    };
    // At the very beginning there are words in there that are no lines yet, so the next ones follow.
    Ok([set, PracticeSet::Social, PracticeSet::Beginner])
}

/// Lines that came with the language. Those that are in `seen` already are left out.
pub(super) fn with_the_language(
    config: &Registry,
    context: &LanguageContext,
    sets: &[PracticeSet],
    bounds: Bounds,
    mut seen: BTreeSet<String>,
) -> Result<Vec<Found>> {
    let phrases = config.practice_phrases(&context.language_id, Some(&context.variety_id))?;
    let lines = sets
        .iter()
        .flat_map(|set| phrases.phrases(*set).iter().map(move |line| (*set, line)));
    Ok(lines
        .filter_map(|(set, line)| {
            let words = bounds.words(line)?;
            let view = matching_view(line);
            seen.insert(view.clone()).then(|| Found {
                text: line.clone(),
                view,
                variety: context.variety_id.clone(),
                words,
                said: None,
                source: DrillSource::Bundled {
                    set,
                    content_hash: config.hash().into(),
                },
            })
        })
        .collect())
}

/// How things are with a line that has been in a round before.
#[derive(Clone, Copy, PartialEq)]
enum Known {
    Rested,
    /// The round was over before it was lifted, so it is as good as new.
    Waiting,
    Resting,
}

/// Those that have waited longest first, and of those that rest the ones that are rested soonest.
fn known(
    db: &Connection,
    round: &For<'_>,
    known: Known,
    bounds: Option<Bounds>,
) -> Result<Vec<i64>> {
    let are = match known {
        Known::Rested => "l.rested_on<=?3",
        Known::Waiting => "l.rested_on IS NULL AND ?3=?3",
        Known::Resting => "l.rested_on>?3",
    };
    let lines: Vec<(i64, String)> = db
        .prepare(&format!(
            "SELECT l.id,i.text FROM gym_lines l JOIN drill_items i ON i.id=l.drill_item_id AND i.archived=0
             WHERE l.learner_id=?1 AND l.language_id=?2 AND l.left_out=0 AND {are}
             ORDER BY l.rested_on,l.step,l.id"
        ))?
        .query_map(
            params![round.learner, round.context.language_id, round.today],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?
        .collect::<rusqlite::Result<_>>()?;
    let fits = |text: &str| bounds.is_none_or(|bounds| bounds.fit(judge::parts(text).len()));
    Ok(lines
        .into_iter()
        .filter(|(_, text)| fits(text))
        .map(|(line, _)| line)
        .collect())
}

/// What a round is put together for.
pub(super) struct For<'a> {
    pub learner: &'a str,
    /// The language of the town, and the one things are explained in.
    pub context: &'a LanguageContext,
    pub today: i64,
}

/// So many lines for a round, without those that are in it already. Half of them are rested ones and the other half new,
/// as far as there are any. Where there are too few of a length, others fill it up.
pub(super) fn pick(
    db: &Connection,
    config: &Registry,
    round: &For<'_>,
    length: GymLength,
    count: usize,
    without: &[i64],
) -> Result<Vec<Picked>> {
    let mut picked = pick_of(db, config, round, length, count, without)?;
    if picked.len() < count && length != GymLength::Any {
        let taken: Vec<i64> = without
            .iter()
            .copied()
            .chain(picked.iter().map(|picked| picked.line))
            .collect();
        let missing = count - picked.len();
        picked.extend(pick_of(db, config, round, GymLength::Any, missing, &taken)?);
    }
    Ok(picked)
}

fn pick_of(
    db: &Connection,
    config: &Registry,
    round: &For<'_>,
    length: GymLength,
    count: usize,
    without: &[i64],
) -> Result<Vec<Picked>> {
    let language = &round.context.language_id;
    let bounds = Bounds::of(&config.behavioral_shaping().gym, length);
    let before = |state| -> Result<Vec<Picked>> {
        // Lines from before there were lengths to choose are as good as any.
        let within = (length != GymLength::Any).then_some(bounds);
        let lines = known(db, round, state, within)?;
        let lines = lines.into_iter().filter(|line| !without.contains(line));
        let rested = state != Known::Resting;
        Ok(lines.map(|line| Picked { line, rested }).collect())
    };
    let mut again = before(Known::Rested)?;
    let mut later = again.split_off(again.len().min(count / 2));
    let mut fresh = before(Known::Waiting)?;
    fresh.truncate(count - again.len());
    let mut found = never_lifted(db, config, round.learner, language, length)?;
    let mut new = Vec::new();
    while again.len() + fresh.len() + new.len() < count {
        let Some(line) = next(&mut found, &new) else {
            break;
        };
        new.push(line);
    }
    let missing = count - (again.len() + fresh.len() + new.len());
    later.extend(before(Known::Resting)?);
    later.truncate(missing);
    let mut own = with_the_language(
        config,
        round.context,
        &sets(db, config, round.learner, round.context)?,
        bounds,
        lifted(db, round.learner, language)?,
    )?;
    own.truncate(missing - later.len());
    new.extend(own);
    again.extend(later);
    for line in &new {
        fresh.push(Picked {
            line: add(db, config, round, line)?,
            rested: true,
        });
    }

    // One that is known and one that is not take turns.
    let mut fresh = fresh.into_iter();
    let mut picked = Vec::with_capacity(count);
    for line in again {
        picked.push(line);
        picked.extend(fresh.next());
    }
    picked.extend(fresh);
    Ok(picked)
}

/// A new line gets a card in Practice, unless it has one, and a place in the gym.
fn add(db: &Connection, config: &Registry, round: &For<'_>, line: &Found) -> Result<i64> {
    let own;
    let context = if line.variety == round.context.variety_id {
        round.context
    } else {
        own = config.resolve_pair(
            &round.context.language_id,
            Some(&line.variety),
            &round.context.explanation_language_id,
            Some(&round.context.explanation_variety_id),
        )?;
        &own
    };
    let item = card(db, context, &line.text, &line.source)?.id;
    db.execute(
        "INSERT INTO gym_lines(learner_id,language_id,view,drill_item_id,npc_id) VALUES(?1,?2,?3,?4,?5)",
        params![
            round.learner,
            context.language_id,
            line.view,
            item,
            line.said.as_ref().map(|said| said.npc.as_str()),
        ],
    )?;
    Ok(db.last_insert_rowid())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lines_of_one_round_are_from_different_people_and_towns() {
        let found = |npc: &str, village: &str, message: &str, voice, words| Found {
            text: format!("{message} {words}"),
            view: String::new(),
            variety: String::new(),
            words,
            said: Some(Said {
                npc: npc.into(),
                village: village.into(),
                message: message.into(),
                voice,
            }),
            source: DrillSource::Own,
        };
        let mut lines = vec![
            found("lucia", "oaxaca", "newest", false, 5),
            found("lucia", "oaxaca", "second", true, 2),
            found("lucia", "oaxaca", "second", true, 5),
            found("mateo", "oaxaca", "third", true, 4),
            found("diego", "cusco", "fourth", true, 3),
        ];
        let mut taken = Vec::new();
        while let Some(line) = next(&mut lines, &taken) {
            taken.push(line);
        }
        let order: Vec<&str> = taken.iter().map(|line| line.text.as_str()).collect();
        assert_eq!(
            order,
            ["second 5", "fourth 3", "third 4", "newest 5", "second 2"]
        );
    }
}
