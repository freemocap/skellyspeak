//! Who comes to the café of a village from somewhere else, and what they talk about at its tables
//! (`content/world/guests.yaml`). They are the people of other places in `world-regions.yaml`, so everybody who is
//! met as a guest can be met at home as well, and what they tell about it is true there.
use super::first_words::{Ending, FirstWords};
use super::hearing::fill;
use super::phrasebook::Phrasebook;
use super::stories::{Beat, StoryScene};
use super::world::{VILLAGE_NAME_MAX, VillageTemplates, WorldRegions};
use super::{Result, error};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

const FILE: &str = "world/guests.yaml";
/// Every scene is named with this in front, so that none has the name of one in another file.
const PREFIX: &str = "guest-";
/// The most words of a line for somebody who knows almost nothing of the language. Whatever the app or the AI fills
/// in counts as one.
const SHORT_WORDS: usize = 9;
/// What a home may lie near, as something to like, besides the words of `first-words.yaml`.
const MANY: &[&str] = &["rivers", "forests"];
/// What a scene can name, and the app knows about whoever speaks.
const SLOTS: &[&str] = &[
    "name", "home", "speaks", "near", "likes", "eat", "known", "weather", "drink", "way",
    "village", "language", "host", "keeper", "place",
];

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Guests {
    pub schema_version: u32,
    pub revision: String,
    /// So many sit at the tables of a café that has just been opened. With every improvement there is one more, as
    /// long as there are chairs.
    pub at_first: u32,
    pub chairs: u32,
    /// So many of them come from where the language of the village is spoken. They have the first table.
    pub neighbors: u32,
    /// What stands in front of them, by the phrases of the menu.
    pub drinks: Vec<String>,
    pub words: GuestWords,
    /// What the guests of each place tell about it, for every region of `world-regions.yaml`.
    pub homes: Vec<GuestHome>,
    pub scenes: Vec<GuestScene>,
}

/// What the AI is told about a guest, in place of what it is told about somebody who lives in the village.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct GuestWords {
    /// Who they are, for whoever finds out what a message does; see prompts/conversation/hearing.yaml.
    pub living: String,
    /// What is true about them, one fact each; see prompts/conversation/visit.yaml.
    pub visitor: String,
    pub table: String,
    pub at_home: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct GuestHome {
    pub region: String,
    /// What they live near, and the same as something to like: “a river” and “rivers”.
    pub near: String,
    pub likes: String,
    /// What people often eat there, as something to like as well.
    pub eat: String,
}

/// What has to be the case for a scene to be told.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
pub enum GuestNeed {
    /// The brambles have let go of the shop.
    Shop,
    /// They come from where something else is spoken, so they have learned the language of the village.
    Learned,
}

/// One talk with a guest. The app fills in what stands in braces.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct GuestScene {
    pub id: String,
    /// What is going on, for whoever is about to walk up. Interface text; {name} is the guest.
    pub title: String,
    /// The same for the AI that speaks for them.
    pub scene: String,
    /// It is told to whoever has talked with them before. The others are for a first meeting.
    #[serde(default)]
    pub again: bool,
    #[serde(default)]
    pub needs: Vec<GuestNeed>,
    /// Words besides those of `first-words.yaml` that it needs with somebody who knows almost nothing.
    #[serde(default)]
    pub words: Vec<String>,
    pub beats: Vec<Beat>,
    #[serde(skip)]
    #[schemars(skip)]
    told: Option<StoryScene>,
}

impl GuestScene {
    pub fn told(&self) -> Option<&StoryScene> {
        self.told.as_ref()
    }
}

/// How many words there are, with everything that is filled in as one.
fn count(line: &str) -> usize {
    let mut depth = 0;
    let whole: String = line
        .chars()
        .map(|letter| match letter {
            '[' | '{' => {
                depth += 1;
                'x'
            }
            ']' | '}' => {
                depth -= 1;
                'x'
            }
            _ if depth > 0 => 'x',
            _ => letter,
        })
        .collect();
    whole
        .split_whitespace()
        .filter(|word| word.contains(char::is_alphanumeric))
        .count()
}

impl Guests {
    /// How many come to a café of this tier.
    pub fn at(&self, tier: u32) -> u32 {
        if tier == 0 {
            return 0;
        }
        (self.at_first + tier - 1).min(self.chairs)
    }

    pub fn home(&self, region: &str) -> Option<&GuestHome> {
        self.homes.iter().find(|home| home.region == region)
    }

    /// The scene with this id, as somebody tells it.
    pub fn scene(&self, id: &str) -> Option<&StoryScene> {
        self.scenes
            .iter()
            .find(|scene| scene.id == id)
            .and_then(GuestScene::told)
    }

