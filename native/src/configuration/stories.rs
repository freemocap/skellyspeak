//! What goes on in a village: what is happening to each villager at every visit, and what the
//! learner decides for them by saying it.
use super::{
    Result,
    behavioral_shaping::VisitPolicy,
    error,
    first_words::{Ending, FirstWords, question, words},
    phrasebook::Phrasebook,
    world::{VILLAGE_NAME_MAX, VillageTemplates},
};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use ts_rs::TS;

/// One thing a villager says. The AI finds the words for it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Beat {
    /// What they tell the learner, and what they ask.
    pub say: String,
    /// The same to somebody who knows almost nothing of the language: whole, in the fewest words, and with a
    /// name for whatever it is about. What stands in square brackets is filled in by the AI.
    pub short: String,
    /// Phrases of the phrasebook that answer it, the likeliest first.
    #[serde(default)]
    pub answers: Vec<String>,
    /// It asks what the learner would like to have, so naming something that is sold here is enough
    /// to ask for it.
    #[serde(default)]
    pub wares: bool,
}

/// Something somebody is busy with, which lies in front of them in their room.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(rename_all = "kebab-case")]
pub enum SceneProp {
    Box,
    Letter,
    Glass,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct StoryScene {
    pub id: String,
    /// What is going on, for whoever is about to walk up. Interface text; {name} is the villager.
    pub title: String,
    /// The same for the AI that speaks for them: what has happened, and what can be seen of it.
    /// May name {village}, {stock} and {menu}.
    pub scene: String,
    /// It is told inside, where the things it is about are. Otherwise it is told at their door.
    #[serde(default)]
    pub inside: bool,
    #[serde(default)]
    pub shows: Vec<SceneProp>,
    /// Words besides those of `first-words.yaml` that it needs with somebody who knows almost nothing.
    #[serde(default)]
    pub words: Vec<String>,
    /// What they say, one message after the other. The first begins the visit. With the last their story has been told,
    /// and the talk goes on with something else.
    pub beats: Vec<Beat>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct VillagerStory {
    pub villager: String,
    /// The very first visit, for whoever has one like no other.
    #[serde(default)]
    pub first: Option<StoryScene>,
    /// While the brambles have their place, in turn. For whoever never lost theirs, while the
    /// brambles have anybody's.
    pub thorns: Vec<StoryScene>,
    /// After the brambles have let go of their place, until the learner has decided what it asks.
    #[serde(default)]
    pub freed: Option<StoryScene>,
    /// After that, in turn. Whoever has a room is talked with in there, and the scenes that are told
    /// inside are told to anybody who comes in, whatever is still undecided at the door.
    pub later: Vec<StoryScene>,
}

/// Something the learner decides for a villager by saying it. The village shows it from then on.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Wish {
    pub id: String,
    pub villager: String,
    /// The scene that asks for it.
    pub scene: String,
    /// What there is to decide, as the AI is told that finds out what was decided.
    pub about: String,
    /// Phrases of the phrasebook.
    pub options: Vec<String>,
    /// What the AI knows about it afterward; {choice} is what the chosen phrase means.
    pub fact: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Stories {
    pub schema_version: u32,
    pub revision: String,
    /// What anybody says who is stuck: as the learner comes back to them, and when they are free at last.
    pub back: Beat,
    pub rescued: Beat,
    /// Leads over from the end of a story to the learner, in the same message.
    pub onward: String,
    /// What anybody asks a guest once something is done: nothing but a question.
    pub then: Vec<Beat>,
    /// What anybody would like to know about the learner once their story has run out. It is the learner who says that
    /// a talk is over.
    pub more: Vec<Beat>,
    pub villagers: Vec<VillagerStory>,
    pub wishes: Vec<Wish>,
}

/// How far a villager's story has got as the learner walks up.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Standing {
    /// Nobody has talked with them yet.
    pub new: bool,
    /// The brambles have their place; for whoever never lost theirs, anybody's.
    pub thorns: bool,
    /// They still wait for the learner to decide something.
    pub undecided: bool,
}

const FILE: &str = "world/stories.yaml";
/// Nobody asks the same thing twice before so many others.
const MOST_ASKED: usize = 16;

/// Whether the last of these messages leaves nothing to answer, so that whoever says it goes on with something else.
pub fn ends(beats: &[Beat]) -> bool {
    beats.last().is_some_and(|last| last.answers.is_empty())
}

/// Words that say nothing about what a line is about.
const EMPTY_WORDS: &[&str] = &[
    "hello", "again", "oh", "do", "you", "want", "like", "which", "what", "or", "and", "a", "an",
    "the", "is", "it", "this", "that", "one", "now", "please", "yes", "no", "look", "good", "ones",
];

impl StoryScene {
    /// The scene as this village has it, with what its shop can sell and what its café serves.
    /// `price` is what somebody pays who asks for it.
    pub fn told(
        &self,
        templates: &VillageTemplates,
        book: &Phrasebook,
        village: &str,
        shop_tier: u32,
        price: impl Fn(u32) -> u32,
    ) -> String {
        let listed = |items: Vec<(&str, u32)>| {
            let items = items
                .iter()
                .map(|(name, price)| format!("{name} ({price})"));
            items.collect::<Vec<_>>().join(", ")
        };
        let goods = templates.shop_items.iter();
        let stock = goods.filter(|item| item.required_shop_tier <= shop_tier);
        let stock = stock.map(|item| (item.label.as_str(), price(item.base_cost)));
        let menu = templates.menu.iter().map(|item| {
            let phrase = book.phrases.iter().find(|phrase| phrase.id == item.phrase);
            let name = phrase.map_or(item.phrase.as_str(), |phrase| phrase.meaning.as_str());
            (name, item.price)
        });
        self.scene
            .replace("{stock}", &listed(stock.collect()))
            .replace("{menu}", &listed(menu.collect()))
            .replace("{village}", village)
    }
}

impl VillagerStory {
    /// The scenes that take turns at a visit which begins now, `inside` their room or in front of
    /// it. None where nothing is going on: there is no getting in to somebody who is stuck, and
    /// whoever has a room and nothing to show outside asks the learner in.
    pub fn turns(&self, inside: bool, at: Standing) -> Vec<&StoryScene> {
        if let Some(first) = self.first.as_ref().filter(|_| at.new) {
            return vec![first];
        }
        if at.thorns && !self.always_free() {
            return self.thorns.iter().filter(|_| !inside).collect();
        }
        if let Some(freed) = self.freed.as_ref().filter(|_| at.undecided && !inside) {
            return vec![freed];
        }
        let told = if at.thorns { &self.thorns } else { &self.later };
        told.iter().filter(|scene| scene.inside == inside).collect()
    }

