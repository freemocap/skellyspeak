//! Streaming activity boundaries. Silence is a heuristic, never a linguistic verdict.
use super::continuous_policy::{ListeningSettings, POLICY};
use crate::speech::analysis::fluency::frame_energy_db;
use std::collections::VecDeque;

/// So many frames are enough to know a room by, and so many at most are remembered.
const ROOM_FRAMES: [usize; 2] = [5, 100];
/// What is so much quieter than the loudest of a take is a pause in it.
const PAUSE_BELOW_DB: f64 = 25.0;
/// While a device starts it may send nothing at all, which says nothing about the room.
const STARTING_FRAMES: usize = 25;

pub(super) struct Clip {
    pub samples: Vec<f32>,
    pub start_seconds: f64,
    pub end_seconds: f64,
    pub cut_seconds: f64,
}
/// What the detector is measuring right now, for the level meter.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) struct Levels {
    pub level_db: f64,
    /// The measured room noise, once a quiet frame has been heard. It is shown
    /// beside the threshold for reference and does not move the threshold.
    pub noise_floor_db: Option<f64>,
    pub threshold_db: f64,
}
pub(super) struct Segmenter {
    cursor: usize,
    clip_start: usize,
    rate: u32,
    width: usize,
    pause_frames: usize,
    threshold_db: f64,
    min_voiced_frames: usize,
    levels: Levels,
    ignored: u32,
    remainder: Vec<f32>,
    preroll: VecDeque<Vec<f32>>,
    noise: VecDeque<f64>,
    /// How loud everything has been that was not in a take, whoever it came from.
    room: VecDeque<f64>,
    follows_room: bool,
    loudest: f64,
    frames: usize,
    clip: Vec<f32>,
    voiced: usize,
    quiet: usize,
    silent_frames: usize,
    silence_timeout_frames: usize,
    silence_expired: bool,
    onset: usize,
}
impl Segmenter {
    pub fn new(rate: u32, settings: ListeningSettings) -> Result<Self, String> {
        if !(8000..=192000).contains(&rate) {
            return Err("The microphone sample rate is not supported.".into());
        }
        settings.validate()?;
        Ok(Self {
            cursor: 0,
            clip_start: 0,
            rate,
            width: rate as usize / 50,
            pause_frames: settings.pause_ms.div_ceil(20) as usize,
            threshold_db: settings.threshold_db,
            min_voiced_frames: settings.min_take_ms.div_ceil(20) as usize,
            levels: Levels {
                level_db: -120.0,
                noise_floor_db: None,
                threshold_db: settings.threshold_db,
            },
            ignored: 0,
            remainder: vec![],
            preroll: VecDeque::new(),
            noise: VecDeque::new(),
            room: VecDeque::new(),
            follows_room: false,
            loudest: f64::NEG_INFINITY,
            frames: 0,
            clip: vec![],
            voiced: 0,
            quiet: 0,
            silent_frames: 0,
            silence_timeout_frames: settings.silence_timeout_ms.div_ceil(20) as usize,
            silence_expired: false,
            onset: 0,
        })
    }
    pub fn set_offset(&mut self, samples: usize) {
        self.cursor = samples;
    }
    /// Apply new boundary choices from the next frame on; a take in progress keeps going.
    pub fn tune(&mut self, settings: ListeningSettings) -> Result<(), String> {
        settings.validate()?;
        self.silence_timeout_frames = settings.silence_timeout_ms.div_ceil(20) as usize;
        self.pause_frames = settings.pause_ms.div_ceil(20) as usize;
        self.threshold_db = settings.threshold_db;
        self.min_voiced_frames = settings.min_take_ms.div_ceil(20) as usize;
        self.levels.threshold_db = settings.threshold_db;
        Ok(())
    }
    /// Whether the threshold goes by the room, instead of staying where it was set.
    pub fn follow_room(&mut self, on: bool) {
        self.follows_room = on;
    }
    /// The quieter part of what was heard while nobody was speaking, and as much over it as a voice is.
    fn over_the_room(&self) -> Option<f64> {
        if self.room.len() < ROOM_FRAMES[0] {
            return None;
        }
        let mut heard: Vec<_> = self.room.iter().copied().collect();
        heard.sort_by(f64::total_cmp);
        let quiet = heard[(heard.len() - 1) / 5];
        let [least, most] = POLICY.room_thresholds_db;
        Some((quiet + POLICY.over_the_room_db).clamp(least, most))
    }
    /// What a frame has to be louder than now.
    fn threshold(&self) -> f64 {
        if !self.follows_room {
            return self.threshold_db;
        }
        let room = self.over_the_room().unwrap_or(self.threshold_db);
        if self.clip.is_empty() {
            room
        } else {
            room.max((self.loudest - PAUSE_BELOW_DB).min(POLICY.room_thresholds_db[1]))
        }
    }
    pub fn levels(&self) -> Levels {
        self.levels
    }
    /// Takes that ended with less voiced time than the shortest take allowed.
    pub fn ignored(&self) -> u32 {
        self.ignored
    }
    pub fn silence_expired(&self) -> bool {
        self.silence_expired
    }
    pub fn speaking(&self) -> bool {
        !self.clip.is_empty()
    }
    pub fn push(&mut self, samples: &[f32]) -> Result<Vec<Clip>, String> {
        if samples.iter().any(|s| !s.is_finite()) {
            return Err("Invalid microphone samples.".into());
        }
        self.remainder.extend_from_slice(samples);
        let end = self.remainder.len() / self.width * self.width;
        let frames: Vec<f32> = self.remainder.drain(..end).collect();
        let mut completed = vec![];
        let mut peak = f64::NEG_INFINITY;
        for frame in frames.chunks_exact(self.width) {
            if self.silence_expired {
                break;
            }
            self.cursor += self.width;
            let energy = frame_energy_db(frame.iter().map(|s| f64::from(*s)));
            peak = peak.max(energy);
            let threshold = self.threshold();
            self.levels.threshold_db = threshold;
            self.frames += 1;
            let active = energy > threshold;
            self.silent_frames = if active { 0 } else { self.silent_frames + 1 };
            if self.silent_frames >= self.silence_timeout_frames {
                self.silence_expired = true;
                break;
            }
            if self.clip.is_empty() {
                if energy > -119.0 || self.frames > STARTING_FRAMES {
                    self.room.push_back(energy);
                }
                if self.room.len() > ROOM_FRAMES[1] {
                    self.room.pop_front();
                }
                self.preroll.push_back(frame.to_vec());
                if self.preroll.len() > 10 {
                    self.preroll.pop_front();
                }
                if active {
                    self.onset += 1;
                } else {
                    self.onset = 0;
                }
                // Room noise is learned only while idle and quiet, for display.
                if !active {
                    self.noise.push_back(energy);
                    if self.noise.len() > 100 {
                        self.noise.pop_front();
                    }
                    let mut floor: Vec<_> = self.noise.iter().copied().collect();
                    floor.sort_by(f64::total_cmp);
                    self.levels.noise_floor_db = Some(floor[(floor.len() - 1) / 5]);
                }
                if self.onset >= 6 {
                    self.clip = self.preroll.drain(..).flatten().collect();
                    self.clip_start = self.cursor - self.clip.len();
                    self.voiced = self.onset;
                    self.quiet = 0;
                    self.onset = 0;
                    self.loudest = energy;
                }
            } else {
                self.loudest = self.loudest.max(energy);
                self.clip.extend_from_slice(frame);
                if active {
                    self.voiced += 1;
                    self.quiet = 0;
                } else {
                    self.quiet += 1;
                }
                let longest = self.rate as usize * POLICY.max_take_seconds as usize;
                // Where nobody has set anything, what was said by then is the take. Whatever is said after it is the next one.
                if self.follows_room && self.clip.len() >= longest {
                    completed.extend(self.finish());
                    continue;
                }
                if self.clip.len() > longest {
                    return Err("A take exceeded 30 seconds. Listening stopped; the unfinished take was discarded.".into());
                }
                if self.quiet >= self.pause_frames
                    && let Some(clip) = self.finish()
                {
                    completed.push(clip);
                }
            }
        }
        if peak.is_finite() {
            self.levels.level_db = peak;
        }
        Ok(completed)
    }
    /// End at an explicit Stop: whatever sound is in progress is the take, even
    /// one that has not yet passed onset debounce or the shortest take. Stop is
    /// the learner's own boundary, not a guess from silence.
    pub fn finish_on_stop(&mut self) -> Option<Clip> {
        if self.clip.is_empty() && self.onset > 0 {
            self.clip = self.preroll.drain(..).flatten().collect();
            self.clip_start = self.cursor - self.clip.len();
            self.voiced = self.onset;
            self.quiet = 0;
        }
        self.finish_with(1)
    }
    pub fn finish(&mut self) -> Option<Clip> {
        self.finish_with(self.min_voiced_frames)
    }
    fn finish_with(&mut self, min_voiced_frames: usize) -> Option<Clip> {
        let mut clip = std::mem::take(&mut self.clip);
        // Retain 200 ms of trailing quiet instead of the entire inter-take pause.
        let trim = self.quiet.saturating_sub(10) * self.width;
        clip.truncate(clip.len().saturating_sub(trim));
        let started = !clip.is_empty();
        let valid = self.voiced >= min_voiced_frames;
        if started && !valid {
            self.ignored += 1;
        }
        self.voiced = 0;
        self.quiet = 0;
        self.onset = 0;
        self.preroll.clear();
        (valid && !clip.is_empty()).then(|| Clip {
            start_seconds: self.clip_start as f64 / self.rate as f64,
            end_seconds: (self.clip_start + clip.len()) as f64 / self.rate as f64,
            cut_seconds: self.cursor as f64 / self.rate as f64,
            samples: clip,
        })
    }
}

#[cfg(test)]
#[path = "segmentation_tests.rs"]
mod tests;
