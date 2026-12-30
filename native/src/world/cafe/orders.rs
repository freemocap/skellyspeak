//! What guests want, and how they put it. It is thrown anew for every guest, and kept with the shift.
use super::CafeItem;
use crate::configuration::behavioral_shaping::{CafeStep, CafeTell};
use crate::configuration::cafe::{Counter, Telling, Wanted};
use crate::world::dice::Dice;
use std::collections::BTreeSet;

/// What there is to order.
pub(super) struct Menu<'a> {
    /// In the order in which it came onto the menu, the newest last.
    pub goods: &'a [&'a str],
    /// What was brought wrong lately. It comes up more often until it is told apart.
    pub missed: &'a BTreeSet<String>,
}

pub(super) struct Order {
    pub text: String,
    pub back: String,
    pub wants: Vec<CafeItem>,
}

/// How often something besides the plain way of telling an order is chosen, where there is one.
const OTHER_WAYS: usize = 45;
/// How often somebody who changes their mind only wants more or less of the same.
const SAME_THING: usize = 35;

fn wanted(items: &[CafeItem]) -> Vec<Wanted<'_>> {
    items
        .iter()
        .map(|item| Wanted {
            good: &item.good,
            count: item.count as usize,
        })
        .collect()
}

/// So many different things, the likely ones first. `must` is among them if there is one.
fn choose(menu: &Menu<'_>, must: Option<&str>, many: usize, dice: &mut Dice) -> Vec<String> {
    let mut chosen: Vec<String> = must.map(str::to_owned).into_iter().collect();
    while chosen.len() < many.min(menu.goods.len()) {
        let mut hat = Vec::new();
        for good in menu.goods {
            if !chosen.iter().any(|other| other == good) {
                let times = if menu.missed.contains(*good) { 3 } else { 1 };
                hat.extend(std::iter::repeat_n(*good, times));
            }
        }
        chosen.push(hat[dice.below(hat.len())].to_owned());
    }
    dice.shuffled(chosen)
}

/// What one guest wants, and how they say it. Nothing where people have no words for it.
pub(super) fn order(
    counter: &Counter<'_>,
    step: &CafeStep,
    menu: &Menu<'_>,
    must: Option<&str>,
    dice: &mut Dice,
) -> Option<Order> {
    let tell = (!step.tells.is_empty() && dice.times_in_a_hundred(OTHER_WAYS))
        .then(|| step.tells[dice.below(step.tells.len())]);
    // Most of them want as many different things as there can be by now.
    let mut many = step.things as usize;
    while many > 1 && dice.times_in_a_hundred(30) {
        many -= 1;
    }
    if tell == Some(CafeTell::More) {
        many = many.max(2);
    }
    let of_each = step.of_each as usize;
    let wants: Vec<CafeItem> = choose(menu, must, many, dice)
        .into_iter()
        .map(|good| CafeItem {
            good,
            count: u32::try_from(1 + dice.below(of_each)).unwrap_or(1),
        })
        .collect();
    let (telling, first, rest) = match tell {
        Some(CafeTell::More) => {
            let (last, first) = wants.split_last()?;
            (Telling::More, first.to_vec(), vec![last.clone()])
        }
        Some(CafeTell::Instead) => (
            Telling::Instead,
            vec![instead_of(menu, &wants, of_each, dice)?],
            wants.clone(),
        ),
        _ => (Telling::Plain, Vec::new(), wants.clone()),
    };
    let text = counter.tell(
        telling,
        &wanted(&first),
        &wanted(&rest),
        tell == Some(CafeTell::Remark),
        |many| dice.below(many),
    )?;
    Some(Order {
        text,
        back: counter.list(&wanted(&wants))?,
        wants,
    })
}

