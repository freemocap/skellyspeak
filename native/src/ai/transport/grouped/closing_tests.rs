//! The answer is there when the group is complete. What the server does after that is waited for by nobody.
use super::{delta_tests::dispatch, *};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
    sync::oneshot,
};

/// Answers one group, and ends its response only once it is told to. Says afterwards whether anybody was still there.
async fn server(
    listener: TcpListener,
    trailing: &'static str,
    may_end: oneshot::Receiver<()>,
) -> bool {
    let (mut socket, _) = listener.accept().await.unwrap();
    let mut asked = vec![0; 65536];
    let mut length = 0;
    let payload: serde_json::Value = loop {
        length += socket.read(&mut asked[length..]).await.unwrap();
        let body = asked[..length].windows(4).position(|w| w == b"\r\n\r\n");
        if let Some(payload) =
            body.and_then(|at| serde_json::from_slice(&asked[at + 4..length]).ok())
        {
            break payload;
        }
    };
    let item = &payload["items"][0];
    let lines = [
        serde_json::json!({"type":"result","operation_id":item["operation_id"],"attempt_id":item["attempt_id"],
            "response":{"id":"p","model":"m","choices":[{"finish_reason":"stop","message":{"content":"¡Hola!"}}]}}),
        serde_json::json!({"type":"complete","count":1}),
    ]
    .iter()
    .map(|event| format!("{event}\n"))
    .collect::<String>()
        + trailing;
    let head = "HTTP/1.1 200 OK\r\nContent-Type: application/x-ndjson\r\nServer-Timing: ledger;dur=41\r\nTransfer-Encoding: chunked\r\n\r\n";
    socket
        .write_all(format!("{head}{:x}\r\n{lines}\r\n", lines.len()).as_bytes())
        .await
        .unwrap();
    let _ = may_end.await;
    let mut rest = [0];
    let gone =
        tokio::time::timeout(std::time::Duration::from_millis(50), socket.read(&mut rest)).await;
    socket.write_all(b"0\r\n\r\n").await.is_ok() && gone.is_err()
}

#[tokio::test]
async fn the_answer_is_taken_while_the_server_still_closes_its_books() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/v1/operations", listener.local_addr().unwrap());
    let (end, may_end) = oneshot::channel();
    let server = tokio::spawn(server(listener, "", may_end));
    let mut answers = Vec::new();
    tokio::time::timeout(
        std::time::Duration::from_secs(5),
        request(
            &reqwest::Client::new(),
            "",
            &[dispatch(url)],
            |_, result| {
                answers.push(result?);
                Ok(())
            },
        ),
    )
    .await
    .expect("nobody waits for the end of the response")
    .unwrap();
    assert_eq!(answers[0].text, "¡Hola!");
    let timing = &answers[0].diagnostics.as_ref().unwrap()["timing"];
    assert_eq!(timing["ledger_ms"], 41);
    assert!(timing["answered_ms"].is_u64());
    end.send(()).unwrap();
    assert!(
        server.await.unwrap(),
        "the connection stays open for as long as the server needs it"
    );
}

#[tokio::test]
async fn an_answer_after_the_last_one_is_still_a_fault() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/v1/operations", listener.local_addr().unwrap());
    let (_end, may_end) = oneshot::channel();
    tokio::spawn(server(listener, "{}\n", may_end));
    let error = request(&reqwest::Client::new(), "", &[dispatch(url)], |_, _| Ok(()))
        .await
        .unwrap_err();
    assert_eq!(error.code, ErrorCode::UnknownOutcome);
}
