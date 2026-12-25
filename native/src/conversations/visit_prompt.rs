//! What a villager is given to go by. Who they are, how they talk and what is true right now is known as
//! a message is sent, and stands at the beginning. What their answer is for depends on what the message
//! does, and that is found out first (`world::hearing`). So there is a script with something for
//! everything it can turn out to be, and `told` takes from it whatever applies.
use crate::ai::transport::provider::PromptMessage;
use crate::configuration::hearing::fill;
use crate::configuration::{ConversationPromptContent, VisitPrompt};
use crate::model::Difficulty;
use crate::world::deeds::{Deed, DeedKind, Refusal};
use crate::world::hearing::{Heard, Moment, Turn};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// What a villager's next message is for. The texts are the stories'.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Cue {
    /// The scene goes on, or begins.
    Say(String),
    /// The learner wants to hear the last message again.
    Again,
    /// The learner has asked something, and what this says is still waiting for an answer.
    Asked(String),
    /// The learner has not decided what the scene is about.
    Undecided(String),
    /// The visit ends here, with whatever the scene has left to say.
    Goodbye(Option<String>),
    /// The goodbye has been said, and the learner is still there.
    Staying,
    /// What the learner has just done comes first, and this only if there is room for it.
    Carry(Option<String>),
}

/// What a message is for, and what the learner has at hand to answer it with, as people here say it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Direction {
    pub cue: Cue,
    pub answers: Vec<String>,
}

/// What a villager's message depends on.
#[derive(Debug, Clone)]
pub(crate) enum Purpose {
    /// They speak first, so that it is known what the message is for.
    First(Direction),
    /// It depends on what the learner's message does.
    Next(Box<Next>),
}

/// Everything that the learner's message can turn out to be.
#[derive(Debug, Clone)]
pub(crate) struct Next {
    /// What there is to find out about it.
    pub moment: Moment,
    /// Where that leads.
    pub after: BTreeMap<Turn, Direction>,
    /// What things and options are called.
    pub names: BTreeMap<String, String>,
    /// What everybody knows once the learner has decided; {item} is what.
    pub decision: Option<String>,
    /// Whoever answers is closed in by thorns.
    pub stuck: bool,
    /// One line about a nearby unseen place, added when the talk reaches its goodbye.
    pub goodbye_tip: Option<String>,
}

/// A conversation with a villager is a visit. `world::visits` reads this from the record; here it only
/// decides which authored lines apply.
#[derive(Debug, Clone)]
pub(crate) struct Visit {
    pub purpose: Purpose,
    /// The learner writes whole sentences of their own.
    pub in_sentences: bool,
    /// Visits with this villager before this one.
    pub earlier: u32,
    pub hearts: u32,
    /// How the last of them ended, oldest message first.
    pub remembered: Vec<PromptMessage>,
    /// How things stand in the village as this message is written.
    pub facts: Vec<String>,
}

pub(super) fn quoted(text: &str) -> String {
    format!("\n> {}", text.replace('\n', "\n> "))
}

fn with(intro: &str, say: &str) -> String {
    format!("{intro}{}", quoted(say))
}

impl Direction {
    fn purpose(&self, content: &VisitPrompt) -> String {
        match &self.cue {
            Cue::Say(say) => with(&content.now, say),
            Cue::Again => content.again.clone(),
            Cue::Asked(say) => with(&content.asked, say),
            Cue::Undecided(say) => with(&content.undecided, say),
            Cue::Goodbye(Some(say)) => with(&content.goodbye, say),
            Cue::Goodbye(None) => content.goodbye.clone(),
            Cue::Staying => content.staying.clone(),
            Cue::Carry(Some(say)) => with(&content.deeds.carry, say),
            Cue::Carry(None) => String::new(),
        }
    }

    /// What the easiest level asks for here, with what the learner has at hand to answer.
    fn first_steps(&self, content: &VisitPrompt) -> String {
        if self.answers.is_empty() {
            return content.first_steps.clone();
        }
        let answers = self.answers.iter().map(|answer| quoted(answer));
        format!(
            "{}\n\n{}{}",
            content.first_steps,
            content.answers,
            answers.collect::<String>()
        )
    }
}

