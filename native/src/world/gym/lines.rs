//! Which lines are lifted. They come out of the learner's own talks: whole sentences that somebody in a village has said to them.
//! How hard they are decides first (`choice.rs`). Among those that are close enough to what is wanted, lines that have rested take
//! turns with new ones, and the newest come first, from different people and towns. Some came with the language, for whoever has
//! hardly talked with anybody, or where everything else is much too hard or too easy.
use super::GymLength;
use super::choice::{Around, made_of, much_alike, off, take};
use super::heard::{self, Bounds, Found};
use super::judge;
use crate::configuration::practice::SETS;
use crate::configuration::{LanguageContext, Registry};
use crate::drill::comparison::matching_view;
use crate::drill::previews::DrillSource;
use crate::learning::learner::pacing::record::Spot;
use crate::model::Result;
use crate::world::cards::card;
use crate::world::hardness::{Hard, Hardness};
use rusqlite::{Connection, params};
use std::collections::BTreeSet;

/// Lines of fewer words are only taken when there are no others.
const RATHER: usize = 3;
/// A line that has not rested only comes up where everything else is so many steps further from what is wanted, and one that nobody
/// has said to the learner where it is one step.
const TIRED: usize = 4;
const NOBODY: usize = 1;

/// A line as it stands in the round that is put together.
#[derive(Debug, Clone, PartialEq)]
pub(super) struct Picked {
    pub line: i64,
    pub rested: bool,
    pub hardness: u8,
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

/// Every line of so many words that came with the language. Those that are in `seen` already are left out.
pub(super) fn with_the_language(
    config: &Registry,
    context: &LanguageContext,
    bounds: Bounds,
    mut seen: BTreeSet<String>,
) -> Result<Vec<Found>> {
    let phrases = config.practice_phrases(&context.language_id, Some(&context.variety_id))?;
    let lines = SETS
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

/// Where a line is from that could come up.
enum Origin {
    /// It was in a round before.
    Gym(i64),
    Talk(Box<Found>),
}

struct Candidate {
    from: Origin,
    /// What the line is made of, to compare it with others, and how many words it has.
    said: Vec<String>,
    words: usize,
    hardness: u8,
    by_heart: bool,
    /// It was never lifted. A round that was over before it came to a line leaves it as new as it was.
    fresh: bool,
    tired: bool,
    npc: Option<String>,
}

impl Candidate {
    fn new(from: Origin, text: &str, hard: Hard, npc: Option<String>) -> Self {
        Self {
            from,
            words: judge::parts(text).len(),
            said: made_of(text),
            hardness: hard.hardness,
            by_heart: hard.by_heart,
            fresh: true,
            tired: false,
            npc,
        }
    }

    fn has_rested(&self) -> bool {
        !self.fresh && !self.tired
    }

    fn told(&self) -> Option<&heard::Said> {
        match &self.from {
            Origin::Gym(_) => None,
            Origin::Talk(found) => found.said.as_ref(),
        }
    }

    /// The lower it is, the better this one goes with those that were taken before it: close to what is wanted, a rested line and a
    /// new one in turns, with a voice if there is one, and from another message, another town and another person.
    fn place(&self, wanted: u8, taken: &[Self]) -> impl Ord + use<> {
        let before =
            |same: &dyn Fn(&Self) -> bool| taken.iter().filter(|other| same(other)).count();
        let also = |same: &dyn Fn(&heard::Said, &heard::Said) -> bool| {
            before(&|other| match (self.told(), other.told()) {
                (Some(one), Some(other)) => same(one, other),
                _ => false,
            })
        };
        let nobody = self.npc.is_none();
        let far = usize::from(self.tired) * TIRED + usize::from(nobody) * NOBODY;
        (
            before(&|other| much_alike(&self.said, &other.said)) > 0,
            off(self.hardness, wanted) + far,
            before(&|other| other.fresh == self.fresh),
            also(&|one, other| one.message == other.message),
            nobody || self.told().is_some_and(|told| !told.voice),
            also(&|one, other| one.village == other.village),
            self.words < RATHER,
            before(&|other| !nobody && other.npc == self.npc),
        )
    }
}

/// What a round is put together for.
pub(super) struct For<'a> {
    pub learner: &'a str,
    /// The language of the town, and the one things are explained in.
    pub context: &'a LanguageContext,
    pub today: i64,
    pub around: Around<'a>,
    /// It begins with a line that is easier than the others.
    pub easier: bool,
}

/// Lines that have been in a round before: those that have waited longest first, and of those that rest the ones that are rested
/// soonest.
fn known(
    db: &Connection,
    round: &For<'_>,
    bounds: Option<Bounds>,
    without: &[i64],
    hardness: &Hardness,
) -> Result<Vec<Candidate>> {
    type Row = (i64, String, Option<String>, Option<i64>);
    let lines: Vec<Row> = db
        .prepare(
            "SELECT l.id,i.text,l.npc_id,l.rested_on FROM gym_lines l JOIN drill_items i ON i.id=l.drill_item_id AND i.archived=0
             WHERE l.learner_id=?1 AND l.language_id=?2 AND l.left_out=0 ORDER BY l.rested_on,l.step,l.id",
        )?
        .query_map([round.learner, &round.context.language_id], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
        })?
        .collect::<rusqlite::Result<_>>()?;
    Ok(lines
        .into_iter()
        .filter(|(line, ..)| !without.contains(line))
        .map(|(line, text, npc, rested_on)| Candidate {
            fresh: rested_on.is_none(),
            tired: rested_on.is_some_and(|day| day > round.today),
            ..Candidate::new(Origin::Gym(line), &text, hardness.line(&text), npc)
        })
        .filter(|one| bounds.is_none_or(|bounds| bounds.fit(one.words)))
        .collect())
}

