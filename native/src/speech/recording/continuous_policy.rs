//! Versioned bounds shared by native capture and its controls.
use serde::{Deserialize, Serialize};
use ts_rs::TS;
/// Microphone ownership is independent of how clips are made.
#[derive(Clone, Copy, Debug, Default, PartialEq, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub enum ListeningMode {
    #[default]
    Auto,
    /// Ends by itself at a pause as `Auto` does, and the microphone is off after the first take. Nobody sets a threshold for
    /// it: that goes by the room.
    Once,
    Monitor,
    Manual,
}
impl ListeningMode {
    /// Whether pauses make the takes, and not a press.
    pub fn by_pauses(self) -> bool {
        matches!(self, Self::Auto | Self::Once)
    }
}
#[derive(Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct ContinuousRecordingPolicy {
    pub version: u32,
    pub pause_options_ms: [u32; 5],
    pub default_pause_ms: u32,
    /// The longest one that can be asked for. Whoever says something from memory thinks longer than whoever repeats it.
    pub longest_pause_ms: u32,
    pub silence_timeout_options_ms: [u32; 5],
    pub default_silence_timeout_ms: u32,
    /// The level (dBFS) a frame must exceed to count as speech. The learner sets
    /// it directly; it does not follow the measured room noise, so it stays where
    /// it was put while listening.
    pub min_threshold_db: f64,
    pub max_threshold_db: f64,
    pub default_threshold_db: f64,
    /// Where nobody sets the level it goes by the room. Whoever speaks is so far over what is heard there otherwise,
    /// whether the microphone is a weak one or the room is full of people, and within these bounds.
    pub over_the_room_db: f64,
    pub room_thresholds_db: [f64; 2],
    /// Voiced time a take needs before it is kept; shorter bursts are ignored.
    pub min_take_options_ms: [u32; 4],
    pub default_min_take_ms: u32,
    pub max_pending_takes: u32,
    pub max_take_seconds: u32,
    pub max_session_seconds: u32,
    pub max_takes: u32,
}
pub const POLICY: ContinuousRecordingPolicy = ContinuousRecordingPolicy {
    version: 5,
    pause_options_ms: [600, 1000, 1500, 2000, 2500],
    default_pause_ms: 1000,
    longest_pause_ms: 6000,
    silence_timeout_options_ms: [5000, 10000, 15000, 30000, 60000],
    default_silence_timeout_ms: 10000,
    min_threshold_db: -80.0,
    max_threshold_db: -10.0,
    default_threshold_db: -45.0,
    over_the_room_db: 12.0,
    room_thresholds_db: [-60.0, -32.0],
    min_take_options_ms: [160, 300, 600, 1000],
    default_min_take_ms: 300,
    max_pending_takes: 3,
    max_take_seconds: 30,
    max_session_seconds: 600,
    max_takes: 100,
};

/// The learner's boundary choices for one listening run. They can change while
/// listening; each change applies from the next analysed frame.
#[derive(Clone, Copy, Debug, PartialEq, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct ListeningSettings {
    pub pause_ms: u32,
    pub silence_timeout_ms: u32,
    pub threshold_db: f64,
    pub min_take_ms: u32,
}
impl ListeningSettings {
    pub fn validate(&self) -> Result<(), String> {
        if !(POLICY.pause_options_ms[0]..=POLICY.longest_pause_ms).contains(&self.pause_ms) {
            return Err("Choose a pause between 600 and 6000 milliseconds.".into());
        }
        if !self.threshold_db.is_finite()
            || !(POLICY.min_threshold_db..=POLICY.max_threshold_db).contains(&self.threshold_db)
        {
            return Err("Choose a threshold between -80 and -10 dBFS.".into());
        }
        if !(POLICY.min_take_options_ms[0]..=POLICY.min_take_options_ms[3])
            .contains(&self.min_take_ms)
        {
            return Err("Choose a shortest take between 160 and 1000 milliseconds.".into());
        }
        if !(POLICY.silence_timeout_options_ms[0]..=POLICY.silence_timeout_options_ms[4])
            .contains(&self.silence_timeout_ms)
        {
            return Err("Choose a silence timeout between 5 and 60 seconds.".into());
        }
        Ok(())
    }
}
