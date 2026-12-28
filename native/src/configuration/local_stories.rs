//! What goes on somewhere in particular (`content/world/local-stories.yaml`): how somebody is met
//! where the learner comes for the first time, and who is held by brambles at something to see. And
//! what is typical of each part of the world (`content/world/areas.yaml`).
use super::first_words::{Ending, FirstWords};
use super::phrasebook::Phrasebook;
use super::stories::{Beat, StoryScene, ends};
use super::wild::WildTraveler;
use super::{Result, error};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, HashMap};

const FILE: &str = "world/local-stories.yaml";
const AREAS: &str = "world/areas.yaml";

/// Where an arrival may happen. `told` is where somebody has sent the learner.
const TOWNS: &[&str] = &[
    "any",
    "told",
    "metropolis",
    "city",
    "town",
    "capital",
    "coast",
    "river",
    "desert",
    "mountain",
    "cold",
    "green",
    "jungle",
    "plain",
    "snow",
    "night",
];

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct LocalStories {
    pub schema_version: u32,
    pub revision: String,
    /// The first visit in a town of the map, with whoever runs the welcome center.
    pub arrivals: Vec<Arrival>,
    /// The people at something to see.
    pub sights: Vec<SightStory>,
    /// What connects somebody with a person at another place, the same from either side.
    pub ties: Vec<String>,
    /// What people call whoever runs the welcome center of a town that nobody has written about.
    pub locals: Vec<Locals>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Arrival {
    pub id: String,
    /// Where it may happen; one of them is enough.
    pub at: Vec<String>,
    /// What is going on, for whoever is about to come in. Interface text; {name} is the villager.
    pub title: String,
    /// The same for the AI. May name {village}, {known} and {who}, and where somebody has sent the
    /// learner {by}, {from} and {tie}.
    pub scene: String,
    /// Words besides those of `first-words.yaml` that it needs with somebody who knows almost nothing.
    #[serde(default)]
    pub words: Vec<String>,
    pub beats: Vec<Beat>,
    #[serde(skip)]
    #[schemars(skip)]
    told: Option<StoryScene>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SightStory {
    pub id: String,
    /// The kinds of sights it fits, by the picture they have on the map.
    pub at: Vec<String>,
    pub title: String,
    /// Its picture, by its name in `ui/src/features/world/art/things.ts`.
    pub prop: String,
    /// What lies or stands beside whoever it is.
    pub seen: String,
    /// Words besides those of `first-words.yaml` that they need with somebody who knows almost nothing.
    #[serde(default)]
    pub words: Vec<String>,
    /// While the brambles hold them.
    pub beats: Vec<Beat>,
    /// What they do as the brambles let go.
    pub free: String,
    /// The same to somebody who knows almost nothing of the language.
    pub free_short: String,
    /// For whoever comes back.
    pub later: Vec<Beat>,
    #[serde(skip)]
    #[schemars(skip)]
    scenes: Option<OutdoorScenes>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Locals {
    pub at: Vec<String>,
    pub who: Vec<String>,
}

/// What somebody out in the open has to say, as scenes.
#[derive(Debug, Clone)]
pub struct OutdoorScenes {
    pub stuck: StoryScene,
    pub later: StoryScene,
}

/// Interface text for every visit after the first out in the open.
pub const BACK_AGAIN: &str = "{name} is glad to see you again.";

impl OutdoorScenes {
    pub fn new(id: &str, title: &str, seen: &str, stuck: &[Beat], later: &[Beat]) -> Self {
        let scene = |phase: &str, title: &str, scene: String, beats: &[Beat]| StoryScene {
            id: format!("{id}-{phase}"),
            title: title.to_owned(),
            inside: false,
            shows: Vec::new(),
            words: Vec::new(),
            scene,
            beats: beats.to_vec(),
        };
        Self {
            stuck: scene(
                "stuck",
                title,
                format!(
                    "You are out in the open at {{village}}, beside {seen}. Babel brambles hold you there, and you cannot take a step."
                ),
                stuck,
            ),
            later: scene(
                "later",
                BACK_AGAIN,
                format!(
                    "You are at {{village}} again, beside {seen}. The Babel brambles are gone, thanks to the learner, and you go wherever you like."
                ),
                later,
            ),
        }
    }
}

/// Somebody who is held by brambles out in the open: a traveler in the wild, or somebody at
/// something to see.
#[derive(Debug, Clone, Copy)]
pub enum Outdoors<'a> {
    Wild(&'a WildTraveler),
    Sight(&'a SightStory),
}

impl<'a> Outdoors<'a> {
    fn scenes(self) -> Option<&'a OutdoorScenes> {
        match self {
            Self::Wild(traveler) => traveler.scenes(),
            Self::Sight(story) => story.scenes.as_ref(),
        }
    }
    pub fn stuck(self) -> Option<&'a StoryScene> {
        self.scenes().map(|scenes| &scenes.stuck)
    }
    pub fn later(self) -> Option<&'a StoryScene> {
        self.scenes().map(|scenes| &scenes.later)
    }
    pub fn seen(self) -> &'a str {
        match self {
            Self::Wild(traveler) => &traveler.seen,
            Self::Sight(story) => &story.seen,
        }
    }
    /// The picture of what is seen.
    pub fn prop(self) -> &'a str {
        match self {
            Self::Wild(traveler) => &traveler.prop,
            Self::Sight(story) => &story.prop,
        }
    }
    /// What they do as the brambles let go.
    pub fn free(self) -> &'a str {
        match self {
            Self::Wild(traveler) => &traveler.free,
            Self::Sight(story) => &story.free,
        }
    }
    pub fn free_short(self) -> &'a str {
        match self {
            Self::Wild(traveler) => &traveler.free_short,
            Self::Sight(story) => &story.free_short,
        }
    }
}