/// The line that comes next in a round. It is taken out of those that are left.
fn next(left: &mut Vec<Candidate>, round: &For<'_>, taken: &[Candidate]) -> Option<Candidate> {
    let around = round.around;
    if !round.easier || !taken.is_empty() {
        return take(left, |one| one.place(around.wanted, taken));
    }
    // Whatever comes back after its rest is easier by then, so the first line is one of those if there is any.
    let again = |one: &Candidate| one.has_rested() && one.hardness <= around.wanted;
    match left.iter().position(again) {
        Some(again) => Some(left.remove(again)),
        None => take(left, |one| one.place(around.easier(), taken)),
    }
}

/// So many lines for a round, without those that are in it already. Where there are too few of a length, others fill it up.
pub(super) fn pick(
    db: &Connection,
    config: &Registry,
    round: &For<'_>,
    length: GymLength,
    count: usize,
    without: &[i64],
) -> Result<Vec<Picked>> {
    let spot = Spot {
        learner: round.learner,
        language: &round.context.language_id,
        variety: &round.context.variety_id,
    };
    let hardness = Hardness::of(db, config, spot)?;
    let mut taken: Vec<Candidate> = Vec::with_capacity(count);
    for length in [length, GymLength::Any] {
        if taken.len() == count {
            break;
        }
        let mut left = candidates(db, config, round, length, without, &hardness)?;
        let is_there = |one: &Candidate| taken.iter().any(|other| other.is(one));
        left.retain(|one| !is_there(one));
        // What is known by heart only comes up if there is nothing else at all.
        let (heart, left): (Vec<_>, Vec<_>) = left.into_iter().partition(|one| one.by_heart);
        let heart = if length == GymLength::Any {
            heart
        } else {
            Vec::new()
        };
        for mut left in [left, heart] {
            while taken.len() < count
                && let Some(line) = next(&mut left, round, &taken)
            {
                taken.push(line);
            }
        }
    }
    let picked = taken.into_iter().map(|one| {
        Ok(Picked {
            rested: !one.tired,
            hardness: one.hardness,
            line: match one.from {
                Origin::Gym(line) => line,
                Origin::Talk(found) => add(db, config, round, &found)?,
            },
        })
    });
    picked.collect()
}

