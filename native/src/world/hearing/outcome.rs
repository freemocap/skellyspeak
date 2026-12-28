//! What follows from the answers about a message.
use super::super::deeds::{Deed, DeedKind, Refusal};
use super::super::said;
use super::questions::{
    CHOICE, LEAVING, PARTS, SEVERAL, TURN, held, missing, offered, part, priced, ware,
};
use super::{Decided, Heard, Moment, Pending, Price, Turn, Waiting};
use crate::ai::decisions::{Answer, Answers};
use crate::configuration::hearing::label;

/// More likely than not.
const LIKELY: f64 = 0.5;
/// Of two parts that are about as likely, a goodbye is the last: “I have to go. See you later!”
const ABOUT_AS_LIKELY: f64 = 0.9;

/// The answers, by question. One that the model has declined counts as a no.
struct Told<'a> {
    moment: &'a Moment,
    answers: &'a Answers,
}

impl<'a> Told<'a> {
    fn answer(&self, question: &str) -> Option<&'a Answer> {
        self.answers.get(question)?.as_ref()
    }

    fn likely(&self, question: &str, label: &str) -> f64 {
        self.answer(question).map_or(0.0, |answer| answer.of(label))
    }

    /// Whether a yes to what was just asked is likely enough, and likelier than a no.
    fn settles(&self, question: &str, yes: &str, no: &str) -> bool {
        let (yes, no) = (self.likely(question, yes), self.likely(question, no));
        yes >= self.moment.reach.enough.settles && yes > no
    }

    /// The words that did it, as the learner put them.
    fn words(&self, about: &str) -> String {
        let message = &self.moment.scene.message;
        let parts = said::parts(message);
        let looked_at = parts.iter().take(PARTS).enumerate();
        let rated: Vec<(f64, &str)> = looked_at
            .map(|(nth, words)| {
                let answer = self.answer(&part(nth));
                let rate = match answer {
                    Some(answer) if answer.probabilities.contains_key(about) => answer.of(about),
                    // Something that is not among the answers is at least not about nothing.
                    Some(answer) => 1.0 - answer.of(label::NONE),
                    None => 0.0,
                };
                (rate, *words)
            })
            .collect();
        let best = rated.iter().map(|(rate, _)| *rate).fold(0.0, f64::max);
        let near = |(rate, _): &&(f64, &str)| *rate >= best * ABOUT_AS_LIKELY;
        let chosen = if about == label::LEAVING {
            rated.iter().rev().find(near)
        } else {
            rated.iter().find(|(rate, _)| *rate >= best)
        };
        chosen.map_or(message.trim(), |(_, words)| words).to_owned()
    }
}

