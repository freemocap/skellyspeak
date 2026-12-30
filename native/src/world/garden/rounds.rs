//! Rounds in the garden: which plants come up in one, and which cards of Practice there are for them.
use super::super::cards::{Card, all_of, card};
use super::super::closed_set::apart;
use super::super::dice::Dice;
use super::super::games::{missing, refuse, today};
use super::super::hardness::Hardness;
use super::super::{earnings, store};
use super::plants::{Plant, stands};
use super::{GardenGame, GardenRoundView, StartGardenRoundInput};
use super::{challenge, words};
use crate::configuration::garden::{GardenRoundPolicy, GardenRoundsPolicy, LEAST_WORDS};
use crate::configuration::{LanguageContext, Registry};
use crate::drill::previews::DrillSource;
use crate::drill::sessions;
use crate::learning::learner::pacing::record::Spot;
use crate::model::{AppError, ErrorCode, Result};
use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};

/// So many words of a round have a picture at least, where there are that many.
const WITH_A_PICTURE: usize = 3;

impl GardenGame {
    pub(super) fn key(self) -> &'static str {
        match self {
            Self::Slingshot => "slingshot",
            Self::Megaphone => "megaphone",
            Self::Watering => "watering",
        }
    }

    fn parse(key: &str) -> Option<Self> {
        [Self::Slingshot, Self::Megaphone, Self::Watering]
            .into_iter()
            .find(|game| game.key() == key)
    }
}

impl GardenRoundsPolicy {
    fn of(&self, game: GardenGame) -> GardenRoundPolicy {
        match game {
            GardenGame::Slingshot => self.slingshot,
            GardenGame::Megaphone => self.megaphone,
            GardenGame::Watering => self.watering,
        }
    }
}

/// A plant as a round remembers it.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub(super) struct Carried {
    pub plant: i64,
    /// It could grow when the round began.
    pub due: bool,
    /// Its card in Practice where it has one of its own, and whether that was only made for this.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub item: Option<String>,
    pub own: bool,
    /// How far it had grown when the round began, and once that is over how far it has by then, and whether it did.
    pub step: u32,
    pub grew: bool,
}

pub(super) struct Round {
    pub id: String,
    pub village: Option<String>,
    pub language: String,
    pub session: String,
    pub game: GardenGame,
    pub plants: Vec<Carried>,
    /// The card that everything said in it belongs to, where there is one for all of it.
    pub card: Option<String>,
    own_card: bool,
    pub over: bool,
}

impl Round {
    pub const COLUMNS: &'static str = "id,village_id,language_id,session_id,game,plants_json,drill_item_id,own_card,finished_at IS NOT NULL";

    pub fn read(r: &Row<'_>) -> rusqlite::Result<(Self, String)> {
        let game: String = r.get(4)?;
        Ok((
            Self {
                id: r.get(0)?,
                village: r.get(1)?,
                language: r.get(2)?,
                session: r.get(3)?,
                game: GardenGame::parse(&game).unwrap_or(GardenGame::Watering),
                plants: Vec::new(),
                card: r.get(6)?,
                own_card: r.get(7)?,
                over: r.get(8)?,
            },
            r.get(5)?,
        ))
    }

    pub fn with_plants((round, plants): (Self, String)) -> Result<Self> {
        Ok(Self {
            plants: serde_json::from_str(&plants)?,
            ..round
        })
    }

    pub fn find(db: &Connection, learner: &str, id: &str) -> Result<Self> {
        let sql = format!(
            "SELECT {} FROM garden_rounds WHERE id=?1 AND learner_id=?2",
            Self::COLUMNS
        );
        db.query_row(&sql, [id, learner], Self::read)
            .optional()?
            .ok_or_else(|| missing("That round could not be found."))
            .and_then(Self::with_plants)
    }

    /// One of this game that is still going on.
    pub fn open(db: &Connection, learner: &str, id: &str, game: GardenGame) -> Result<Self> {
        let round = Self::find(db, learner, id)?;
        let left: bool = db.query_row(
            "SELECT ended_at IS NOT NULL FROM drill_sessions WHERE id=?1",
            [&round.session],
            |r| r.get(0),
        )?;
        if round.over || left {
            return Err(AppError::new(ErrorCode::Conflict, "That round is over."));
        }
        if round.game != game {
            return Err(refuse("That is not how this game goes."));
        }
        Ok(round)
    }

    pub fn carried(&self, plant: i64) -> Result<&Carried> {
        let mut plants = self.plants.iter();
        plants
            .find(|carried| carried.plant == plant)
            .ok_or_else(|| missing("That plant is not part of this round."))
    }

    /// The words of its plants, in their order.
    pub fn texts(&self, db: &Connection) -> Result<Vec<String>> {
        let mut text = db.prepare("SELECT text FROM garden_plants WHERE id=?1")?;
        let texts = self.plants.iter().map(|carried| {
            text.query_row([carried.plant], |r| r.get(0))
                .optional()?
                .ok_or_else(|| missing("That plant could not be found."))
        });
        texts.collect()
    }

    /// Cards that were only made for it.
    pub fn own_cards(&self) -> impl Iterator<Item = &str> {
        let own = self.plants.iter().filter(|carried| carried.own);
        let all = self.card.as_deref().filter(|_| self.own_card);
        own.filter_map(|carried| carried.item.as_deref()).chain(all)
    }
}

/// Whether two words can come up in the same round: they mean different things, and neither is easily taken for the other.
fn go_together(one: &Plant, other: &Plant) -> bool {
    let (mine, theirs) = (one.meanings(), other.meanings());
    !mine.iter().any(|meaning| theirs.contains(meaning)) && apart(&one.text, &other.text)
}

