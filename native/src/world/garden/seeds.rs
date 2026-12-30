//! A word that the learner has looked up in a talk becomes a seed.
use super::super::gym::heard::{self, Names};
use super::super::{said, store};
use super::DropGardenSeedInput;
use super::plants::Plant;
use super::words::{Gloss, bare, between, is_good};
use crate::drill::comparison::matching_view;
use crate::model::{GlossSegmentKind, Result};
use rusqlite::{Connection, OptionalExtension};

/// Whether some words stand in a text one after the other.
fn is_in(text: &str, words: &[String]) -> bool {
    let text = said::words(text);
    !words.is_empty() && text.windows(words.len()).any(|part| part == words)
}

/// Whether they stand in it written like this, and not only as a part of other words.
fn is_written_in(text: &str, words: &str) -> bool {
    text.match_indices(words).any(|(at, _)| {
        let before = text[..at].chars().next_back();
        let after = text[at + words.len()..].chars().next();
        !before.into_iter().chain(after).any(char::is_alphanumeric)
    })
}

/// The message that a word was looked up in.
struct Message {
    text: String,
    language: String,
    variety: Option<String>,
    /// Whoever has said it, unless that was the learner.
    npc: Option<String>,
    names: [String; 2],
    gloss: Option<String>,
}

fn message(db: &Connection, id: &str) -> Result<Option<Message>> {
    Ok(db
        .query_row(
            "SELECT m.text,c.language_id,COALESCE(v.variety_id,json_extract(s.settings,'$.varietyId')),
                    CASE m.role WHEN 'assistant' THEN n.id END,
                    COALESCE(n.display_name,''),COALESCE(n.romanized_name,''),
                    json_extract(t.context,CASE m.role WHEN 'user' THEN '$.userWordGloss' ELSE '$.wordGloss' END)
             FROM messages m JOIN turns t ON t.id=m.turn_id JOIN conversations c ON c.id=m.conversation_id
             LEFT JOIN conversation_settings s ON s.conversation_id=c.id
             LEFT JOIN village_npcs n ON n.contact_id=c.contact_id LEFT JOIN villages v ON v.id=n.village_id
             WHERE m.id=?1",
            [id],
            |r| {
                Ok(Message {
                    text: r.get(0)?,
                    language: r.get(1)?,
                    variety: r.get(2)?,
                    npc: r.get(3)?,
                    names: [r.get(4)?, r.get(5)?],
                    gloss: r.get(6)?,
                })
            },
        )
        .optional()?)
}

/// The word at one place of a message, if it is any good for a garden.
fn looked_up(db: &Connection, input: &DropGardenSeedInput) -> Result<Option<(String, Plant)>> {
    let Some(message) = message(db, &input.message_id)? else {
        return Ok(None);
    };
    let (Some(gloss), Some(variety)) = (&message.gloss, message.variety) else {
        return Ok(None);
    };
    let gloss: Gloss = serde_json::from_str(gloss)?;
    let segment = gloss
        .segments
        .iter()
        .find(|segment| segment.start == input.start && segment.kind == GlossSegmentKind::Gloss);
    let Some((segment, meaning)) =
        segment.and_then(|segment| Some((segment, segment.gloss.as_ref()?)))
    else {
        return Ok(None);
    };
    let text = between(&message.text, segment.start, segment.end).map_or("", bare);
    let (meaning, names) = (bare(meaning), [&*message.names[0], &*message.names[1]]);
    if !is_good(text, meaning) || Names::of(db)?.are_in(text, names) {
        return Ok(None);
    }
    // One that comes up everywhere holds others together, and one that is written small somewhere is small.
    let told = heard::told(db, &store::learner_id(db)?, &message.language)?;
    let words = said::words(text);
    let with_it: Vec<&heard::Told> = told
        .iter()
        .filter(|told| is_in(&told.text, &words))
        .collect();
    if with_it.len() > heard::everywhere(told.len()) {
        return Ok(None);
    }
    let small = text.to_lowercase();
    let is_small = with_it.iter().any(|told| is_written_in(&told.text, &small));
    let word = Plant {
        view: matching_view(text),
        text: if is_small { small } else { text.to_owned() },
        variety,
        gloss: Some((meaning.to_owned(), gloss.explanation_language_id)),
        npc: message.npc,
        message: Some(input.message_id.clone()),
        looked_up: true,
        ..Plant::default()
    };
    Ok(Some((message.language, word)))
}

pub(super) fn drop(db: &Connection, input: &DropGardenSeedInput) -> Result<bool> {
    let Some((language, word)) = looked_up(db, input)? else {
        return Ok(false);
    };
    let learner = store::learner_id(db)?;
    let known = Plant::all(db, &learner, &language)?;
    match known.into_iter().find(|(plant, _)| plant.view == word.view) {
        // Whatever was thrown out stays out.
        Some((_, true)) => Ok(false),
        Some((plant, false)) if plant.looked_up => Ok(false),
        Some((mut plant, false)) => {
            plant.learn(word);
            plant.keep(db, &learner, &language)?;
            Ok(true)
        }
        None => {
            word.keep(db, &learner, &language)?;
            Ok(true)
        }
    }
}
