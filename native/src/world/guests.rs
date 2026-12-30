//! The people at the tables of a café. They are from other places: with the brambles gone the road is open again, and
//! people learn each other's languages. Who comes is settled by the day, so that somebody who walks out and back in finds
//! the same people, and nothing has to be written down for it. Whoever is talked with gets a row among the people of
//! the village (`village_npcs`, with the role `guest`), which is what their conversations and their friendship belong to,
//! as with everybody else. Brambles never had them, so nothing lets go when they understand something.
use super::here::Here;
use super::thorns::Place;
use super::{GuestView, facts, overland, ring};
use crate::configuration::Registry;
use crate::configuration::guests::{GuestNeed, GuestScene};
use crate::configuration::hearing::fill;
use crate::configuration::world::{LocationRole, WorldRegion};
use crate::configuration::world_look::{PersonLook, Resident};
use crate::model::{PersonaDetails, Result};
use rusqlite::{Connection, params};
use std::collections::BTreeSet;
use unicode_normalization::UnicodeNormalization;

/// The role of everybody who does not live where they are met.
pub(super) const GUEST: &str = "guest";
/// Nobody gets up in the middle of a talk: they keep their chair for so many hours after they were last talked with, even
/// when the next guests have come.
const STAYS_HOURS: f64 = 2.0;
/// Guests change at night, by the learner's clock. Everything else that goes by days in a village begins its own then too.
pub(super) const DAY: &str =
    "SELECT CAST(julianday(date('now','localtime','-4 hours'))-2440587.5 AS INTEGER)";
/// Whoever has come from further away than this has flown.
const BY_BUS_KM: f64 = 1_000.0;

/// Somebody from somewhere else, as the village they are in knows them.
#[derive(Clone)]
pub(super) struct Guest {
    /// What they go by in every village: where they are at home, and who they are there.
    pub person: String,
    pub region: String,
    /// Who they are at home.
    villager: String,
    /// Which chair they sit on. Whoever has left has none.
    pub seat: Option<u32>,
    /// Their name as they write it, and in Latin letters where those are others.
    pub name: String,
    pub romanized_name: Option<String>,
    pub voice: Option<String>,
    pub look: PersonLook,
    /// Something else is spoken where they are from, so they have learned the language of the village.
    pub learned: bool,
    /// What a scene and a fact can name about them.
    words: Vec<(&'static str, String)>,
}

type Person<'a> = (&'a WorldRegion, &'a Resident);

fn person_of((region, resident): Person<'_>) -> String {
    format!("{GUEST}:{}:{}", region.id, resident.villager)
}

/// What somebody at a table is called among the people of a village, whether they have been talked with or not.
pub(super) fn id(village: &str, person: &str) -> String {
    format!("{village}:{person}")
}

/// A number that belongs to all of this together.
fn lot(parts: &[&str]) -> u32 {
    let mut lot = overland::place_seed(&parts.join("/"));
    lot ^= lot >> 16;
    lot = lot.wrapping_mul(0x7feb_352d);
    lot ^ (lot >> 15)
}

/// A name as people write it who do not know its language: “Xiaomei” for “Xiǎoméi”.
fn plain(name: &str) -> String {
    let letters = name.nfd().filter(|letter| {
        letter.is_lowercase() || letter.is_uppercase() || matches!(letter, ' ' | '-')
    });
    let mut plain = String::new();
    for letter in letters {
        if plain.is_empty() || plain.ends_with(' ') {
            plain.extend(letter.to_uppercase());
        } else {
            plain.push(letter);
        }
    }
    plain
}

/// The village as far as its guests depend on it.
struct Around<'a> {
    config: &'a Registry,
    here: &'a Here,
    region: &'a str,
    /// Where the tables are.
    cafe: &'a Place,
    name: String,
    at: (f64, f64),
    month: u32,
    /// Who lives here: what they are called, and where they belong.
    villagers: Vec<(String, String)>,
}

