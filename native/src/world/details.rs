//! What there is to tell about a place, and who tells what first. Everybody in a town knows the same about it, and whoever
//! hears about the cacao from two neighbors in a row has had one talk twice. So each of them begins with something else, and
//! comes to the rest at later visits.
use super::here::Here;
use super::{atlas, guests, overland, visits};
use crate::configuration::Registry;
use crate::configuration::dossiers::{DossierFact, DossierNeighbor, PlaceDossier};
use crate::model::{Difficulty, Result};
use rusqlite::{Connection, OptionalExtension};

/// The number of a villager. No place has the same one twice, and it stays theirs when others move in, which the order of
/// their homes does not.
pub(super) fn number(config: &Registry, villager: &str) -> usize {
    let mut villagers = config.village_templates().villagers.iter();
    villagers.position(|one| one.id == villager).unwrap_or(0)
}

/// Whether a talk is at absolute zero. Every line is written there, and whatever else they know is only there in case
/// somebody asks. So nobody has anything of their own, and it stays the way it always was.
pub(super) fn word_for_word(db: &Connection, conversation: &str) -> Result<bool> {
    let sql = "SELECT json_extract(settings,'$.difficulty') FROM conversation_settings WHERE conversation_id=?1";
    let level: String = db.query_row(sql, [conversation], |r| r.get(0))?;
    Ok(serde_json::from_value::<Difficulty>(level.into())? == Difficulty::AbsoluteZero)
}

/// Whoever tells something.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub(super) struct Teller {
    /// Which of the villagers it is, by their number.
    pub nth: usize,
    /// So many of those who live there come before them.
    pub rank: usize,
    /// So often the learner has talked with them before.
    pub visits: usize,
}

impl Teller {
    /// Somebody who lives among these `people`.
    pub fn new(config: &Registry, people: &[usize], villager: &str, visits: u32) -> Self {
        let nth = number(config, villager);
        Self {
            nth,
            rank: people.iter().filter(|other| **other < nth).count(),
            visits: visits as usize,
        }
    }

    /// Whoever was talked with when something was understood here last. At absolute zero it does not matter who it was.
    pub fn last(db: &Connection, config: &Registry, village: &str) -> Result<Self> {
        let people = db
            .prepare("SELECT template_npc_id FROM village_npcs WHERE village_id=?1 AND role<>?2")?
            .query_map([village, guests::GUEST], |r| {
                Ok(number(config, &r.get::<_, String>(0)?))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let told = db
            .query_row(
                &format!(
                    "SELECT n.template_npc_id,c.id,
                            (SELECT COUNT(*) FROM conversations before
                             WHERE before.contact_id=c.contact_id AND before.id<>c.id
                               AND EXISTS(SELECT 1 FROM turns t WHERE t.conversation_id=before.id AND {}))
                     FROM village_dewdrops d
                     JOIN conversations c ON c.id=d.conversation_id
                     JOIN village_npcs n ON n.id={}
                     WHERE d.village_id=?1 ORDER BY d.sequence DESC LIMIT 1",
                    visits::ANSWERED,
                    super::NPC_OF_CONTACT
                ),
                [village],
                |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get(2)?)),
            )
            .optional()?;
        match told {
            Some((villager, talk, visits)) if !word_for_word(db, &talk)? => {
                Ok(Self::new(config, &people, &villager, visits))
            }
            _ => Ok(Self::default()),
        }
    }

    /// Where they begin among so many things.
    fn begins(self, all: usize) -> usize {
        (self.rank + self.visits) % all.max(1)
    }

    /// What they tell first of the things that anybody here could tell: the next one that is not `known` yet, and where
    /// everything is, the one that is theirs.
    fn first<T>(self, all: &[T], known: impl Fn(&T) -> bool) -> Option<&T> {
        let (before, from) = all.split_at(self.begins(all.len()));
        let order = || from.iter().chain(before);
        order().find(|one| !known(one)).or_else(|| order().next())
    }

    /// The same of what is written about a place. What the learner has read about it in the atlas is known.
    pub fn fact<'a>(
        self,
        place: &'a PlaceDossier,
        known: &atlas::Known,
    ) -> Option<&'a DossierFact> {
        self.first(&place.facts, |fact| known.contains(&fact.id))
    }

    /// The same of the places nearby.
    pub fn lead<'a>(
        self,
        place: &'a PlaceDossier,
        known: &atlas::Known,
    ) -> Option<&'a DossierNeighbor> {
        self.first(&place.neighbors, |one| known.contains(&one.target_place_id))
    }

    /// What of all that a place is known for is closest to them. Where one thing ends and the next begins is for whoever
    /// reads it: “a harbor between mountains and the sea” is one. If there is only one, it is for one of them to begin
    /// with, and everybody else `leaves` it to them.
    fn own(self, known_for: &str, leaves: bool) -> Option<String> {
        let parts = known_for.split(", ").flat_map(|part| part.split(" and "));
        let all = parts.filter(|part| !part.trim().is_empty()).count();
        if all < 2 {
            let text =
                "Everybody here tells guests about that, so you like to begin with something else.";
            return leaves.then(|| text.to_owned());
        }
        let which = match self.begins(all) {
            nth if nth + 1 == all => "last",
            0 => "first",
            1 => "second",
            2 => "third",
            _ => "fourth",
        };
        Some(format!(
            "Of that, the {which} thing named is closest to you."
        ))
    }
}

