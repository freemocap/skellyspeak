//! Whom a line fits, going by what was read in it. Whoever reads it does not know who is meant. So a line is only heard if it
//! clearly points at that person and at nobody else who stands there, and who that is depends on who was found before.
use super::crowd::{Crowd, Passer, Tell};
use super::lines::{GENDER, Read, is_right, left_out, likely};
use super::seen::{Fact, Fits, Kind, fits};
use crate::configuration::square::SquareEnough;

/// How well everything that was said of what can be seen goes with somebody, from 0 to 1.
fn goes(read: &Read, passer: &Passer) -> f64 {
    Kind::ALL
        .into_iter()
        .filter_map(|kind| {
            let said = read.get(kind.name())?;
            Some(likely(said, |value| {
                let value = kind.values().iter().find(|known| **known == value);
                value.is_some_and(|value| fits(Fact::new(kind, value), &passer.view) != Fits::No)
            }))
        })
        .product()
}

/// Whether a line is about a woman or a man at all, as far as it says so.
fn is_about(read: &Read, passer: &Passer) -> f64 {
    let gender = if passer.woman { "woman" } else { "man" };
    read.get(GENDER)
        .map_or(1.0, |said| likely(said, |value| value == gender))
}

/// Whether a line points at this one of those who stand there. It has to do that by what can be seen: that somebody is a woman or
/// a man is not always plain to see, so nobody else is ruled out by that.
fn points_at(
    read: &Read,
    person: usize,
    there: &[usize],
    people: &[Passer],
    enough: SquareEnough,
) -> bool {
    let meant = goes(read, &people[person]) * is_about(read, &people[person]);
    let others = there.iter().filter(|other| **other != person);
    let next = others
        .map(|other| goes(read, &people[*other]))
        .fold(0.0, f64::max);
    there.contains(&person) && meant >= enough.fits && meant >= next * enough.times_better
}

/// Whether everything was found in a line that it was to say.
fn says_all(read: &Read, tell: &Tell) -> bool {
    let mut kinds = tell.facts.iter().map(|fact| fact.kind.name());
    kinds.all(|kind| left_out(read, kind) <= 0.5)
}

/// A line that was written, with what was read in it.
#[derive(Debug, Clone)]
pub(super) struct Line {
    /// Which of the tells it is for.
    pub tell: usize,
    pub text: String,
    pub read: Read,
}

/// Somebody is looked for in a round.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Heard {
    /// Which of the lines it is.
    pub line: usize,
    /// Who comes once that person has gone, by their number in the crowd.
    pub comes: Option<usize>,
}

/// What is heard in a round, one thing after the other, and who stands there when it begins.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(super) struct Round {
    pub there: Vec<usize>,
    pub heard: Vec<Heard>,
}

/// Whoever is there in place of somebody whose line cannot be used. That person is not there at all, and whoever would have come
/// after them has been there from the start.
fn instead(crowd: &Crowd, left_out: &[usize], mut person: usize) -> Option<usize> {
    let mut nth = 0;
    while let Some(tell) = crowd.tells.get(nth) {
        if tell.person == person && left_out.contains(&nth) {
            let comes = crowd.there + nth;
            person = (comes < crowd.people.len()).then_some(comes)?;
        }
        nth += 1;
    }
    Some(person)
}

