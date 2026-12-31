//! Who stands on the square, and what is said of whom. It is thrown anew for every round: people who have more or less in common,
//! and for each one who is meant so many things that all of them together are true of nobody else there. What most of the others
//! have as well is said first, so whoever listens has fewer and fewer left. Now and then it is clear before the last thing is said,
//! for whoever is quick. As soon as one of them is found somebody else comes.
use super::seen::{Fact, Fits, Kind, facts, fits, hair_color};
use super::{SquarePersonView, SquareThing};
use crate::configuration::square::SquareStep;
use crate::configuration::world_look::{HairCut, Headwear, PersonLook, SkinTone, WorldPaint};
use crate::world::dice::Dice;
use std::collections::HashMap;

/// Somebody on the square.
#[derive(Debug, Clone)]
pub(super) struct Passer {
    pub woman: bool,
    pub view: SquarePersonView,
}

/// What is said of one of them.
#[derive(Debug, Clone)]
pub(super) struct Tell {
    /// Who is meant, by their number.
    pub person: usize,
    /// In the order in which it is said.
    pub facts: Vec<Fact>,
    /// One of them is wrong at first: which, and what is said instead of it before it is taken back.
    pub takes_back: Option<(usize, &'static str)>,
    /// How hard this one is, by the number of its step.
    pub step: usize,
}

#[derive(Debug, Clone)]
pub(super) struct Crowd {
    pub people: Vec<Passer>,
    /// So many of the first ones are there when it begins. The others come one by one.
    pub there: usize,
    pub tells: Vec<Tell>,
}

/// What people of a town look like, as far as it is known. The crowd takes after them.
#[derive(Debug, Clone, Default)]
pub(super) struct Townspeople {
    pub skins: Vec<SkinTone>,
    pub hair: Vec<WorldPaint>,
    pub headscarves: bool,
}

const SKINS: [SkinTone; 5] = [
    SkinTone::Porcelain,
    SkinTone::Fair,
    SkinTone::Tan,
    SkinTone::Brown,
    SkinTone::Deep,
];
const HAIR: [WorldPaint; 5] = [
    WorldPaint::Black,
    WorldPaint::Teak,
    WorldPaint::Gold,
    WorldPaint::Orange,
    WorldPaint::Grey,
];
const SHIRTS: [WorldPaint; 8] = [
    WorldPaint::Red,
    WorldPaint::Cobalt,
    WorldPaint::Leaf,
    WorldPaint::Gold,
    WorldPaint::White,
    WorldPaint::Charcoal,
    WorldPaint::Violet,
    WorldPaint::Pink,
];
/// No shirt has the color of a headscarf.
const SCARVES: [WorldPaint; 4] = [
    WorldPaint::Teal,
    WorldPaint::Indigo,
    WorldPaint::Rose,
    WorldPaint::Cream,
];
const THINGS: [SquareThing; 18] = [
    SquareThing::Cat,
    SquareThing::Dog,
    SquareThing::Hen,
    SquareThing::Parrot,
    SquareThing::Book,
    SquareThing::Letter,
    SquareThing::Map,
    SquareThing::Cup,
    SquareThing::Bread,
    SquareThing::Cake,
    SquareThing::IceCream,
    SquareThing::Flowers,
    SquareThing::Umbrella,
    SquareThing::Guitar,
    SquareThing::Balloon,
    SquareThing::Ball,
    SquareThing::Present,
    SquareThing::Clock,
];
/// Whoever wears a tie has nothing in front of it.
const BESIDE_A_TIE: [SquareThing; 3] = [
    SquareThing::Balloon,
    SquareThing::Parrot,
    SquareThing::Umbrella,
];

/// So often another crowd is thrown where somebody could not be told from the others.
const CROWDS: usize = 60;
/// So many ways of telling one of them are thrown, of which the best is taken.
const THROWS: usize = 260;
/// In so many of a hundred lines it is clear who is meant before the last thing is said.
const CLEAR_EARLY: usize = 40;
/// So much worse it is to take back a color that nobody there has, beside something that came up before.
const NOBODY_FALLS_FOR_IT: usize = 12;

/// So many of a hundred have the hair of somebody who lives there.
const HAIR_OF_THE_TOWN: usize = 65;

/// What the people of one round choose from. The more they have in common, the less there is of it.
struct Wardrobe<'a> {
    town: &'a Townspeople,
    /// The hair of everybody who lives there, as often as it is seen there.
    of_the_town: Vec<WorldPaint>,
    hair: Vec<WorldPaint>,
    shirts: Vec<WorldPaint>,
    things: Vec<SquareThing>,
    alike: usize,
}

