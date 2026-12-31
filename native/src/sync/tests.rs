//! Local HTTP Google Drive fake and end-to-end sync engine tests.
use super::drive::DriveClient;
use super::engine::{self, SyncConfig};
use crate::storage::device;
use crate::storage::store::{SCHEMA_VERSION, Store};
use rusqlite::params;
use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

#[derive(Clone, Default)]
struct FakeDriveState {
    files: BTreeMap<String, StoredFile>,
    next_id: u32,
    force_status: Option<(u16, String)>,
    date_header: Option<String>,
    truncate_list: bool,
    writes: u32,
}

#[derive(Clone)]
struct StoredFile {
    id: String,
    name: String,
    properties: BTreeMap<String, String>,
    bytes: Vec<u8>,
}

async fn spawn_fake_drive(state: Arc<Mutex<FakeDriveState>>) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        while let Ok((mut stream, _)) = listener.accept().await {
            let state = state.clone();
            tokio::spawn(async move {
                let mut raw = Vec::new();
                let mut buf = [0u8; 8192];
                let mut header_end = None;
                let mut content_len = 0usize;
                loop {
                    let n = stream.read(&mut buf).await.unwrap_or(0);
                    if n == 0 {
                        break;
                    }
                    raw.extend_from_slice(&buf[..n]);
                    if header_end.is_none()
                        && let Some(pos) = raw.windows(4).position(|w| w == b"\r\n\r\n")
                    {
                        header_end = Some(pos + 4);
                        let hdr = String::from_utf8_lossy(&raw[..pos]);
                        for line in hdr.lines() {
                            if let Some((k, v)) = line.split_once(':')
                                && k.trim().eq_ignore_ascii_case("content-length")
                            {
                                content_len = v.trim().parse().unwrap_or(0);
                            }
                        }
                    }
                    if let Some(end) = header_end
                        && raw.len() >= end + content_len
                    {
                        break;
                    }
                }
                let Some(end) = header_end else { return };
                let hdr_text = String::from_utf8_lossy(&raw[..end - 4]);
                let mut first = hdr_text.lines().next().unwrap_or("").split_whitespace();
                let method = first.next().unwrap_or("");
                let target = first.next().unwrap_or("");
                let body = &raw[end..(end + content_len).min(raw.len())];

                let (status, ctype, resp_body, date_hdr) = {
                    let mut st = state.lock().unwrap();
                    let date = st
                        .date_header
                        .clone()
                        .unwrap_or_else(|| httpdate::fmt_http_date(std::time::SystemTime::now()));
                    if let Some((code, msg)) = st.force_status.clone() {
                        (code, "application/json", msg.into_bytes(), date)
                    } else if method == "GET" && target.starts_with("/drive/v3/files?") {
                        if st.truncate_list {
                            (200, "application/json", b"{\"files\":[".to_vec(), date)
                        } else {
                            let items: Vec<_> = st
                                .files
                                .values()
                                .map(|f| {
                                    serde_json::json!({
                                        "id": f.id,
                                        "name": f.name,
                                        "appProperties": f.properties,
                                    })
                                })
                                .collect();
                            let json =
                                serde_json::to_vec(&serde_json::json!({ "files": items })).unwrap();
                            (200, "application/json", json, date)
                        }
                    } else if method == "GET" && target.starts_with("/drive/v3/files/") {
                        let id = target
                            .trim_start_matches("/drive/v3/files/")
                            .split('?')
                            .next()
                            .unwrap_or("");
                        if let Some(f) = st.files.get(id) {
                            (200, "application/octet-stream", f.bytes.clone(), date)
                        } else {
                            (404, "application/json", b"{}".to_vec(), date)
                        }
                    } else if (method == "POST" || method == "PATCH")
                        && target.starts_with("/upload/drive/v3/files")
                    {
                        let boundary = hdr_text
                            .lines()
                            .find_map(|l| {
                                let (k, v) = l.split_once(':')?;
                                if k.trim().eq_ignore_ascii_case("content-type") {
                                    v.split("boundary=").nth(1).map(|s| s.trim().to_owned())
                                } else {
                                    None
                                }
                            })
                            .unwrap_or_default();
                        let delim = format!("--{boundary}").into_bytes();
                        let parts = split_multipart(body, &delim);
                        let meta: serde_json::Value = serde_json::from_slice(&parts[0]).unwrap();
                        let file_bytes = parts[1].clone();
                        let name = meta["name"].as_str().unwrap_or("").to_owned();
                        let props: BTreeMap<String, String> =
                            serde_json::from_value(meta["appProperties"].clone())
                                .unwrap_or_default();
                        let id = if method == "PATCH" {
                            target
                                .trim_start_matches("/upload/drive/v3/files/")
                                .split('?')
                                .next()
                                .unwrap_or("")
                                .to_owned()
                        } else {
                            st.next_id += 1;
                            format!("drv-{}", st.next_id)
                        };
                        st.writes += 1;
                        st.files.insert(
                            id.clone(),
                            StoredFile {
                                id: id.clone(),
                                name,
                                properties: props,
                                bytes: file_bytes,
                            },
                        );
                        (
                            200,
                            "application/json",
                            serde_json::to_vec(&serde_json::json!({ "id": id })).unwrap(),
                            date,
                        )
                    } else if method == "DELETE" && target.starts_with("/drive/v3/files/") {
                        let id = target
                            .trim_start_matches("/drive/v3/files/")
                            .split('?')
                            .next()
                            .unwrap_or("");
                        st.files.remove(id);
                        (204, "text/plain", Vec::new(), date)
                    } else {
                        (404, "text/plain", Vec::new(), date)
                    }
                };

                let head = format!(
                    "HTTP/1.1 {status} OK\r\nContent-Type: {ctype}\r\nDate: {date_hdr}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                    resp_body.len()
                );
                let _ = stream.write_all(head.as_bytes()).await;
                let _ = stream.write_all(&resp_body).await;
            });
        }
    });
    format!("http://{addr}")
}

