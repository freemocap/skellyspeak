//! What a villager is given to go by. Who they are, how they talk and what is true right now stands at the
//! beginning, and at the end what they say next. What the learner's message does is found out while they
//! answer it (`world::hearing`), because waiting for that would take as long as the answer itself. So they
//! are told everything that it can be at that moment (`Next::answering`), and what the story says comes after that.
use crate::ai::transport::provider::PromptMessage;
use crate::configuration::difficulty;
use crate::configuration::hearing::fill;
use crate::configuration::stories::Beat;
use crate::configuration::{ConversationPromptContent, VisitPrompt};
use crate::model::Difficulty;
use crate::world::hearing::{Moment, Turn, Waiting};
use std::collections::BTreeMap;

/// Something a villager has to say, as the stories have it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Line {
    /// What it is for. The AI finds the words.
    pub say: String,
    /// The same in the fewest words that still make sense. For somebody who knows almost nothing of the language
    /// it is all that is said, because a small model that has to leave most of something out leaves out what it was
    /// about.
    pub short: String,
}

impl From<&Beat> for Line {
    fn from(beat: &Beat) -> Self {
        Self {
            say: beat.say.clone(),
            short: beat.short.clone(),
        }
    }
}

impl Line {
    fn at(&self, level: &Difficulty) -> &str {
        match level {
            Difficulty::AbsoluteZero => &self.short,
            _ => &self.say,
        }
    }
}

/// What a villager's next message is for.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Cue {
    /// The scene goes on, or begins.
    Say(Line),
    /// The learner wants to hear the last message again, whatever it was.
    Again,
    /// The learner has not decided what the scene is about.
    Undecided(Line),
    /// Whoever it is goes home. Nobody else says goodbye before the learner does.
    Goodbye,
    /// The goodbye has been said, and the learner is still there.
    Staying,
    /// What the learner has just done comes first, and this only if there is room for it.
    Carry(Option<Line>),
}

impl Cue {
    /// What it has to say, if somebody has written that.
    pub fn line(&self) -> Option<&Line> {
        match self {
            Self::Say(line) | Self::Undecided(line) => Some(line),
            Self::Carry(line) => line.as_ref(),
            Self::Again | Self::Goodbye | Self::Staying => None,
        }
    }
}

/// What a message is for.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Direction {
    pub cue: Cue,
    /// What it names, in English and as people here say it. The learner has the same words to answer with.
    pub named: Vec<(String, String)>,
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
    /// Whoever answers is closed in by thorns.
    pub stuck: bool,
    /// Somebody to greet at a place nearby, for the moment the learner takes leave.
    pub goodbye_tip: Option<Line>,
    /// What they said last, for somebody who has not understood it. Nothing where they have not said anything yet.
    pub said: Option<String>,
}

/// Header identifying structured village Director JSON output in a system prompt.
/// Consumed by `execution::graph_text_request` (to attach the strict JSON schema and disable
/// raw JSON streaming) and `execution::prose::prepare_reply` (to extract `"reply"`).
pub(crate) const DIRECTOR_FORMAT_HEADER: &str = "RESPONSE FORMAT (STRICT JSON):";

const DIRECTOR_FORMAT_INSTRUCTIONS: &str = "RESPONSE FORMAT (STRICT JSON):\n\
Before writing your reply, classify what the learner just did and plan your move, then write the target-language reply.\n\
Return ONLY one valid JSON object with these 3 string keys:\n\
{\n\
  \"learner_intent\": \"opening | asked_how_to_say | asked_question | steered_topic | joked | refused_topic | minimal_reply | confused | shop_or_deed | goodbye\",\n\
  \"plan\": \"1 short English sentence: how you respond directly to their thread (or offer an easy hook if minimal_reply) within the difficulty ceiling\",\n\
  \"reply\": \"Your spoken response ONLY in the target language, following all output boundary and difficulty ceiling rules above\"\n\
}";