/// A number that belongs to a story at one place, so that neighbors do not begin with the same one.
fn lot(seed: u32, id: &str) -> u32 {
    id.bytes()
        .fold(seed ^ 0x9e37_79b9, |sum, byte| {
            (sum ^ u32::from(byte)).wrapping_mul(16_777_619)
        })
        .rotate_left(11)
        .wrapping_mul(0x85eb_ca6b)
}

/// How often each scene has been played so far, by its id.
pub type Played = HashMap<String, usize>;

impl Arrival {
    pub fn told(&self) -> Option<&StoryScene> {
        self.told.as_ref()
    }
}

impl LocalStories {
    /// How somebody is met at a place with these `tags`: what was told least often, and there
    /// rather something that only happens at such a place than what happens anywhere.
    pub fn arrival(&self, tags: &[&str], seed: u32, played: &Played) -> Option<&Arrival> {
        let suits = |arrival: &&Arrival| arrival.at.iter().any(|at| tags.contains(&at.as_str()));
        let mut here: Vec<&Arrival> = self.arrivals.iter().filter(suits).collect();
        here.sort_by_key(|arrival| {
            (
                played.get(&arrival.id).copied().unwrap_or(0),
                arrival.at.iter().any(|at| at == "any") && lot(seed, "own").is_multiple_of(2),
                lot(seed, &arrival.id),
            )
        });
        // Whoever has been sent is always met as somebody who has been sent.
        here.iter()
            .find(|arrival| arrival.at.iter().any(|at| at == "told"))
            .or(here.first())
            .copied()
    }

    /// The scene of an arrival, by its id.
    pub fn arrived(&self, id: &str) -> Option<&StoryScene> {
        self.arrivals
            .iter()
            .find(|arrival| arrival.id == id)
            .and_then(Arrival::told)
    }

    /// The story of somebody at something to see: one that was told least often, and none of those
    /// `taken` by somebody else there. `before` is how many others there have not told anything yet
    /// and come first.
    pub fn at_sight(
        &self,
        kind: &str,
        seed: u32,
        played: &Played,
        taken: &[&str],
        before: usize,
    ) -> Option<&SightStory> {
        let mut here: Vec<&SightStory> = self
            .sights
            .iter()
            .filter(|story| story.at.iter().any(|at| at == kind))
            .filter(|story| !taken.contains(&story.id.as_str()))
            .collect();
        here.sort_by_key(|story| {
            let told = played
                .get(&format!("{}-stuck", story.id))
                .copied()
                .unwrap_or(0);
            (told, lot(seed, &story.id))
        });
        here.get(before % here.len().max(1)).copied()
    }

    /// The story at something to see that a scene belongs to.
    pub fn sight_of(&self, scene: &str) -> Option<&SightStory> {
        let id = scene
            .strip_suffix("-stuck")
            .or_else(|| scene.strip_suffix("-later"))?;
        self.sights.iter().find(|story| story.id == id)
    }