impl Visit {
    /// How well the two know each other, and what they last talked about.
    pub(super) fn acquaintance(&self, content: &VisitPrompt) -> Vec<String> {
        let mut parts = vec![if self.earlier == 0 {
            content.stranger.clone()
        } else if self.hearts < content.friend_from_hearts {
            content.acquaintance.clone()
        } else {
            content.friend.clone()
        }];
        if !self.remembered.is_empty() {
            let said = self.remembered.iter().map(|message| {
                let speaker = match message.role.as_str() {
                    "assistant" => "You",
                    _ => "Learner",
                };
                quoted(&format!("{speaker}: {}", message.content))
            });
            parts.push(format!(
                "{}{}",
                content.remembered,
                said.collect::<String>()
            ));
        }
        parts
    }

    /// What both of them can see around them.
    pub(super) fn surroundings(&self, content: &VisitPrompt) -> Option<String> {
        let facts = self.facts.iter().map(|fact| quoted(fact));
        (!self.facts.is_empty())
            .then(|| format!("{}{}", content.facts.intro, facts.collect::<String>()))
    }

    /// The level to write at: a step above the first words for somebody who has left them behind,
    /// whatever they have chosen.
    fn level(&self, chosen: &Difficulty) -> Difficulty {
        match chosen {
            Difficulty::AbsoluteZero if self.in_sentences => Difficulty::Beginner,
            level => level.clone(),
        }
    }

    /// How a message has to be written, in the language that is `spoken`.
    fn manner(
        &self,
        content: &ConversationPromptContent,
        spoken: &str,
        chosen: &Difficulty,
        direction: &Direction,
    ) -> String {
        use crate::configuration::difficulty;
        let level = self.level(chosen);
        match level {
            Difficulty::AbsoluteZero => {
                let steps = direction.first_steps(&content.visit);
                difficulty::described(content, spoken, &level, &steps)
            }
            Difficulty::Beginner => {
                difficulty::described(content, spoken, &level, &content.visit.next_steps)
            }
            _ => difficulty::instruction(content, spoken, &level),
        }
    }

    /// What stands at the end of the villager's instructions: what this message is for, and how to write it.
    /// Included on both openings and replies so the reply can run in parallel with background hearing.
    pub(super) fn ending(
        &self,
        content: &ConversationPromptContent,
        spoken: &str,
        chosen: &Difficulty,
    ) -> Option<String> {
        match &self.purpose {
            Purpose::First(direction) => {
                let purpose = direction.purpose(&content.visit);
                let manner = self.manner(content, spoken, chosen, direction);
                Some(joined([purpose, manner]))
            }
            Purpose::Next(next) => {
                let direction = next
                    .after
                    .get(&Turn::Answered)
                    .or_else(|| next.after.values().next())?;
                let mut purpose = direction.purpose(&content.visit);
                if matches!(direction.cue, Cue::Goodbye(_))
                    && let Some(tip) = next.goodbye_tip.as_deref()
                {
                    if !purpose.is_empty() {
                        purpose.push('\n');
                    }
                    purpose.push_str(&quoted(tip));
                }
                let manner = self.manner(content, spoken, chosen, direction);
                Some(joined([purpose, manner]))
            }
        }
    }

    /// What there is to be said about everything that the learner's message can turn out to do.
    pub(crate) fn script(
        &self,
        content: &ConversationPromptContent,
        spoken: &str,
        chosen: &Difficulty,
    ) -> Option<Script> {
        let Purpose::Next(next) = &self.purpose else {
            return None;
        };
        let words = &content.visit.deeds;
        let goodbye = if next.stuck {
            &words.goodbye_stuck
        } else {
            &words.goodbye
        };
        let lines = [
            (GIFT, &words.gift),
            (THORNS, &words.gift_through_thorns),
            (EMPTY_HANDED, &words.empty_handed),
            (OFFER, &words.offer),
            (REQUEST, &words.request),
            (SHORT, &words.short),
            (PURCHASE, &words.purchase),
            (ORDER, &words.order),
            (TREAT, &words.treat),
            (PRICE, &words.price),
            (GOODBYE, goodbye),
            (SEVERAL, &words.first_named),
        ];
        let decision = next.decision.iter().map(|line| (DECISION, line));
        Some(Script {
            answer_first: content.visit.answer_first.clone(),
            happens: words.intro.clone(),
            lines: lines
                .into_iter()
                .chain(decision)
                .map(|(kind, line)| (kind.to_owned(), line.clone()))
                .collect(),
            names: next.names.clone(),
            after: next
                .after
                .iter()
                .map(|(turn, direction)| {
                    let mut purpose = direction.purpose(&content.visit);
                    if matches!(direction.cue, Cue::Goodbye(_))
                        && let Some(tip) = next.goodbye_tip.as_deref()
                    {
                        if !purpose.is_empty() {
                            purpose.push('\n');
                        }
                        purpose.push_str(&quoted(tip));
                    }
                    let ending = Ending {
                        purpose,
                        manner: self.manner(content, spoken, chosen, direction),
                    };
                    (*turn, ending)
                })
                .collect(),
        })
    }
}

