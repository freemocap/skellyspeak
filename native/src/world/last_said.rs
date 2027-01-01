//! The last things that were said at a visit, and whether the villager has asked something with them. A small model that
//! may ask “at most one” question asks one every time: on one morning 30 messages out of 30 ended in a question, and every
//! talk turned into a survey. So the app says which message asks nothing, and that is the one after a question.
use super::hearing::Turn;
use super::here::Here;
use super::said::without_name;
use super::scenes::Message;
use crate::ai::transport::provider::PromptMessage;
use crate::configuration::Registry;
use crate::model::Result;
use rusqlite::{Connection, params};
use unicode_normalization::UnicodeNormalization;

/// What a villager still has in mind of a visit.
const REMEMBERED_MESSAGES: u32 = 6;

/// What a question ends with, once every mark is written the plain way: the wide one of Chinese and Japanese is the first
/// of these then, and the one of Greek the last.
const MARKS: [char; 3] = ['?', '؟', ';'];
/// Marks that turn a sentence into a question from within it, such as the Armenian question mark (`U+055E`) over the
/// stressed vowel of the questioned word.
const INLINE_MARKS: [char; 1] = ['\u{055E}'];
/// Marks that end a sentence, so an inline question mark in an earlier sentence is not counted for the last one.
const SENTENCE_ENDS: [char; 9] = ['.', '!', '?', '؟', ';', '։', '।', '۔', '。'];

fn clipped(text: &str, length: usize) -> String {
    if text.chars().count() <= length {
        return text.to_owned();
    }
    let mut kept: String = text.chars().take(length - 1).collect();
    kept.push('…');
    kept
}