impl<'a> Around<'a> {
    /// Whoever comes on one day. The first ones speak the language of the village at home, and of everybody else as few as
    /// possible are from the same place. Nobody comes who lives here.
    fn come(&self, day: i64, chairs: usize) -> Vec<Person<'a>> {
        let day = day.to_string();
        let from = |speak: bool| {
            let regions = self.config.world_regions().regions.iter().filter(|region| {
                region.id != self.region && (region.default_language == self.here.language) == speak
            });
            let mut people: Vec<(usize, u32, Person<'a>)> = regions
                .flat_map(|region| {
                    let lives_here = |person: &&Resident| {
                        self.villagers.iter().any(|(_, name)| *name == person.name)
                    };
                    let mut people: Vec<(u32, Person<'a>)> = region
                        .residents
                        .iter()
                        .filter(|person| !lives_here(person))
                        .map(|person| (region, person))
                        .map(|person| {
                            let lot = lot(&[&self.here.village, &day, &person_of(person)]);
                            (lot, person)
                        })
                        .collect();
                    people.sort_by_key(|(lot, _)| *lot);
                    let turns = people.into_iter().enumerate();
                    turns.map(|(nth, (lot, person))| (nth, lot, person))
                })
                .collect();
            people.sort_by_key(|(nth, lot, _)| (*nth, *lot));
            people.into_iter().map(|(_, _, person)| person)
        };
        let neighbors = self.config.guests().neighbors as usize;
        let mut names = BTreeSet::new();
        from(true)
            .take(neighbors)
            .chain(from(false))
            .filter(|(_, person)| names.insert(person.name.as_str()))
            .take(chairs)
            .collect()
    }

    fn of(&self, person: &str) -> Option<Person<'a>> {
        let (region, villager) = person
            .strip_prefix(GUEST)?
            .strip_prefix(':')?
            .split_once(':')?;
        let region = self.config.world_regions().region(region)?;
        let mut residents = region.residents.iter();
        let resident = residents.find(|resident| resident.villager == villager)?;
        Some((region, resident))
    }

    /// What people here call whoever belongs to the place with this role.
    fn who(&self, role: LocationRole) -> String {
        let place = self.here.places.iter().find(|place| place.role == role);
        place
            .and_then(|place| {
                let mut villagers = self.villagers.iter();
                villagers.find(|(slot, _)| *slot == place.slot)
            })
            .map_or_else(|| "somebody from here".to_owned(), |(_, name)| name.clone())
    }

    fn language(&self, id: &str) -> String {
        let mut languages = self.config.languages.iter();
        languages
            .find(|language| language.id == id)
            .map_or_else(|| id.to_owned(), |language| language.name.clone())
    }

    fn guest(&self, (region, resident): Person<'a>, seat: Option<u32>) -> Option<Guest> {
        let guests = self.config.guests();
        let home = guests.home(&region.id)?;
        let person = person_of((region, resident));
        let learned = region.default_language != self.here.language;
        let romanized_name = match &resident.romanized_name {
            Some(name) if learned => Some(plain(name)),
            name => name.clone(),
        };
        // Where their own language is spoken they are called what they are called at home.
        let called = romanized_name
            .clone()
            .filter(|_| learned)
            .unwrap_or_else(|| resident.name.clone());
        let place = (region.coordinates.lat, region.coordinates.lon);
        let known: Vec<String> = region
            .local_flavor_tags
            .iter()
            .map(|tag| tag.replace('_', " "))
            .collect();
        let drink = &guests.drinks[lot(&[&person, "drink"]) as usize % guests.drinks.len()];
        let far = ring::km(self.at, place) > BY_BUS_KM;
        let village = if matches!(self.name.as_str(), "Village" | "Sight") {
            "this village"
        } else {
            &self.name
        };
        Some(Guest {
            words: vec![
                ("name", called),
                ("home", region.label.clone()),
                ("speaks", self.language(&region.default_language)),
                ("near", home.near.clone()),
                ("likes", home.likes.clone()),
                ("eat", home.eat.clone()),
                ("known", known.join(", ")),
                ("weather", facts::warmth(place.0, self.month).to_owned()),
                ("way", if far { "by plane" } else { "by bus" }.to_owned()),
                ("drink", facts::thing(self.config, drink)),
                ("village", village.to_owned()),
                ("language", self.language(&self.here.language)),
                ("place", facts::called(self.cafe)),
                ("host", self.who(LocationRole::Cafe)),
                ("keeper", self.who(LocationRole::Shop)),
            ],
            person,
            region: region.id.clone(),
            villager: resident.villager.clone(),
            seat,
            name: resident.name.clone(),
            romanized_name,
            voice: resident.voice.clone(),
            look: resident.look.clone(),
            learned,
        })
    }
}