/// So many of these, less the more people have in common.
fn some<T: Copy>(all: &[T], most: usize, least: usize, alike: usize, dice: &mut Dice) -> Vec<T> {
    let many = most - (most - least) * alike / 100;
    let mut all = dice.shuffled(all.to_vec());
    all.truncate(many);
    all
}

impl<'a> Wardrobe<'a> {
    fn of(town: &'a Townspeople, alike: usize, dice: &mut Dice) -> Self {
        // One paint for each name.
        let plain = |paint: &WorldPaint| {
            let name = hair_color(*paint)?;
            HAIR.into_iter().find(|one| hair_color(*one) == Some(name))
        };
        Self {
            town,
            of_the_town: town.hair.iter().filter_map(plain).collect(),
            hair: some(&HAIR, 5, 3, alike, dice),
            shirts: some(&SHIRTS, 8, 4, alike, dice),
            things: some(&THINGS, 16, 7, alike, dice),
            alike,
        }
    }

    fn hair(&self, dice: &mut Dice) -> WorldPaint {
        let from = if !self.of_the_town.is_empty() && dice.times_in_a_hundred(HAIR_OF_THE_TOWN) {
            &self.of_the_town
        } else {
            &self.hair
        };
        from[dice.below(from.len())]
    }

    fn shirt(&self, dice: &mut Dice) -> WorldPaint {
        self.shirts[dice.below(self.shirts.len())]
    }

    fn skin(&self, dice: &mut Dice) -> SkinTone {
        if self.town.skins.is_empty() || dice.times_in_a_hundred(20) {
            SKINS[dice.below(SKINS.len())]
        } else {
            self.town.skins[dice.below(self.town.skins.len())]
        }
    }

    fn headwear(&self, woman: bool, dice: &mut Dice) -> Headwear {
        let scarf = if !woman {
            0
        } else if self.town.headscarves {
            22
        } else {
            7
        };
        match dice.below(100) {
            of if of < scarf => Headwear::Scarf,
            of if of < scarf + 16 => Headwear::Straw,
            of if of < scarf + 32 => Headwear::Cap,
            _ => Headwear::None,
        }
    }

    /// Whether somebody is a man is plain to see, because it is said of everybody who is looked for: one with more than short hair has
    /// a beard as well, which is there to be seen also behind a cake.
    fn cut(woman: bool, beard: bool, dice: &mut Dice) -> HairCut {
        let cuts: &[HairCut] = if woman {
            &[
                HairCut::Long,
                HairCut::Long,
                HairCut::Curly,
                HairCut::Bun,
                HairCut::Braids,
                HairCut::Bob,
            ]
        } else if beard {
            &[
                HairCut::Short,
                HairCut::Short,
                HairCut::Curly,
                HairCut::Long,
            ]
        } else {
            &[HairCut::Short]
        };
        cuts[dice.below(cuts.len())]
    }

    /// The more they have in common the fewer have something with them: then it is the clothes that count.
    fn holds(&self, tie: bool, dice: &mut Dice) -> Option<SquareThing> {
        let often = if tie { 30 } else { 85 - self.alike / 4 };
        if !dice.times_in_a_hundred(often) {
            return None;
        }
        let fit: Vec<SquareThing> = self
            .things
            .iter()
            .copied()
            .filter(|thing| !tie || BESIDE_A_TIE.contains(thing))
            .collect();
        (!fit.is_empty()).then(|| fit[dice.below(fit.len())])
    }