    pub fn validate(
        &mut self,
        regions: &WorldRegions,
        templates: &VillageTemplates,
        first: &FirstWords,
        book: &Phrasebook,
    ) -> Result<()> {
        if self.schema_version != 1 {
            return Err(error(FILE, "schema_version", "Expected schema_version 1."));
        }
        if self.revision.trim().is_empty() {
            return Err(error(FILE, "empty_revision", "Expected non-empty text."));
        }
        if self.at_first == 0 || self.at_first > self.chairs || self.neighbors > self.at_first {
            return Err(error(
                FILE,
                "invalid_number",
                "Somebody comes at first, no more than there are chairs, and no more neighbors than that.",
            ));
        }
        let served = |drink: &String| templates.menu.iter().any(|item| item.phrase == *drink);
        if self.drinks.is_empty() || !self.drinks.iter().all(served) {
            return Err(error(
                format!("{FILE}#drinks"),
                "unknown_drink",
                "Guests drink something that is on the menu of village-templates.yaml.",
            ));
        }
        let words = &self.words;
        for (name, text) in [
            ("living", &words.living),
            ("visitor", &words.visitor),
            ("table", &words.table),
            ("at_home", &words.at_home),
        ] {
            filled(&format!("{FILE}#words.{name}"), text)?;
        }
        self.validate_homes(regions, first)?;
        let mut ids = BTreeSet::new();
        for scene in &self.scenes {
            let path = format!("{FILE}#scenes.{}", scene.id);
            if !scene.id.starts_with(PREFIX) || !ids.insert(scene.id.as_str()) {
                return Err(error(
                    &path,
                    "duplicate_id",
                    format!("Scenes need distinct ids that begin with '{PREFIX}'."),
                ));
            }
            scene.validate(&path, first, book)?;
        }
        // Whoever sits there has something to talk about, whatever else is the case.
        for again in [false, true] {
            let mut always = self.scenes.iter().filter(|scene| scene.needs.is_empty());
            if !always.any(|scene| scene.again == again) {
                return Err(error(
                    FILE,
                    "nothing_to_say",
                    "There has to be a scene that needs nothing for a first meeting, and one for later.",
                ));
            }
        }
        for scene in &mut self.scenes {
            scene.told = Some(StoryScene {
                id: scene.id.clone(),
                title: scene.title.clone(),
                scene: scene.scene.clone(),
                inside: true,
                shows: Vec::new(),
                words: scene.words.clone(),
                beats: scene.beats.clone(),
            });
        }
        Ok(())
    }

    fn validate_homes(&self, regions: &WorldRegions, first: &FirstWords) -> Result<()> {
        let told: Vec<&str> = self.homes.iter().map(|home| home.region.as_str()).collect();
        let there: BTreeSet<&str> = regions.regions.iter().map(|one| one.id.as_str()).collect();
        if told.len() != there.len() || told.iter().any(|region| !there.contains(region)) {
            return Err(error(
                format!("{FILE}#homes"),
                "missing_home",
                "Say of every region of world-regions.yaml what its people tell about it, once.",
            ));
        }
        let many: Vec<String> = MANY.iter().map(|word| (*word).to_owned()).collect();
        for home in &self.homes {
            // They are said to somebody who knows almost nothing, so first words are all there is for them.
            let path = format!("{FILE}#homes.{}", home.region);
            for thing in [&home.near, &home.likes, &home.eat] {
                let line = format!("I like {thing}. Do you?");
                first.line(&path, &line, &many, Ending::Asks)?;
            }
        }
        Ok(())
    }
}

/// Every slot is one that the app can fill.
fn filled(path: &str, text: &str) -> Result<()> {
    let samples: Vec<(&str, &str)> = SLOTS.iter().map(|slot| (*slot, "x")).collect();
    let whole = fill(text, &samples);
    if whole.trim().is_empty() || whole.contains(['{', '}']) {
        return Err(error(
            path,
            "unknown_placeholder",
            format!(
                "Say something here, and name nothing in braces but: {}.",
                SLOTS.join(", ")
            ),
        ));
    }
    Ok(())
}