/// Everybody from somewhere else whom the village knows: whoever is there, each on their chair, whoever has been
/// talked with before and has left, and those of the day before, who may still be on a screen that has not changed.
pub(super) fn known(
    db: &Connection,
    config: &Registry,
    here: &Here,
    region: &str,
    at: (f64, f64),
    month: u32,
) -> Result<Vec<Guest>> {
    let Some(cafe) = here
        .places
        .iter()
        .find(|place| place.role == LocationRole::Cafe)
    else {
        return Ok(Vec::new());
    };
    let met: Vec<(String, bool)> = db
        .prepare(
            "SELECT template_npc_id,COALESCE((julianday('now')-julianday(last_visited_at))*24.0<?3,0)
             FROM village_npcs WHERE village_id=?1 AND role=?2 ORDER BY rowid",
        )?
        .query_map(params![here.village, GUEST, STAYS_HOURS], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })?
        .collect::<rusqlite::Result<_>>()?;
    let chairs = config.guests().at(cafe.tier) as usize;
    if chairs == 0 && met.is_empty() {
        return Ok(Vec::new());
    }
    let around = Around {
        config,
        here,
        region,
        cafe,
        at,
        month,
        name: db.query_row(
            "SELECT name FROM villages WHERE id=?1",
            [&here.village],
            |r| r.get(0),
        )?,
        villagers: db
            .prepare(
                "SELECT slot_id,display_name FROM village_npcs WHERE village_id=?1 AND role<>?2",
            )?
            .query_map(params![here.village, GUEST], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?,
    };
    let day: i64 = db.query_row(DAY, [], |r| r.get(0))?;
    let before = around.come(day - 1, chairs);
    let mut seats = around.come(day, chairs);
    let staying = met.iter().filter(|(_, stays)| *stays);
    for person in staying.filter_map(|(person, _)| around.of(person)) {
        let same = |other: &Person<'_>| person_of(*other) == person_of(person);
        if seats.is_empty() || seats.iter().any(same) {
            continue;
        }
        // They keep the chair they have had. Whoever would have it today comes some other time.
        let own = before.iter().position(same);
        let seat = own.unwrap_or(lot(&[&person_of(person)]) as usize) % seats.len();
        seats[seat] = person;
    }
    let mut known: Vec<Guest> = Vec::new();
    for (nth, person) in seats.into_iter().enumerate() {
        known.extend(around.guest(person, u32::try_from(nth).ok()));
    }
    let gone = met.iter().filter_map(|(person, _)| around.of(person));
    for person in gone.chain(before) {
        if !known.iter().any(|guest| guest.person == person_of(person)) {
            known.extend(around.guest(person, None));
        }
    }
    Ok(known)
}

/// Writes down whoever is talked with for the first time among the people of the village. `npc` can be anybody there.
pub(super) fn meet(db: &Connection, config: &Registry, here: &Here, npc: &str) -> Result<()> {
    let mut guests = here.guests.iter();
    let Some(guest) = guests.find(|guest| id(&here.village, &guest.person) == npc) else {
        return Ok(());
    };
    let Some(cafe) = here
        .places
        .iter()
        .find(|place| place.role == LocationRole::Cafe)
    else {
        return Ok(());
    };
    db.execute(
        "INSERT INTO village_npcs(id,village_id,slot_id,template_npc_id,role,display_name,personality_seed,look_json,voice,romanized_name)
         VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10) ON CONFLICT DO NOTHING",
        params![
            npc,
            here.village,
            cafe.slot,
            guest.person,
            GUEST,
            guest.name,
            guest.manner(config),
            serde_json::to_string(&guest.look)?,
            guest.voice.as_deref().unwrap_or_default(),
            guest.romanized_name.as_deref().unwrap_or_default(),
        ],
    )?;
    Ok(())
}

impl Guest {
    /// A text of `guests.yaml`, as it is true for them.
    pub fn fill(&self, text: &str) -> String {
        let words: Vec<(&str, &str)> = self
            .words
            .iter()
            .map(|(slot, word)| (*slot, word.as_str()))
            .collect();
        fill(text, &words)
    }

    /// What people here call them.
    pub fn called(&self) -> &str {
        let name = self.words.iter().find(|(slot, _)| *slot == "name");
        name.map_or(&*self.name, |(_, name)| name)
    }