/// Place-grounded organic conversation instructions used across `AbsoluteZero`..`Fluent` learners
/// instead of railroading every turn onto `stories.yaml` / `stories.more` checklists.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct OrganicVisit {
    /// Replaces the generic `stories.yaml` `scene` paragraph under `What is going on with you:`.
    pub situation: String,
    /// Grounded adult opening hook (used on Turn 0 when `!mechanical_opening`).
    pub opening_hook: String,
    /// Thread-following conversational directive (used on Turn 1+ when `!mechanical_reply`).
    pub followup_directive: String,
    /// Retained for compatibility; calibrated turn-taking replaces the hard alternating ban.
    pub asks_nothing: bool,
    /// Keep Turn 0 on the authored scene/beat (e.g. village wish decision, shop/café wares, guest intro).
    pub mechanical_opening: bool,
    /// Keep this reply turn on the authored cue (e.g. just rescued + next-town friend tip).
    pub mechanical_reply: bool,
}

/// A conversation with a villager is a visit. `world::visits` reads this from the record; here it only
/// decides which authored lines apply.
#[derive(Debug, Clone)]
pub(crate) struct Visit {
    pub purpose: Purpose,
    /// How people there say “you”, where there is more than one way.
    pub address: Option<String>,
    /// Visits with this villager before this one.
    pub earlier: u32,
    pub hearts: u32,
    /// How the last of them ended, oldest message first.
    pub remembered: Vec<PromptMessage>,
    /// How things stand in the village as this message is written.
    pub facts: Vec<String>,
    /// Grounded organic conversation override for `Beginner`..`Fluent` visits.
    pub organic: Option<OrganicVisit>,
}

pub(super) fn quoted(text: &str) -> String {
    format!("\n> {}", text.replace('\n', "\n> "))
}

fn with(intro: &str, say: &str) -> String {
    format!("{intro}{}", quoted(say))
}

impl Direction {
    /// What the message is for, whether it `answers` the learner or is the first one.
    fn purpose(&self, content: &VisitPrompt, level: &Difficulty, answers: bool) -> String {
        let (now, short) = (&content.now, &content.in_short);
        let (now_begins, short_begins) = if answers {
            (&now.answers, &short.answers)
        } else {
            (&now.begins, &short.begins)
        };
        match &self.cue {
            Cue::Say(line) if *level == Difficulty::AbsoluteZero => {
                with(&format!("{short_begins} {}", short.whole), &line.short)
            }
            // Whatever else is said, it names what it is about.
            Cue::Say(line) => [
                with(&format!("{now_begins} {}", now.own_words), &line.say),
                with(&short.least, &line.short),
            ]
            .join("\n\n"),
            Cue::Undecided(line) => with(&content.undecided, line.at(level)),
            Cue::Goodbye => content.goodbye.clone(),
            Cue::Staying => content.staying.clone(),
            Cue::Carry(Some(line)) => with(&content.deeds.carry, line.at(level)),
            // What there is to say is among the things that the learner's message can be.
            Cue::Again | Cue::Carry(None) => String::new(),
        }
    }

    /// The words that are there already for what it names.
    fn wording(&self, content: &VisitPrompt) -> Option<String> {
        let named = self.named.iter();
        let named = named.map(|(meaning, text)| quoted(&format!("“{meaning}” is “{text}”")));
        (!self.named.is_empty()).then(|| format!("{}{}", content.named, named.collect::<String>()))
    }
}

impl Visit {
    /// Grounded situation text that replaces `stories.yaml`'s generic `scene` paragraph for
    /// all non-mechanical visits (`AbsoluteZero`..`Fluent`).
    pub(super) fn organic_situation(&self, _level: &Difficulty) -> Option<&str> {
        let organic = self.organic.as_ref()?;
        if organic.mechanical_opening {
            return None;
        }
        Some(organic.situation.as_str())
    }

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

