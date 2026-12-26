//! What is going on with a villager, and which of the things they have to say about it is next. What
//! a visit is about is settled by its first words and written down with where it is held; how far it
//! has got follows from what was heard in the learner's messages.
use super::deeds::{self, Deed, Ware};
use super::hearing::{Decided, Turn};
use super::here::Here;
use super::said;
use super::thorns::Place;
use super::visits::Recorded;
use crate::configuration::Registry;
use crate::configuration::stories::{Beat, Standing, StoryScene, VillagerStory, Wish};
use crate::configuration::wild::WildTraveler;
use crate::conversations::visit_prompt::Cue;
use crate::model::{AppError, Difficulty, ErrorCode, Result};

/// Somebody who puts this many words into one message, and this many letters into those, is past
/// the first words. Where every character counts as a word, a handful of them is not a sentence.
const A_SENTENCE: (usize, usize) = (5, 12);

/// One message of the learner's, and what was heard in it.
pub(super) struct Message {
    pub text: String,
    pub turn: Turn,
    pub deeds: Vec<Deed>,
    pub decided: Option<Decided>,
}

impl Message {
    /// The story goes on after an answer, and after a decision whatever else was said with it.
    fn goes_on(&self) -> bool {
        self.turn == Turn::Answered || self.decided.is_some()
    }
}

/// Somebody's story, as far as it has got.
pub(super) struct Telling<'a> {
    config: &'a Registry,
    here: &'a Here,
    villager: &'a str,
    home: &'a str,
    story: &'a VillagerStory,
    visits: &'a [Recorded],
    /// What the learner decides for them.
    wish: Option<&'a Wish>,
    /// Wilderness traveler story assigned to this camp slot, when `here.kind == "flag"`.
    wild: Option<&'a WildTraveler>,
}

/// A scene, as far as a visit has got with it.
pub(super) struct Playing<'a> {
    config: &'a Registry,
    here: &'a Here,
    story: &'a VillagerStory,
    wild: Option<&'a WildTraveler>,
    pub scene: &'a StoryScene,
    /// It is held inside their place.
    pub inside: bool,
    /// What the learner decides in this scene.
    wish: Option<&'a Wish>,
    /// What they sell, wherever they are talked with.
    pub wares: Vec<Ware>,
    /// How much of it the learner has heard at earlier visits, while the thorns held on.
    heard: usize,
}

impl<'a> Telling<'a> {
    pub fn new(
        config: &'a Registry,
        here: &'a Here,
        villager: &'a str,
        home: &'a str,
        visits: &'a [Recorded],
    ) -> Result<Self> {
        let story = config.stories().of(villager).ok_or_else(|| {
            AppError::new(
                ErrorCode::Storage,
                format!("The bundled content no longer has a story for '{villager}'."),
            )
        })?;
        let wild = (here.kind == "flag")
            .then(|| here.wild_slots.get(home))
            .flatten()
            .and_then(|id| config.wild_catalog().get(id));
        Ok(Self {
            config,
            here,
            villager,
            home,
            story,
            visits,
            wish: if wild.is_some() || here.kind == "sight" {
                None
            } else {
                config.stories().wish_of(villager)
            },
            wild,
        })
    }