/// What somebody wanted at first who then takes something else: fewer of the same, or something they do not want. It is
/// never more of the same: "three coffees, or rather a coffee" says in many languages that there should be a fourth.
fn instead_of(
    menu: &Menu<'_>,
    wants: &[CafeItem],
    of_each: usize,
    dice: &mut Dice,
) -> Option<CafeItem> {
    if let [only] = wants
        && only.count > 1
        && dice.times_in_a_hundred(SAME_THING)
    {
        return Some(CafeItem {
            good: only.good.clone(),
            count: u32::try_from(1 + dice.below(only.count as usize - 1)).unwrap_or(1),
        });
    }
    let others: Vec<&&str> = menu
        .goods
        .iter()
        .filter(|good| !wants.iter().any(|item| item.good == ***good))
        .collect();
    let good = others.get(dice.below(others.len()))?;
    Some(CafeItem {
        good: (**good).to_owned(),
        count: u32::try_from(1 + dice.below(of_each)).unwrap_or(1),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::configuration::Registry;

    fn thrown(step: usize, many: usize, must: Option<&str>) -> Vec<Order> {
        let config = Registry::bundled().unwrap();
        let step = &config.behavioral_shaping().cafe.steps[step];
        let goods: Vec<&str> = config
            .cafe()
            .goods
            .iter()
            .map(|good| good.id.as_str())
            .collect();
        let missed = BTreeSet::new();
        let menu = Menu {
            goods: &goods[..step.menu as usize],
            missed: &missed,
        };
        let counter = config.cafe().counter("spanish", "spanish-mexico").unwrap();
        let mut dice = Dice::of("a shift");
        (0..many)
            .map(|_| order(&counter, step, &menu, must, &mut dice).unwrap())
            .collect()
    }

    #[test]
    fn the_first_orders_are_one_thing_and_later_ones_are_several_of_several() {
        for order in thrown(0, 40, None) {
            assert_eq!(order.wants.len(), 1, "{}", order.text);
            assert_eq!(order.wants[0].count, 1, "{}", order.text);
            assert!(["coffee", "tea", "water"].contains(&order.wants[0].good.as_str()));
        }
        let last = thrown(6, 200, None);
        assert!(last.iter().any(|order| order.wants.len() == 3));
        assert!(
            last.iter()
                .any(|order| order.wants.iter().any(|item| item.count == 3))
        );
        for order in &last {
            let goods: BTreeSet<&str> = order.wants.iter().map(|item| item.good.as_str()).collect();
            assert_eq!(goods.len(), order.wants.len(), "{}", order.text);
        }
    }

    #[test]
    fn somebody_who_changes_their_mind_does_not_want_what_they_said_first() {
        let changed: Vec<Order> = thrown(6, 300, None)
            .into_iter()
            .filter(|order| order.text.contains("No, perdón"))
            .collect();
        assert!(changed.len() > 10);
        for order in changed {
            let (first, rest) = order.text.split_once("mejor").unwrap();
            assert!(rest.contains(&order.back), "{}: {}", order.text, order.back);
            assert!(
                !first.to_lowercase().contains(&order.back),
                "{}",
                order.text
            );
        }
    }

    #[test]
    fn whoever_wants_another_number_of_the_same_wants_more() {
        let menu = Menu {
            goods: &["coffee", "tea"],
            missed: &BTreeSet::new(),
        };
        let mut dice = Dice::of("more");
        let mut same = 0;
        for count in [1, 2, 3].into_iter().cycle().take(300) {
            let wants = [CafeItem {
                good: "tea".into(),
                count,
            }];
            let first = instead_of(&menu, &wants, 3, &mut dice).unwrap();
            if first.good == "tea" {
                same += 1;
                assert!(first.count < count, "{} before {count}", first.count);
            }
        }
        assert!(same > 50, "{same}");
    }

    #[test]
    fn what_has_to_be_there_is_there() {
        for order in thrown(3, 60, Some("sandwich")) {
            assert!(order.wants.iter().any(|item| item.good == "sandwich"));
        }
    }

    #[test]
    fn what_was_brought_wrong_comes_up_more_often() {
        let goods = ["coffee", "tea", "water", "cake"];
        let count = |missed: &[&str]| {
            let missed = missed.iter().map(|good| (*good).to_owned()).collect();
            let menu = Menu {
                goods: &goods,
                missed: &missed,
            };
            let mut dice = Dice::of("again");
            (0..400)
                .filter(|_| choose(&menu, None, 1, &mut dice) == ["water"])
                .count()
        };
        assert!(count(&["water"]) > count(&[]) * 3 / 2);
    }
}