    /// Somebody new, who takes after nobody in particular.
    fn anybody(&self, dice: &mut Dice) -> Passer {
        let woman = dice.times_in_a_hundred(50);
        let (beard, mustache) = if woman {
            (false, false)
        } else {
            let of = dice.below(100);
            (of < 34, (34..52).contains(&of))
        };
        let tie = !woman && dice.times_in_a_hundred(22);
        let headwear = self.headwear(woman, dice);
        let flower = woman && headwear == Headwear::None && dice.times_in_a_hundred(18);
        Passer {
            woman,
            view: SquarePersonView {
                look: PersonLook {
                    skin: self.skin(dice),
                    hair: self.hair(dice),
                    cut: Self::cut(woman, beard, dice),
                    headwear,
                    top: self.shirt(dice),
                    bottom: SCARVES[dice.below(SCARVES.len())],
                    skirt: woman,
                    apron: None,
                    beard,
                    glasses: dice.times_in_a_hundred(32),
                },
                mustache,
                earrings: woman && headwear != Headwear::Scarf && dice.times_in_a_hundred(30),
                tie,
                flower,
                holds: self.holds(tie, dice),
                seed: u32::try_from(dice.below(1000)).unwrap_or(0),
            },
        }
    }

    /// Somebody who looks much like this one, but for one thing or two.
    fn like(&self, other: &Passer, dice: &mut Dice) -> Passer {
        let new = self.anybody(dice);
        let mut passer = Passer {
            woman: other.woman,
            view: SquarePersonView {
                seed: new.view.seed,
                ..other.view.clone()
            },
        };
        passer.view.look.skin = new.view.look.skin;
        let same_kind = new.woman == other.woman;
        for _ in 0..=dice.below(2) {
            let (view, look) = (&new.view, &new.view.look);
            match dice.below(6) {
                0 => passer.view.look.top = look.top,
                1 => passer.view.look.hair = look.hair,
                2 => passer.view.look.glasses = !passer.view.look.glasses,
                3 if same_kind => {
                    passer.view.look.cut = look.cut;
                    passer.view.look.beard = look.beard;
                    passer.view.mustache = view.mustache;
                }
                4 if same_kind => {
                    passer.view.look.headwear = look.headwear;
                    passer.view.look.bottom = look.bottom;
                    passer.view.flower = view.flower;
                    passer.view.earrings = view.earrings;
                }
                _ => passer.view.holds = self.holds(passer.view.tie, dice),
            }
        }
        passer
    }

    /// Somebody who is not just the same as anybody who is there already, and who has nothing about them that nearly all have.
    fn next(&self, there: &[&Passer], dice: &mut Dice) -> Passer {
        let seen = |passer: &Passer| facts(&passer.view).collect::<Vec<_>>();
        let others: Vec<_> = there.iter().map(|other| seen(other)).collect();
        let same = |passer: &Passer| {
            let women = there.iter().filter(|other| other.woman == passer.woman);
            women.count()
        };
        loop {
            let passer = if !there.is_empty() && dice.times_in_a_hundred(self.alike) {
                self.like(there[dice.below(there.len())], dice)
            } else {
                self.anybody(dice)
            };
            let so = seen(&passer);
            let many = there.len() + 1;
            let too_many = (same(&passer) + 1) * 3 > many * 2 + 2
                || so.iter().any(|fact| is_everywhere(*fact, &others));
            if !too_many && !others.contains(&so) {
                return passer;
            }
        }
    }
}

