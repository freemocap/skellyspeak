//! What is going on with a villager, and which of the things they have to say about it is next. What
//! a visit is about is settled by its first words and written down with where it is held; how far it
//! has got follows from what was heard in the learner's messages.
use super::deeds::{self, Deed, Ware};
use super::guests::Guest;
use super::hearing::{Decided, Turn};
use super::here::Here;
use super::thorns::Place;
use super::visits::Recorded;
use crate::configuration::local_stories::{Outdoors, SightStory};
use crate::configuration::stories::{Beat, Standing, StoryScene, VillagerStory, Wish};
use crate::configuration::{Registry, first_words};
use crate::conversations::visit_prompt::{Cue, Line};
use crate::model::{AppError, Difficulty, ErrorCode, Result};

/// So many of the things they would like to know are kept for one visit, before the next one begins with others.
const QUESTIONS_A_VISIT: usize = 5;

/// What was heard in one message of the learner's.
pub(super) struct Message {
    pub turn: Turn,
    /// The villager has said the same again in answer to it.
    pub again: bool,
    pub deeds: Vec<Deed>,
    pub decided: Option<Decided>,
}

impl Message {
    /// The story has gone on with the answer to it, and after a decision whatever else was said with it. Whoever is
    /// said to have been lost has only been told the same again if that is what their answer says.
    fn goes_on(&self) -> bool {
        let lost = self.turn == Turn::Lost && !self.again;
        self.turn.goes_on() || self.decided.is_some() || lost
    }
}

/// How far the replies to a visit have got it.
#[derive(Debug, Clone, Copy, Default)]
pub(super) struct Ends {
    /// So many replies make it a whole one. With somebody who was stuck it is how many there were until they were free.
    pub whole: Option<u32>,
    /// Whoever it is with has gone home in the meantime.
    pub gone: bool,
    /// Whoever was freed has told about somebody elsewhere.
    pub told: bool,
}

impl From<&Recorded> for Ends {
    fn from(visit: &Recorded) -> Self {
        Self {
            whole: visit.length,
            gone: visit.gone,
            told: visit.told,
        }
    }
}

/// What one of their messages is for.
enum Step<'a> {
    /// The next line of their story.
    Story(&'a Beat),
    /// Something they would like to know about the learner.
    Question(&'a Beat),
    /// A line that leaves nothing to answer, and such a question after it.
    Closing(Line, &'a Beat),
    /// The same, and whether the learner can go and see somebody elsewhere.
    Friend(Line, Option<Line>),
}

/// The phrases that answer whether the learner can go and see somebody.
const WHETHER_TO_GO: [&str; 3] = ["yes", "later", "no"];

impl Step<'_> {
    /// The phrases that answer it.
    fn answers(&self) -> Vec<String> {
        match self {
            Self::Story(beat) | Self::Question(beat) | Self::Closing(_, beat) => {
                beat.answers.clone()
            }
            Self::Friend(..) => WHETHER_TO_GO.map(str::to_owned).to_vec(),
        }
    }

    /// It asks what the learner would like to have.
    fn wares(&self) -> bool {
        matches!(self, Self::Story(beat) if beat.wares)
    }
}

/// Somebody's story, as far as it has got.
pub(super) struct Telling<'a> {
    config: &'a Registry,
    here: &'a Here,
    villager: &'a str,
    home: &'a str,
    /// Nobody has one in a village who does not live there.
    story: Option<&'a VillagerStory>,
    /// Whoever is there only for the day has talks of their own.
    guest: Option<&'a Guest>,
    visits: &'a [Recorded],
    /// What the learner decides for them.
    wish: Option<&'a Wish>,
    /// What somebody out in the open tells instead of the story of a village.
    outdoors: Option<Outdoors<'a>>,
}

/// A scene, as far as a visit has got with it.
pub(super) struct Playing<'a> {
    config: &'a Registry,
    here: &'a Here,
    story: Option<&'a VillagerStory>,
    guest: Option<&'a Guest>,
    outdoors: Option<Outdoors<'a>>,
    pub scene: &'a StoryScene,
    /// It is held inside their place.
    pub inside: bool,
    /// What the learner decides in this scene.
    wish: Option<&'a Wish>,
    /// What they sell, wherever they are talked with.
    pub wares: Vec<Ware>,
    /// How much of it the learner has heard at earlier visits, while the thorns held on.
    heard: usize,
    /// Which of the things that they would like to know comes first, so that it is another one at every visit.
    curious: usize,
    /// They have asked something with their last message, and ask nothing with the next one. That goes for what a line is
    /// for. The few words for somebody who knows almost nothing of the language stay as they were written.
    pub asked: bool,
}