    /// How the person they are at home talks.
    fn manner(&self, config: &Registry) -> String {
        let templates = config.village_templates();
        let region = config.world_regions().region(&self.region);
        region
            .and_then(|region| templates.template(&region.default_template))
            .and_then(|layout| {
                let mut people = layout.starter_npcs.iter();
                people.find(|npc| npc.id == self.villager)
            })
            .map_or_else(
                || "Friendly and calm.".to_owned(),
                |npc| npc.personality_seed.clone(),
            )
    }

    /// Whether a scene can be told by them, in the village as it is now.
    pub fn can_tell(&self, scene: &GuestScene, here: &Here) -> bool {
        scene.needs.iter().all(|need| match need {
            GuestNeed::Learned => self.learned,
            GuestNeed::Shop => here
                .places
                .iter()
                .any(|place| place.role == LocationRole::Shop && !place.closed()),
        })
    }

    /// What they begin with, unless somebody else at the tables does already: something that was told least often.
    fn begins<'a>(
        &self,
        config: &'a Registry,
        here: &Here,
        taken: &BTreeSet<&str>,
    ) -> Option<&'a GuestScene> {
        let scenes = config.guests().scenes.iter();
        let first = scenes.filter(|scene| !scene.again && self.can_tell(scene, here));
        first.min_by_key(|scene| {
            let told = here.scene_counts.get(&scene.id).copied().unwrap_or(0);
            let id = scene.id.as_str();
            (taken.contains(id), told, lot(&[&here.village, id]))
        })
    }

    /// What they have to tell to somebody who meets them for the first time. Everybody at the tables has something else.
    pub fn first<'a>(&self, config: &'a Registry, here: &Here) -> Option<&'a GuestScene> {
        let mut taken = BTreeSet::new();
        // They are in the order of their chairs.
        let before = here.guests.iter().filter(|other| other.seat.is_some());
        for other in before.filter(|other| other.seat < self.seat) {
            let scene = other.begins(config, here, &taken);
            taken.extend(scene.map(|scene| scene.id.as_str()));
        }
        self.begins(config, here, &taken)
    }

    /// What they have to tell to somebody they know. `told` says how often they have told it before.
    pub fn again<'a>(
        &self,
        config: &'a Registry,
        here: &Here,
        told: impl Fn(&str) -> usize,
    ) -> Option<&'a GuestScene> {
        let scenes = config.guests().scenes.iter();
        let later = scenes.filter(|scene| scene.again && self.can_tell(scene, here));
        later.min_by_key(|scene| (told(&scene.id), lot(&[&self.person, &scene.id])))
    }

    /// Who they are to a conversation: whoever they are at home, and here only for a while. A language that is written in
    /// other letters shows every name in Latin ones as well.
    pub fn details(&self, config: &Registry, romanized: bool) -> Result<PersonaDetails> {
        let missing = |what: &str| super::villagers::missing_content(what, &self.person);
        let region = config
            .world_regions()
            .region(&self.region)
            .ok_or_else(|| missing("the home of"))?;
        let villager = config
            .village_templates()
            .villager(&self.villager)
            .ok_or_else(|| missing("what is done by"))?;
        let latin = self.romanized_name.as_ref().unwrap_or(&self.name);
        Ok(PersonaDetails {
            name: if romanized { &self.name } else { latin }.clone(),
            romanized_name: romanized.then(|| latin.clone()),
            age: None,
            location: region.label.clone(),
            occupation: format!("At home: {}", facts::lower_first(&villager.occupation)),
            background: format!(
                "Lives among {}.",
                facts::lower_first(&region.architecture_seed)
            ),
            current_situation: String::new(),
            interests: region
                .local_flavor_tags
                .iter()
                .map(|tag| tag.replace('_', " "))
                .collect(),
            opinions: vec![],
            interesting_facts: vec![],
            favorite_books: vec![],
            favorite_movies: vec![],
            manner: self.manner(config),
            quirks: vec![],
            vibe: villager.vibe.clone(),
        })
    }

    pub fn view(&self) -> Option<GuestView> {
        self.seat.map(|seat| GuestView {
            seat,
            region_id: self.region.clone(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_name_is_written_plainly_where_its_language_is_not_spoken() {
        for (name, written) in [
            ("Xiǎoméi", "Xiaomei"),
            ("Ṭāriq", "Tariq"),
            ("ʻAlī", "Ali"),
            ("Fāʼizah", "Faizah"),
            ("S\u{332}urayyā", "Surayya"),
            ("mei5 ling4", "Mei Ling"),
            ("Dasha", "Dasha"),
        ] {
            assert_eq!(plain(name), written);
        }
    }
}