    /// Every visit that got as far as a reply, but for this one.
    fn before(&self, besides: Option<&str>) -> impl Iterator<Item = &'a Recorded> {
        self.visits
            .iter()
            .filter(move |visit| visit.replies > 0 && Some(&*visit.conversation) != besides)
    }

    /// How things stand with them, or stood when a visit began that is still about that.
    fn standing(&self, visit: Option<&Recorded>) -> Standing {
        let begun = visit.and_then(|visit| visit.begun.as_deref());
        let later = |moment: &str| begun.is_some_and(|begun| moment > begun);
        let closed = |place: &Place| place.closed() || place.opened.as_deref().is_some_and(later);
        let besides = visit.map(|visit| &*visit.conversation);
        let decision = self.wish.and_then(|wish| self.here.decision(&wish.id));
        // Overland places with their own local identity and any village visited after the learner
        // has already talked elsewhere skip the generic first-time skeleton-arrival tutorial.
        let skip_first =
            self.story.always_free() && (self.here.met_elsewhere || self.here.has_place_story);
        Standing {
            new: self.before(besides).next().is_none() && !skip_first,
            thorns: if self.story.always_free() {
                self.here.places.iter().any(closed)
            } else {
                self.here.place(self.home).is_some_and(closed)
            },
            undecided: self.wish.is_some() && decision.is_none_or(|decision| later(&decision.at)),
        }
    }

    /// Whose turn it is among these scenes: every one of them has been told as often as the next,
    /// or once more. Visits from before scenes were written down count from the moment the last
    /// thing was settled.
    fn turn(&self, scenes: &[&'a StoryScene], besides: Option<&str>) -> Option<&'a StoryScene> {
        let opened = self
            .here
            .place(self.home)
            .and_then(|own| own.opened.as_deref());
        let decision = self.wish.and_then(|wish| self.here.decision(&wish.id));
        let settled = decision.map(|decision| decision.at.as_str()).or(opened);
        let (mut told, mut unknown) = (0, 0);
        for visit in self.before(besides) {
            match &visit.scene {
                Some(id) => told += usize::from(scenes.iter().any(|scene| scene.id == *id)),
                None => unknown += usize::from(visit.begun.as_deref() >= settled),
            }
        }
        // The first of those with whoever was never stuck was their first visit of all.
        let unknown = unknown - usize::from(self.story.always_free() && unknown > 0);
        if scenes.is_empty() {
            return None;
        }
        // A stuck villager stays on the same rescue scene across return visits in the same village
        // so `heard` beats continue seamlessly instead of switching stories mid-rescue.
        let stuck_pool = !self.story.always_free()
            && scenes
                .first()
                .is_some_and(|scene| self.story.thorns.iter().any(|own| own == *scene));
        if stuck_pool
            && let Some(existing) = self.before(besides).find_map(|visit| {
                let id = visit.scene.as_deref()?;
                scenes.iter().find(|scene| scene.id == id).copied()
            })
        {
            return Some(existing);
        }
        // Authored `world-regions.yaml` regions keep deterministic index 0 rotation.
        if self.here.authored_region {
            return Some(scenes[(told + unknown) % scenes.len()]);
        }
        // Overland places prefer `guide-place` on the first welcome visit to a place with local
        // facts (because `guide-place` is uniquely grounded in this village's real identity).
        if self.here.has_place_story
            && told == 0
            && unknown == 0
            && let Some(place_scene) = scenes.iter().find(|scene| scene.id == "guide-place")
        {
            return Some(place_scene);
        }
        // Otherwise pick the least-played scene across ALL villages so neighboring towns never
        // repeat the same script back-to-back, breaking ties deterministically by `(seed, villager)`.
        let villager_salt = self.villager.bytes().fold(0u32, |acc, byte| {
            acc.wrapping_mul(31).wrapping_add(u32::from(byte))
        });
        let start = (self.here.seed.wrapping_add(villager_salt) as usize) % scenes.len();
        let best = (0..scenes.len())
            .map(|step| (start + step) % scenes.len())
            .min_by_key(|&idx| {
                let id = &scenes[idx].id;
                let global_plays = self.here.scene_counts.get(id).copied().unwrap_or(0);
                let local_plays = self
                    .before(besides)
                    .filter(|visit| visit.scene.as_deref() == Some(id.as_str()))
                    .count();
                (local_plays, global_plays)
            })
            .unwrap_or(start);
        Some(scenes[best])
    }

    /// What a visit on record is about.
    fn scene_of(&self, visit: &Recorded) -> Option<&'a StoryScene> {
        let written = visit.scene.as_deref().and_then(|id| {
            self.wild
                .and_then(|w| {
                    w.stuck_scene()
                        .filter(|s| s.id == id)
                        .or_else(|| w.later_scene().filter(|s| s.id == id))
                })
                .or_else(|| self.story.find(id))
        });
        written.or_else(|| {
            let at = self.standing(Some(visit));
            if let Some(wild) = self.wild {
                return if at.thorns {
                    wild.stuck_scene()
                } else {
                    wild.later_scene()
                };
            }
            [false, true].into_iter().find_map(|inside| {
                self.turn(&self.story.turns(inside, at), Some(&visit.conversation))
            })
        })
    }

    fn inside_of(&self, visit: &Recorded) -> bool {
        visit
            .inside
            .unwrap_or_else(|| self.scene_of(visit).is_some_and(|scene| scene.inside))
    }

    /// The visit that is not over yet, inside their place or in front of it. Talking with them
    /// there again carries on with it.
    pub fn current(&self, inside: bool) -> Option<&'a Recorded> {
        self.visits
            .iter()
            .find(|visit| visit.open && self.inside_of(visit) == inside)
    }

    /// The visit that was held there last, whether it is over or not.
    pub fn last(&self, inside: bool) -> Option<&'a Recorded> {
        let mut visits = self.visits.iter();
        visits.find(|visit| visit.replies > 0 && self.inside_of(visit) == inside)
    }

    fn play(&self, scene: &'a StoryScene, inside: bool, besides: Option<&str>) -> Playing<'a> {
        let rescue = self
            .wild
            .and_then(|w| w.stuck_scene())
            .is_some_and(|s| s.id == scene.id)
            || (!self.story.always_free() && self.story.thorns.iter().any(|own| own == scene));
        Playing {
            config: self.config,
            here: self.here,
            story: self.story,
            wild: self.wild,
            scene,
            inside,
            wish: self.wish.filter(|wish| wish.scene == scene.id),
            wares: deeds::wares(self.config, self.here, self.villager, self.home),
            heard: self
                .before(besides)
                .filter(|_| rescue)
                .map(|visit| visit.replies as usize)
                .sum(),
        }
    }

    /// What is going on in a conversation.
    pub fn during(&self, conversation: &str) -> Result<Playing<'a>> {
        let visit = self
            .visits
            .iter()
            .find(|visit| visit.conversation == conversation);
        visit
            .and_then(|visit| {
                let scene = self.scene_of(visit)?;
                Some(self.play(scene, self.inside_of(visit), Some(conversation)))
            })
            .ok_or_else(|| {
                AppError::new(
                    ErrorCode::Storage,
                    "There is nothing to talk about in this conversation.",
                )
            })
    }

    /// What is going on as the learner walks up now, inside their place or in front of it: the
    /// visit that is under way there, or a new one. Nothing where there is nothing to talk about.
    /// As long as nothing has been said at a visit it is a new one, whatever it was opened for.
    pub fn next(&self, inside: bool) -> Option<Playing<'a>> {
        if let Some(visit) = self.current(inside).filter(|visit| visit.started) {
            let scene = self.scene_of(visit)?;
            return Some(self.play(scene, inside, Some(&visit.conversation)));
        }
        if let Some(wild) = self.wild {
            if inside {
                return None;
            }
            let at = self.standing(None);
            let scene = if at.thorns {
                wild.stuck_scene()?
            } else {
                wild.later_scene()?
            };
            return Some(self.play(scene, false, None));
        }
        let scenes = self.story.turns(inside, self.standing(None));
        Some(self.play(self.turn(&scenes, None)?, inside, None))
    }

    /// The same for somebody who may be asked in, or who has to be talked with from outside.
    pub fn next_anywhere(&self, inside: bool) -> Result<Playing<'a>> {
        self.next(inside)
            .or_else(|| self.next(!inside))
            .ok_or_else(|| {
                AppError::new(
                    ErrorCode::Storage,
                    "This villager has nothing to talk about.",
                )
            })
    }
}

