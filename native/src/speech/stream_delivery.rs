//! Short-lived, non-consuming PCM delivery, keyed by shared execution identity. It remembers when each piece came, so
//! that whoever plays a voice can tell how much of it has to be there before it begins.
use super::alignment::SpeechAlignment;
use crate::model::{AppError, ErrorCode, Result};
use serde::{Deserialize, Serialize};
use std::{
    collections::VecDeque,
    sync::Arc,
    time::{Duration, Instant},
};
use tokio::sync::Notify;
use ts_rs::TS;

const KEPT: Duration = Duration::from_secs(180);
const VOICES: usize = 4;
/// The last so many voices from a place say what is usual there.
const USUAL_OF: usize = 3;
const REMEMBERED: usize = 16;
/// At most a second of sound in one go.
const GOES: usize = 48_000;

/// How the sound of a voice has come in, as the core saw it. A screen that is busy sees it later and in lumps.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SoundDelivery {
    pub pieces: u32,
    pub first_samples: u32,
    pub samples: u32,
    pub since_first_ms: u32,
    pub largest_gap_ms: u32,
    pub usual: Option<UsualDelivery>,
}

/// The slowest and the longest gap among the last voices from the same place.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UsualDelivery {
    pub samples_per_second: f64,
    pub gap_ms: u32,
}

struct Coming {
    began: Instant,
    last: Instant,
    pieces: u32,
    first_samples: usize,
    largest_gap: Duration,
}

struct Entry {
    id: String,
    /// The message that is said.
    source: String,
    /// Where the voice comes from.
    place: String,
    pcm: Vec<u8>,
    alignment: Option<SpeechAlignment>,
    touched: Instant,
    coming: Option<Coming>,
    over: bool,
}

#[derive(Default)]
pub(crate) struct Registry {
    entries: VecDeque<Entry>,
    before: VecDeque<(String, UsualDelivery)>,
    news: Arc<Notify>,
}

/// What there is to hear of a voice.
#[derive(Debug, PartialEq)]
pub(crate) enum Piece {
    Sound {
        source: String,
        pcm: Vec<u8>,
        alignment: Option<Box<SpeechAlignment>>,
        delivery: SoundDelivery,
    },
    /// More of it is on its way.
    Coming {
        source: String,
    },
    /// That was all of it.
    Over,
    Unknown,
}

fn millis(time: Duration) -> u32 {
    u32::try_from(time.as_millis()).unwrap_or(u32::MAX)
}

impl Entry {
    fn samples(&self) -> usize {
        self.pcm.len() / 2
    }

    fn came(&mut self) {
        let (now, samples) = (Instant::now(), self.samples());
        let coming = self.coming.get_or_insert(Coming {
            began: now,
            last: now,
            pieces: 0,
            first_samples: samples,
            largest_gap: Duration::ZERO,
        });
        coming.largest_gap = coming.largest_gap.max(now - coming.last);
        coming.last = now;
        coming.pieces += 1;
    }

    /// How fast the sound came after its first piece. Nothing if that was all there was.
    fn pace(&self) -> Option<UsualDelivery> {
        let coming = self.coming.as_ref().filter(|coming| coming.pieces > 1)?;
        let took = (coming.last - coming.began).as_secs_f64().max(0.001);
        Some(UsualDelivery {
            samples_per_second: (self.samples() - coming.first_samples) as f64 / took,
            gap_ms: millis(coming.largest_gap),
        })
    }
}

impl Registry {
    /// Told whenever a voice begins, goes on or ends.
    pub(crate) fn news(&self) -> Arc<Notify> {
        self.news.clone()
    }

    pub(crate) fn begin(&mut self, id: &str, source: &str, place: &str) {
        self.entries
            .retain(|entry| entry.touched.elapsed() < KEPT && entry.id != id);
        while self.entries.len() >= VOICES {
            self.entries.pop_front();
        }
        self.entries.push_back(Entry {
            id: id.into(),
            source: source.into(),
            place: place.into(),
            pcm: Vec::new(),
            alignment: None,
            touched: Instant::now(),
            coming: None,
            over: false,
        });
        self.news.notify_waiters();
    }

    pub(crate) fn append(
        &mut self,
        id: &str,
        pcm: &[u8],
        alignment: Option<&SpeechAlignment>,
    ) -> Result<()> {
        // Eviction ends provisional delivery; it must never recreate a prefix at zero.
        // Shared synthesis still completes for retained replay and other consumers.
        let Some(entry) = self.entries.iter_mut().find(|entry| entry.id == id) else {
            return Ok(());
        };
        if entry.pcm.len() + pcm.len() > super::delivery::AUDIO_LIMIT
            || !pcm.len().is_multiple_of(2)
        {
            return Err(AppError::new(
                ErrorCode::Validation,
                "Speech stream exceeds delivery bounds.",
            ));
        }
        entry.pcm.extend_from_slice(pcm);
        entry.alignment = alignment.cloned();
        entry.touched = Instant::now();
        entry.came();
        self.news.notify_waiters();
        Ok(())
    }

    /// Nothing more comes, whatever the reason. Only what came as a whole says what is usual.
    pub(crate) fn end(&mut self, id: &str, whole: bool) {
        let entry = self.entries.iter_mut().find(|entry| entry.id == id);
        if let Some(entry) = entry.filter(|entry| !entry.over) {
            entry.over = true;
            if let Some(pace) = entry.pace().filter(|_| whole) {
                self.before.push_back((entry.place.clone(), pace));
            }
            if self.before.len() > REMEMBERED {
                self.before.pop_front();
            }
        }
        self.news.notify_waiters();
    }