    /// What both of them can see around them, with a 2-slot salience budget on organic visits
    /// (at most 1 live social/SkellyNet hook + 1 concrete local detail) to prevent tour-brochure
    /// fact dumping while preserving compact setting and active game state.
    pub(super) fn surroundings(&self, content: &VisitPrompt) -> Option<String> {
        if self.facts.is_empty() {
            return None;
        }
        if self.organic.is_none() {
            let facts = self.facts.iter().map(|fact| quoted(fact));
            return Some(format!(
                "{}{}",
                content.facts.intro,
                facts.collect::<String>()
            ));
        }
        let mut core = Vec::new();
        let mut social_candidates: Vec<(u8, &str)> = Vec::new();
        let mut local_candidates: Vec<(u8, &str)> = Vec::new();

        for fact in &self.facts {
            let f = fact.as_str();
            if f.starts_with("Free of brambles:")
                || f.starts_with("Brambles still have these")
                || f.starts_with("No brambles are left in the village")
                || f.starts_with("Visitors often come here for ")
                || f.starts_with("At the tables sit a few guests")
            {
                continue;
            }
            if f.starts_with("Word has gone around") {
                social_candidates.push((0, f));
            } else if f.contains("SkellyNet")
                || f.contains("town board")
                || f.contains("notice board")
            {
                social_candidates.push((1, f));
            } else if f.starts_with("Skelly ") {
                social_candidates.push((2, f));
            } else if f.contains("the learner chose") {
                social_candidates.push((3, f));
            } else if f.starts_with("If travel comes up naturally") {
                social_candidates.push((4, f));
            } else if f.starts_with("A local detail you know firsthand:") {
                local_candidates.push((0, f));
            } else if f.contains(" is known for ") {
                local_candidates.push((1, f));
            } else if f.starts_with("People in this part of the world know these well") {
                local_candidates.push((2, f));
            } else {
                core.push(f);
            }
        }
        social_candidates.sort_by_key(|(rank, _)| *rank);
        local_candidates.sort_by_key(|(rank, _)| *rank);
        let mut hooks = Vec::new();
        if let Some((_, social)) = social_candidates.first() {
            hooks.push(*social);
        }
        if let Some((_, local)) = local_candidates.first() {
            hooks.push(*local);
        }

        let mut sections = Vec::new();
        if !core.is_empty() {
            let lines: String = core.into_iter().map(quoted).collect();
            sections.push(format!("{}{lines}", content.facts.intro));
        }
        if !hooks.is_empty() {
            let lines: String = hooks.into_iter().map(quoted).collect();
            sections.push(format!(
                "On your mind right now (optional hooks — drop immediately if the learner steers elsewhere):{lines}"
            ));
        }
        (!sections.is_empty()).then(|| sections.join("\n\n"))
    }

    /// How a message has to be written, in the language that is `spoken`: controlled solely by
    /// the learner's single difficulty level (`AbsoluteZero`..`Fluent`).
    fn manner(
        &self,
        content: &ConversationPromptContent,
        spoken: &str,
        level: &Difficulty,
        direction: &Direction,
        above: &str,
    ) -> String {
        let visit = &content.visit;
        let mut parts = vec![visit.talk.at(level).to_owned()];
        if *level == Difficulty::AbsoluteZero && above.contains('[') {
            parts.push(visit.in_short.brackets.clone());
        }
        let address = self.address.as_ref();
        parts.extend(address.map(|word| fill(&visit.address, &[("address", word)])));
        if *level == Difficulty::AbsoluteZero
            && self
                .organic
                .as_ref()
                .is_none_or(|org| org.mechanical_opening || org.mechanical_reply)
        {
            parts.extend(direction.wording(visit));
        }
        difficulty::described(content, spoken, level, &joined(parts))
    }

    /// What stands at the end of the villager's instructions: what this message is for, how to
    /// write it, and (for organic village visits) the structured Director micro-plan contract.
    pub(crate) fn ending(
        &self,
        content: &ConversationPromptContent,
        spoken: &str,
        chosen: &Difficulty,
    ) -> Option<String> {
        let organic = self.organic.as_ref();
        let (direction, purpose) = match &self.purpose {
            Purpose::First(direction) => {
                let purpose = match organic {
                    Some(org) if !org.mechanical_opening => org.opening_hook.clone(),
                    _ => direction.purpose(&content.visit, chosen, false),
                };
                (direction, purpose)
            }
            Purpose::Next(next) => {
                let direction = next
                    .after
                    .get(&Turn::Answered)
                    .or_else(|| next.after.values().next())?;
                let purpose = match (organic, &direction.cue) {
                    (Some(org), Cue::Say(_)) if !org.mechanical_reply => {
                        org.followup_directive.clone()
                    }
                    // Mechanical rescue celebration keeps the celebration + next-town lead.
                    (Some(_), Cue::Say(line)) => {
                        let beat = if *chosen == Difficulty::AbsoluteZero {
                            &line.short
                        } else {
                            &line.say
                        };
                        with(
                            &format!(
                                "{} {}",
                                content.visit.now.answers, content.visit.now.own_words
                            ),
                            beat,
                        )
                    }
                    _ => direction.purpose(&content.visit, chosen, true),
                };
                // Keep active game-event branches (goodbye, shop/bag deeds, repeat) before the turn goal.
                let answering = match direction.cue {
                    Cue::Say(_) => next.answering(&content.visit, chosen),
                    _ => String::new(),
                };
                (direction, joined([answering, purpose]))
            }
        };
        let manner = self.manner(content, spoken, chosen, direction, &purpose);
        let director = if organic.is_some() {
            DIRECTOR_FORMAT_INSTRUCTIONS.to_owned()
        } else {
            String::new()
        };
        Some(joined([purpose, manner, director]))
    }
}