/// Whether the brambles never had whoever tells this.
fn always_free(story: Option<&VillagerStory>) -> bool {
    story.is_none_or(VillagerStory::always_free)
}

/// Whether somebody tells this for as long as the brambles have them.
fn while_stuck(story: Option<&VillagerStory>, scene: &str) -> bool {
    story
        .is_some_and(|story| !story.always_free() && story.thorns.iter().any(|own| own.id == scene))
}

impl<'a> Telling<'a> {
    pub fn new(
        config: &'a Registry,
        here: &'a Here,
        villager: &'a str,
        home: &'a str,
        visits: &'a [Recorded],
    ) -> Result<Self> {
        let guest = here.guest(villager);
        let story = config.stories().of(villager);
        if story.is_none() && guest.is_none() {
            return Err(AppError::new(
                ErrorCode::Storage,
                format!("The bundled content no longer has a story for '{villager}'."),
            ));
        }
        let outdoors = outdoors(config, here, home);
        Ok(Self {
            config,
            here,
            villager,
            home,
            story,
            guest,
            visits,
            wish: if outdoors.is_some() || here.kind == "sight" {
                None
            } else {
                config.stories().wish_of(villager)
            },
            outdoors,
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
        let always_free = always_free(self.story);
        let skip_first = always_free && (self.here.met_elsewhere || self.here.flavor.is_some());
        Standing {
            new: self.before(besides).next().is_none() && !skip_first,
            thorns: if always_free {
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
                Some(id) => {
                    let arrived = self.config.local_stories().arrived(id).is_some();
                    told += usize::from(arrived || scenes.iter().any(|scene| scene.id == *id));
                }
                None => unknown += usize::from(visit.begun.as_deref() >= settled),
            }
        }
        // The first of those with whoever was never stuck was their first visit of all.
        let always_free = always_free(self.story);
        let unknown = unknown - usize::from(always_free && unknown > 0);
        if scenes.is_empty() {
            return None;
        }
        // A stuck villager stays on the same rescue scene across return visits in the same village
        // so `heard` beats continue seamlessly instead of switching stories mid-rescue.
        let stuck_pool = scenes
            .first()
            .is_some_and(|scene| while_stuck(self.story, &scene.id));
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
        // Where the learner comes for the first time, something is going on that has not been going on
        // anywhere else.
        if always_free
            && self.here.flavor.is_some()
            && told == 0
            && unknown == 0
            && scenes.iter().any(|scene| scene.inside)
            && let Some(arrival) = self.config.local_stories().arrival(
                &self.here.tags,
                self.here.seed,
                &self.here.scene_counts,
            )
        {
            return arrival.told();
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

    /// What a guest has to tell next.
    fn at_table(&self, guest: &Guest, besides: Option<&str>) -> Option<&'a StoryScene> {
        let told = |id: &str| {
            let same = |visit: &&Recorded| visit.scene.as_deref() == Some(id);
            self.before(besides).filter(same).count()
        };
        let scene = match self.before(besides).next() {
            Some(_) => guest.again(self.config, self.here, told),
            None => guest.first(self.config, self.here),
        };
        scene?.told()
    }

    /// What a visit on record is about.
    fn scene_of(&self, visit: &Recorded) -> Option<&'a StoryScene> {
        if let Some(guest) = self.guest {
            let written = visit.scene.as_deref();
            return written
                .and_then(|id| self.config.guests().scene(id))
                .or_else(|| self.at_table(guest, Some(&visit.conversation)));
        }
        let written = visit.scene.as_deref().and_then(|id| {
            let own = |outdoors: Outdoors<'a>| {
                let scenes = outdoors.stuck().into_iter().chain(outdoors.later());
                scenes.into_iter().find(|scene| scene.id == id)
            };
            self.outdoors
                .and_then(own)
                .or_else(|| self.story?.find(id))
                .or_else(|| self.config.local_stories().arrived(id))
        });
        written.or_else(|| {
            let at = self.standing(Some(visit));
            if let Some(outdoors) = self.outdoors {
                return if at.thorns {
                    outdoors.stuck()
                } else {
                    outdoors.later()
                };
            }
            [false, true].into_iter().find_map(|inside| {
                self.turn(&self.story?.turns(inside, at), Some(&visit.conversation))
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
            .outdoors
            .and_then(Outdoors::stuck)
            .is_some_and(|stuck| stuck.id == scene.id)
            || while_stuck(self.story, &scene.id);
        Playing {
            config: self.config,
            here: self.here,
            story: self.story,
            guest: self.guest,
            outdoors: self.outdoors,
            scene,
            inside,
            wish: self.wish.filter(|wish| wish.scene == scene.id),
            wares: deeds::wares(self.config, self.here, self.villager, self.home),
            heard: self
                .before(besides)
                .filter(|_| rescue)
                .map(|visit| visit.replies as usize)
                .sum(),
            curious: self.here.seed as usize % 1_000
                + self.villager.bytes().map(usize::from).sum::<usize>()
                + self.before(besides).count() * QUESTIONS_A_VISIT,
            asked: false,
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
        if let Some(guest) = self.guest {
            // They are only ever met at their table.
            let scene = self.at_table(guest, None).filter(|_| inside)?;
            return Some(self.play(scene, true, None));
        }
        if let Some(outdoors) = self.outdoors {
            if inside {
                return None;
            }
            let scene = if self.standing(None).thorns {
                outdoors.stuck()?
            } else {
                outdoors.later()?
            };
            return Some(self.play(scene, false, None));
        }
        let scenes = self.story?.turns(inside, self.standing(None));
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

/// What somebody who is met out in the open tells, and nothing for whoever lives in a village.
pub(super) fn outdoors<'a>(config: &'a Registry, here: &Here, home: &str) -> Option<Outdoors<'a>> {
    match here.kind.as_str() {
        "flag" => {
            let id = here.wild_slots.get(home)?;
            config.wild_catalog().get(id).map(Outdoors::Wild)
        }
        "sight" => at_sight(config, here, home).map(Outdoors::Sight),
        _ => None,
    }
}

/// Which story somebody at something to see has: the one they have begun, or one that nobody else there
/// tells.
fn at_sight<'a>(config: &'a Registry, here: &Here, home: &str) -> Option<&'a SightStory> {
    let stories = config.local_stories();
    let begun = |slot: &str| {
        let mut told = here.told.iter().filter(|(at, _)| at == slot);
        told.find_map(|(_, scene)| stories.sight_of(scene))
    };
    if let Some(own) = begun(home) {
        return Some(own);
    }
    let others = here.homes.iter().filter(|slot| *slot != home);
    let taken: Vec<&str> = others
        .filter_map(|slot| begun(slot).map(|story| story.id.as_str()))
        .collect();
    let before = here.homes.iter().take_while(|slot| *slot != home);
    let before = before.filter(|slot| begun(slot).is_none()).count();
    stories.at_sight(
        here.icon.as_deref()?,
        here.seed,
        &here.scene_counts,
        &taken,
        before,
    )
}

impl<'a> Playing<'a> {
    /// Whoever it is waits for the thorns to let go of them, or has just been freed at this visit.
    pub fn rescues(&self) -> bool {
        self.outdoors
            .and_then(Outdoors::stuck)
            .is_some_and(|stuck| stuck.id == self.scene.id)
            || while_stuck(self.story, &self.scene.id)
    }

    /// What a beat has them say, with everything that is known about whoever says it.
    pub fn line(&self, beat: &Beat) -> Line {
        let line = Line::from(beat);
        match self.guest {
            Some(guest) => Line {
                say: guest.fill(&line.say),
                short: guest.fill(&line.short),
            },
            None => line,
        }
    }

    /// Whether this scene belongs to an active village wish (e.g. choosing an awning color or
    /// square decoration).
    pub fn is_wish_scene(&self) -> bool {
        self.wish.is_some()
    }

    /// Whether this scene belongs to an outdoor sight or wilderness traveler (whose prop is shown
    /// beside them on screen).
    pub fn is_outdoors(&self) -> bool {
        self.outdoors.is_some()
    }

    /// Whether the opening turn of this visit has a mechanical game goal (a village wish decision,
    /// offering priced shop/café wares, or a visiting café guest) that should keep its authored script.
    pub fn is_mechanical_opening(&self, said: &[Message]) -> bool {
        self.deciding(said).is_some() || self.opening().wares || self.guest.is_some()
    }

    /// Whether the current reply turn is the exact turn the villager celebrates being freed from
    /// brambles (and delivers their next-town friend tip).
    pub fn is_rescue_celebration_turn(&self, said: &[Message], far: Ends) -> bool {
        let Some(before) = far.whole.filter(|_| self.rescues()).map(|w| w as usize) else {
            return false;
        };
        if before > said.len() {
            return false;
        }
        let since = said
            .get(before + 1..)
            .map_or(0, |after| self.reached(after) + 1);
        since == 0
    }

    /// What they say first.
    pub fn opening(&self) -> &'a Beat {
        if self.heard > 0 {
            &self.config.stories().back
        } else {
            &self.scene.beats[0]
        }
    }

    /// The line it begins with, word for word, where somebody has written it in the language that is
    /// spoken here. Kept for mechanical openings (wishes, shop/café counters, café guests) and the
    /// very first starter-village welcome; overland towns and ordinary free visits open dynamically
    /// via the place-grounded Director at every difficulty level, including `AbsoluteZero`.
    pub fn written(&self, difficulty: &Difficulty, first: bool) -> Option<&'a str> {
        let known = self.here.met_elsewhere || self.here.flavor.is_some();
        let suits = matches!(difficulty, Difficulty::AbsoluteZero | Difficulty::Beginner)
            && (self.is_mechanical_opening(&[]) || (first && !known));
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

    /// One of these questions, and nothing that their story asks as well.
    fn curious(&self, about: &'a [Beat], nth: usize) -> &'a Beat {
        let asked = |beat: &Beat| {
            let asks = |own: &Beat| first_words::same_question(&own.short, &beat.short);
            self.scene.beats.iter().any(asks)
        };
        let new: Vec<&Beat> = about.iter().filter(|beat| !asked(beat)).collect();
        new[(self.curious + nth) % new.len()]
    }

    /// What they ask once their story has been told.
    fn then(&self) -> &'a Beat {
        self.curious(&self.config.stories().then, 0)
    }

    /// What they would like to know after that, one thing after the other.
    fn question(&self, nth: usize) -> &'a Beat {
        self.curious(&self.config.stories().more, nth)
    }

    /// What they say after so many answers. The story comes first. Its last line asks nothing, so they go on with
    /// something they would like to know, and from there with one such thing after the other: nobody but the learner
    /// says that a talk is over.
    fn step(&self, nth: usize) -> Step<'a> {
        if nth == 0 {
            return Step::Story(self.opening());
        }
        let beats = &self.scene.beats;
        let at = self.heard + nth;
        match beats.get(at) {
            Some(beat) if beat.answers.is_empty() => Step::Closing(self.line(beat), self.then()),
            Some(beat) => Step::Story(beat),
            None => Step::Question(self.question(at - beats.len())),
        }
    }

    /// The same for somebody who was stuck, once they are free after `before` replies: they say so, whatever they were
    /// talking about, and whom they know elsewhere, if they have a `friend` to tell about.
    fn step_after_rescue(
        &self,
        said: &[Message],
        goes_on: bool,
        before: usize,
        told: bool,
        friend: Option<&Line>,
    ) -> Step<'a> {
        let heard = self.heard + self.reached(&said[..before]) + 1;
        let asked = heard.saturating_sub(self.scene.beats.len());
        let since = match said.get(before + 1..) {
            Some(after) => self.reached(after) + usize::from(goes_on),
            None => 0,
        };
        if since > 0 {
            return Step::Question(self.question(asked + since - 1));
        }
        let rescued = self.outdoors.map_or_else(
            || Line::from(&self.config.stories().rescued),
            // Out in the open everybody has something they have been waiting to do.
            |outdoors| Line {
                say: format!("You are free from the Babel brambles. {}", outdoors.free()),
                short: outdoors.free_short().to_owned(),
            },
        );
        if told || friend.is_some() {
            return Step::Friend(rescued, friend.cloned());
        }
        Step::Closing(rescued, self.then())
    }

