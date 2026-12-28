//! How long a request takes as the app sees it, and what the server says it needed for itself. That stays with the answer
//! or the failure, so that a slow one can be explained afterwards. Times only, and nothing of what was asked or answered.
use reqwest::header::HeaderMap;
use serde_json::{Value, json};
use std::time::Instant;

pub(super) struct Timing {
    started: Instant,
    headers_ms: Option<u64>,
    ledger_ms: Option<u64>,
}

impl Timing {
    pub(super) fn start() -> Self {
        Self {
            started: Instant::now(),
            headers_ms: None,
            ledger_ms: None,
        }
    }

    fn elapsed(&self) -> u64 {
        self.started
            .elapsed()
            .as_millis()
            .try_into()
            .unwrap_or(u64::MAX)
    }

    /// The server has let the request in, and asks the AI from now on.
    pub(super) fn admitted(&mut self, headers: &HeaderMap) {
        self.headers_ms = Some(self.elapsed());
        self.ledger_ms = stage(headers, "ledger");
    }

    /// Adds the times up to now to what is known about an outcome.
    pub(super) fn note(&self, known: &mut Option<Value>) {
        let times = json!({
            "headers_ms": self.headers_ms,
            "ledger_ms": self.ledger_ms,
            "answered_ms": self.elapsed(),
        });
        if let Value::Object(known) = known.get_or_insert_with(|| json!({})) {
            known.insert("timing".into(), times);
        }
    }
}

/// How long one stage took by the server's own account (the `Server-Timing` header), in whole milliseconds.
fn stage(headers: &HeaderMap, name: &str) -> Option<u64> {
    let stages = headers.get("server-timing")?.to_str().ok()?;
    let mut parts = stages
        .split(',')
        .map(|one| one.trim().split(';').map(str::trim))
        .find_map(|mut parts| (parts.next() == Some(name)).then_some(parts))?;
    let took: f64 = parts
        .find_map(|part| part.strip_prefix("dur="))?
        .parse()
        .ok()?;
    (took.is_finite() && took >= 0.0).then_some(took as u64)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn headers(value: &'static str) -> HeaderMap {
        HeaderMap::from_iter([(
            reqwest::header::HeaderName::from_static("server-timing"),
            reqwest::header::HeaderValue::from_static(value),
        )])
    }

    #[test]
    fn only_the_named_stage_counts_and_only_if_it_has_a_time() {
        assert_eq!(stage(&headers("ledger;dur=41"), "ledger"), Some(41));
        assert_eq!(
            stage(&headers("edge;dur=3, ledger;desc=\"x\";dur=12.7"), "ledger"),
            Some(12)
        );
        for missing in [
            "ledger",
            "ledger;dur=",
            "ledger;dur=-1",
            "ledgers;dur=4",
            "",
        ] {
            assert_eq!(stage(&headers(missing), "ledger"), None, "{missing}");
        }
        assert_eq!(stage(&HeaderMap::new(), "ledger"), None);
    }

    #[test]
    fn times_are_added_to_what_is_known_and_replace_nothing() {
        let mut timing = Timing::start();
        timing.admitted(&headers("ledger;dur=41"));
        let mut known = Some(json!({"http": {"status": 200}}));
        timing.note(&mut known);
        let known = known.unwrap();
        assert_eq!(known["http"]["status"], 200);
        assert_eq!(known["timing"]["ledger_ms"], 41);
        assert!(known["timing"]["answered_ms"].as_u64() >= known["timing"]["headers_ms"].as_u64());
        let mut nothing = None;
        Timing::start().note(&mut nothing);
        assert!(nothing.unwrap()["timing"]["headers_ms"].is_null());
    }
}