/// Whether one more with this about them would be too many. Half of them may have the same hair, or glasses, and a third the same
/// of anything else. Otherwise everybody looks like everybody, and nothing could be said about them that helps.
fn is_everywhere(fact: Fact, others: &[Vec<Fact>]) -> bool {
    if fact.is_absence() {
        return false;
    }
    let share = match fact.kind {
        Kind::HairColor | Kind::Hair | Kind::Glasses => 2,
        _ => 3,
    };
    let having = others.iter().filter(|other| other.contains(&fact)).count() + 1;
    having > (others.len() + 1).div_ceil(share).max(2)
}

/// Whether all of this can be said of somebody.
fn all_fit(said: &[Fact], passer: &Passer) -> bool {
    said.iter()
        .all(|fact| fits(*fact, &passer.view) != Fits::No)
}

/// What came up already in a round, so that it is about something else each time.
#[derive(Default)]
struct Told {
    kinds: HashMap<Kind, usize>,
    facts: HashMap<Fact, usize>,
}

impl Told {
    fn note(&mut self, tell: &Tell) {
        for fact in &tell.facts {
            *self.kinds.entry(fact.kind).or_default() += 1;
            *self.facts.entry(*fact).or_default() += 1;
        }
    }

    /// The less of it came up before, the better.
    fn worn(&self, said: &[Fact]) -> usize {
        said.iter()
            .map(|fact| {
                self.kinds.get(&fact.kind).copied().unwrap_or_default()
                    + 4 * self.facts.get(fact).copied().unwrap_or_default()
            })
            .sum()
    }
}

