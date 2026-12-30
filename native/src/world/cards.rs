//! Cards in Practice for what is said in a game. A recording belongs to a card, so everything that can be said has one. Those
//! that were only made for a game are put away after it, and taken out again when the same thing is said once more.
use crate::configuration::LanguageContext;
use crate::drill::comparison::matching_view;
use crate::drill::previews::{DrillSource, existing_item};
use crate::model::Result;
use regex::Regex;
use rusqlite::{Connection, OptionalExtension, params};
use std::collections::BTreeSet;
use std::sync::LazyLock;

/// The text of a card tells whoever writes down what was said what to expect. Only so many bytes of it are read.
const READ: usize = 200;

/// Several things as one text. Each is in it exactly as it is and stands for itself, so that whoever writes down what was said
/// does not make one sentence of it.
pub(super) fn joined<'a>(texts: impl IntoIterator<Item = &'a str>) -> String {
    static ENDS: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"\p{Sentence_Terminal}[\p{Pe}\p{Pf}\p{Quotation_Mark}]*$")
            .expect("a valid pattern")
    });
    let parts: Vec<String> = texts
        .into_iter()
        .map(|text| {
            if ENDS.is_match(text.trim_end()) {
                text.to_owned()
            } else {
                format!("{text}.")
            }
        })
        .collect();
    parts.join(" ")
}

/// The text of a card that everything said in one game belongs to: all of it, each thing once, or the first things that are
/// read.
pub(super) fn all_of<'a>(texts: impl IntoIterator<Item = &'a str>) -> String {
    let mut seen = BTreeSet::new();
    let mut all = String::new();
    for text in texts {
        if !seen.insert(matching_view(text)) {
            continue;
        }
        let more = joined([text]);
        if !all.is_empty() {
            if all.len() + 1 + more.len() >= READ {
                break;
            }
            all.push(' ');
        }
        all.push_str(&more);
    }
    all
}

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
    let Some(id) = put_away else {
        return new(db, context, text, &source);
    };
    db.execute(
        "UPDATE drill_items SET archived=0,source=?2 WHERE id=?1",
        [&id, &source],
    )?;
    db.execute("UPDATE metadata SET revision=revision+1", [])?;
    Ok(Card { id, own: true })
}

/// A card that was not there before.
fn new(db: &Connection, context: &LanguageContext, text: &str, source: &str) -> Result<Card> {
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
    db.execute("UPDATE metadata SET revision=revision+1", [])?;
    Ok(Card { id, own: true })
}

/// The card that everything said in one game belongs to, where that goes from one thing to the next: its text changes with what there is
/// to say. So it is a new one each time, and never the card of anything else, not even where only the first thing has room on it.
pub(super) fn card_of_all<'a>(
    db: &Connection,
    context: &LanguageContext,
    texts: impl IntoIterator<Item = &'a str>,
) -> Result<Card> {
    let source = serde_json::to_string(&DrillSource::Own)?;
    new(db, context, &all_of(texts), &source)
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_card_of_a_whole_game_has_as_much_on_it_as_is_read() {
        assert_eq!(
            all_of(["la taza", "¿Vienes?", "La taza", "el pan"]),
            "la taza. ¿Vienes? el pan."
        );
        let words = [
            "الشِّبَّاك",
            "الخَرِيطَة",
            "الكُتُب",
            "الجَرَس",
            "العَلَم",
            "المَقْعَد",
            "النَّبْتِة",
            "الصُّوَر",
            "الوِجَاق",
        ];
        let all = all_of(words.into_iter().chain(words));
        assert!((150..200).contains(&all.len()), "{} bytes", all.len());
        let last = all.trim_end_matches('.').rsplit(' ').next().unwrap();
        assert!(words.contains(&last), "it is cut where a word ends");
        // One that is longer than that by itself is still there.
        let long = "Ven mañana por la tarde. ".repeat(12);
        assert_eq!(all_of([long.trim(), "la taza"]), long.trim());
    }
}
