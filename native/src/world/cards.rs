//! Cards in Practice for what is said in a game. A recording belongs to a card, so everything that can be said has one. Those
//! that were only made for a game are put away after it, and taken out again when the same thing is said once more.
use crate::configuration::LanguageContext;
use crate::drill::previews::{DrillSource, existing_item};
use crate::model::Result;
use rusqlite::{Connection, OptionalExtension, params};

pub(super) struct Card {
    pub id: String,
    /// It is only there for a game.
    pub own: bool,
}

/// The card for something in a language, whoever has put it there.
pub(super) fn card(
    db: &Connection,
    context: &LanguageContext,
    text: &str,
    source: &DrillSource,
) -> Result<Card> {
    if let Some(id) = existing_item(db, context, text)? {
        return Ok(Card { id, own: false });
    }
    let source = serde_json::to_string(source)?;
    let put_away: Option<String> = db
        .query_row(
            "SELECT id FROM drill_items WHERE language_id=?1 AND variety_id=?2 AND explanation_language=?3
               AND explanation_variety_id=?4 AND text=?5 AND archived=1 ORDER BY rowid DESC LIMIT 1",
            params![
                context.language_id,
                context.variety_id,
                context.explanation_language_id,
                context.explanation_variety_id,
                text
            ],
            |r| r.get(0),
        )
        .optional()?;
    let id = if let Some(id) = put_away {
        db.execute(
            "UPDATE drill_items SET archived=0,source=?2 WHERE id=?1",
            [&id, &source],
        )?;
        id
    } else {
        let id = uuid::Uuid::new_v4().to_string();
        db.execute(
            "INSERT INTO drill_items(id,language_id,variety_id,explanation_language,explanation_variety_id,text,source)
             VALUES(?1,?2,?3,?4,?5,?6,?7)",
            params![
                id,
                context.language_id,
                context.variety_id,
                context.explanation_language_id,
                context.explanation_variety_id,
                text,
                source
            ],
        )?;
        id
    };
    db.execute("UPDATE metadata SET revision=revision+1", [])?;
    Ok(Card { id, own: true })
}

/// After the game nobody sees them any more. What was said for them stays.
pub(super) fn put_away<'a>(
    db: &Connection,
    cards: impl IntoIterator<Item = &'a str>,
) -> Result<()> {
    let mut put_away =
        db.prepare("UPDATE drill_items SET archived=1 WHERE id=?1 AND archived=0")?;
    let mut changed = 0;
    for card in cards {
        changed += put_away.execute([card])?;
    }
    if changed > 0 {
        db.execute("UPDATE metadata SET revision=revision+1", [])?;
    }
    Ok(())
}