/// So many of all these words, the first ones first, as far as they go together. There are not too many new ones among them,
/// and some with a picture as long as there are any.
fn choose(size: GardenRoundPolicy, ranked: Vec<Plant>) -> Vec<Plant> {
    let new = size.new as usize;
    // Whoever begins has only new ones, so there are fewer of them.
    let known = ranked.iter().filter(|word| word.due_on.is_some()).count();
    let many = (size.words as usize).min(known + new);
    let mut chosen: Vec<Plant> = Vec::with_capacity(many);
    let mut left = ranked;
    // First with room for some that have a picture, and then, if there were not that many, without it.
    for without in [many.saturating_sub(WITH_A_PICTURE), many] {
        let mut later = Vec::new();
        for word in left {
            let count = |is: &dyn Fn(&Plant) -> bool| chosen.iter().filter(|one| is(one)).count();
            let fits = chosen.len() < many
                && (word.due_on.is_some() || count(&|one| one.due_on.is_none()) < new)
                && (word.thing.is_some() || count(&|one| one.thing.is_none()) < without)
                && chosen.iter().all(|one| go_together(one, &word));
            if fits {
                chosen.push(word);
            } else {
                later.push(word);
            }
        }
        left = later;
    }
    // One that is known and one that is not take turns.
    let (known, new): (Vec<_>, Vec<_>) = chosen.into_iter().partition(|word| word.due_on.is_some());
    let mut new = new.into_iter();
    let mut round = Vec::with_capacity(many);
    for word in known {
        round.push(word);
        round.extend(new.next());
    }
    round.extend(new);
    round
}

/// The card of a word that is said by itself, in the variety of whoever has said it.
fn of_its_own(
    db: &Connection,
    config: &Registry,
    context: &LanguageContext,
    word: &Plant,
) -> Result<Card> {
    let context = config.resolve_pair(
        &context.language_id,
        Some(&word.variety),
        &context.explanation_language_id,
        Some(&context.explanation_variety_id),
    )?;
    card(db, &context, &word.text, &DrillSource::Own)
}

pub(super) fn start(
    db: &Connection,
    config: &Registry,
    input: &StartGardenRoundInput,
) -> Result<GardenRoundView> {
    let learner = store::learner_id(db)?;
    let town = stands(db, config, &learner, &input.village_id)?;
    if input.challenge.is_some_and(|challenge| challenge > 100) {
        return Err(refuse("Nothing is harder than 100."));
    }
    let context = config.resolve_pair(
        &town.language,
        Some(&town.variety),
        &input.explanation,
        input.explanation_variety.as_deref(),
    )?;
    // Whatever was going on ends with this, and pays before anything is chosen.
    let session = sessions::begin(db, &town.language)?;
    earnings::settle(db, &learner, config)?;
    let id = uuid::Uuid::new_v4().to_string();
    let today = today(db)?;
    let rounds: u32 = db.query_row(
        "SELECT COUNT(*) FROM garden_rounds WHERE learner_id=?1 AND language_id=?2",
        [&learner, &town.language],
        |r| r.get(0),
    )?;
    let mut dice = Dice::of(&format!("{}:{rounds}", town.language));
    let all = words::all(db, config, &learner, &context, &mut dice)?;
    let rounds = &config.behavioral_shaping().garden.rounds;
    let follows = challenge::follows(db, config, &learner, &town.language)?;
    let wanted = input.challenge.unwrap_or(follows.at(input.game));
    let spot = Spot {
        learner: &learner,
        language: &town.language,
        variety: &town.variety,
    };
    let hardness = Hardness::of(db, config, spot)?;
    let ranked = words::rank(all, today, &hardness, wanted);
    let chosen = choose(rounds.of(input.game), ranked);
    if chosen.len() < LEAST_WORDS as usize {
        return Err(refuse("There are not enough words for the garden yet."));
    }
    let mut plants = Vec::with_capacity(chosen.len());
    let mut views = Vec::with_capacity(chosen.len());
    for mut word in chosen {
        word.id = Some(word.keep(db, &learner, &town.language)?);
        let card = (input.game == GardenGame::Watering)
            .then(|| of_its_own(db, config, &context, &word))
            .transpose()?;
        let (item, own) = card.map(|card| (card.id, card.own)).unzip();
        let view = word.view(db, config, today, item.clone())?;
        plants.push(Carried {
            plant: view.id,
            due: word.due_on.is_none_or(|due| due <= today),
            item,
            own: own.unwrap_or(false),
            step: word.step,
            ..Carried::default()
        });
        views.push(view);
    }
    let texts = views.iter().map(|view| view.text.as_str());
    let card = (input.game == GardenGame::Megaphone)
        .then(|| card(db, &context, &all_of(texts), &DrillSource::Own))
        .transpose()?;
    let (item, own) = card.map(|card| (card.id, card.own)).unzip();
    db.execute(
        "INSERT INTO garden_rounds(id,learner_id,village_id,language_id,session_id,game,challenge,chosen,plants_json,drill_item_id,own_card)
         VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
        params![
            id,
            learner,
            input.village_id,
            town.language,
            session,
            input.game.key(),
            wanted,
            input.challenge.is_some(),
            serde_json::to_string(&plants)?,
            item,
            own.unwrap_or(false),
        ],
    )?;
    Ok(GardenRoundView {
        id,
        session_id: session,
        item_id: item,
        game: input.game,
        challenge: wanted,
        plants: views,
    })
}