impl<'a> Playing<'a> {
    /// Whoever it is waits for the thorns to let go of them.
    fn stuck(&self) -> bool {
        self.wild
            .and_then(|w| w.stuck_scene())
            .is_some_and(|s| s.id == self.scene.id)
            || (!self.story.always_free()
                && self.story.thorns.iter().any(|own| own.id == self.scene.id))
    }

    /// What they say first.
    pub fn opening(&self) -> &'a Beat {
        if self.heard > 0 {
            &self.config.stories().back
        } else {
            &self.scene.beats[0]
        }
    }

    /// The line it begins with, word for word, to somebody who would not get far with anything
    /// else: always at the easiest level, and at the next one when they `first` meet. Overland
    /// places with their own local identity, and any village visited after talking elsewhere,
    /// always let the AI write a fresh context-specific opening instead of repeating canned lines.
    pub fn written(&self, difficulty: &Difficulty, first: bool) -> Option<&'a str> {
        if self.here.met_elsewhere || self.here.has_place_story || self.here.kind != "village" {
            return None;
        }
        let suits = match difficulty {
            Difficulty::AbsoluteZero => true,
            Difficulty::Beginner => first,
            _ => false,
        };
        self.config
            .phrasebook()
            .opener(&self.here.language, &self.here.variety, &self.scene.id)
            .filter(|_| suits && self.heard == 0)
            .map(|line| line.text.as_str())
    }

    /// Which beat they are at, after everything the learner has `said`.
    fn reached(&self, said: &[Message]) -> usize {
        said.iter().filter(|message| message.goes_on()).count()
    }

    fn beat(&self, nth: usize) -> &'a Beat {
        if nth == 0 {
            return self.opening();
        }
        self.scene
            .beats
            .get(self.heard + nth)
            .unwrap_or(&self.config.stories().waiting)
    }

    /// What they have asked last, after everything the learner has `said`.
    pub fn asked(&self, said: &[Message]) -> &'a Beat {
        self.beat(self.reached(said))
    }

    /// What the learner has to decide next, if that is what they were asked last.
    pub fn deciding(&self, said: &[Message]) -> Option<&'a Wish> {
        self.wish
            .filter(|wish| self.reached(said) == 0 && self.here.decision(&wish.id).is_none())
    }

    /// What their next message is for, once it is known how the talk goes on after what the learner
    /// says now, and the phrases that answer it. The learner has `said` something before. A visit with
    /// somebody who is stuck has a `length` once they are free, and what they say about that comes on
    /// top of it.
    pub fn next(&self, said: &[Message], turn: Turn, length: Option<u32>) -> (Cue, Vec<String>) {
        // What is said back to these is a question already: whether they take it, or give it.
        let suggested = &self.config.phrasebook().suggestions;
        match turn {
            Turn::Leaving => return (Cue::Carry(None), Vec::new()),
            Turn::Request => return (Cue::Carry(None), suggested.buying.clone()),
            Turn::Offer => return (Cue::Carry(None), suggested.giving.clone()),
            _ => {}
        }
        if let Some(length) = length {
            let reply = u32::try_from(said.len() + 1).unwrap_or(u32::MAX);
            let last = length + u32::from(self.stuck());
            if reply > last {
                return (Cue::Staying, Vec::new());
            }
            if reply == last {
                let beat = if self.stuck() {
                    Some(&self.config.stories().rescued)
                } else {
                    self.scene.beats.last().filter(|_| turn != Turn::Undecided)
                };
                return (Cue::Goodbye(beat.map(|beat| beat.say.clone())), Vec::new());
            }
        }
        let beat = self.beat(self.reached(said) + usize::from(turn == Turn::Answered));
        let say = beat.say.clone();
        let cue = match turn {
            Turn::Lost => Cue::Again,
            Turn::Asked => Cue::Asked(say),
            Turn::Undecided => Cue::Undecided(say),
            Turn::Done => Cue::Carry(Some(say)),
            _ => Cue::Say(say),
        };
        (cue, beat.answers.clone())
    }

    /// The phrases that answer what they said last, as long as the visit goes on, and whether they
    /// have asked what the learner would like to have.
    pub fn answers(&self, said: &[Message], length: Option<u32>) -> (Vec<String>, bool) {
        let Some((last, before)) = said.split_last() else {
            let opening = self.opening();
            return (opening.answers.clone(), opening.wares);
        };
        let (cue, answers) = self.next(before, last.turn, length);
        (answers, self.asked(said).wares && cue != Cue::Carry(None))
    }

    /// What the learner has decided at this visit, whether the village shows it already or not.
    pub fn chosen(&self, said: &[Message]) -> Option<(&'a Wish, String)> {
        let decided = said.iter().find_map(|message| message.decided.as_ref())?;
        let wish = self.wish.filter(|wish| wish.id == decided.wish)?;
        Some((wish, decided.option.clone()))
    }
}