/// The wrong colors that somebody could name first, each with whether somebody else there has it who is like the one they mean
/// otherwise. Whoever presses too soon falls for that one.
fn wrong_colors(
    said: &[Fact],
    meant: &Passer,
    there: &[(usize, &Passer)],
) -> Vec<((usize, &'static str), bool)> {
    let mut wrong = Vec::new();
    for (at, fact) in said.iter().enumerate() {
        if !matches!(fact.kind, Kind::HairColor | Kind::Shirt) {
            continue;
        }
        for value in fact.kind.values() {
            let other = Fact::new(fact.kind, value);
            // Whoever is meant must not have that color as well, not even perhaps.
            if fits(other, &meant.view) != Fits::No {
                continue;
            }
            let mut first = said.to_vec();
            first[at] = other;
            let falls_for_it = there.iter().any(|(_, passer)| all_fit(&first, passer));
            wrong.push(((at, *value), falls_for_it));
        }
    }
    wrong
}

/// What there is to say about one of those who are there, so that nobody else can be meant.
fn tell(
    (nth, step): (usize, &SquareStep),
    there: &[(usize, &Passer)],
    told: &Told,
    dice: &mut Dice,
) -> Option<Tell> {
    let things = step.things as usize;
    let missing = things > 1 && dice.times_in_a_hundred(step.missing as usize);
    let changes = dice.times_in_a_hundred(step.changes as usize);
    let early = things > 1 && !changes && dice.times_in_a_hundred(CLEAR_EARLY);
    // So many others should have all of it but the last.
    let wanted = (there.len() - 1) * step.alike as usize / 100;
    let mut best: Option<(usize, Tell)> = None;
    for _ in 0..THROWS {
        let (person, passer) = there[dice.below(there.len())];
        let so = facts(&passer.view);
        let (absent, mut said): (Vec<Fact>, Vec<Fact>) = so.partition(|fact| fact.is_absence());
        // Nobody says of a woman that she has no beard.
        let absent: Vec<Fact> = absent
            .into_iter()
            .filter(|fact| fact.kind != Kind::Face || !passer.woman)
            .collect();
        said = dice.shuffled(said);
        said.truncate(things - usize::from(missing));
        if missing && !absent.is_empty() {
            said.push(absent[dice.below(absent.len())]);
        }
        if said.len() < things {
            continue;
        }
        let one_of = |kind: Kind| said.iter().filter(|fact| fact.kind == kind).count() <= 1;
        let others = || there.iter().filter(|(number, _)| *number != person);
        if !Kind::ALL.into_iter().all(one_of) || others().any(|(_, other)| all_fit(&said, other)) {
            continue;
        }
        // Whatever most of them have comes first, and what tells them apart last.
        let having = |fact: &Fact| {
            others()
                .filter(|(_, other)| fits(*fact, &other.view) != Fits::No)
                .count()
        };
        said.sort_by_key(|fact| std::cmp::Reverse(having(fact)));
        let (last, before) = said.split_last()?;
        let left = others().filter(|(_, other)| all_fit(before, other)).count();
        // Nothing is said that does not help, and what is missing only where others have it.
        let helps = |fact: &Fact| {
            let without: Vec<Fact> = said.iter().copied().filter(|one| one != fact).collect();
            others().any(|(_, other)| all_fit(&without, other))
        };
        if things > 1 && (left == 0 || !said.iter().filter(|fact| fact.is_absence()).all(helps)) {
            continue;
        }
        let far = if things > 1 { left.abs_diff(wanted) } else { 0 };
        let mut worse = told.worn(&said) + 2 * told.worn(&[*last]) + 2 * far;
        if early {
            // What tells them apart comes one thing sooner.
            said.swap(things - 2, things - 1);
            if others().any(|(_, other)| all_fit(&said[..things - 1], other)) {
                continue;
            }
        }
        let mut takes_back = None;
        if changes {
            let mut wrong = wrong_colors(&said, passer, there);
            if wrong.iter().any(|(_, falls_for_it)| *falls_for_it) {
                wrong.retain(|(_, falls_for_it)| *falls_for_it);
            } else {
                worse += NOBODY_FALLS_FOR_IT;
            }
            if wrong.is_empty() {
                continue;
            }
            takes_back = Some(wrong[dice.below(wrong.len())].0);
        }
        if best.as_ref().is_none_or(|(before, _)| worse < *before) {
            let tell = Tell {
                person,
                facts: said,
                takes_back,
                step: nth,
            };
            best = Some((worse, tell));
        }
    }
    best.map(|(_, tell)| tell)
}

fn thrown(
    (steps, now): (&[SquareStep], usize),
    (easier, many): (usize, usize),
    town: &Townspeople,
    dice: &mut Dice,
) -> Option<Crowd> {
    let step = &steps[now];
    let wardrobe = Wardrobe::of(town, step.alike as usize, dice);
    let mut people: Vec<Passer> = Vec::new();
    for _ in 0..step.people {
        let there: Vec<&Passer> = people.iter().collect();
        let next = wardrobe.next(&there, dice);
        people.push(next);
    }
    let mut here: Vec<usize> = (0..people.len()).collect();
    let (mut tells, mut told) = (Vec::with_capacity(many), Told::default());
    for nth in 0..many {
        let at = if nth < easier {
            now.saturating_sub(1)
        } else {
            now
        };
        let there: Vec<(usize, &Passer)> = here.iter().map(|one| (*one, &people[*one])).collect();
        let next = tell((at, &steps[at]), &there, &told, dice)?;
        told.note(&next);
        here.retain(|one| *one != next.person);
        tells.push(next);
        if nth + 1 < many {
            let there: Vec<&Passer> = here.iter().map(|one| &people[*one]).collect();
            let next = wardrobe.next(&there, dice);
            here.push(people.len());
            people.push(next);
        }
    }
    Some(Crowd {
        people,
        there: step.people as usize,
        tells,
    })
}

/// A crowd for a round at this step, with so many things to be said about it, of which the first ones are easier. Nothing comes
/// back only where the steps ask for something that cannot be.
pub(super) fn throw(
    steps: (&[SquareStep], usize),
    calls: (usize, usize),
    town: &Townspeople,
    dice: &mut Dice,
) -> Option<Crowd> {
    (0..CROWDS).find_map(|_| thrown(steps, calls, town, dice))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::configuration::Registry;

    fn crowds(at: usize) -> Vec<Crowd> {
        let config = Registry::bundled().unwrap();
        let steps = &config.behavioral_shaping().square.steps;
        let town = Townspeople {
            skins: vec![SkinTone::Tan, SkinTone::Brown],
            hair: vec![WorldPaint::Black, WorldPaint::Teak],
            headscarves: at.is_multiple_of(2),
        };
        (0..40)
            .map(|seed| {
                let mut dice = Dice::of(&format!("{at}:{seed}"));
                throw((steps, at), (2, 12), &town, &mut dice).expect("a crowd")
            })
            .collect()
    }

    /// Goes through a round as it is played: whoever was meant leaves, and somebody comes.
    fn played(crowd: &Crowd, mut each: impl FnMut(&Tell, &[(usize, &Passer)])) {
        let mut here: Vec<usize> = (0..crowd.there).collect();
        for (nth, tell) in crowd.tells.iter().enumerate() {
            let there: Vec<_> = here.iter().map(|one| (*one, &crowd.people[*one])).collect();
            each(tell, &there);
            here.retain(|one| *one != tell.person);
            if crowd.there + nth < crowd.people.len() {
                here.push(crowd.there + nth);
            }
        }
    }

    #[test]
    fn what_is_said_is_so_and_nobody_else_can_be_meant() {
        let config = Registry::bundled().unwrap();
        let steps = &config.behavioral_shaping().square.steps;
        for at in 0..steps.len() {
            for crowd in crowds(at) {
                assert_eq!(crowd.there, steps[at].people as usize);
                assert_eq!(crowd.tells.len(), 12);
                played(&crowd, |tell, there| {
                    let step = &steps[tell.step];
                    assert_eq!(tell.facts.len(), step.things as usize);
                    let fit: Vec<usize> = there
                        .iter()
                        .filter(|(_, passer)| all_fit(&tell.facts, passer))
                        .map(|(number, _)| *number)
                        .collect();
                    assert_eq!(fit, [tell.person]);
                    let meant = &crowd.people[tell.person];
                    for fact in &tell.facts {
                        assert_eq!(fits(*fact, &meant.view), Fits::Yes, "{fact:?}");
                        // Everything in the book can be said, and nothing else is.
                        let written = config.square().value(fact.kind.name(), fact.value);
                        assert!(written.is_some(), "{fact:?}");
                    }
                    if let Some((nth, wrong)) = tell.takes_back {
                        let wrong = Fact::new(tell.facts[nth].kind, wrong);
                        assert_eq!(fits(wrong, &meant.view), Fits::No);
                        assert!(
                            config
                                .square()
                                .value(wrong.kind.name(), wrong.value)
                                .is_some()
                        );
                    }
                });
            }
        }
    }

    #[test]
    fn the_harder_it_is_the_more_people_have_in_common() {
        let last = Registry::bundled()
            .unwrap()
            .behavioral_shaping()
            .square
            .steps
            .len()
            - 1;
        // How many others are still possible once everything but the last thing has been said.
        let left = |at: usize| {
            let (mut sum, mut many) = (0, 0);
            for crowd in crowds(at) {
                played(&crowd, |tell, there| {
                    if tell.facts.len() > 1 && tell.step == at {
                        let before = &tell.facts[..tell.facts.len() - 1];
                        let fit = there.iter().filter(|(_, passer)| all_fit(before, passer));
                        sum += fit.count() - 1;
                        many += 1;
                    }
                });
            }
            f64::from(u32::try_from(sum).unwrap()) / f64::from(many)
        };
        let (easy, hard) = (left(2), left(last));
        assert!(easy >= 0.8, "{easy}");
        assert!(hard > easy, "{hard} after {easy}");
    }

    #[test]
    fn now_and_then_it_is_clear_before_the_last_thing_is_said() {
        for at in [3, 5] {
            let (mut clear, mut many) = (0, 0);
            for crowd in crowds(at) {
                played(&crowd, |tell, there| {
                    if tell.facts.len() > 1 && tell.takes_back.is_none() {
                        let before = &tell.facts[..tell.facts.len() - 1];
                        let fit = there.iter().filter(|(_, passer)| all_fit(before, passer));
                        clear += usize::from(fit.count() == 1);
                        many += 1;
                    }
                });
            }
            assert!(
                (25..=55).contains(&(clear * 100 / many)),
                "{clear} of {many}"
            );
        }
    }

    #[test]
    fn a_round_is_about_many_different_things() {
        for at in [0, 3, 6] {
            for crowd in crowds(at) {
                let mut kinds: HashMap<Kind, usize> = HashMap::new();
                for fact in crowd.tells.iter().flat_map(|tell| &tell.facts) {
                    *kinds.entry(fact.kind).or_default() += 1;
                }
                assert!(kinds.len() >= 4, "{kinds:?} at {at}");
                // Nobody is meant twice, because whoever was found has gone.
                let mut meant: Vec<usize> = crowd.tells.iter().map(|tell| tell.person).collect();
                meant.sort_unstable();
                meant.dedup();
                assert_eq!(meant.len(), crowd.tells.len());
            }
        }
    }

    #[test]
    fn not_everybody_looks_like_everybody_and_they_look_like_that_town() {
        for at in 0..7 {
            let (mut of_the_town, mut all) = (0, 0);
            for crowd in crowds(at) {
                played(&crowd, |_, there| {
                    let mut having: HashMap<Fact, usize> = HashMap::new();
                    for fact in there.iter().flat_map(|(_, passer)| facts(&passer.view)) {
                        *having.entry(fact).or_default() += 1;
                    }
                    for (fact, many) in having {
                        // Somebody else may have left meanwhile.
                        let most = there.len().div_ceil(2).max(2) + 2;
                        assert!(
                            fact.is_absence() || many <= most,
                            "{fact:?}: {many} of {}",
                            there.len()
                        );
                    }
                });
                for Passer { view, .. } in &crowd.people {
                    all += 1;
                    let dark = matches!(hair_color(view.look.hair), Some("black" | "brown"));
                    of_the_town += usize::from(dark);
                }
            }
            assert!(
                of_the_town * 100 / all >= 45,
                "{of_the_town} of {all} at {at}"
            );
        }
    }

    #[test]
    fn whoever_changes_their_mind_names_a_color_that_somebody_else_has() {
        let (mut all, mut falls_for_it) = (0, 0);
        for crowd in crowds(6) {
            played(&crowd, |tell, there| {
                if let Some((nth, wrong)) = tell.takes_back {
                    let mut first = tell.facts.clone();
                    first[nth] = Fact::new(first[nth].kind, wrong);
                    all += 1;
                    falls_for_it +=
                        usize::from(there.iter().any(|(_, passer)| all_fit(&first, passer)));
                }
            });
        }
        assert!(all > 100, "{all}");
        assert!(falls_for_it * 100 / all >= 60, "{falls_for_it} of {all}");
    }

    #[test]
    fn clothes_go_together() {
        for crowd in (0..7).flat_map(crowds) {
            for Passer { woman, view } in &crowd.people {
                let look = &view.look;
                assert!(!(*woman && (look.beard || view.mustache || view.tie)));
                assert!(!(!*woman && (view.earrings || view.flower)));
                assert!(!(look.beard && view.mustache));
                let plain = *woman || look.beard;
                assert!(plain || look.cut == HairCut::Short);
                assert!(!(view.flower && look.headwear != Headwear::None));
                assert!(!(look.headwear == Headwear::Scarf && (!*woman || view.earrings)));
                if view.tie {
                    assert!(view.holds.is_none_or(|thing| BESIDE_A_TIE.contains(&thing)));
                }
            }
        }
    }
}