impl Next {
    /// What a goodbye of the learner's is answered with.
    fn parting(&self, content: &VisitPrompt, level: &Difficulty) -> String {
        let words = &content.deeds;
        match &self.goodbye_tip {
            _ if self.stuck => words.goodbye_stuck.clone(),
            Some(tip) => format!("{} {}", words.goodbye, tip.at(level)),
            None => words.goodbye.clone(),
        }
    }

    /// Everything that the learner's message can be, for whoever answers it before that is known, and how to answer it.
    /// Only what is possible at that moment is there, in the order of `Moment::hear`: the first that fits is done.
    fn answering(&self, content: &VisitPrompt, level: &Difficulty) -> String {
        let words = &content.deeds;
        let reach = &self.moment.reach;
        let coins = reach.coins.to_string();
        let name = |id: &String| self.names.get(id).unwrap_or(id).clone();
        // One of several things, and what it costs where it costs something.
        let line = |text: &str, items: Vec<String>| {
            let items = match &items[..] {
                [] => return None,
                [one] => one.clone(),
                several => format!("one of these: {}", several.join(", ")),
            };
            Some(fill(text, &[("item", &items), ("coins", &coins)]))
        };
        let priced = |item: &String, price: u32| format!("{} ({price} coins)", name(item));
        let wares = |served: bool, enough: bool| -> Vec<String> {
            let wares = reach.wares.iter().filter(|_| reach.reachable);
            wares
                .filter(|ware| ware.served == served)
                .filter(|ware| (i64::from(ware.price) <= reach.coins) == enough)
                .map(|ware| priced(&ware.id, ware.price))
                .collect()
        };
        let bag = || reach.bag.iter().map(name).collect::<Vec<_>>();
        let pending = |kind: Waiting| {
            let pending = reach.pending.iter().filter(move |one| one.kind == kind);
            pending.map(|one| priced(&one.item, one.price.unwrap_or_default()))
        };
        let gift = if reach.reachable {
            &words.gift
        } else {
            &words.gift_through_thorns
        };
        let first = [
            line(&words.purchase, pending(Waiting::Request).collect()),
            line(&words.order, wares(true, true)),
            line(&words.treat, wares(true, false)),
            line(&words.price, wares(true, true)),
            line(gift, bag()),
        ];
        let undecided = match self.after.get(&Turn::Undecided).map(|other| &other.cue) {
            Some(Cue::Undecided(line)) if reach.deciding.is_some() => {
                Some(format!("{} “{}”", content.undecided, line.at(level)))
            }
            _ => None,
        };
        let shown = (reach.reachable && !reach.offered).then(bag);
        let again = |said: &String| fill(&content.again, &[("said", said)]);
        let can_be = [
            Some(self.parting(content, level)),
            line(&words.request, wares(false, true)),
            line(&words.short, wares(false, false)),
            line(&words.offer, shown.unwrap_or_default()),
            self.said.as_ref().map(again),
            undecided,
            Some(content.anything_else.clone()),
        ];
        let can_be = can_be.into_iter().flatten().enumerate();
        let can_be = can_be.map(|(nth, one)| format!("\n{}. {one}", nth + 1));
        let first: String = first.iter().flatten().map(|line| quoted(line)).collect();
        joined([
            format!("{}{}", content.choose, can_be.collect::<String>()),
            content.answer.clone(),
            match first.as_str() {
                "" => String::new(),
                lines => format!("{}{lines}", content.first),
            },
        ])
    }
}

fn joined(parts: impl IntoIterator<Item = String>) -> String {
    let parts = parts.into_iter().filter(|part| !part.is_empty());
    parts.collect::<Vec<_>>().join("\n\n")
}

#[cfg(test)]
#[path = "visit_prompt_tests.rs"]
mod tests;
