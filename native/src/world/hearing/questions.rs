//! Lays out everything that can come of a message, one question for each thing. A model that is asked
//! once with all things as its answers picks one of them whatever was said; see the notes in
//! content/prompts/conversation/hearing.yaml.
use super::super::deeds::{Deed, DeedKind, Ware};
use super::super::here::Here;
use super::super::{facts, said};
use super::{Deciding, Moment, Pending, Reach, Scene, Waiting};
use crate::ai::decisions::{Question, Questions};
use crate::ai::transport::provider::PromptMessage;
use crate::configuration::hearing::{HearingPrompt, HearingQuestion, fill, label};
use crate::configuration::{Registry, stories::Wish};
use crate::model::Result;

/// So much of a message is judged. Nobody says goodbye on the tenth page.
const JUDGED: usize = 1_200;
/// Of the parts of a message, so many are looked at for the words that did something.
pub(super) const PARTS: usize = 12;

pub(super) const LEAVING: &str = "leaving";
pub(super) const TURN: &str = "turn";
pub(super) const CHOICE: &str = "choice";
pub(super) const SEVERAL: &str = "several";
pub(super) fn offered(item: &str) -> String {
    format!("offered:{item}")
}
pub(super) fn priced(item: &str) -> String {
    format!("priced:{item}")
}
pub(super) fn held(item: &str) -> String {
    format!("held:{item}")
}
pub(super) fn missing(item: &str) -> String {
    format!("missing:{item}")
}
pub(super) fn ware(item: &str) -> String {
    format!("ware:{item}")
}
pub(super) fn part(nth: usize) -> String {
    format!("part:{nth}")
}

/// Whom the learner is talking with, and what there is around them.
pub(in super::super) struct Circumstances<'a> {
    pub config: &'a Registry,
    pub here: &'a Here,
    /// What the villager is called, and what they do.
    pub villager: &'a str,
    pub living: &'a str,
    /// Where they belong.
    pub home: &'a str,
    pub inside: bool,
    /// What was said at this visit so far, oldest first.
    pub earlier: &'a [PromptMessage],
    pub wares: Vec<Ware>,
    /// The learner was just asked what they would like to have.
    pub asked_for_wares: bool,
    /// What they have been served at this visit.
    pub served: Vec<String>,
    pub bag: Vec<String>,
    pub coins: i64,
    /// What the message before did.
    pub before: &'a [Deed],
    /// Something in the bag has come up already.
    pub offered: bool,
    /// What the learner was just asked to decide.
    pub wish: Option<&'a Wish>,
}