    /// What connects two people, for the place that one of them tells the learner about.
    pub fn tie(&self, seed: u32) -> &str {
        let ties = &self.ties;
        ties.get(lot(seed, "tie") as usize % ties.len().max(1))
            .map_or("a friend of yours", String::as_str)
    }

    /// What people call somebody at a place that nobody has written about.
    pub fn local(&self, tags: &[&str], seed: u32) -> &str {
        // Half of them are what one can only be at such a place.
        let own = lot(seed, "local").is_multiple_of(2);
        let suits = |locals: &&Locals| {
            let anywhere = locals.at.iter().any(|at| at == "any");
            if own {
                !anywhere && locals.at.iter().any(|at| tags.contains(&at.as_str()))
            } else {
                anywhere
            }
        };
        let mut names: Vec<&String> = self
            .locals
            .iter()
            .filter(suits)
            .flat_map(|locals| &locals.who)
            .collect();
        if names.is_empty() {
            names = self.locals.iter().flat_map(|locals| &locals.who).collect();
        }
        names
            .get(lot(seed, "who") as usize % names.len().max(1))
            .map_or("somebody who knows everybody", |who| who.as_str())
    }

    pub fn validate(
        &mut self,
        book: &Phrasebook,
        first: &FirstWords,
        sights: &[&str],
        replies: u32,
    ) -> Result<()> {
        if self.schema_version != 1 {
            return Err(error(FILE, "schema_version", "Expected schema_version 1."));
        }
        if self.revision.trim().is_empty() {
            return Err(error(FILE, "empty_revision", "Expected non-empty text."));
        }
        let mut ids = BTreeSet::new();
        for arrival in &self.arrivals {
            let path = format!("{FILE}#arrivals.{}", arrival.id);
            named(&path, &arrival.id, &arrival.title, &mut ids)?;
            known(&path, &arrival.at, TOWNS)?;
            if arrival.beats.len() != replies as usize + 1 {
                return Err(error(
                    &path,
                    "invalid_beats",
                    format!(
                        "An arrival begins with one beat and has one for each of {replies} replies."
                    ),
                ));
            }
            let sent = arrival.at.iter().any(|at| at == "told");
            let slots = ["{by}", "{from}", "{tie}"];
            if slots.iter().any(|slot| arrival.scene.contains(slot)) != sent {
                return Err(error(
                    &path,
                    "invalid_scene",
                    "Only where somebody has sent the learner there is {by}, {from} and {tie}.",
                ));
            }
            first.talk(&path, &arrival.beats, &arrival.words, ends(&arrival.beats))?;
            beats(&path, &arrival.beats, book)?;
        }
        if !self.arrivals.iter().any(|arrival| arrival.at == ["any"]) {
            return Err(error(
                FILE,
                "nothing_to_say",
                "At least one arrival has to fit anywhere.",
            ));
        }
        for story in &self.sights {
            let path = format!("{FILE}#sights.{}", story.id);
            named(&path, &story.id, &story.title, &mut ids)?;
            known(&path, &story.at, sights)?;
            if story.beats.len() < 4 || story.later.len() < 3 {
                return Err(error(
                    &path,
                    "invalid_beats",
                    "Somebody at a sight needs four beats behind the brambles and three for later.",
                ));
            }
            if [&story.prop, &story.seen, &story.free]
                .iter()
                .any(|text| text.trim().is_empty() || text.contains(['{', '}']))
            {
                return Err(error(
                    &path,
                    "empty_field",
                    "Say what is seen there, and what they do once they are free.",
                ));
            }
            first_words(
                first,
                &path,
                &story.words,
                [&story.beats, &story.later],
                &story.free_short,
            )?;
            beats(&path, &story.beats, book)?;
            beats(&format!("{path}.later"), &story.later, book)?;
        }
        for kind in sights {
            let told = self
                .sights
                .iter()
                .filter(|story| story.at.iter().any(|at| at == kind))
                .count();
            if told < 2 {
                return Err(error(
                    FILE,
                    "nothing_to_say",
                    format!("Two people stand at every sight, and '{kind}' has {told} stories."),
                ));
            }
        }
        if self.ties.is_empty() || self.ties.iter().any(|tie| tie.trim().is_empty()) {
            return Err(error(FILE, "empty_field", "Say what connects people."));
        }
        for locals in &self.locals {
            known(&format!("{FILE}#locals"), &locals.at, TOWNS)?;
            if locals.who.is_empty() || locals.who.iter().any(|who| who.trim().is_empty()) {
                return Err(error(FILE, "empty_field", "Say what people are called."));
            }
        }
        for arrival in &mut self.arrivals {
            arrival.told = Some(StoryScene {
                id: arrival.id.clone(),
                title: arrival.title.clone(),
                scene: arrival.scene.clone(),
                // The welcome center stands open.
                inside: true,
                shows: Vec::new(),
                words: arrival.words.clone(),
                beats: arrival.beats.clone(),
            });
        }
        for story in &mut self.sights {
            story.scenes = Some(OutdoorScenes::new(
                &story.id,
                &story.title,
                &story.seen,
                &story.beats,
                &story.later,
            ));
        }
        Ok(())
    }
}