impl Candidate {
    fn is(&self, other: &Self) -> bool {
        match (&self.from, &other.from) {
            (Origin::Gym(one), Origin::Gym(other)) => one == other,
            (Origin::Talk(one), Origin::Talk(other)) => one.view == other.view,
            _ => false,
        }
    }
}

fn candidates(
    db: &Connection,
    config: &Registry,
    round: &For<'_>,
    length: GymLength,
    without: &[i64],
    hardness: &Hardness,
) -> Result<Vec<Candidate>> {
    let language = &round.context.language_id;
    let bounds = Bounds::of(&config.behavioral_shaping().gym, length);
    // Lines from before there were lengths to choose are as good as any.
    let within = (length != GymLength::Any).then_some(bounds);
    let mut all = known(db, round, within, without, hardness)?;
    let found = never_lifted(db, config, round.learner, language, length)?;
    let mut seen = lifted(db, round.learner, language)?;
    seen.extend(found.iter().map(|found| found.view.clone()));
    let own = with_the_language(config, round.context, bounds, seen)?;
    all.extend(found.into_iter().chain(own).map(|found| {
        let npc = found.said.as_ref().map(|said| said.npc.clone());
        let (text, hard) = (found.text.clone(), hardness.line(&found.text));
        Candidate::new(Origin::Talk(Box::new(found)), &text, hard, npc)
    }));
    Ok(all)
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

    fn candidate(npc: &str, village: &str, message: &str, voice: bool, words: usize) -> Candidate {
        let found = Found {
            text: format!("{message} {words}"),
            view: String::new(),
            variety: String::new(),
            words,
            said: Some(heard::Said {
                npc: npc.into(),
                village: village.into(),
                message: message.into(),
                voice,
            }),
            source: DrillSource::Own,
        };
        Candidate {
            from: Origin::Talk(Box::new(found)),
            said: vec![message.into()],
            words,
            hardness: 50,
            by_heart: false,
            fresh: true,
            tired: false,
            npc: Some(npc.into()),
        }
    }

    fn all_of(mut left: Vec<Candidate>, wanted: u8) -> Vec<String> {
        let mut taken: Vec<Candidate> = Vec::new();
        while let Some(line) = take(&mut left, |one| one.place(wanted, &taken)) {
            taken.push(line);
        }
        let name = |one: Candidate| match one.from {
            Origin::Gym(line) => line.to_string(),
            Origin::Talk(found) => found.text,
        };
        taken.into_iter().map(name).collect()
    }

    #[test]
    fn lines_of_one_round_are_from_different_people_and_towns() {
        let lines = vec![
            candidate("lucia", "oaxaca", "newest", false, 5),
            Candidate {
                said: vec!["short".into()],
                ..candidate("lucia", "oaxaca", "second", true, 2)
            },
            candidate("lucia", "oaxaca", "second", true, 5),
            candidate("mateo", "oaxaca", "third", true, 4),
            candidate("diego", "cusco", "fourth", true, 3),
        ];
        assert_eq!(
            all_of(lines, 50),
            ["second 5", "fourth 3", "third 4", "newest 5", "second 2"]
        );
    }

    #[test]
    fn how_hard_they_are_counts_first() {
        let of = |hardness: u8, message: &str| Candidate {
            hardness,
            ..candidate("lucia", "oaxaca", message, true, 5)
        };
        let known = |line: i64, hardness: u8, tired: bool| Candidate {
            from: Origin::Gym(line),
            said: vec![line.to_string()],
            fresh: false,
            tired,
            ..of(hardness, "")
        };
        // Whatever is close enough is as good as what is exactly that, and one that has rested takes turns with a new one.
        let lines = || {
            vec![
                known(1, 44, false),
                known(2, 47, false),
                known(3, 50, true),
                of(80, "hard"),
                of(53, "close"),
                of(30, "easy"),
            ]
        };
        assert_eq!(
            all_of(lines(), 50),
            ["1", "close 5", "2", "easy 5", "hard 5", "3"]
        );
        // One that is tired is still better than one that is much too hard.
        assert_eq!(
            all_of(lines(), 20),
            ["easy 5", "1", "2", "close 5", "3", "hard 5"]
        );
    }
}