fn split_multipart(body: &[u8], delim: &[u8]) -> Vec<Vec<u8>> {
    let mut parts = Vec::new();
    let mut i = 0;
    let mut starts = Vec::new();
    while i + delim.len() <= body.len() {
        if &body[i..i + delim.len()] == delim {
            starts.push(i);
            i += delim.len();
        } else {
            i += 1;
        }
    }
    for w in starts.windows(2) {
        let slice = &body[w[0] + delim.len()..w[1]];
        if let Some(pos) = slice.windows(4).position(|x| x == b"\r\n\r\n") {
            let mut content = &slice[pos + 4..];
            if content.ends_with(b"\r\n") {
                content = &content[..content.len() - 2];
            }
            parts.push(content.to_vec());
        }
    }
    parts
}

#[tokio::test]
async fn drive_client_handles_crud_and_failure_modes() {
    let state = Arc::new(Mutex::new(FakeDriveState::default()));
    let origin = spawn_fake_drive(state.clone()).await;
    let client = DriveClient::with_origin(&origin).unwrap();

    let mut props = BTreeMap::new();
    props.insert("save".into(), "s1".into());
    let id = client
        .write("tok", None, "s1.d1.now", &props, b"hello".to_vec())
        .await
        .unwrap();
    let (listed, _) = client.list("tok").await.unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].id, id);
    assert_eq!(client.read("tok", &id).await.unwrap(), b"hello");

    // Update in place
    let id2 = client
        .write("tok", Some(&id), "s1.d1.now", &props, b"updated".to_vec())
        .await
        .unwrap();
    assert_eq!(id2, id);
    assert_eq!(client.read("tok", &id).await.unwrap(), b"updated");

    // Delete
    client.delete("tok", &id).await.unwrap();
    assert!(client.list("tok").await.unwrap().0.is_empty());

    // Drive full
    state.lock().unwrap().force_status = Some((
        403,
        r#"{"error":{"errors":[{"reason":"storageQuotaExceeded"}]}}"#.into(),
    ));
    let full = client.list("tok").await.unwrap_err();
    assert!(full.message.contains("full"));

    // Access not configured (Drive API disabled in GCP)
    state.lock().unwrap().force_status = Some((
        403,
        r#"{"error":{"errors":[{"reason":"accessNotConfigured"}]}}"#.into(),
    ));
    let disabled = client.list("tok").await.unwrap_err();
    assert!(disabled.message.contains("not enabled"));
    assert_eq!(
        disabled.diagnostics.as_ref().unwrap()["reason"],
        "accessNotConfigured"
    );

    // Access revoked (401)
    state.lock().unwrap().force_status = Some((401, "{}".into()));
    let rev = client.list("tok").await.unwrap_err();
    assert!(rev.message.contains("Connect Google Drive again"));
    assert_eq!(rev.diagnostics.as_ref().unwrap()["status"], 401);

    // Truncated answer
    state.lock().unwrap().force_status = None;
    state.lock().unwrap().truncate_list = true;
    assert!(client.list("tok").await.is_err());

    // Unreachable network
    let dead = DriveClient::with_origin("http://127.0.0.1:1").unwrap();
    let net = dead.list("tok").await.unwrap_err();
    assert!(net.message.contains("cannot be reached"));
}

