//! What is boxed with, as a bout remembers it. Many more lines are ready than come up. A card in Practice is only made for one once it
//! does, and nothing is left behind of the others.
use super::super::missing;
use crate::configuration::LanguageContext;
use crate::drill::previews::DrillSource;
use crate::model::Result;
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

/// What will stand on the card of something that has not come up yet.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Waiting {
    pub text: String,
    variety_id: String,
    explanation_language: String,
    explanation_variety_id: String,
    pub source: DrillSource,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub(super) struct Item {
    /// Its card in Practice, or the one it will have.
    pub item: String,
    /// The card is put away after the bout. That is so in bouts from before format 96. Since then nobody sees those of its items.
    #[serde(default)]
    pub own: bool,
    /// How hard it was for the learner when the bout began.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hardness: Option<u8>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub waits: Option<Waiting>,
}

impl Item {
    /// Something is ready to be said. It has a card already if the learner made one, or if it was said here before.
    pub fn new(
        db: &Connection,
        context: &LanguageContext,
        text: &str,
        source: DrillSource,
        hardness: u8,
    ) -> Result<Self> {
        let card: Option<(String, bool)> = db
            .query_row(
                "SELECT id,archived FROM drill_items WHERE language_id=?1 AND variety_id=?2 AND text=?3
                   AND (archived=0 OR (explanation_language=?4 AND explanation_variety_id=?5))
                 ORDER BY archived,rowid DESC LIMIT 1",
                params![
                    context.language_id,
                    context.variety_id,
                    text,
                    context.explanation_language_id,
                    context.explanation_variety_id,
                ],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        let Some((item, put_away)) = card else {
            return Ok(Self {
                item: uuid::Uuid::new_v4().to_string(),
                own: false,
                hardness: Some(hardness),
                waits: Some(Waiting {
                    text: text.to_owned(),
                    variety_id: context.variety_id.clone(),
                    explanation_language: context.explanation_language_id.clone(),
                    explanation_variety_id: context.explanation_variety_id.clone(),
                    source,
                }),
            });
        };
        // The voice of whoever has said it last is the likeliest to be there.
        if put_away {
            db.execute(
                "UPDATE drill_items SET source=?2 WHERE id=?1",
                [&item, &serde_json::to_string(&source)?],
            )?;
        }
        Ok(Self {
            item,
            own: false,
            hardness: Some(hardness),
            waits: None,
        })
    }

    /// It has come up, so it gets its card. That is put away from the beginning, as nobody practices with it.
    pub fn come_up(&mut self, db: &Connection, language: &str) -> Result<bool> {
        let Some(waiting) = self.waits.take() else {
            return Ok(false);
        };
        db.execute(
            "INSERT INTO drill_items(id,language_id,variety_id,explanation_language,explanation_variety_id,text,source,archived)
             VALUES(?1,?2,?3,?4,?5,?6,?7,1)",
            params![
                self.item,
                language,
                waiting.variety_id,
                waiting.explanation_language,
                waiting.explanation_variety_id,
                waiting.text,
                serde_json::to_string(&waiting.source)?,
            ],
        )?;
        Ok(true)
    }

    pub fn text(&self, db: &Connection) -> Result<String> {
        if let Some(waiting) = &self.waits {
            return Ok(waiting.text.clone());
        }
        db.query_row(
            "SELECT text FROM drill_items WHERE id=?1",
            [&self.item],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(|| missing("One of those cards is no longer there."))
    }
}

/// Where something is from that is ready in a bout which is still going on, and has no card yet.
pub(in crate::world::gym) fn source(db: &Connection, item: &str) -> Result<Option<DrillSource>> {
    let open: Vec<String> = db
        .prepare("SELECT items_json FROM gym_bouts WHERE finished_at IS NULL")?
        .query_map([], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    for items in open {
        let items: Vec<Item> = serde_json::from_str(&items)?;
        let found = items.into_iter().find(|other| other.item == item);
        if let Some(waiting) = found.and_then(|found| found.waits) {
            return Ok(Some(waiting.source));
        }
    }
    Ok(None)
}
