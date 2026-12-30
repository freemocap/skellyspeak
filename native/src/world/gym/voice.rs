//! A line in the voice of whoever said it, cut out of the talk it comes from. Every sign of a voice has its time, so nothing
//! has to be said again for it.
use super::boxing;
use crate::drill::previews::{DrillConversationRef, DrillSource};
use crate::model::Result;
use crate::speech::alignment::{CharacterAlignment, SpeechAlignment, SpeechAudio};
use crate::speech::graph_audio;
use rusqlite::{Connection, OptionalExtension};

/// So much is kept of the quiet around a line, in seconds, as long as nobody says anything else in it.
const BEFORE: f64 = 0.08;
const AFTER: f64 = 0.18;
/// The ends are faded, so that a cut cannot be heard.
const FADE: f64 = 0.012;

/// Nothing where the line did not come from a talk, or its voice is no longer there.
pub(super) fn of(db: &Connection, item: &str) -> Result<Option<SpeechAudio>> {
    let source: Option<String> = db
        .query_row("SELECT source FROM drill_items WHERE id=?1", [item], |r| {
            r.get(0)
        })
        .optional()?;
    // What is ready in a bout has no card until it comes up.
    let source = match source {
        Some(source) => Some(serde_json::from_str(&source)?),
        None => boxing::source(db, item)?,
    };
    let Some(DrillSource::Conversation { source_ref, .. }) = source else {
        return Ok(None);
    };
    let Some((text, receipt)) = kept(db, &source_ref.message_id)? else {
        return Ok(None);
    };
    let Some(audio) = graph_audio::read(db, &receipt)? else {
        return Ok(None);
    };
    let times = audio.alignment.and_then(|alignment| alignment.original);
    Ok(times.and_then(|times| cut(&audio.wav, &times, &text, &source_ref)))
}

