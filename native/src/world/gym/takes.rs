//! What was said in the gym, as Practice keeps it, and how much of it that was.
use super::judge::{Judged, judge, parts};
use super::{GymOutcome, missing, refuse};
use crate::configuration::Registry;
use crate::configuration::gym::{GymPolicy, LAMPS};
use crate::model::Result;
use rusqlite::{Connection, OptionalExtension};

pub(in crate::world) struct Take {
    /// What there was to say.
    pub text: String,
    pub transcript: String,
    /// Why it cannot be relied on, or that it can.
    pub reason: Option<String>,
    /// How much of it Practice says it was.
    ratio: Option<f64>,
}

impl Take {
    /// A recording for this card, made in this session of Practice.
    pub fn of(db: &Connection, recording: &str, item: &str, session: &str) -> Result<Self> {
        let (take, own, made): (Self, String, Option<String>) = db
            .query_row(
                "SELECT i.text,a.transcript,json_extract(a.comparison,'$.reliability.reason'),
                        json_extract(a.comparison,'$.matchRatio'),a.drill_item_id,v.session_id
                 FROM drill_attempts a JOIN drill_items i ON i.id=a.drill_item_id
                 LEFT JOIN transcription_attempts t ON t.id=a.transcription_attempt_id
                 LEFT JOIN drill_visits v ON v.id=t.drill_visit_id
                 WHERE a.transcription_attempt_id=?1",
                [recording],
                |r| {
                    let take = Self {
                        text: r.get(0)?,
                        transcript: r.get(1)?,
                        reason: r.get(2)?,
                        ratio: r.get(3)?,
                    };
                    Ok((take, r.get(4)?, r.get(5)?))
                },
            )
            .optional()?
            .ok_or_else(|| missing("That recording could not be found."))?;
        if own != item || made.as_deref() != Some(session) {
            return Err(refuse("That recording is of another line."));
        }
        Ok(take)
    }

    /// Whether somebody has said something at all that can be relied on, whatever that was.
    pub fn speaks(&self) -> bool {
        let unsure = matches!(self.reason.as_deref(), Some("no_speech" | "low_confidence"));
        !unsure && !parts(&self.transcript).is_empty()
    }

    pub fn judged(&self) -> Judged {
        judge(&self.text, &self.transcript)
    }

    /// How much of it came across, of a hundred. It is what Practice says of the same recording, so that nobody reads two
    /// numbers for one thing. All of it is only when every word came.
    pub fn score(&self, judged: &Judged) -> u32 {
        if judged.count(GymOutcome::Came) as usize == judged.parts.len() {
            return 100;
        }
        let measured = self
            .ratio
            .map(|ratio| (ratio * 100.0).round().clamp(0.0, 100.0) as u32);
        measured.unwrap_or_else(|| judged.percent()).min(99)
    }
}

/// So many lamps are lit for so much of a line, of a hundred.
pub(super) fn lamps(policy: &GymPolicy, percent: u32) -> u32 {
    let lit = policy.lamps_from_percent.iter();
    u32::try_from(lit.filter(|from| percent >= **from).count()).unwrap_or(LAMPS)
}

/// Whether a take says anything about the line. Quiet does not, and neither does something else that was said. A
/// recognizer that is not sure of itself is believed if what it wrote down is the line.
pub(in crate::world) fn heard(policy: &GymPolicy, reason: Option<&str>, judged: &Judged) -> bool {
    let percent = judged.percent();
    match reason {
        Some("no_speech") => false,
        Some("low_confidence") => lamps(policy, percent) > 1,
        _ => percent > 0,
    }
}

/// Whether so much of a line came across that somebody would have understood it, which is as much as two lamps take.
pub(super) fn understood(config: &Registry, line: &str, said: &str, reason: Option<&str>) -> bool {
    let policy = &config.behavioral_shaping().gym;
    let judged = judge(line, said);
    lamps(policy, judged.percent()) > 1 && heard(policy, reason, &judged)
}
