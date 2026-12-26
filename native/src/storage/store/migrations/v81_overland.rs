//! Overland world state: places carry their kind and seed, residents may carry settled look,
//! voice and romanized name overrides, and append-only `place_marks` record seen, told, planted,
//! freed and lost places. Existing villages become seen, and freed when their square is open,
//! with the oldest village as the heart of its ring.
use super::*;

pub(super) fn apply(db: &Connection) -> Result<()> {
    v80_heard::validate(db)?;
    db.execute_batch(include_str!("v81_overland.sql"))?;
    db.execute_batch(
        "-- Existing non-archived villages are seen; the oldest per learner is the heart.
        INSERT INTO place_marks(learner_id,place_id,kind,heart,created_at)
        SELECT learner_id, region_id, 'seen',
               CASE WHEN ROW_NUMBER() OVER (PARTITION BY learner_id ORDER BY created_at ASC, id ASC) = 1 THEN 1 ELSE 0 END,
               created_at
        FROM villages
        WHERE archived = 0
        ORDER BY created_at ASC, id ASC;

        -- Existing villages whose square is open are also freed.
        INSERT INTO place_marks(learner_id,place_id,kind,heart,created_at)
        SELECT v.learner_id, v.region_id, 'freed',
               CASE WHEN v.id = (
                   SELECT v2.id FROM villages v2
                   WHERE v2.learner_id = v.learner_id AND v2.archived = 0
                   ORDER BY v2.created_at ASC, v2.id ASC
                   LIMIT 1
               ) THEN 1 ELSE 0 END,
               COALESCE(
                   (SELECT MAX(d.created_at)
                    FROM village_dewdrops d
                    JOIN village_buildings b ON b.village_id = d.village_id AND b.slot_id = d.slot_id
                    WHERE d.village_id = v.id AND b.archetype_id = 'plaza'),
                   v.created_at
               )
        FROM villages v
        WHERE v.archived = 0
          AND EXISTS (
              SELECT 1 FROM village_buildings b
              WHERE b.village_id = v.id AND b.archetype_id = 'plaza' AND b.tier > 0
          )
        ORDER BY v.created_at ASC, v.id ASC;",
    )?;
    Ok(())
}

pub(super) fn validate(db: &Connection) -> Result<()> {
    v76_standard_model_default::validate(db)?;
    let reference = Connection::open_in_memory()?;
    for sql in [
        include_str!("v77_world_game.sql"),
        include_str!("v78_dewdrops.sql"),
        include_str!("v79_deeds.sql"),
        include_str!("v80_heard.sql"),
        include_str!("v81_overland.sql"),
    ] {
        reference.execute_batch(sql)?;
    }
    schema::validate_objects(db, &reference, false)
}