impl Moment {
    /// What the message does, going by what `model` has answered.
    pub fn hear(&self, answers: &Answers, model: &str) -> Heard {
        let told = Told {
            moment: self,
            answers,
        };
        let reach = &self.reach;
        let enough = reach.enough;
        let mut coins = reach.coins;
        let mut buy = |price: u32| {
            let has = i64::from(price) <= coins;
            if has {
                coins -= i64::from(price);
            }
            has
        };
        let mut deeds: Vec<Deed> = Vec::new();

        for Pending { kind, item, price } in &reach.pending {
            let settled = match kind {
                Waiting::Offer => told.settles(&offered(item), label::GIVES, label::KEEPS),
                Waiting::Request => told.settles(&priced(item), label::TAKES, label::DECLINES),
            };
            if !settled {
                continue;
            }
            let (words, price) = (told.words(item), price.unwrap_or(0));
            deeds.push(match kind {
                Waiting::Offer => Deed::new(DeedKind::Gift, item, 0, &words),
                Waiting::Request if buy(price) => {
                    Deed::new(DeedKind::Purchase, item, price, &words)
                }
                Waiting::Request => Deed::refused(Refusal::Short, item, price, &words),
            });
        }

        let mut giving = false;
        for item in &reach.bag {
            let gives = told.likely(&held(item), label::GIVES);
            let shows = told.likely(&held(item), label::SHOWS);
            if gives >= enough.hands_over {
                giving = true;
                let words = told.words(item);
                deeds.push(if reach.reachable {
                    Deed::new(DeedKind::Gift, item, 0, &words)
                } else {
                    Deed::refused(Refusal::Thorns, item, 0, &words)
                });
            } else if gives + shows >= LIKELY
                && reach.reachable
                && !reach.offered
                && deeds.is_empty()
            {
                deeds.push(Deed::new(DeedKind::Offer, item, 0, &told.words(item)));
            }
        }
        for item in &reach.missing {
            if told.likely(&missing(item), label::GIVES) >= enough.hands_over {
                giving = true;
                let words = told.words(item);
                deeds.push(Deed::refused(Refusal::EmptyHanded, item, 0, &words));
            }
        }

        let said = told
            .answer(TURN)
            .map_or(label::ANSWERS, |answer| answer.choice.as_str());
        let mut prices = Vec::new();
        for ware_here in &reach.wares {
            let (id, price) = (&ware_here.id, ware_here.price);
            let wants = told.likely(&ware(id), label::WANTS);
            let costs = told.likely(&ware(id), label::PRICE);
            let likely_enough = if giving {
                wants + costs >= enough.wants_while_giving
            } else if reach.served.contains(id) {
                wants >= enough.wants_again || costs >= LIKELY
            } else {
                wants >= enough.wants || wants + costs >= LIKELY
            };
            if !likely_enough {
                continue;
            }
            // Whoever does nothing but ask may well have asked for the price, and nobody wants to pay for
            // a question.
            let only_asks = costs > wants || said == label::ASKS && costs >= enough.settles;
            if ware_here.served && only_asks {
                prices.push(Price {
                    item: id.clone(),
                    price,
                });
                continue;
            }
            let words = told.words(id);
            deeds.push(if ware_here.served {
                // Nobody in the café goes without for want of a few coins.
                let price = if buy(price) { price } else { 0 };
                Deed::new(DeedKind::Order, id, price, &words)
            } else if i64::from(price) > reach.coins {
                Deed::refused(Refusal::Short, id, price, &words)
            } else {
                Deed::new(DeedKind::Request, id, price, &words)
            });
        }
        if told.likely(LEAVING, label::YES) >= LIKELY {
            let words = told.words(label::LEAVING);
            deeds.push(Deed::new(DeedKind::Goodbye, "", 0, &words));
        }

        let decided = reach.deciding.as_ref().and_then(|deciding| {
            let rate = |option: &&String| told.likely(CHOICE, option);
            let options = deciding.options.iter();
            let option = options.max_by(|a, b| rate(a).total_cmp(&rate(b)))?;
            (rate(&option) >= enough.settles).then(|| Decided {
                wish: deciding.wish.clone(),
                option: option.clone(),
                several: told.likely(SEVERAL, label::YES) >= LIKELY,
            })
        });
        let does = |kind: DeedKind| deeds.iter().any(|deed| deed.kind == kind);
        let turn = if does(DeedKind::Goodbye) {
            Turn::Leaving
        } else if does(DeedKind::Request) {
            Turn::Request
        } else if does(DeedKind::Offer) {
            Turn::Offer
        } else if decided.is_some() {
            // Whatever else was said with it, the story goes on from here.
            Turn::Answered
        } else if deeds.iter().any(Deed::takes_over) {
            Turn::Done
        } else if said == label::LOST {
            // Whoever has not understood what there is to choose from is not told once more to choose.
            Turn::Lost
        } else if reach.deciding.is_some() {
            Turn::Undecided
        } else if said == label::ASKS && deeds.is_empty() {
            Turn::Asked
        } else {
            Turn::Answered
        };
        Heard {
            turn,
            asks: said == label::ANSWERS_AND_ASKS || said == label::ASKS && deeds.is_empty(),
            deeds,
            prices,
            decided,
            coins,
            model: model.to_owned(),
        }
    }
}