#[tokio::test]
async fn two_apps_and_a_pretended_drive_nothing_sent_twice_and_join_sends_nothing() {
    let state = Arc::new(Mutex::new(FakeDriveState::default()));
    let origin = spawn_fake_drive(state.clone()).await;
    let client = DriveClient::with_origin(&origin).unwrap();
    let key = [9u8; 32];

    let dir_a = tempfile::tempdir().unwrap();
    let dir_b = tempfile::tempdir().unwrap();
    let mut store_a = Store::open(&dir_a.path().join("a.sqlite3")).unwrap();
    store_a.prepare_chat().unwrap();
    let mut store_b = Store::open(&dir_b.path().join("b.sqlite3")).unwrap();
    store_b.prepare_chat().unwrap();

    // Device A adds a saved topic and syncs.
    store_a
        .connection
        .execute(
            "INSERT INTO saved_topics(id, text) VALUES('t1', 'Café')",
            [],
        )
        .unwrap();
    let mut cfg_a = SyncConfig::default_for("shared-save-1");
    cfg_a.enabled = true;
    let out1 = engine::sync_once(
        &client,
        "tok",
        &key,
        dir_a.path(),
        dir_a.path(),
        "Main",
        &mut cfg_a,
        &mut store_a,
    )
    .await
    .unwrap();
    assert!(out1.uploaded_parts >= 1);
    let writes_after_a = state.lock().unwrap().writes;

    // Syncing A again with no changes sends nothing (`nothing_is_sent_twice`).
    let out2 = engine::sync_once(
        &client,
        "tok",
        &key,
        dir_a.path(),
        dir_a.path(),
        "Main",
        &mut cfg_a,
        &mut store_a,
    )
    .await
    .unwrap();
    assert_eq!(out2.uploaded_parts, 0);
    assert_eq!(state.lock().unwrap().writes, writes_after_a);

    // Device B joins the same shared_id — downloads A's data and sends NOTHING (`a_join_sends_nothing`).
    let mut cfg_b = SyncConfig::default_for("shared-save-1");
    cfg_b.enabled = true;
    let out_b = engine::sync_once(
        &client,
        "tok",
        &key,
        dir_b.path(),
        dir_b.path(),
        "Phone",
        &mut cfg_b,
        &mut store_b,
    )
    .await
    .unwrap();
    assert!(out_b.downloaded_parts >= 1);
    assert_eq!(out_b.uploaded_parts, 0);
    let topics_b: Vec<String> = store_b
        .connection
        .prepare("SELECT text FROM saved_topics")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap();
    assert_eq!(topics_b, ["Café"]);

    // Device B makes a new change and syncs -> Device A pulls it!
    store_b
        .connection
        .execute(
            "INSERT INTO saved_topics(id, text) VALUES('t2', 'Bakery')",
            [],
        )
        .unwrap();
    let out_b2 = engine::sync_once(
        &client,
        "tok",
        &key,
        dir_b.path(),
        dir_b.path(),
        "Phone",
        &mut cfg_b,
        &mut store_b,
    )
    .await
    .unwrap();
    assert!(out_b2.uploaded_parts >= 1);

    let out_a3 = engine::sync_once(
        &client,
        "tok",
        &key,
        dir_a.path(),
        dir_a.path(),
        "Main",
        &mut cfg_a,
        &mut store_a,
    )
    .await
    .unwrap();
    assert!(out_a3.downloaded_parts >= 1);
    // Pulling B's change into A when A has no unsent local edits must not re-upload A's files.
    assert_eq!(out_a3.uploaded_parts, 0);
    let topics_a: Vec<String> = store_a
        .connection
        .prepare("SELECT text FROM saved_topics ORDER BY text")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap();
    assert_eq!(topics_a, ["Bakery", "Café"]);
}