    pub fn find(&self, id: &str) -> Option<&StoryScene> {
        self.scenes().find(|scene| scene.id == id)
    }

    /// Whoever has a first visit of their own never lost their place to the thorns.
    pub fn always_free(&self) -> bool {
        self.first.is_some()
    }

    fn scenes(&self) -> impl Iterator<Item = &StoryScene> {
        self.first
            .iter()
            .chain(&self.thorns)
            .chain(&self.freed)
            .chain(&self.later)
    }

    /// The scenes somebody can meet them in for the first time.
    fn meetings(&self) -> impl Iterator<Item = &StoryScene> {
        self.first
            .iter()
            .chain(self.thorns.first().filter(|_| !self.always_free()))
            .chain(&self.freed)
    }
}

impl Stories {
    pub fn of(&self, villager: &str) -> Option<&VillagerStory> {
        self.villagers
            .iter()
            .find(|story| story.villager == villager)
    }

    pub fn wish_of(&self, villager: &str) -> Option<&Wish> {
        self.wishes.iter().find(|wish| wish.villager == villager)
    }

    pub fn validate(
        &self,
        templates: &VillageTemplates,
        book: &Phrasebook,
        first_words: &FirstWords,
        visits: &VisitPolicy,
    ) -> Result<()> {
        if self.schema_version != 1 {
            return Err(error(FILE, "schema_version", "Expected schema_version 1."));
        }
        if self.revision.trim().is_empty() {
            return Err(error(FILE, "empty_revision", "Expected non-empty text."));
        }
        for (name, beat, ending) in [
            ("back", &self.back, Ending::Asks),
            ("rescued", &self.rescued, Ending::Closes),
        ] {
            let path = format!("{FILE}#{name}");
            beat.validate(&path, book)?;
            first_words.line(&path, &beat.short, &[], ending)?;
        }
        let alone = |beat: &Beat| question(&beat.short) == beat.short;
        if self.more.len() < MOST_ASKED
            || self.then.is_empty()
            || !self.then.iter().all(alone)
            || self.onward.trim().is_empty()
        {
            return Err(error(
                format!("{FILE}#more"),
                "nothing_to_say",
                format!(
                    "Talks go on for as long as the learner likes. So there is a question or more under `then`, with nothing before it, a sentence that leads over to it, and {MOST_ASKED} things to ask after that at least."
                ),
            ));
        }
        for (name, beats) in [("then", &self.then), ("more", &self.more)] {
            first_words.part(&format!("{FILE}#{name}"), beats, &[], false)?;
            for (nth, beat) in beats.iter().enumerate() {
                beat.validate(&format!("{FILE}#{name}.{}", nth + 1), book)?;
            }
        }
        let told: Vec<&str> = self.villagers.iter().map(|s| s.villager.as_str()).collect();
        let wanted: BTreeSet<&str> = templates.villagers.iter().map(|v| v.id.as_str()).collect();
        if told.len() != wanted.len() || told.iter().any(|villager| !wanted.contains(villager)) {
            return Err(error(
                FILE,
                "missing_story",
                "Tell one story for every villager of village-templates.yaml, and for nobody else.",
            ));
        }
        let mut scenes = BTreeSet::new();
        for story in &self.villagers {
            let path = format!("{FILE}#villagers.{}", story.villager);
            if story.thorns.is_empty()
                || story.later.is_empty()
                || story.first.is_some() == story.freed.is_some()
            {
                return Err(error(
                    &path,
                    "incomplete_story",
                    "A story needs at least one scene among the thorns, later ones, and either a first visit or the one after the thorns let go.",
                ));
            }
            // Somebody inside is always met by something, and so is whoever stands outside.
            let has_room = templates.rooms(&story.villager);
            if !story.later.iter().any(|scene| scene.inside == has_room) {
                return Err(error(
                    &path,
                    "nothing_to_say",
                    "Whoever has a room needs a later scene in it, and everybody else one outside.",
                ));
            }
            // That one is told until the learner has decided what it asks for.
            if let Some(freed) = &story.freed
                && !self.wishes.iter().any(|wish| wish.scene == freed.id)
            {
                return Err(error(
                    &path,
                    "missing_wish",
                    format!(
                        "Nothing can be decided in '{}'. Add a wish that asks there.",
                        freed.id
                    ),
                ));
            }
            for scene in story.scenes() {
                scene.validate(&path, templates, book)?;
                let stuck = !story.always_free() && story.thorns.contains(scene);
                for (nth, beat) in scene.beats.iter().enumerate() {
                    let path = format!("{path}.{}.beats.{}", scene.id, nth + 1);
                    beat.validate(&path, book)?;
                    if nth == 0 {
                        beat.validate_first(&path, book)?;
                    }
                    if beat.wares && !(scene.inside && templates.sells(&story.villager).is_some()) {
                        return Err(error(
                            path,
                            "nothing_to_sell",
                            "Only in the shop and in the café can somebody be asked what they would like to have.",
                        ));
                    }
                }
                if (scene.inside && (stuck || !has_room))
                    || (!scene.shows.is_empty() && !scene.inside)
                {
                    return Err(error(
                        format!("{path}.{}", scene.id),
                        "invalid_place",
                        "Only somebody with a room of their own, and out of the thorns, can be visited inside, and only there can something be shown.",
                    ));
                }
                let whole = 1 + if story.always_free() {
                    visits.guide_replies
                } else {
                    visits.replies
                } as usize;
                if (stuck && scene.beats.len() < 2) || (!stuck && scene.beats.len() != whole) {
                    return Err(error(
                        format!("{path}.{}", scene.id),
                        "invalid_beats",
                        format!(
                            "A visit begins with one beat and has one for each reply, so this scene needs {whole}. Only somebody who is stuck may have more or fewer."
                        ),
                    ));
                }
                if !scenes.insert(scene.id.as_str()) {
                    return Err(error(&path, "duplicate_id", "Duplicate scene id."));
                }
                // Whoever is stuck goes on talking until they are free, so none of their messages ends the story.
                let own = format!("{path}.{}", scene.id);
                first_words.talk(
                    &own,
                    &scene.beats,
                    &scene.words,
                    !stuck && ends(&scene.beats),
                )?;
            }
            // Whoever is only beginning meets everybody with a line that was written for them.
            if let Some(silent) = story
                .meetings()
                .find(|scene| !book.openers.iter().any(|opener| opener.id == scene.id))
            {
                return Err(error(
                    &path,
                    "missing_first_line",
                    format!(
                        "Write the first line of '{}' in phrasebook.yaml.",
                        silent.id
                    ),
                ));
            }
        }
        if let Some(stray) = book
            .openers
            .iter()
            .find(|opener| !scenes.contains(opener.id.as_str()))
        {
            return Err(error(
                FILE,
                "unknown_scene",
                format!("The first line '{}' belongs to no scene.", stray.id),
            ));
        }
        // Whoever wrote it in other languages and whoever chose the answers has to mean the same line.
        for opener in &book.openers {
            let mut stories = self.villagers.iter();
            let scene = stories.find_map(|story| story.find(&opener.id));
            if scene.is_some_and(|scene| scene.beats[0].short != opener.meaning) {
                return Err(error(
                    FILE,
                    "other_first_line",
                    format!(
                        "'{}' begins with “{}” in phrasebook.yaml, and its first beat has to be that in short.",
                        opener.id, opener.meaning
                    ),
                ));
            }
        }
        if let Some(unknown) = templates
            .menu
            .iter()
            .find(|item| !book.phrases.iter().any(|phrase| phrase.id == item.phrase))
        {
            return Err(error(
                "world/village-templates.yaml#menu",
                "unknown_phrase",
                format!("There is no phrase '{}' to order with.", unknown.phrase),
            ));
        }
        self.validate_wishes()
    }