    /// What a step comes to in one message.
    fn message(&self, step: Step<'a>) -> Line {
        match step {
            Step::Story(beat) => self.line(beat),
            Step::Question(beat) => Line::from(beat),
            Step::Closing(line, then) => Line {
                short: format!("{} {}", line.short, then.short),
                say: if self.asked {
                    line.say
                } else {
                    format!("{} {} {}", line.say, self.config.stories().onward, then.say)
                },
            },
            Step::Friend(line, None) => line,
            Step::Friend(line, Some(friend)) => Line {
                say: format!("{} {}", line.say, friend.say),
                short: format!("{} {}", line.short, friend.short),
            },
        }
    }

    /// Whether they have asked last what the learner would like to have, after everything the learner has `said`.
    pub fn asked_for_wares(&self, said: &[Message]) -> bool {
        self.step(self.reached(said)).wares()
    }

    /// What the learner has to decide next, if that is what they were asked last.
    pub fn deciding(&self, said: &[Message]) -> Option<&'a Wish> {
        self.wish
            .filter(|wish| self.reached(said) == 0 && self.here.decision(&wish.id).is_none())
    }

    /// What their next message is for, once it is known how the talk goes on after what the learner
    /// says now, and the phrases that answer it. The learner has `said` something before. The story `goes_on` with it, or
    /// waits. `friend` is what whoever is freed has to tell about somebody elsewhere.
    pub fn next(
        &self,
        said: &[Message],
        turn: Turn,
        goes_on: bool,
        far: Ends,
        friend: Option<&Line>,
    ) -> (Cue, Vec<String>) {
        // What is said back to these is a question already: whether they take it, or give it.
        let suggested = &self.config.phrasebook().suggestions;
        match turn {
            Turn::Leaving => return (Cue::Carry(None), Vec::new()),
            Turn::Request => return (Cue::Carry(None), suggested.buying.clone()),
            Turn::Offer => return (Cue::Carry(None), suggested.giving.clone()),
            _ => {}
        }
        if far.gone {
            return (Cue::Goodbye, Vec::new());
        }
        if said.last().is_some_and(|last| last.turn == Turn::Leaving) {
            return (Cue::Staying, Vec::new());
        }
        let freed = far
            .whole
            .filter(|_| self.rescues())
            .map(|whole| whole as usize);
        let step = match freed.filter(|before| *before <= said.len()) {
            Some(before) => self.step_after_rescue(said, goes_on, before, far.told, friend),
            None => self.step(self.reached(said) + usize::from(goes_on)),
        };
        let answers = step.answers();
        let line = self.message(step);
        let cue = match turn {
            Turn::Lost => Cue::Again,
            Turn::Undecided => Cue::Undecided(line),
            Turn::Done => Cue::Carry(Some(line)),
            _ => Cue::Say(line),
        };
        (cue, answers)
    }

    /// The phrases that answer what they said last, as long as the visit goes on, and whether they
    /// have asked what the learner would like to have.
    pub fn answers(&self, said: &[Message], far: Ends) -> (Vec<String>, bool) {
        let Some((last, before)) = said.split_last() else {
            let opening = self.opening();
            return (opening.answers.clone(), opening.wares);
        };
        let (cue, answers) = self.next(before, last.turn, last.goes_on(), far, None);
        (
            answers,
            self.asked_for_wares(said) && cue != Cue::Carry(None),
        )
    }

    /// Whether these phrases fit what was said last where the talk goes wherever the learner takes it, which is everywhere
    /// but at the first level. What a villager says then is their own, and “small” is no answer to whether somebody would
    /// like to walk. Only what the game is about is still said as it is `written`: a first line, whatever there is to
    /// decide, to buy or to hand over, and whether the learner goes to see somebody.
    pub fn keeps_to_story(&self, said: &[Message], far: Ends, written: bool) -> bool {
        let Some((last, before)) = said.split_last() else {
            return written || self.is_mechanical_opening(said);
        };
        match self.next(before, last.turn, last.goes_on(), far, None).0 {
            Cue::Say(_) => self.is_rescue_celebration_turn(before, far),
            Cue::Again => self.keeps_to_story(before, far, written),
            _ => true,
        }
    }

    /// What the learner has decided at this visit, whether the village shows it already or not.
    pub fn chosen(&self, said: &[Message]) -> Option<(&'a Wish, String)> {
        let decided = said.iter().find_map(|message| message.decided.as_ref())?;
        let wish = self.wish.filter(|wish| wish.id == decided.wish)?;
        Some((wish, decided.option.clone()))
    }
}