/// The last things said in a conversation, oldest first, so much of each, without what was said in the
/// turn that is being `replaced`.
pub(super) fn ending(
    db: &Connection,
    conversation: &str,
    replaced: Option<&str>,
    length: usize,
) -> Result<Vec<PromptMessage>> {
    let mut said = db
        .prepare(
            "SELECT m.role,m.text FROM messages m
             WHERE m.conversation_id=?1 AND (?3 IS NULL OR m.turn_id<>?3)
               AND NOT EXISTS(SELECT 1 FROM turns child WHERE child.replaces_turn_id=m.turn_id)
               AND EXISTS(SELECT 1 FROM turn_execution_owners o WHERE o.turn_id=m.turn_id
                            AND o.channel IN ('persona_reply','persona_opening'))
             ORDER BY m.sequence DESC LIMIT ?2",
        )?
        .query_map(params![conversation, REMEMBERED_MESSAGES, replaced], |r| {
            Ok(PromptMessage {
                role: r.get(0)?,
                content: clipped(&r.get::<_, String>(1)?, length),
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    said.reverse();
    Ok(said)
}

/// What somebody has said last, for a learner who has not understood it. A small model that has its own name in front
/// of it answers with that, whatever it is asked, so it is left out.
pub(super) fn last_words(earlier: &[PromptMessage], name: &str) -> Option<String> {
    let last = earlier.last().filter(|last| last.role == "assistant")?;
    Some(without_name(&last.content, name))
}

/// Whether a text ends in a question, in any writing that has a mark for it. What stands after the mark and is no word
/// does not count: a quote, a bracket, a smile. Inline question marks such as Armenian `՞` count when they appear in the
/// last sentence.
fn asks(text: &str) -> bool {
    let mark = |one: char| one.nfkc().any(|plain| MARKS.contains(&plain));
    if text
        .chars()
        .rev()
        .find(|one| one.is_alphanumeric() || mark(*one))
        .is_some_and(mark)
    {
        return true;
    }
    let end = |one: char| one.nfkc().any(|plain| SENTENCE_ENDS.contains(&plain));
    let body =
        text.trim_end_matches(|one: char| !one.is_alphanumeric() && !INLINE_MARKS.contains(&one));
    let last_sentence = body.rsplit(end).next().unwrap_or("");
    last_sentence.chars().any(|one| INLINE_MARKS.contains(&one))
}

/// Whether the writing here shows that something is a question. In Thai it does not, and the phrases of a language tell.
fn shows(config: &Registry, here: &Here) -> bool {
    let book = config.phrasebook();
    let line = |id: &str| book.line(&here.language, &here.variety, id);
    let mut questions = book.phrases.iter().filter(|phrase| asks(&phrase.meaning));
    questions.any(|phrase| line(&phrase.id).is_some_and(asks))
}

/// Whether their last message was one that asks, going by how many there were. The first one does, and from there every
/// other one, but for those that say the same again or that have a question of their own.
fn counted(said: &[Message]) -> bool {
    said.iter().fold(true, |asked, message| match message.turn {
        _ if message.again => asked,
        Turn::Undecided | Turn::Request | Turn::Offer => true,
        Turn::Leaving => false,
        Turn::Answered | Turn::Asked | Turn::Lost | Turn::Done => !asked,
    })
}

/// Whether the villager has asked something with the last thing they `said` at this visit, without what was said in the
/// turn that is being `replaced`.
pub(super) fn asked(
    db: &Connection,
    config: &Registry,
    here: &Here,
    conversation: &str,
    replaced: Option<&str>,
    said: &[Message],
) -> Result<bool> {
    // All of it, because it is the end that counts.
    let all = ending(db, conversation, replaced, usize::MAX)?;
    let last = all.iter().rfind(|message| message.role == "assistant");
    Ok(last.is_some_and(|last| asks(&last.content) || (!shows(config, here) && counted(said))))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_question_is_one_in_any_writing_whatever_stands_behind_its_mark() {
        for text in [
            "Good morning! Do you like it here?",
            "¡Buenos días! ¿Te gusta?",
            "Vous aimez le café ?",
            "هَلْ تُسَاعِدُنِي؟",
            "你能帮我吗？",
            "お元気ですか？",
            // Greek has one of its own, which most keyboards write as a semicolon.
            "Τι κάνεις;",
            "Τι κάνεις\u{37e}",
            "¿Te gusta? 😊",
            "She said: “Do you like it?”",
            "(Is it far?)",
            "¿En serio?!",
            "¿De verdad⁉",
            "Do you like it?…\n",
            "Ինչպե՞ս ես",
            "Բարև։ Դու հայերե՞ն ես խոսում։",
        ] {
            assert!(asks(text), "{text}");
        }
        for text in [
            "I like it here.",
            "¿Te gusta? A mí, sí.",
            "你喜欢吗？我也喜欢。",
            "هَلْ تُحِبُّ الْقَهْوَةَ؟ أَنَا أُحِبُّهَا.",
            "¿Un café? ¡Aquí está! 😊",
            "Ինչպե՞ս ես։ Ես լավ եմ։",
            "ช่วยหน่อยได้ไหม",
            "…",
            "",
        ] {
            assert!(!asks(text), "{text}");
        }
    }

    #[test]
    fn a_long_message_is_cut_and_a_short_one_is_not() {
        assert_eq!(clipped("¿Lo ves?", 8), "¿Lo ves?");
        assert_eq!(clipped("¿Lo ves?", 5), "¿Lo …");
        assert_eq!(clipped("¿Lo ves?", usize::MAX), "¿Lo ves?");
    }

    /// Every language with villages has phrases, and only one of them shows nothing at the end of a question.
    #[test]
    fn the_phrases_of_a_language_tell_whether_a_question_shows() {
        let config = Registry::bundled().unwrap();
        let shown = |language: &str| {
            let here = Here {
                language: language.to_owned(),
                ..Here::default()
            };
            shows(&config, &here)
        };
        let (with, without): (Vec<&String>, Vec<&String>) = config
            .phrasebook()
            .languages
            .keys()
            .partition(|language| shown(language));
        assert_eq!(without, ["thai"]);
        assert!(with.len() > 30, "{with:?}");
    }

    #[test]
    fn where_no_mark_shows_it_every_other_message_asks() {
        let message = |turn, again| Message {
            turn,
            again,
            deeds: vec![],
            decided: None,
        };
        let after = |turns: &[(Turn, bool)]| {
            let said = turns.iter().map(|(turn, again)| message(*turn, *again));
            counted(&said.collect::<Vec<_>>())
        };
        let answered = (Turn::Answered, false);
        // The first message asks, the second does not, and so on.
        assert!(after(&[]));
        assert!(!after(&[answered]));
        assert!(after(&[answered, (Turn::Asked, false)]));
        assert!(!after(&[answered; 3]));
        // Whoever has not understood was asked the same again, and whoever would like to have something is asked about that.
        assert!(after(&[(Turn::Lost, true)]));
        assert!(!after(&[(Turn::Lost, true), answered]));
        assert!(after(&[answered, answered, (Turn::Request, false)]));
        assert!(!after(&[answered, answered, (Turn::Leaving, false)]));
    }
}
