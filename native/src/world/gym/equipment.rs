//! What the learner puts into a gym besides the bar, for coins.
use super::super::{earnings, economy, snapshot, store};
use super::standing;
use super::{AddGymEquipmentInput, GymAddedView, GymStation, refuse};
use crate::configuration::Registry;
use crate::configuration::gym::GymPolicy;
use crate::model::Result;
use rusqlite::{Connection, params};

fn price(policy: &GymPolicy, station: GymStation) -> Option<u32> {
    match station {
        GymStation::Bar => None,
        GymStation::Bag => Some(policy.equipment.bag),
        GymStation::SpeedBag => Some(policy.equipment.speed_bag),
    }
}

pub(super) fn add(
    db: &Connection,
    session: &str,
    config: &Registry,
    input: &AddGymEquipmentInput,
) -> Result<GymAddedView> {
    let learner = store::learner_id(db)?;
    let town = standing::stands(db, config, &learner, &input.village_id)?;
    earnings::settle(db, &learner, config)?;
    let village = Some(input.village_id.as_str());
    let price = price(&config.behavioral_shaping().gym, input.station)
        .filter(|_| {
            standing::equipment(db, village).is_ok_and(|there| !there.contains(&input.station))
        })
        .ok_or_else(|| refuse("That is in this gym already."))?;
    economy::afford(db, &learner, price)?;
    earnings::record(
        db,
        &learner,
        config,
        earnings::Entry {
            village,
            delta: -i64::from(price),
            reason: "building_upgrade",
            source_kind: "upgrade",
            source: &format!("gym:{}:{}", input.village_id, input.station.key()),
            details: serde_json::json!({ "kind": "gymEquipment", "station": input.station }),
        },
    )?
    .ok_or_else(|| refuse("That is in this gym already."))?;
    db.execute(
        "INSERT INTO gym_equipment(village_id,station,price) VALUES(?1,?2,?3)",
        params![input.village_id, input.station.key(), price],
    )?;
    Ok(GymAddedView {
        gym: standing::view(db, config, &learner, village, &town.language)?,
        snapshot: snapshot::read_world_snapshot(db, session, config)?,
    })
}