impl GuestScene {
    fn validate(&self, path: &str, first: &FirstWords, book: &Phrasebook) -> Result<()> {
        let title = self.title.replace("{name}", "");
        if title.trim().is_empty() || title.contains(['{', '}']) || !self.title.contains("{name}") {
            return Err(error(
                path,
                "invalid_title",
                "A title says what is going on with {name}, and names nothing else in braces.",
            ));
        }
        if !(4..=5).contains(&self.beats.len()) {
            return Err(error(
                path,
                "invalid_beats",
                "A talk at the table next door has four or five beats.",
            ));
        }
        filled(path, &self.scene)?;
        // The longest there can be: a village has whatever name the learner gives it, and all else is a few words long.
        let (village, other) = ("m".repeat(VILLAGE_NAME_MAX), "m".repeat(24));
        let longest: Vec<(&str, &str)> = SLOTS
            .iter()
            .map(|slot| {
                (
                    *slot,
                    if *slot == "village" {
                        &*village
                    } else {
                        &*other
                    },
                )
            })
            .collect();
        crate::conversations::direction::validate_text(&fill(&self.scene, &longest))
            .map_err(|reason| error(path, "invalid_scene", reason.message))?;
        // Whatever the app fills in is known, like everything that the AI does.
        let open: Vec<(String, String)> = SLOTS
            .iter()
            .map(|slot| ((*slot).to_owned(), format!("[{slot}]")))
            .collect();
        let open: Vec<(&str, &str)> = open.iter().map(|(slot, word)| (&**slot, &**word)).collect();
        let beats: Vec<Beat> = self
            .beats
            .iter()
            .map(|beat| Beat {
                say: fill(&beat.say, &open),
                short: fill(&beat.short, &open),
                ..beat.clone()
            })
            .collect();
        for (nth, beat) in self.beats.iter().enumerate() {
            let path = format!("{path}.beats.{}", nth + 1);
            filled(&path, &beat.say)?;
            filled(&path, &beat.short)?;
            let long = count(&beat.short);
            if long > SHORT_WORDS {
                return Err(error(
                    &path,
                    "invalid_short",
                    format!(
                        "Say it in {SHORT_WORDS} words at most. This has {long}: {}",
                        beat.short
                    ),
                ));
            }
            if beat.wares {
                return Err(error(&path, "nothing_to_sell", "A guest sells nothing."));
            }
        }
        super::local_stories::beats(path, &beats, book)?;
        first.talk(path, &beats, &self.words, true)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::configuration::Registry;

    fn bundled() -> (Guests, Registry) {
        let config = Registry::bundled().unwrap();
        (config.guests().clone(), config)
    }

    /// What the check says about the guests once they are `changed`.
    fn wrong(changed: impl FnOnce(&mut Guests)) -> String {
        let (mut guests, config) = bundled();
        changed(&mut guests);
        guests
            .validate(
                config.world_regions(),
                config.village_templates(),
                config.first_words(),
                config.phrasebook(),
            )
            .err()
            .map(|error| error.code)
            .unwrap_or_default()
    }

    #[test]
    fn a_line_for_a_beginner_has_nine_words_at_most() {
        assert_eq!(count("Hello! I am {name}. What is your name?"), 8);
        assert_eq!(count("Good, I take [what they chose]!"), 4);
        let long = "Hello! I am {name}, and this is a very nice café. Do you like it?";
        assert_eq!(
            wrong(|guests| guests.scenes[0].beats[0].short = long.into()),
            "invalid_short"
        );
    }

    #[test]
    fn everything_a_guest_says_can_be_filled_in() {
        assert_eq!(wrong(|_| {}), "");
        assert_eq!(
            wrong(|guests| guests.scenes[0].beats[1].say = "Your {uncle} is here.".into()),
            "unknown_placeholder"
        );
        assert_eq!(
            wrong(|guests| guests.words.visitor = "{nobody}".into()),
            "unknown_placeholder"
        );
        assert_eq!(
            wrong(|guests| guests.scenes[0].title = "Somebody is here.".into()),
            "invalid_title"
        );
    }

    #[test]
    fn everybody_has_a_home_and_something_to_talk_about() {
        assert_eq!(wrong(|guests| drop(guests.homes.pop())), "missing_home");
        assert_eq!(
            wrong(|guests| guests.homes[0].eat = "ratatouille".into()),
            "not_a_first_word"
        );
        assert_eq!(
            wrong(|guests| guests.scenes.retain(|scene| !scene.again)),
            "nothing_to_say"
        );
        assert_eq!(
            wrong(|guests| guests.scenes[0].beats.truncate(3)),
            "invalid_beats"
        );
        assert_eq!(
            wrong(|guests| guests.scenes[1].id = guests.scenes[0].id.clone()),
            "duplicate_id"
        );
        assert_eq!(wrong(|guests| guests.neighbors = 9), "invalid_number");
        assert_eq!(
            wrong(|guests| guests.drinks.push("soup".into())),
            "unknown_drink"
        );
    }

    #[test]
    fn a_better_cafe_has_more_guests_until_every_chair_is_taken() {
        let (guests, _) = bundled();
        let come: Vec<u32> = (0..9).map(|tier| guests.at(tier)).collect();
        assert_eq!(come[..2], [0, guests.at_first]);
        assert!(come.windows(2).all(|pair| pair[0] <= pair[1]));
        assert_eq!(*come.last().unwrap(), guests.chairs);
    }
}