/// Puts a round together out of the lines that can be relied on. Whoever is found leaves, and the next one comes. The order stays
/// as it was thrown, since it gets harder. Without somebody the others stand there as they would have in the end, and each line is
/// looked at once more with those.
pub(super) fn round(crowd: &Crowd, lines: &[Line], calls: usize, enough: SquareEnough) -> Round {
    // Which line there is for each of them. One that has left something out is none, or one that may have a mistake in it, and the
    // same words are not heard twice.
    let mut line_of: Vec<Option<usize>> = vec![None; crowd.tells.len()];
    for (nth, line) in lines.iter().enumerate() {
        let again = lines[..nth].iter().any(|before| before.text == line.text);
        let good = is_right(&line.read) >= enough.right;
        if !again && good && says_all(&line.read, &crowd.tells[line.tell]) {
            line_of[line.tell] = Some(nth);
        }
    }
    let mut left_out: Vec<usize> = (0..crowd.tells.len())
        .filter(|nth| line_of[*nth].is_none())
        .collect();
    loop {
        let first = (0..crowd.there).filter_map(|person| instead(crowd, &left_out, person));
        let mut there: Vec<usize> = first.collect();
        let mut round = Round {
            there: there.clone(),
            heard: Vec::with_capacity(calls),
        };
        let mut unclear = None;
        for (nth, tell) in crowd.tells.iter().enumerate() {
            let Some(line) = line_of[nth].filter(|_| !left_out.contains(&nth)) else {
                continue;
            };
            if round.heard.len() == calls {
                break;
            }
            if !points_at(
                &lines[line].read,
                tell.person,
                &there,
                &crowd.people,
                enough,
            ) {
                unclear = Some(nth);
                break;
            }
            there.retain(|one| *one != tell.person);
            let comes = crowd.there + nth;
            let comes = (comes < crowd.people.len()).then_some(comes);
            let comes = comes.and_then(|person| instead(crowd, &left_out, person));
            there.extend(comes);
            round.heard.push(Heard { line, comes });
        }
        match unclear {
            Some(nth) => left_out.push(nth),
            None => {
                // Nobody comes after the last one.
                if let Some(last) = round.heard.last_mut() {
                    last.comes = None;
                }
                return round;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::configuration::Registry;
    use crate::world::dice::Dice;
    use crate::world::square::crowd::{Tell, Townspeople, throw};
    use crate::world::square::lines::{CORRECT, RIGHT};
    use std::collections::BTreeMap;

    const SURE: f64 = 0.94;

    /// What a good reader would make of a line that says all of this.
    fn as_said(tell: &Tell, crowd: &Crowd) -> Read {
        let mut read = Read::new();
        for kind in Kind::ALL {
            let mut answers: BTreeMap<String, f64> = kind
                .values()
                .iter()
                .map(|value| ((*value).to_owned(), 0.0))
                .collect();
            let said = tell.facts.iter().find(|fact| fact.kind == kind);
            answers.insert(
                "not_said".into(),
                if said.is_some() { 1.0 - SURE } else { 1.0 },
            );
            if let Some(fact) = said {
                answers.insert(fact.value.into(), SURE);
            }
            read.insert(kind.name().into(), answers);
        }
        let woman = crowd.people[tell.person].woman;
        let gender = [("woman", woman), ("man", !woman)];
        let gender = gender.map(|(name, so)| (name.to_owned(), if so { 1.0 } else { 0.0 }));
        read.insert(GENDER.into(), gender.into());
        read.insert(CORRECT.into(), [(RIGHT.to_owned(), SURE)].into());
        read
    }

    fn written(at: usize, seed: &str) -> (Crowd, Vec<Line>) {
        let config = Registry::bundled().unwrap();
        let steps = &config.behavioral_shaping().square.steps;
        let mut dice = Dice::of(seed);
        let crowd = throw((steps, at), (2, 12), &Townspeople::default(), &mut dice).unwrap();
        let lines = crowd.tells.iter().enumerate();
        let lines = lines
            .map(|(nth, tell)| Line {
                tell: nth,
                text: format!("Line {nth}"),
                read: as_said(tell, &crowd),
            })
            .collect();
        (crowd, lines)
    }

    fn enough() -> SquareEnough {
        Registry::bundled().unwrap().square().reading.enough
    }

    #[test]
    fn lines_that_say_what_they_should_are_heard_in_their_order() {
        for at in 0..7 {
            for seed in 0..20 {
                let (crowd, lines) = written(at, &format!("{at} {seed}"));
                let Round { there, heard } = round(&crowd, &lines, 8, enough());
                assert_eq!(there, (0..crowd.there).collect::<Vec<_>>());
                let order: Vec<usize> = heard.iter().map(|one| one.line).collect();
                assert_eq!(order, (0..8).collect::<Vec<_>>());
                // Everybody who comes is somebody new, and at the end nobody does.
                let mut comes: Vec<usize> = heard.iter().filter_map(|one| one.comes).collect();
                assert_eq!(comes.len(), 7);
                comes.dedup();
                assert_eq!(comes.len(), 7);
            }
        }
    }

    #[test]
    fn one_that_says_something_else_is_never_heard() {
        let (mut changed, mut heard_all_the_same, mut whole) = (0, 0, 0);
        for seed in 0..40 {
            let (crowd, mut lines) = written(4, &format!("wrong {seed}"));
            // The third line says another thing about somebody than what can be seen of them.
            let fact = crowd.tells[2].facts[2];
            let person = &crowd.people[crowd.tells[2].person].view;
            let other = fact.kind.values().iter();
            let other = other
                .map(|value| Fact::new(fact.kind, value))
                .find(|other| fits(*other, person) == Fits::No);
            let Some(other) = other else { continue };
            let read = lines[2].read.get_mut(fact.kind.name()).unwrap();
            read.insert(fact.value.into(), 0.0);
            read.insert(other.value.into(), SURE);
            changed += 1;
            let Round { there, heard } = round(&crowd, &lines, 8, enough());
            heard_all_the_same += usize::from(heard.iter().any(|one| one.line == 2));
            // The others make up for it, and there are as many people as before.
            assert_eq!(there.len(), crowd.there);
            whole += usize::from(heard.len() == 8);
        }
        assert!(changed > 20);
        assert_eq!(heard_all_the_same, 0);
        assert!(whole * 10 >= changed * 9, "{whole} of {changed}");
    }

    #[test]
    fn one_that_has_left_something_out_is_not_heard() {
        let (crowd, mut lines) = written(4, "left out");
        let kind = crowd.tells[3].facts[1].kind.name();
        let read = lines[3].read.get_mut(kind).unwrap();
        read.values_mut().for_each(|likely| *likely = 0.0);
        read.insert("not_said".into(), 1.0);
        let heard = round(&crowd, &lines, 8, enough()).heard;
        assert_eq!(heard.len(), 8);
        assert!(!heard.iter().any(|one| one.line == 3));
    }

    #[test]
    fn one_with_a_mistake_in_it_is_not_heard() {
        let (crowd, mut lines) = written(2, "mistake");
        lines[1]
            .read
            .insert(CORRECT.into(), [(RIGHT.to_owned(), 0.3)].into());
        // Where nothing was answered to that nobody knows.
        lines[5].read.remove(CORRECT);
        let heard = round(&crowd, &lines, 8, enough()).heard;
        assert_eq!(heard.len(), 8);
        assert!(!heard.iter().any(|one| [1, 5].contains(&one.line)));
    }

    #[test]
    fn one_that_nobody_is_sure_of_is_not_heard_and_nobody_is_meant_who_is_not_there() {
        let (crowd, mut lines) = written(3, "unsure");
        for nth in [1, 4] {
            for said in lines[nth].read.values_mut() {
                let many = said.len() as f64;
                said.values_mut().for_each(|likely| *likely = 1.0 / many);
            }
        }
        lines.remove(6);
        let Round { mut there, heard } = round(&crowd, &lines, 8, enough());
        assert!(heard.len() >= 6, "{}", heard.len());
        assert!(!heard.iter().any(|one| [1, 4].contains(&one.line)));
        // Whoever could not be described is not there at all.
        assert!(!there.contains(&crowd.tells[1].person));
        for one in &heard {
            let person = crowd.tells[lines[one.line].tell].person;
            assert!(there.contains(&person));
            there.retain(|other| *other != person);
            there.extend(one.comes);
            assert!(!there.contains(&person));
        }
    }

    #[test]
    fn the_same_words_are_not_heard_twice() {
        let (crowd, mut lines) = written(0, "same");
        lines[1].text = lines[0].text.clone();
        let heard = round(&crowd, &lines, 8, enough()).heard;
        assert!(!heard.iter().any(|one| one.line == 1));
        assert!(heard.len() >= 7, "{}", heard.len());
    }

    #[test]
    fn what_the_reader_says_nothing_about_counts_for_nobody() {
        let (crowd, mut lines) = written(0, "nothing");
        for line in &mut lines {
            let kind = crowd.tells[line.tell].facts[0].kind.name();
            line.read.remove(kind);
        }
        assert!(round(&crowd, &lines, 8, enough()).heard.is_empty());
    }
}
