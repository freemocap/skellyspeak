//! Where two people talk, and what there is for the learner to say something with.
use super::deeds;
use super::facts;
use super::hearing::Circumstances;
use super::here::Here;
use super::scenes::Telling;
use super::visits;
use crate::configuration::Registry;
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
    let visits = visits::recorded(db, config, contact, &villager.role, own)?;
    let telling = Telling::new(config, &here, &villager.id, &villager.home, &visits)?;
    let playing = telling.during(conversation)?;
    let named = |item: &String| facts::named(config, &here, item);
    let bag = deeds::bag(db, &super::store::learner_id(db)?, None)?;
    Ok(Some(Around {
        place: Some(Circumstances::place(config, own, playing.inside)),
        who: format!(
            "{}, {}",
            villager.name,
            visits::occupation(config, &villager.id)
        ),
        bag: bag.iter().map(named).collect(),
        wares: playing.wares.iter().map(|ware| named(&ware.id)).collect(),
    }))
}
