//! Where languages are spoken across the globe, loaded from `content/world/tongues.yaml`.
//! Every language reaches out from centers with decaying strength; where several reach,
//! people speak all of them (at most four, strongest first).
use super::{Result, error};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

const EARTH_KM: f64 = 6371.0;
const RAD: f64 = std::f64::consts::PI / 180.0;
const BESIDE: f64 = 0.38;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct TongueCenter {
    pub lat: f64,
    pub lon: f64,
    pub reach: f64,
    #[serde(default = "default_strength")]
    pub strength: f64,
}

fn default_strength() -> f64 {
    1.0
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Tongue {
    pub id: String,
    pub code: String,
    pub name: String,
    pub own: String,
    pub from: Vec<TongueCenter>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Tongues {
    pub schema_version: u32,
    pub revision: String,
    pub tongues: Vec<Tongue>,
}

fn v3(lat: f64, lon: f64) -> [f64; 3] {
    let cos = (lat * RAD).cos();
    [
        cos * (lon * RAD).cos(),
        (lat * RAD).sin(),
        cos * (lon * RAD).sin(),
    ]
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

impl Tongues {
    pub fn validate(&self) -> Result<()> {
        let base = "world/tongues.yaml";
        if self.schema_version != 1 {
            return Err(error(base, "schema_version", "Expected schema_version 1."));
        }
        if self.revision.trim().is_empty() {
            return Err(error(
                base,
                "empty_revision",
                "Expected non-empty revision.",
            ));
        }
        if self.tongues.is_empty() {
            return Err(error(
                base,
                "empty_tongues",
                "Define at least one language entry.",
            ));
        }
        let mut ids = BTreeSet::new();
        for tongue in &self.tongues {
            let path = format!("{base}#tongues.{}", tongue.id);
            if tongue.id.trim().is_empty() {
                return Err(error(&path, "empty_id", "Tongue id must not be empty."));
            }
            if !ids.insert(tongue.id.as_str()) {
                return Err(error(&path, "duplicate_id", "Duplicate tongue id."));
            }
            if tongue.code.trim().is_empty()
                || tongue.name.trim().is_empty()
                || tongue.own.trim().is_empty()
            {
                return Err(error(
                    &path,
                    "empty_label",
                    "Tongue code, name, and own name must be non-empty.",
                ));
            }
            if tongue.from.is_empty() {
                return Err(error(
                    &path,
                    "empty_centers",
                    "Every tongue must define at least one center.",
                ));
            }
            for center in &tongue.from {
                if !center.lat.is_finite()
                    || !center.lon.is_finite()
                    || !(-90.0..=90.0).contains(&center.lat)
                    || !(-180.0..=180.0).contains(&center.lon)
                {
                    return Err(error(
                        &path,
                        "invalid_coordinates",
                        "Center coordinates must be finite with lat in [-90, 90] and lon in [-180, 180].",
                    ));
                }
                if !center.reach.is_finite() || center.reach <= 0.0 {
                    return Err(error(
                        &path,
                        "invalid_reach",
                        "Center reach must be positive.",
                    ));
                }
                if !center.strength.is_finite()
                    || !(0.0..=1.0).contains(&center.strength)
                    || center.strength == 0.0
                {
                    return Err(error(
                        &path,
                        "invalid_strength",
                        "Center strength must be in (0, 1].",
                    ));
                }
            }
        }
        Ok(())
    }

    /// Languages spoken at `(lat, lon)`, strongest first, at most four.
    /// Where nothing reaches, falls back to the nearest tongue.
    pub fn heard_at(&self, lat: f64, lon: f64) -> Vec<&Tongue> {
        let at = v3(lat, lon);
        let mut all: Vec<(&Tongue, f64)> = Vec::new();
        let mut far: Option<(&Tongue, f64)> = None;

        for tongue in &self.tongues {
            let mut most = 0.0_f64;
            let mut least = f64::INFINITY;
            for h in &tongue.from {
                let d = dot(v3(h.lat, h.lon), at).clamp(-1.0, 1.0);
                let share = d.acos() * EARTH_KM / h.reach;
                if share < 1.0 {
                    let s = h.strength * (1.0 - share * share).powi(2);
                    if s > most {
                        most = s;
                    }
                }
                let scaled = share / h.strength;
                if scaled < least {
                    least = scaled;
                }
            }
            if most > 0.0 {
                all.push((tongue, most));
            }
            let inv = 1.0 / least;
            if far.is_none_or(|(_, best)| inv > best) {
                far = Some((tongue, inv));
            }
        }

        all.sort_by(|a, b| b.1.total_cmp(&a.1));

        let mut seen = BTreeSet::new();
        let mut one: Vec<(&Tongue, f64)> = Vec::new();
        for (tongue, much) in all {
            if seen.insert(tongue.code.as_str()) {
                one.push((tongue, much));
            }
        }

        if let Some((_, top)) = one.first().copied() {
            let floor = top * BESIDE;
            one.into_iter()
                .filter(|(_, much)| *much >= floor)
                .take(4)
                .map(|(tongue, _)| tongue)
                .collect()
        } else {
            far.map(|(tongue, _)| vec![tongue]).unwrap_or_default()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::configuration::Registry;
    use std::path::Path;

    #[derive(Deserialize)]
    struct ParityPoint {
        lat: f64,
        lon: f64,
        codes: Vec<String>,
    }

    #[test]
    fn bundled_tongues_load_and_match_central_america_examples() {
        let registry = Registry::bundled().expect("bundled registry must validate");
        let tongues = registry.tongues();
        assert_eq!(tongues.tongues.len(), 382);

        let copan: Vec<_> = tongues
            .heard_at(14.84, -89.14)
            .into_iter()
            .map(|t| t.code.as_str())
            .collect();
        assert_eq!(copan, vec!["es"]);

        let livingston: Vec<_> = tongues
            .heard_at(15.83, -88.75)
            .into_iter()
            .map(|t| t.own.as_str())
            .collect();
        assert!(livingston.contains(&"Garifuna"));
        assert!(livingston.contains(&"español"));
    }

    #[test]
    fn matches_shared_200_point_parity_fixture() {
        let registry = Registry::bundled().unwrap();
        let tongues = registry.tongues();
        let path =
            Path::new(env!("CARGO_MANIFEST_DIR")).join("../ui/tests/fixtures/tongues-parity.json");
        let raw = std::fs::read_to_string(&path).expect("read tongues parity fixture");
        let points: Vec<ParityPoint> = serde_json::from_str(&raw).expect("parse parity fixture");
        assert_eq!(points.len(), 200);
        for (idx, pt) in points.iter().enumerate() {
            let actual: Vec<String> = tongues
                .heard_at(pt.lat, pt.lon)
                .into_iter()
                .map(|t| t.code.clone())
                .collect();
            assert!(
                !actual.is_empty() && actual.len() <= 4,
                "point {idx} ({}, {}) returned {} tongues",
                pt.lat,
                pt.lon,
                actual.len()
            );
            assert_eq!(
                actual, pt.codes,
                "parity mismatch at point {idx} ({}, {})",
                pt.lat, pt.lon
            );
        }
    }
}
