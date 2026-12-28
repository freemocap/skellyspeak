//! Where two people talk, and what there is for the learner to say something with.
use super::deeds;
use super::facts;
use super::hearing::Circumstances;
use super::here::Here;
use super::scenes::Telling;
use super::visits;
use crate::configuration::Registry;
use crate::configuration::hearing::fill;
use crate::learning::coaching::answer_lines::moment::Around;
use crate::model::Result;
use rusqlite::Connection;

/// The place this conversation is held in, or `None` when the partner does not live in a village.
pub(crate) fn around(
    db: &Connection,
    config: &Registry,
    contact: &str,
    conversation: &str,
) -> Result<Option<Around>> {
    let Some(villager) = visits::villager(db, contact)? else {
        return Ok(None);
    };
    let here = Here::look(db, config, &villager.village)?;
    let own = here.place(&villager.home);
    let visits = visits::recorded(db, config, &here, contact, villager.who())?;
    let telling = Telling::new(config, &here, &villager.id, &villager.home, &visits)?;
    let playing = telling.during(conversation)?;
    let named = |item: &String| facts::named(config, &here, item);
    let words = &config.conversation_prompt().lines.moment;
    let place = match own {
        Some(own) if own.closed() => fill(&words.caught, &[("place", &facts::called(own))]),
        _ => Circumstances::place(config, own, playing.inside),
    };
    let bag = deeds::bag(db, &super::store::learner_id(db)?, None)?;
    let (called, living) = villager.introduced(config, &here);
    Ok(Some(Around {
        place: Some(place),
        who: format!("{called}, {living}"),
        bag: bag.iter().map(named).collect(),
        wares: playing.wares.iter().map(|ware| named(&ware.id)).collect(),
    }))
}