impl Circumstances<'_> {
    fn asked(&self) -> &HearingPrompt {
        &self.config.conversation_prompt().hearing
    }

    /// What a thing is called, in English and by those who live here.
    fn name(&self, item: &str) -> String {
        let Here {
            language, variety, ..
        } = self.here;
        let plain = facts::thing(self.config, item);
        let book = self.config.phrasebook();
        let own = match self.config.village_templates().shop_item(item) {
            Some(_) => book.name(language, variety, item),
            None => book.line(language, variety, item),
        };
        match own {
            Some(own) => format!("{plain} (“{own}”)"),
            None => plain,
        }
    }

    /// What people speak here.
    fn speech(&self) -> Result<String> {
        let language = self.config.language(&self.here.language)?;
        let mut varieties = language.varieties.iter();
        let variety = varieties.find(|variety| variety.id == self.here.variety);
        Ok(match variety {
            Some(variety) => format!("{} ({})", language.name, variety.name),
            None => language.name,
        })
    }

    fn setting(&self, speech: &str) -> String {
        let asked = self.asked();
        let own = self.here.place(self.home);
        let place = own.map_or_else(|| "their place".to_owned(), facts::called);
        let place = fill(
            match own {
                Some(own) if own.closed() => &asked.place.thorns,
                _ if self.inside => &asked.place.inside,
                _ => &asked.place.outside,
            },
            &[("place", &place)],
        );
        fill(
            &asked.setting,
            &[
                ("villager", self.villager),
                ("living", self.living),
                ("language", speech),
                ("where", &place),
            ],
        )
    }

    fn scene(&self, message: &str, speech: &str) -> Scene {
        let nothing = || self.asked().nothing.clone();
        let named = |items: &mut dyn Iterator<Item = &String>| -> Vec<String> {
            let names: Vec<_> = items.map(|item| self.name(item)).collect();
            if names.is_empty() {
                vec![nothing()]
            } else {
                names
            }
        };
        let (last, before) = match self.earlier.split_last() {
            Some((last, before)) if last.role == "assistant" => (Some(last), before),
            _ => (None, self.earlier),
        };
        let line = |said: &PromptMessage| {
            let speaker = match said.role.as_str() {
                "assistant" => self.villager,
                _ => "Learner",
            };
            format!("{speaker}: {}", said.content)
        };
        Scene {
            setting: self.setting(speech),
            earlier: before.iter().map(line).collect(),
            villager_says: last.map_or_else(nothing, |last| last.content.clone()),
            message: message.to_owned(),
            with_the_learner: named(&mut self.bag.iter()),
            to_be_had_here: named(&mut self.wares.iter().map(|ware| &ware.id)),
        }
    }

    /// What was said back to the learner a moment ago, and can still be had.
    fn pending(&self) -> Vec<Pending> {
        let waits = |deed: &Deed| {
            let (kind, price) = match deed.kind {
                DeedKind::Offer if self.bag.contains(&deed.item) => (Waiting::Offer, None),
                DeedKind::Request => (Waiting::Request, Some(deed.price)),
                _ => return None,
            };
            Some(Pending {
                kind,
                item: deed.item.clone(),
                price,
            })
        };
        self.before.iter().filter_map(waits).collect()
    }

    /// What can be had here. Where there is something to decide between, naming it decides.
    fn to_be_had(&self) -> Vec<Ware> {
        let decided = |ware: &&Ware| {
            self.wish
                .is_some_and(|wish| wish.options.contains(&ware.id))
        };
        let wares = self.wares.iter().filter(|ware| !decided(ware));
        wares.cloned().collect()
    }

    fn reach(&self) -> Reach {
        let goods = self.config.village_templates().shop_items.iter();
        let missing = goods.map(|good| &good.id);
        Reach {
            missing: missing
                .filter(|item| !self.bag.contains(item))
                .cloned()
                .collect(),
            bag: self.bag.clone(),
            wares: self.to_be_had(),
            served: self.served.clone(),
            pending: self.pending(),
            deciding: self.wish.map(|wish| Deciding {
                wish: wish.id.clone(),
                options: wish.options.clone(),
            }),
            coins: self.coins,
            reachable: self.here.place(self.home).is_none_or(|own| !own.closed()),
            offered: self.offered,
            enough: self.asked().enough,
        }
    }

    /// Everything that `text` can do now.
    pub fn moment(&self, text: &str) -> Result<Moment> {
        let message: String = text.trim().chars().take(JUDGED).collect();
        let (reach, speech) = (self.reach(), self.speech()?);
        Ok(Moment {
            questions: self.questions(&message, &reach, &speech),
            scene: self.scene(&message, &speech),
            reach,
        })
    }

    fn questions(&self, message: &str, reach: &Reach, speech: &str) -> Questions {
        let asked = self.asked();
        let words = [("villager", self.villager), ("language", speech)];
        let about = |question: &HearingQuestion, item: &str| {
            let name = self.name(item);
            question.ask(&[words[0], words[1], ("item", name.as_str())])
        };
        let mut questions = Questions::from([
            (LEAVING.to_owned(), asked.leaving.ask(&words)),
            (TURN.to_owned(), asked.turn.ask(&words)),
        ]);
        let mut waiting = Vec::new();
        for Pending { kind, item, .. } in &reach.pending {
            let (id, question) = match kind {
                Waiting::Offer => (offered(item), &asked.offered),
                Waiting::Request => (priced(item), &asked.priced),
            };
            waiting.push(id.clone());
            questions.insert(id, about(question, item));
        }
        for item in &reach.bag {
            if !waiting.contains(&offered(item)) {
                questions.insert(held(item), about(&asked.held, item));
            }
        }
        for item in &reach.missing {
            questions.insert(missing(item), about(&asked.missing, item));
        }
        for Ware { id, served, .. } in &reach.wares {
            let question = match (served, self.asked_for_wares) {
                (true, false) => &asked.served,
                (true, true) => &asked.served_when_asked,
                (false, false) => &asked.sold,
                (false, true) => &asked.sold_when_asked,
            };
            if !waiting.contains(&priced(id)) {
                questions.insert(ware(id), about(question, id));
            }
        }
        if let Some(wish) = self.wish {
            let names: Vec<_> = wish
                .options
                .iter()
                .map(|option| self.name(option))
                .collect();
            let options = names.join(", ");
            let words = [
                words[0],
                ("about", wish.about.as_str()),
                ("options", options.as_str()),
            ];
            let option = |option: &String| {
                let name = self.name(option);
                let means = fill(&asked.choice.option, &[("option", &name)]);
                (option.clone(), means)
            };
            let mut criteria: std::collections::BTreeMap<_, _> =
                wish.options.iter().map(option).collect();
            criteria.insert(label::NONE.to_owned(), asked.choice.none.clone());
            let choice = Question {
                instructions: fill(&asked.choice.instructions, &words),
                criteria,
            };
            questions.insert(CHOICE.to_owned(), choice);
            questions.insert(SEVERAL.to_owned(), asked.several.ask(&words));
        }
        questions.extend(self.parts(message, reach));
        questions
    }

    /// Which part of the message is about what, where it has more than one.
    fn parts(&self, message: &str, reach: &Reach) -> Questions {
        let asked = &self.asked().part;
        let parts = said::parts(message);
        if parts.len() < 2 {
            return Questions::new();
        }
        let wares = reach.wares.iter().map(|ware| &ware.id);
        let mut criteria: std::collections::BTreeMap<_, _> = reach
            .bag
            .iter()
            .chain(wares)
            .map(|item| {
                let means = fill(&asked.item, &[("item", &self.name(item))]);
                (item.clone(), means)
            })
            .collect();
        criteria.insert(label::LEAVING.to_owned(), asked.leaving.clone());
        criteria.insert(label::NONE.to_owned(), asked.none.clone());
        let question = |(nth, words): (usize, &&str)| {
            let instructions = fill(&asked.instructions, &[("part", words)]);
            let criteria = criteria.clone();
            (
                part(nth),
                Question {
                    instructions,
                    criteria,
                },
            )
        };
        parts.iter().enumerate().take(PARTS).map(question).collect()
    }
}