/// What a place is known for, as whoever tells it sees it. They may have `more` to tell than that.
pub(super) fn known_for(teller: Option<Teller>, name: &str, known_for: &str, more: bool) -> String {
    let fact = format!("{name} is known for {known_for}.");
    let own = teller.and_then(|one| one.own(known_for, more && one.rank + one.visits > 0));
    match own {
        Some(own) => format!("{fact} {own}"),
        None => fact,
    }
}

/// What somebody knows of what is written about a place: one thing, and one place nearby. It stays the same for the whole
/// talk, which `begun` at that moment. Otherwise they would come to what their neighbor begins with. Where nobody has
/// anything of their own, it is whatever the atlas does not have yet.
pub(super) fn written(
    db: &Connection,
    config: &Registry,
    here: &Here,
    teller: Option<Teller>,
    conversation: &str,
    begun: Option<&str>,
) -> Result<Vec<String>> {
    let Some(place) = config.dossier_for_place(&here.region) else {
        return Ok(Vec::new());
    };
    let (fact, lead) = if let Some(teller) = teller {
        let known = atlas::known_facts(db, &here.region, begun)?;
        let fact = teller.fact(place, &known);
        let known = atlas::known_leads(db, &here.region, begun)?;
        (fact, teller.lead(place, &known))
    } else {
        let known = atlas::known_facts(db, &here.region, None)?;
        let next = place.facts.iter().find(|fact| !known.contains(&fact.id));
        let any = overland::place_seed(conversation) as usize % place.facts.len().max(1);
        (next.or(place.facts.get(any)), place.neighbors.first())
    };
    let named = |id: &str| {
        let place = config.dossier_for_place(id);
        place.map_or_else(|| id.to_owned(), |place| place.name.clone())
    };
    let fact = fact.map(|fact| format!("A local detail you know firsthand: {}", fact.summary));
    let lead = lead.map(|lead| {
        format!(
            "If travel comes up naturally, you know of {}: {}",
            named(&lead.target_place_id),
            lead.hook
        )
    });
    Ok(fact.into_iter().chain(lead).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn teller(rank: usize, visits: usize) -> Teller {
        Teller {
            nth: rank,
            rank,
            visits,
        }
    }

    #[test]
    fn a_villager_keeps_their_number_when_others_move_in() {
        let config = Registry::bundled().unwrap();
        let all = config.village_templates().villagers.iter();
        let numbers: Vec<usize> = all.map(|one| number(&config, &one.id)).collect();
        assert_eq!(numbers, [0, 1, 2, 3, 4, 5, 6]);
        let nth = |id| number(&config, id);
        let gardener = |people: &[usize]| Teller::new(&config, people, "gardener", 2);
        let few = gardener(&[nth("gardener"), nth("guide")]);
        assert_eq!((few.nth, few.rank, few.visits), (6, 1, 2));
        let many = gardener(&numbers);
        assert_eq!((many.nth, many.rank, many.visits), (6, 6, 2));
    }

    #[test]
    fn neighbors_begin_with_different_things_and_come_to_the_rest_later() {
        let all = ["river", "steel", "marzipan", "books"];
        let nobody_knows = |_: &&str| false;
        let first = |rank, visits| *teller(rank, visits).first(&all, nobody_knows).unwrap();
        assert_eq!([0, 1, 2, 3].map(|rank| first(rank, 0)), all);
        assert_eq!([0, 1, 2, 3].map(|visits| first(0, visits)), all);
        assert_eq!(first(2, 1), "books");
        // What is known comes last, and where everything is known everybody has their own again.
        let known = |one: &&str| ["steel", "marzipan"].contains(one);
        let next = |rank| *teller(rank, 0).first(&all, known).unwrap();
        assert_eq!([0, 1, 2, 3].map(next), ["river", "books", "books", "books"]);
        let own = |rank| *teller(rank, 0).first(&all, |_| true).unwrap();
        assert_eq!([0, 1, 2, 3].map(own), all);
        assert_eq!(teller(3, 1).first(&[] as &[&str], |_| false), None);
    }

    #[test]
    fn whoever_tells_what_a_place_is_known_for_has_their_own_of_it() {
        let silk = "silk, chestnuts and a cable car to the snow";
        let told = |rank, visits| known_for(Some(teller(rank, visits)), "Bursa", silk, true);
        let has = |text: String, which: &str| {
            let own = format!(". Of that, the {which} thing named is closest to you.");
            assert!(text.ends_with(&own), "{text}");
        };
        assert!(told(0, 0).starts_with(&format!("Bursa is known for {silk}. ")));
        has(told(0, 0), "first");
        has(told(1, 0), "second");
        has(told(2, 0), "last");
        // The next time it is another one.
        has(told(0, 1), "second");
        let two = "flowers, and rain without clouds";
        let second = Some(teller(1, 0));
        has(known_for(second, "Suchitoto", two, true), "last");

        // Where there is only one, the first of them has it. The others leave it to them, if they have more to tell.
        let one = |rank, visits, more| {
            known_for(Some(teller(rank, visits)), "Suchitoto", "blue dye", more)
        };
        let plain = "Suchitoto is known for blue dye.";
        assert_eq!(one(0, 0, true), plain);
        assert_eq!(one(1, 0, false), plain);
        for (rank, visits) in [(1, 0), (0, 1), (6, 2)] {
            let left = one(rank, visits, true);
            assert!(left.starts_with(plain) && left.ends_with("begin with something else."));
        }
        // At absolute zero nobody has anything of their own.
        assert_eq!(known_for(None, "Suchitoto", "blue dye", true), plain);
        let bursa = format!("Bursa is known for {silk}.");
        assert_eq!(known_for(None, "Bursa", silk, true), bursa);
    }
}