#[tokio::test]
async fn a_copied_app_takes_a_new_id_and_newer_format_and_bad_clock_are_handled() {
    let state = Arc::new(Mutex::new(FakeDriveState::default()));
    let origin = spawn_fake_drive(state.clone()).await;
    let client = DriveClient::with_origin(&origin).unwrap();
    let key = [11u8; 32];

    let dir = tempfile::tempdir().unwrap();
    let mut store = Store::open(&dir.path().join("c.sqlite3")).unwrap();
    store.prepare_chat().unwrap();
    let orig_dev = device::load_or_init(dir.path()).unwrap();

    // Pretend another copy of the app with the SAME device id uploaded a valid encrypted file with a different fingerprint.
    let clone_name = format!("shared-c.{orig_dev}.now");
    let clone_plain = crate::storage::join::small::write(
        &store,
        &crate::storage::join::small::Part::Now,
        &orig_dev,
        "Clone",
    )
    .unwrap();
    let clone_sealed = super::lock::seal(&key, &clone_name, &clone_plain).unwrap();
    // Give this device its own local news so it uploads under the rotated device ID.
    store
        .connection
        .execute(
            "INSERT INTO saved_topics(id, text) VALUES('t-local', 'Station')",
            [],
        )
        .unwrap();
    let mut props = BTreeMap::new();
    props.insert("save".into(), "shared-c".into());
    props.insert("device".into(), orig_dev.clone());
    props.insert("kind".into(), "windows".into());
    props.insert("part".into(), "now".into());
    props.insert("fingerprint".into(), "different-fp-from-clone".into());
    props.insert("format".into(), SCHEMA_VERSION.to_string());
    props.insert("time".into(), "1700000000000".into());
    state.lock().unwrap().files.insert(
        "clone-1".into(),
        StoredFile {
            id: "clone-1".into(),
            name: clone_name,
            properties: props,
            bytes: clone_sealed,
        },
    );

    // Also add a file from another device with a newer format version.
    let mut newer_props = BTreeMap::new();
    newer_props.insert("save".into(), "shared-c".into());
    newer_props.insert("device".into(), uuid::Uuid::new_v4().to_string());
    newer_props.insert("part".into(), "now".into());
    newer_props.insert("fingerprint".into(), "newer-fp".into());
    newer_props.insert("format".into(), (SCHEMA_VERSION + 1).to_string());
    state.lock().unwrap().files.insert(
        "newer-1".into(),
        StoredFile {
            id: "newer-1".into(),
            name: "shared-c.other.now".into(),
            properties: newer_props,
            bytes: vec![1, 2, 3],
        },
    );

    let mut cfg = SyncConfig::default_for("shared-c");
    cfg.enabled = true;
    let out = engine::sync_once(
        &client,
        "tok",
        &key,
        dir.path(),
        dir.path(),
        "Main",
        &mut cfg,
        &mut store,
    )
    .await
    .unwrap();
    // Device rotated its own ID AND flagged needs_update while still uploading its own news!
    let rotated = device::load_or_init(dir.path()).unwrap();
    assert_ne!(rotated, orig_dev);
    assert!(out.needs_update);
    assert!(out.uploaded_parts >= 1);

    // Bad clock (off by 2 days) refuses sync.
    let old_time = std::time::SystemTime::now() - std::time::Duration::from_secs(2 * 86_400);
    state.lock().unwrap().date_header = Some(httpdate::fmt_http_date(old_time));
    let err = engine::sync_once(
        &client,
        "tok",
        &key,
        dir.path(),
        dir.path(),
        "Main",
        &mut cfg,
        &mut store,
    )
    .await
    .err()
    .unwrap();
    assert!(err.message.contains("clock"));
    let _ = params![1];
}