    /// Whoever waits for a voice that is gone learns it at once.
    pub(crate) fn clear(&mut self) {
        self.entries.clear();
        self.news.notify_waiters();
    }

    fn usual(&self, place: &str) -> Option<UsualDelivery> {
        let known = self.before.iter().rev().filter(|(known, _)| known == place);
        known
            .take(USUAL_OF)
            .map(|(_, pace)| *pace)
            .reduce(|one, other| UsualDelivery {
                samples_per_second: one.samples_per_second.min(other.samples_per_second),
                gap_ms: one.gap_ms.max(other.gap_ms),
            })
    }

    /// What comes after so many samples.
    pub(crate) fn piece(&self, id: &str, offset: usize) -> Result<Piece> {
        let known = self.entries.iter().find(|entry| entry.id == id);
        let Some(entry) = known.filter(|entry| entry.touched.elapsed() < KEPT) else {
            return Ok(Piece::Unknown);
        };
        if offset > entry.samples() {
            return Err(AppError::new(
                ErrorCode::Conflict,
                "Speech stream cursor is ahead of delivery.",
            ));
        }
        let source = entry.source.clone();
        let start = offset * 2;
        let (Some(coming), true) = (&entry.coming, start < entry.pcm.len()) else {
            return Ok(if entry.over {
                Piece::Over
            } else {
                Piece::Coming { source }
            });
        };
        Ok(Piece::Sound {
            source,
            pcm: entry.pcm[start..entry.pcm.len().min(start + GOES)].to_vec(),
            alignment: entry.alignment.clone().map(Box::new),
            delivery: SoundDelivery {
                pieces: coming.pieces,
                first_samples: coming.first_samples as u32,
                samples: entry.samples() as u32,
                since_first_ms: millis(coming.began.elapsed()),
                largest_gap_ms: millis(coming.largest_gap),
                usual: self.usual(&entry.place),
            },
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn heard(registry: &Registry, id: &str, offset: usize) -> Vec<u8> {
        match registry.piece(id, offset).unwrap() {
            Piece::Sound { pcm, .. } => pcm,
            other => panic!("no sound but {other:?}"),
        }
    }

    #[test]
    fn readers_are_independent_bounded_and_cannot_skip_ahead() {
        let mut registry = Registry::default();
        registry.begin("shared", "message", "service");
        registry.append("shared", &[1, 0, 2, 0], None).unwrap();
        assert_eq!(heard(&registry, "shared", 0), [1, 0, 2, 0]);
        assert_eq!(heard(&registry, "shared", 0), [1, 0, 2, 0]);
        assert_eq!(heard(&registry, "shared", 1), [2, 0]);
        assert!(registry.piece("shared", 3).is_err());
        registry.append("shared", &[0; 60_000], None).unwrap();
        assert_eq!(heard(&registry, "shared", 0).len(), GOES);
        for n in 0..4 {
            registry.begin(&n.to_string(), "message", "service");
            registry.append(&n.to_string(), &[0, 0], None).unwrap();
        }
        assert_eq!(registry.piece("shared", 0).unwrap(), Piece::Unknown);
        registry.begin("big", "message", "service");
        let big = vec![0; super::super::delivery::AUDIO_LIMIT + 2];
        assert!(registry.append("big", &big, None).is_err());
    }

    #[test]
    fn whoever_has_heard_everything_knows_whether_more_is_coming() {
        let mut registry = Registry::default();
        registry.begin("voice", "message", "service");
        let coming = Piece::Coming {
            source: "message".into(),
        };
        assert_eq!(registry.piece("voice", 0).unwrap(), coming);
        registry.append("voice", &[1, 0], None).unwrap();
        assert_eq!(registry.piece("voice", 1).unwrap(), coming);
        registry.end("voice", true);
        assert_eq!(registry.piece("voice", 1).unwrap(), Piece::Over);
        assert_eq!(heard(&registry, "voice", 0), [1, 0]);
        registry.clear();
        assert_eq!(registry.piece("voice", 0).unwrap(), Piece::Unknown);
    }

    #[test]
    fn the_last_voices_from_a_place_say_what_is_usual_there() {
        let mut registry = Registry::default();
        let say = |registry: &mut Registry, id: &str, place: &str, pause: u64, whole: bool| {
            registry.begin(id, "message", place);
            registry.append(id, &[0; 200], None).unwrap();
            std::thread::sleep(Duration::from_millis(pause));
            registry.append(id, &[0; 4_000], None).unwrap();
            registry.end(id, whole);
        };
        let usual = |registry: &Registry, id: &str| match registry.piece(id, 0).unwrap() {
            Piece::Sound { delivery, .. } => delivery.usual,
            other => panic!("no sound but {other:?}"),
        };
        say(&mut registry, "broken", "service", 1, false);
        assert_eq!(usual(&registry, "broken"), None);
        say(&mut registry, "slow", "service", 250, true);
        say(&mut registry, "quick", "service", 1, true);
        let known = usual(&registry, "quick").unwrap();
        assert!(known.gap_ms >= 250 && known.samples_per_second <= 8_000.0);
        say(&mut registry, "elsewhere", "another", 1, false);
        assert_eq!(usual(&registry, "elsewhere"), None);
        for nth in 0..3 {
            say(&mut registry, &nth.to_string(), "service", 1, true);
        }
        assert!(usual(&registry, "2").unwrap().gap_ms < 250);
        let Piece::Sound { delivery, .. } = registry.piece("2", 0).unwrap() else {
            panic!("no sound")
        };
        assert_eq!(
            (delivery.pieces, delivery.first_samples, delivery.samples),
            (2, 100, 2_100)
        );
        assert!(delivery.since_first_ms >= delivery.largest_gap_ms);
    }
}