fn named<'a>(path: &str, id: &'a str, title: &str, ids: &mut BTreeSet<&'a str>) -> Result<()> {
    let plain = title.replace("{name}", "");
    if id.trim().is_empty() || !ids.insert(id) {
        return Err(error(path, "duplicate_id", "Stories need distinct ids."));
    }
    if plain.trim().is_empty() || plain.contains(['{', '}']) || !title.contains("{name}") {
        return Err(error(
            path,
            "invalid_title",
            "A title says what is going on with {name}, and names nothing else in braces.",
        ));
    }
    Ok(())
}

fn known(path: &str, at: &[String], places: &[&str]) -> Result<()> {
    if at.is_empty() || at.iter().any(|at| !places.contains(&at.as_str())) {
        return Err(error(
            path,
            "unknown_place",
            format!("Say where it happens, with some of: {}.", places.join(", ")),
        ));
    }
    Ok(())
}

pub(super) fn beats(path: &str, beats: &[Beat], book: &Phrasebook) -> Result<()> {
    for (nth, beat) in beats.iter().enumerate() {
        let path = format!("{path}.beats.{}", nth + 1);
        beat.validate(&path, book)?;
        if nth == 0 {
            beat.validate_first(&path, book)?;
        }
    }
    Ok(())
}

/// What is said to somebody who knows almost nothing by whoever is out in the open: while they are stuck, later on,
/// and in between, as the brambles let go.
pub(super) fn first_words(
    first: &FirstWords,
    path: &str,
    own: &[String],
    [stuck, later]: [&[Beat]; 2],
    free: &str,
) -> Result<()> {
    first.part(path, stuck, own, false)?;
    first.line(&format!("{path}.free_short"), free, own, Ending::Closes)?;
    first.part(&format!("{path}.later"), later, own, true)?;
    let said = stuck.iter().chain(later).map(|beat| beat.short.as_str());
    first.own(path, own, said.chain([free]))
}

/// What people grow, cook, make, play and see in one part of the world.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Area {
    pub id: String,
    pub lat: f64,
    pub lon: f64,
    /// How far it reaches, in kilometers.
    pub reach: f64,
    pub typical: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Areas {
    pub schema_version: u32,
    pub revision: String,
    pub areas: Vec<Area>,
}

/// Somebody who lives further out than this, by the reach of the nearest area, lives in none.
const FURTHEST: f64 = 1.5;

impl Areas {
    /// The part of the world that a place lies in.
    pub fn of(&self, lat: f64, lon: f64) -> Option<&Area> {
        self.areas
            .iter()
            .map(|area| {
                (
                    kilometers((lat, lon), (area.lat, area.lon)) / area.reach,
                    area,
                )
            })
            .min_by(|a, b| a.0.total_cmp(&b.0))
            .filter(|(far, _)| *far <= FURTHEST)
            .map(|(_, area)| area)
    }

    pub fn validate(&self) -> Result<()> {
        if self.schema_version != 1 {
            return Err(error(AREAS, "schema_version", "Expected schema_version 1."));
        }
        if self.revision.trim().is_empty() {
            return Err(error(AREAS, "empty_revision", "Expected non-empty text."));
        }
        let mut ids = BTreeSet::new();
        for area in &self.areas {
            let path = format!("{AREAS}#{}", area.id);
            if area.id.trim().is_empty() || !ids.insert(area.id.as_str()) {
                return Err(error(&path, "duplicate_id", "Areas need distinct ids."));
            }
            let on_earth = (-90.0..=90.0).contains(&area.lat)
                && (-180.0..=180.0).contains(&area.lon)
                && area.reach > 0.0;
            if !on_earth {
                return Err(error(&path, "invalid_place", "An area lies on Earth."));
            }
            let known: BTreeSet<&str> = area.typical.iter().map(|one| one.trim()).collect();
            if known.len() < 6 || known.len() != area.typical.len() || known.contains("") {
                return Err(error(
                    &path,
                    "invalid_typical",
                    "Name at least six different things that are typical there.",
                ));
            }
        }
        Ok(())
    }
}