    fn validate_wishes(&self) -> Result<()> {
        let mut ids = BTreeSet::new();
        for wish in &self.wishes {
            let path = format!("{FILE}#wishes.{}", wish.id);
            if wish.id.trim().is_empty() || !ids.insert(wish.id.as_str()) {
                return Err(error(&path, "duplicate_id", "Wishes need distinct ids."));
            }
            let asked = self
                .of(&wish.villager)
                .and_then(|story| story.freed.as_ref())
                .is_some_and(|scene| scene.id == wish.scene);
            if !asked {
                return Err(error(
                    &path,
                    "unknown_scene",
                    "A wish is asked for at the visit after the thorns let go of that villager's place.",
                ));
            }
            // Whatever a beginner is offered as an answer has to be one that counts.
            let offered = self
                .of(&wish.villager)
                .and_then(|story| story.freed.as_ref()?.beats.first())
                .is_some_and(|beat| beat.answers == wish.options);
            if wish.options.len() < 2 || !offered {
                return Err(error(
                    &path,
                    "invalid_options",
                    "Offer at least two phrases, the same that answer the scene's first beat.",
                ));
            }
            if !wish.fact.contains("{choice}") {
                return Err(error(
                    &path,
                    "invalid_fact",
                    "Say what was chosen with {choice}.",
                ));
            }
        }
        Ok(())
    }
}

impl Beat {
    /// What a phrase is called where a line offers it to choose from: a thing, a color, a number.
    fn choice<'b>(book: &'b Phrasebook, answer: &str) -> Option<&'b str> {
        let phrase = book.phrases.iter().find(|phrase| phrase.id == answer)?;
        matches!(phrase.group.as_str(), "choosing" | "counting" | "eating")
            .then(|| phrase.meaning.trim_start_matches("A "))
    }

    /// Whoever has only just come can tell from the first line what the talk is about. “Red, blue or green?” is
    /// no way to begin one.
    pub(super) fn validate_first(&self, path: &str, book: &Phrasebook) -> Result<()> {
        let choices: Vec<String> = self
            .answers
            .iter()
            .filter_map(|answer| Self::choice(book, answer))
            .flat_map(words)
            .collect();
        let about = words(&self.short)
            .into_iter()
            .filter(|word| !choices.contains(word) && !EMPTY_WORDS.contains(&word.as_str()));
        if about.count() == 0 {
            return Err(error(
                path,
                "nothing_to_talk_about",
                "Nobody can tell what this is about. The first line names it before it asks.",
            ));
        }
        Ok(())
    }

    pub(super) fn validate(&self, path: &str, book: &Phrasebook) -> Result<()> {
        if self.say.trim().is_empty() || self.say.contains(['{', '}']) {
            return Err(error(path, "invalid_beat", "Say what this beat is for."));
        }
        let choices: Vec<&str> = self
            .answers
            .iter()
            .filter_map(|answer| Self::choice(book, answer))
            .collect();
        let said = self.short.to_lowercase();
        let named = choices.iter().filter(|choice| {
            let choice = choice.to_lowercase();
            said.contains(choice.strip_suffix('s').unwrap_or(&choice))
        });
        let chooses = !choices.is_empty() && choices.len() == self.answers.len();
        if chooses && named.count() < 2 {
            return Err(error(
                path,
                "nothing_to_choose",
                format!(
                    "Whoever is to choose hears between what: {}.",
                    choices.join(", ")
                ),
            ));
        }
        if let Some(unknown) = self
            .answers
            .iter()
            .find(|answer| !book.phrases.iter().any(|phrase| phrase.id == **answer))
        {
            return Err(error(
                path,
                "unknown_phrase",
                format!("There is no phrase '{unknown}' to answer with."),
            ));
        }
        Ok(())
    }
}

impl StoryScene {
    fn validate(&self, path: &str, templates: &VillageTemplates, book: &Phrasebook) -> Result<()> {
        let path = format!("{path}.{}", self.id);
        let title = self.title.replace("{name}", "");
        if self.id.trim().is_empty() || title.trim().is_empty() || title.contains(['{', '}']) {
            return Err(error(
                &path,
                "invalid_title",
                "A scene needs an id and a title, which may only name {name}.",
            ));
        }
        // The longest a learner can reach: every shelf full, in a village with the longest name.
        // It becomes the conversation's topic.
        let village = "m".repeat(VILLAGE_NAME_MAX);
        let longest = self.told(templates, book, &village, u32::MAX, |price| price);
        if longest.contains(['{', '}']) {
            return Err(error(
                &path,
                "unknown_placeholder",
                "A scene may only name {village}, {stock} and {menu}.",
            ));
        }
        crate::conversations::direction::validate_text(&longest)
            .map_err(|reason| error(&path, "invalid_scene", reason.message))
    }
}
