//! What servers have said about themselves, for a while. That decides whether an answer arrives while it is
//! written and which version of a decision model is asked, so it has to be known before every text request. A
//! message with all its help brings about nine of them. Asking each time is a round trip before each,
//! and a server answers such questions thirty times a minute at most.
use super::{
    grouped::{self, Protocol},
    text_request::TextRequest,
};
use crate::model::Result;
use std::{
    collections::BTreeMap,
    sync::{Mutex, PoisonError},
    time::{Duration, Instant},
};

/// A server that has been updated is noticed after this long.
const KNOWN_FOR: Duration = Duration::from_secs(300);

#[derive(Default)]
pub struct Servers(Mutex<BTreeMap<String, (Instant, Protocol)>>);

impl Servers {
    fn known(&self) -> std::sync::MutexGuard<'_, BTreeMap<String, (Instant, Protocol)>> {
        // Whatever is in it is whole, or not in it.
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Synchronously return a cached protocol entry when it is still fresh,
    /// avoiding an async boundary and redundant re-authorization locks.
    pub fn cached_protocol(&self, url: &str) -> Option<Protocol> {
        let remembers = !cfg!(feature = "workflow-capture");
        if !remembers {
            return None;
        }
        self.known()
            .get(url)
            .filter(|(asked, _)| asked.elapsed() < KNOWN_FOR)
            .map(|(_, said)| said.clone())
    }

    /// What the server of this request says about itself. It is asked, unless it has said so a moment ago.
    pub async fn protocol(
        &self,
        client: &reqwest::Client,
        key: &str,
        request: &TextRequest,
    ) -> Result<Protocol> {
        // A recording has every request in it, and is played again one by one.
        let url = &request.target.url;
        if let Some(said) = self.cached_protocol(url) {
            return Ok(said);
        }
        let said = grouped::protocol(client, key, request).await?;
        // A server that did not want to answer has said nothing about itself.
        if said.deltas {
            let known = (Instant::now(), said.clone());
            self.known().insert(url.clone(), known);
        }
        Ok(said)
    }

    /// Something has gone wrong with a request, so every server is asked again before the next one.
    pub fn forget(&self) {
        self.known().clear();
    }
}

#[cfg(all(test, not(feature = "workflow-capture")))]
mod tests {
    use super::*;
    use std::sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    };
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    /// A server that turns the first ones away, and counts how often it was asked.
    async fn server(turns_away: usize) -> (TextRequest, Arc<AtomicUsize>) {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}/v1/operations", listener.local_addr().unwrap());
        let asked = Arc::new(AtomicUsize::new(0));
        let count = asked.clone();
        tokio::spawn(async move {
            while let Ok((mut socket, _)) = listener.accept().await {
                let nth = count.fetch_add(1, Ordering::SeqCst);
                let _ = socket.read(&mut [0; 4096]).await;
                let status = if nth < turns_away {
                    "429 Too Many Requests"
                } else {
                    "200 OK"
                };
                let body =
                    r#"{"operations_versions":[3],"decisions":{"models":["typesafe/jev-1.16"]}}"#;
                let answer = format!(
                    "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                );
                let _ = socket.write_all(answer.as_bytes()).await;
            }
        });
        let request = TextRequest {
            decisions: None,
            temperature: 0.0,
            target: crate::ai::connections::access::ResolvedTarget {
                audio_resolution: None,
                route: crate::model::ConnectionRoute::Custom,
                revision: 1,
                url,
                model: "m".into(),
                credential: None,
            },
            attempt: "a".into(),
            operation: "one".into(),
            credential: String::new(),
            model: "m".into(),
            route: crate::model::ConnectionRoute::Custom,
            install_id: "install".into(),
            messages: vec![],
        };
        (request, asked)
    }

    #[tokio::test]
    async fn a_server_is_asked_about_itself_once_in_a_while_and_after_a_failure() {
        let (request, asked) = server(0).await;
        let (servers, client) = (Servers::default(), reqwest::Client::new());
        for _ in 0..9 {
            let said = servers.protocol(&client, "", &request).await.unwrap();
            assert_eq!(said.decisions, ["typesafe/jev-1.16"]);
        }
        assert_eq!(asked.load(Ordering::SeqCst), 1);
        servers.forget();
        servers.protocol(&client, "", &request).await.unwrap();
        assert_eq!(asked.load(Ordering::SeqCst), 2);
        // Another server has said nothing yet.
        let (other, asked) = server(0).await;
        servers.protocol(&client, "", &other).await.unwrap();
        assert_eq!(asked.load(Ordering::SeqCst), 1);
    }

    #[tokio::test]
    async fn what_a_server_did_not_say_is_not_remembered() {
        let (request, asked) = server(1).await;
        let (servers, client) = (Servers::default(), reqwest::Client::new());
        let said = servers.protocol(&client, "", &request).await.unwrap();
        assert_eq!(said, Protocol::default());
        assert!(
            servers
                .protocol(&client, "", &request)
                .await
                .unwrap()
                .deltas
        );
        assert_eq!(asked.load(Ordering::SeqCst), 2);
    }
}