/// What a message says, and the newest voice it was said with.
fn kept(db: &Connection, message: &str) -> Result<Option<(String, String)>> {
    Ok(db
        .query_row(
            "SELECT m.text,d.receipt_id FROM messages m
             JOIN graph_audio_deliveries d ON d.message_id=m.id
             JOIN graph_audio_receipts r ON r.id=d.receipt_id AND r.alignment IS NOT NULL
             JOIN graph_audio_cache c ON c.receipt_id=r.id
             WHERE m.id=?1 ORDER BY d.rowid DESC LIMIT 1",
            [message],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?)
}

fn cut(
    wav: &[u8],
    times: &CharacterAlignment,
    text: &str,
    at: &DrillConversationRef,
) -> Option<SpeechAudio> {
    let line = text.get(at.start_byte as usize..at.end_byte as usize)?;
    // A message can say the same line twice.
    let nth = text[..at.start_byte as usize].matches(line).count();
    let said = times.characters.concat();
    let begins = said.match_indices(line).nth(nth)?.0;
    let ends = begins + line.len();
    let mut byte = 0;
    let signs: Vec<(usize, usize)> = times
        .characters
        .iter()
        .map(|sign| {
            let start = byte;
            byte += sign.len();
            (start, byte)
        })
        .collect();
    let first = signs.iter().position(|(start, _)| *start == begins)?;
    let last = signs.iter().rposition(|(_, end)| *end == ends)?;
    // Marks have no sound, and their time belongs to the quiet before or after them.
    let sounds = |index: &usize| times.characters[*index].chars().any(char::is_alphanumeric);
    let opens = times.starts[(first..=last).find(sounds)?];
    let closes = times.ends[(first..=last).rev().find(sounds)?];
    let before = (0..first).rev().find(sounds);
    let after = (last + 1..signs.len()).find(sounds);
    let from = (opens - BEFORE).max(before.map_or(0.0, |index| times.ends[index].min(opens)));
    let to = after.map_or(closes + AFTER, |index| {
        (closes + AFTER).min(times.starts[index].max(closes))
    });

    let mut reader = hound::WavReader::new(std::io::Cursor::new(wav)).ok()?;
    let spec = reader.spec();
    let rate = f64::from(spec.sample_rate);
    let samples = reader.samples::<i16>().collect::<hound::Result<Vec<_>>>();
    let samples = samples.ok()?;
    let place = |seconds: f64| ((seconds.max(0.0) * rate) as usize).min(samples.len());
    let mut samples = samples[place(from)..place(to)].to_vec();
    if samples.is_empty() {
        return None;
    }
    fade(&mut samples, (FADE * rate) as usize);
    let mut cursor = std::io::Cursor::new(Vec::new());
    let mut writer = hound::WavWriter::new(&mut cursor, spec).ok()?;
    for sample in &samples {
        writer.write_sample(*sample).ok()?;
    }
    writer.finalize().ok()?;

    let length = samples.len() as f64 / rate;
    let inside = |seconds: f64| (seconds - from).clamp(0.0, length);
    let alignment = SpeechAlignment {
        source_text: line.to_owned(),
        original: Some(CharacterAlignment {
            characters: times.characters[first..=last].to_vec(),
            starts: times.starts[first..=last]
                .iter()
                .copied()
                .map(inside)
                .collect(),
            ends: times.ends[first..=last]
                .iter()
                .copied()
                .map(inside)
                .collect(),
        }),
        normalized: None,
    };
    let alignment = alignment.valid().then_some(alignment);
    Some(SpeechAudio::new(&cursor.into_inner(), alignment))
}

fn fade(samples: &mut [i16], over: usize) {
    let over = over.min(samples.len() / 2);
    let length = samples.len();
    for step in 0..over {
        let part = step as f64 / over as f64;
        for index in [step, length - 1 - step] {
            samples[index] = (f64::from(samples[index]) * part) as i16;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATE: u32 = 1000;

    /// Every sign takes a tenth of a second, and sounds like its number in the text.
    fn voice(text: &str) -> (Vec<u8>, CharacterAlignment) {
        let characters: Vec<String> = text.chars().map(String::from).collect();
        let count = characters.len();
        let spec = hound::WavSpec {
            channels: 1,
            sample_rate: RATE,
            bits_per_sample: 16,
            sample_format: hound::SampleFormat::Int,
        };
        let mut cursor = std::io::Cursor::new(Vec::new());
        let mut writer = hound::WavWriter::new(&mut cursor, spec).unwrap();
        for index in 0..count {
            for _ in 0..RATE / 10 {
                writer.write_sample(1000 + index as i16).unwrap();
            }
        }
        writer.finalize().unwrap();
        let times = CharacterAlignment {
            characters,
            starts: (0..count).map(|index| index as f64 / 10.0).collect(),
            ends: (1..=count).map(|index| index as f64 / 10.0).collect(),
        };
        (cursor.into_inner(), times)
    }

    fn at(text: &str, line: &str, nth: usize) -> DrillConversationRef {
        let start = text.match_indices(line).nth(nth).unwrap().0;
        DrillConversationRef {
            conversation_id: "talk".into(),
            message_id: "message".into(),
            turn_id: "turn".into(),
            role: "assistant".into(),
            start_byte: start as u32,
            end_byte: (start + line.len()) as u32,
        }
    }

    #[test]
    fn a_line_is_cut_out_of_what_was_said_with_nothing_of_its_neighbors() {
        for (text, line) in [
            ("Hola. ¿Ya comiste? Yo no.", "¿Ya comiste?"),
            ("أهلا. بدي قهوة. شكرا", "بدي قهوة."),
            ("你好。我们走吧！好吗？", "我们走吧！"),
        ] {
            let (wav, times) = voice(text);
            let audio = cut(&wav, &times, text, &at(text, line, 0)).unwrap();
            let sound = audio.wav().unwrap();
            let mut reader = hound::WavReader::new(std::io::Cursor::new(sound)).unwrap();
            let samples: Vec<i16> = reader.samples().map(|sample| sample.unwrap()).collect();
            let first = text[..text.find(line).unwrap()].chars().count();
            let count = line.chars().count();
            // Signs before and after the line are never heard, only quiet from there.
            let loudest = 1000 + (first + count) as i16;
            assert!(samples.iter().all(|sample| *sample <= loudest), "{line}");
            assert!(samples.len() <= (count + 2) * 100, "{line}");
            assert_eq!((samples[0], *samples.last().unwrap()), (0, 0), "{line}");
            let alignment = audio.alignment.unwrap();
            assert_eq!(alignment.source_text, line);
            let words = alignment.words(samples.len() as f64 / f64::from(RATE));
            assert_eq!(words.unwrap().text, line);
        }
    }

    #[test]
    fn a_line_that_was_said_twice_is_taken_from_where_it_was_picked() {
        let text = "Es verdad. No sé. Es verdad.";
        let (wav, times) = voice(text);
        let begin = |nth| {
            let audio = cut(&wav, &times, text, &at(text, "Es verdad.", nth)).unwrap();
            let mut reader =
                hound::WavReader::new(std::io::Cursor::new(audio.wav().unwrap())).unwrap();
            let samples: Vec<i16> = reader.samples().map(|sample| sample.unwrap()).collect();
            samples[samples.len() / 2]
        };
        assert!(begin(1) > begin(0) + 10);
        // What the voice does not say cannot be cut out of it.
        let elsewhere = "Otra cosa. Es verdad.";
        assert!(cut(&wav, &times, elsewhere, &at(elsewhere, "Otra cosa.", 0)).is_none());
    }
}