fn joined(parts: impl IntoIterator<Item = String>) -> String {
    let parts = parts.into_iter().filter(|part| !part.is_empty());
    parts.collect::<Vec<_>>().join("\n\n")
}

const GIFT: &str = "gift";
const THORNS: &str = "gift_through_thorns";
const EMPTY_HANDED: &str = "empty_handed";
const OFFER: &str = "offer";
const REQUEST: &str = "request";
const SHORT: &str = "short";
const PURCHASE: &str = "purchase";
const ORDER: &str = "order";
const TREAT: &str = "treat";
const PRICE: &str = "price";
const GOODBYE: &str = "goodbye";
const DECISION: &str = "decision";
const SEVERAL: &str = "first_named";

/// What a message is for, and how it has to be written.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Ending {
    pub purpose: String,
    pub manner: String,
}

/// Everything there is to be said about a message once it is known what it does. It is captured with
/// the turn, so that nothing has to be looked up any more by then.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Script {
    /// Leads where the learner has asked something as well.
    pub answer_first: String,
    /// Introduces what happens with the answer.
    pub happens: String,
    /// One line for each thing that can happen. {item}, {price} and {coins} are filled in.
    pub lines: BTreeMap<String, String>,
    pub names: BTreeMap<String, String>,
    pub after: BTreeMap<Turn, Ending>,
}

impl Script {
    fn line(&self, kind: &str, item: &str, price: u32, coins: i64) -> Option<String> {
        let name = self.names.get(item).map_or(item, String::as_str);
        let words = [
            ("item", name),
            ("price", &price.to_string()),
            ("coins", &coins.to_string()),
        ];
        self.lines.get(kind).map(|line| fill(line, &words))
    }

    /// What happens as the villager answers, one line for each thing.
    pub fn happening(&self, heard: &Heard) -> Vec<String> {
        let kind = |deed: &Deed| match (deed.kind, deed.refusal) {
            (DeedKind::Goodbye, _) => GOODBYE,
            (DeedKind::Gift, _) => GIFT,
            (DeedKind::Offer, _) => OFFER,
            (DeedKind::Request, _) => REQUEST,
            (DeedKind::Purchase, _) => PURCHASE,
            (DeedKind::Order, _) if deed.price == 0 => TREAT,
            (DeedKind::Order, _) => ORDER,
            (DeedKind::Refused, Some(Refusal::Thorns)) => THORNS,
            (DeedKind::Refused, Some(Refusal::EmptyHanded)) => EMPTY_HANDED,
            (DeedKind::Refused, _) => SHORT,
        };
        let coins = heard.coins;
        let deeds = heard
            .deeds
            .iter()
            .map(|deed| self.line(kind(deed), &deed.item, deed.price, coins));
        let prices = heard
            .prices
            .iter()
            .map(|asked| self.line(PRICE, &asked.item, asked.price, coins));
        let decided = heard.decided.iter().flat_map(|decided| {
            let several = decided.several.then_some(SEVERAL);
            [Some(DECISION), several]
                .into_iter()
                .flatten()
                .map(|kind| self.line(kind, &decided.option, 0, coins))
        });
        decided.chain(deeds).chain(prices).flatten().collect()
    }

    /// The end of the villager's instructions, now that it is known what the message does.
    pub fn told(&self, heard: &Heard) -> Option<String> {
        let ending = self.after.get(&heard.turn)?;
        // A message that does nothing but ask is about the answer already.
        let leads = heard.asks && heard.turn != Turn::Asked;
        let happening = self.happening(heard);
        let lines: String = happening.iter().map(|line| quoted(line)).collect();
        let happens = (!happening.is_empty()).then(|| format!("{}{lines}", self.happens));
        let first = leads.then(|| self.answer_first.clone());
        Some(joined(
            first
                .into_iter()
                .chain(happens)
                .chain([ending.purpose.clone(), ending.manner.clone()]),
        ))
    }
}

#[cfg(test)]
#[path = "visit_prompt_tests.rs"]
mod tests;