impl Area {
    /// Two things for one of the people there, and others for whoever comes next.
    pub fn two(&self, seed: u32, nth: usize) -> [&str; 2] {
        let count = self.typical.len();
        let first = (lot(seed, "area") as usize + nth * 2) % count;
        [
            self.typical[first].as_str(),
            self.typical[(first + 1) % count].as_str(),
        ]
    }
}

fn kilometers(from: (f64, f64), to: (f64, f64)) -> f64 {
    let [a, b, c, d] = [from.0, from.1, to.0, to.1].map(f64::to_radians);
    let along = a.sin() * c.sin() + a.cos() * c.cos() * (b - d).cos();
    6371.0 * along.clamp(-1.0, 1.0).acos()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::configuration::Registry;

    fn played(ids: &[&str]) -> Played {
        ids.iter().map(|id| ((*id).to_owned(), 1)).collect()
    }

    #[test]
    fn no_two_towns_begin_alike_until_everything_was_told_once() {
        let config = Registry::bundled().unwrap();
        let stories = config.local_stories();
        let mut told = Played::new();
        let suits = |arrival: &&Arrival| {
            arrival
                .at
                .iter()
                .any(|at| matches!(at.as_str(), "any" | "city" | "coast"))
        };
        let all = stories.arrivals.iter().filter(suits).count();
        for town in 0..all {
            let seed = 7919 * town as u32 + 13;
            let arrival = stories
                .arrival(&["any", "city", "coast"], seed, &told)
                .unwrap();
            assert_eq!(told.insert(arrival.id.clone(), 1), None, "{}", arrival.id);
        }
        assert!(all > 12);
        // The same town is always met in the same way.
        let again = |seed| stories.arrival(&["any"], seed, &Played::new()).unwrap();
        assert_eq!(again(99).id, again(99).id);
    }

    #[test]
    fn whoever_was_sent_is_met_as_somebody_who_was_sent() {
        let config = Registry::bundled().unwrap();
        let arrival = config
            .local_stories()
            .arrival(&["any", "city", "told"], 5, &played(&["arrive-greetings"]))
            .unwrap();
        assert_eq!(arrival.id, "arrive-greetings");
    }

    #[test]
    fn two_people_at_one_sight_have_two_stories() {
        let config = Registry::bundled().unwrap();
        let stories = config.local_stories();
        for kind in ["waterfall", "quetzal", "pole", "mountain"] {
            let first = stories.at_sight(kind, 42, &Played::new(), &[], 0).unwrap();
            let second = stories.at_sight(kind, 42, &Played::new(), &[], 1).unwrap();
            assert_ne!(first.id, second.id, "{kind}");
            // Once the first has begun, the second is still the same.
            let scene = format!("{}-stuck", first.id);
            let after = stories
                .at_sight(kind, 42, &played(&[&scene]), &[&first.id], 0)
                .unwrap();
            assert_eq!(after.id, second.id, "{kind}");
        }
    }

    #[test]
    fn a_town_lies_in_the_part_of_the_world_that_it_is_in() {
        let config = Registry::bundled().unwrap();
        let area = |lat, lon| config.areas().of(lat, lon).map(|area| area.id.as_str());
        for (lat, lon, wanted) in [
            (35.69, 139.69, "japan"),
            (48.85, 2.35, "north-of-france"),
            (36.8, 10.18, "tunisia"),
            (-12.05, -77.04, "peruvian-coast"),
            (1.35, 103.8, "malay-peninsula"),
            (64.15, -21.94, "iceland"),
        ] {
            assert_eq!(area(lat, lon), Some(wanted));
        }
        // Nobody claims to know an island in the middle of an ocean.
        assert_eq!(area(-15.92, -5.72), None);
        let [one, other] = config.areas().of(35.7, 139.7).unwrap().two(3, 0);
        assert_ne!(one, other);
    }
}