/// Whether the learner writes sentences of their own, whatever level they have chosen: one message
/// was longer than the phrases everybody is given.
pub(super) fn in_sentences(config: &Registry, here: &Here, said: &[Message]) -> bool {
    let book = config.phrasebook();
    let given = |words: &[String]| {
        book.phrases.iter().any(|phrase| {
            book.ways(&here.language, &here.variety, &phrase.id)
                .iter()
                .any(|way| said::words(way) == words)
        })
    };
    said.iter()
        .map(|message| said::words(&message.text))
        .any(|words| is_sentence(&words) && !given(&words))
}

fn is_sentence(words: &[String]) -> bool {
    let letters: usize = words.iter().map(|word| word.chars().count()).sum();
    words.len() >= A_SENTENCE.0 && letters >= A_SENTENCE.1
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_sentence_is_longer_than_a_few_characters_that_are_words_of_their_own() {
        let sentence = |text: &str| is_sentence(&said::words(text));
        for whole in [
            "Hoy quiero comprar pan y té.",
            "بدي أشتري خبز وشاي من هون",
            "今天我想去商店买一些面包",
        ] {
            assert!(sentence(whole), "{whole}");
        }
        for short in [
            "Te damos la bienvenida",
            "Sí, sí, sí, sí, sí",
            "我叫大卫。",
            "",
        ] {
            assert!(!sentence(short), "{short}");
        }
    }
}
