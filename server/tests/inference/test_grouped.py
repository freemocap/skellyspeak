"""Grouped HTTP execution uses independent claims, accounting and outcomes."""
from __future__ import annotations

import asyncio
import json
import re
import threading
import time
from functools import partial

import anyio

import httpx
import pytest
from starlette.requests import ClientDisconnect

import server.app.inference.grouped as grouped
from server.app.inference.voices import VOICES
import server.app.main as main
import server.app.admission.entry as entry
from server.tests.accounting.test_budget import ledger
from server.tests.inference.test_proxy import proxy, upstream
from server.tests.inference.test_contracts import structured_format


def envelope(count: int = 2) -> dict:
    return {"version": 3, "items": [{
        "operation_id": f"{i:032x}", "attempt_id": f"{int(time.time())}-{i:032x}",
        "request": {"model": "google/gemini-2.5-flash", "messages": [{"role": "user", "content": f"hello {i}"}]},
    } for i in range(count)]}


def enter(db, items: list[grouped.Item]) -> tuple[main.quota.Principal, list[entry.Place]]:
    """The places that the route opens before a group can begin."""
    db.store.setdefault("users/learner", {"token_version": 0})
    return entry.enter(db, user_id="learner", token_version=0, default_limit=500_000, global_limit=2_000_000,
                       attempts=[main._attempt(item) for item in items])


@pytest.mark.asyncio
async def test_group_forwards_structured_contract_and_retains_completion_metadata(proxy, monkeypatch):
    sent = []
    def respond(request: httpx.Request) -> httpx.Response:
        sent.append(json.loads(request.content))
        return httpx.Response(200, json={"id": "generation", "model": "google/gemini-2.5-flash",
            "choices": [{"finish_reason": "stop", "message": {"content": '{"spans":[]}'}}],
            "usage": {"cost": 0.00001, "prompt_tokens": 4, "completion_tokens": 3, "total_tokens": 7}})
    upstream(monkeypatch, respond)
    request = envelope(1)
    request["items"][0]["request"]["response_format"] = structured_format()
    response = await proxy.post("/v1/operations", json=request)
    assert response.status_code == 200
    events = [json.loads(line) for line in response.text.splitlines()]
    assert [event["type"] for event in events] == ["result", "complete"]
    assert len(sent) == 1
    assert sent[0]["response_format"] == structured_format()
    assert sent[0]["provider"]["allow_fallbacks"] is False
    assert sent[0]["provider"]["require_parameters"] is True
    assert events[0]["response"]["choices"][0]["finish_reason"] == "stop"
    assert events[0]["response"]["choices"][0]["message"]["content"] == '{"spans":[]}'
    assert events[0]["response"]["usage"]["completion_tokens"] == 3


@pytest.mark.asyncio
async def test_assistant_first_history_reaches_upstream_and_results_keep_identity(ledger, proxy, monkeypatch):
    conversation = [
        {"role": "system", "content": "Converse naturally in Spanish."},
        {"role": "assistant", "content": "Hola. ¿Te gusta la música?"},
        {"role": "user", "content": "No, no me gusta música."},
    ]
    helper = [
        {"role": "system", "content": "Return a JSON description of the supplied word."},
        {"role": "user", "content": "árbol"},
    ]
    release_conversation = asyncio.Event()
    sent = []

    async def respond(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        sent.append(body)
        if body["messages"] == conversation:
            await release_conversation.wait()
            text, identity = "¿Qué prefieres hacer?", "conversation-generation"
        else:
            assert body["messages"] == helper
            text, identity = '{"spans":[]}', "helper-generation"
        return httpx.Response(200, json={"id": identity, "model": "google/gemini-2.5-flash",
            "choices": [{"finish_reason": "stop", "message": {"content": text}}],
            "usage": {"cost": 0.00001, "prompt_tokens": 4, "completion_tokens": 3, "total_tokens": 7}})

    upstream(monkeypatch, respond)
    request = envelope()
    request["items"][0]["request"]["messages"] = conversation
    request["items"][1]["request"]["messages"] = helper
    request["items"][1]["request"]["response_format"] = structured_format()
    items = grouped.parse(request, max_tokens=100)
    who, places = enter(ledger, items)
    # Use the route's actual upstream executor; hold the first completion until
    # the second result is observed, without timing sleeps or real inference.
    monkeypatch.setattr(main, "db", ledger)
    stream = grouped.results(items, places, execute=partial(main.execute_grouped_item, who=who))
    try:
        first = json.loads(await anext(stream))
    finally:
        release_conversation.set()
    rest = [json.loads(line) async for line in stream]
    assert first["type"] == "result"
    assert (first["operation_id"], first["attempt_id"]) == (items[1].operation_id, items[1].attempt_id)
    assert first["response"]["id"] == "helper-generation"
    assert first["response"]["choices"][0]["message"]["content"] == '{"spans":[]}'
    assert rest[-1] == {"type": "complete", "count": 2}
    assert len(rest) == 2
    assert (rest[0]["operation_id"], rest[0]["attempt_id"]) == (items[0].operation_id, items[0].attempt_id)
    assert rest[0]["response"]["id"] == "conversation-generation"
    assert rest[0]["response"]["choices"][0]["message"]["content"] == "¿Qué prefieres hacer?"
    assert len(sent) == 2
    by_kind = {"helper" if "response_format" in body else "conversation": body for body in sent}
    assert by_kind["conversation"]["messages"] == conversation
    assert by_kind["helper"]["messages"] == helper
    assert by_kind["helper"]["response_format"] == structured_format()


@pytest.mark.asyncio
async def test_invalid_structured_item_prevents_all_claims_and_upstream_calls(proxy, monkeypatch):
    calls = []
    upstream(monkeypatch, lambda request: calls.append(request))
    request = envelope()
    request["items"][1]["request"]["response_format"] = {"type": "json_object"}
    response = await proxy.post("/v1/operations", json=request)
    assert response.status_code == 400
    assert calls == []
    assert not any("work_attempts" in key for key in main.db.store)


@pytest.mark.asyncio
async def test_group_duplicate_does_not_call_or_charge_again(proxy, monkeypatch):
    calls = []
    def respond(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return httpx.Response(200, json={"id": "generation", "choices": [{"message": {"content": "hola"}}],
                                      "usage": {"cost": 0.00001, "total_tokens": 3}})
    upstream(monkeypatch, respond)
    payload = envelope()
    first = await proxy.post("/v1/operations", json=payload)
    assert first.status_code == 200
    events = [json.loads(line) for line in first.text.splitlines()]
    assert [e["type"] for e in events] == ["result", "result", "complete"]
    second = await proxy.post("/v1/operations", json=payload)
    assert [json.loads(line)["type"] for line in second.text.splitlines()] == ["duplicate", "duplicate", "complete"]
    assert len(calls) == 2
    assert main.quota.read_balance(main.db, "learner", limit=500_000).requests == 2
    assert main.db.store[f"users/learner/admission/{main.quota.utc_day()}"]["requests"] == 6, "two groups with two items each"
    receipts = [v for k, v in main.db.store.items() if "/work_attempts/" in k]
    assert len(receipts) == 2 and all(r["state"] == "succeeded" for r in receipts)
    assert main.db.store["users/learner/work_control/slots"]["active"] == {}


@pytest.mark.asyncio
async def test_malformed_group_rejected_before_any_claim(proxy):
    payload = envelope()
    payload["items"][1]["attempt_id"] = payload["items"][0]["attempt_id"]
    response = await proxy.post("/v1/operations", json=payload)
    assert response.status_code == 400
    assert not any("work_attempts" in k for k in main.db.store)


@pytest.mark.asyncio
async def test_results_arrive_independently(ledger):
    items = grouped.parse(envelope(), max_tokens=100)
    slow = asyncio.Event()
    closed = []
    async def execute(item, place, on_delta):
        if item.operation_id == items[0].operation_id:
            await slow.wait()
        async def close():
            closed.append(item.operation_id)
        return grouped.Answer({"type": "result"}, close)
    _, places = enter(ledger, items)
    stream = grouped.results(items, places, execute=execute)
    first = json.loads(await anext(stream))
    assert first["operation_id"] == items[1].operation_id
    slow.set()
    rest = [json.loads(line) async for line in stream]
    assert rest[-1]["type"] == "complete"
    assert sorted(closed) == sorted(item.operation_id for item in items)


@pytest.mark.asyncio
async def test_partial_failure_keeps_unknown_lease_without_blocking_sibling(proxy, monkeypatch, caplog):
    def respond(request: httpx.Request) -> httpx.Response:
        if json.loads(request.content)["messages"][0]["content"] == "hello 0":
            return httpx.Response(502, text="private upstream content")
        return httpx.Response(200, json={"id": "ok", "choices": [], "usage": {"cost": 0.00001, "total_tokens": 1}})
    upstream(monkeypatch, respond)
    response = await proxy.post("/v1/operations", json=envelope())
    assert "private upstream content" not in response.text + caplog.text
    diagnostic = next(json.loads(r.message) for r in caplog.records if r.name == "skellyspeak.operations")
    details = diagnostic.pop("diagnostics")
    assert details["causes"][0]["exception_type"] == diagnostic["exception_type"]
    assert details["causes"][0]["frames"][0]["source_file"] == "grouped.py"
    assert diagnostic == {"event": "operation_failure", "severity": "ERROR", "status": 502, "upstream_status": 502, "category": "http", "request_id": response.headers["x-request-id"], "item_index": 0, "code": "OPENROUTER_HTTP_502", "exception_type": "UpstreamHTTPError"}
    events = [json.loads(line) for line in response.text.splitlines()]
    assert sorted(e["type"] for e in events) == ["complete", "error", "result"]
    assert next(e for e in events if e["type"] == "error")["status"] == 502
    assert len(main.db.store["users/learner/work_control/slots"]["active"]) == 1
    assert sorted(v["state"] for k, v in main.db.store.items() if "/work_attempts/" in k) == ["succeeded", "unknown"]


@pytest.mark.asyncio
async def test_disconnect_retains_unknown_claim_and_settles_reservation(ledger, monkeypatch):
    monkeypatch.setattr(main, "db", ledger)
    started = anyio.Event()
    async def provider(*args, **kwargs):
        started.set()
        await anyio.sleep_forever()
    monkeypatch.setattr(main, "provider_json", provider)
    items = grouped.parse(envelope(1), max_tokens=100)
    who, places = enter(ledger, items)
    async def consume():
        async for _ in grouped.results(items, places, execute=partial(main.execute_grouped_item, who=who)):
            pass
    async with anyio.create_task_group() as tasks:
        tasks.start_soon(consume)
        await started.wait()
        tasks.cancel_scope.cancel()
    receipt = next(v for k, v in ledger.store.items() if "/work_attempts/" in k)
    assert receipt["state"] == "unknown"
    assert len(ledger.store["users/learner/work_control/slots"]["active"]) == 1
    reservations = [v for k, v in ledger.store.items() if "/reservations/" in k]
    assert len(reservations) == 1 and reservations[0]["status"] == "unknown"


@pytest.mark.asyncio
async def test_group_requires_authentication_before_storage(ledger, monkeypatch):
    monkeypatch.setattr(main, "db", ledger)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://test") as client:
        response = await client.post("/v1/operations", json=envelope())
    assert response.status_code == 401
    assert ledger.store == {}


@pytest.mark.asyncio
async def test_protocol_capabilities_are_authenticated_and_match_grouped_contract(proxy):
    response = await proxy.get("/v1/protocol")
    assert response.status_code == 200
    value = response.json()
    assert value == {"protocol": "skellyspeak", "version": 1, "max_items": 8, "operations_versions": [3],
                               "chat_models": ["google/gemini-3-flash-preview", "google/gemini-2.5-flash-lite", "openai/gpt-oss-120b"],
                               "accepts_other_text_models": True, "decisions": {"version": 1, "models": ["typesafe/jev-1.13", "typesafe/jev-1.16"]}, "transcription_model": "whisper-large-v3",
                               "audio": {"version": 3, "routing": {"version": 1, "available_models": ["whisper-large-v3", "whisper-large-v3-turbo"], "accepts_custom_transcription_models": True}, "speech_provider": "elevenlabs", "speech_model": "eleven_v4_turbo", "speech_stream_versions": [3], "speech_voices": sorted(VOICES), "speech_ready": False, "transcription_provider": "groq", "transcription_models": ["whisper-large-v3", "whisper-large-v3-turbo"]}}


@pytest.mark.asyncio
async def test_protocol_requires_session(ledger, monkeypatch):
    monkeypatch.setattr(main, "db", ledger)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://test") as client:
        response = await client.get("/v1/protocol")
    assert response.status_code == 401
    assert ledger.store == {}


@pytest.mark.asyncio
async def test_internal_failure_diagnostic_never_logs_exception_text(proxy, monkeypatch, caplog):
    async def fail(*args, **kwargs):
        raise ValueError("PRIVATE_PROMPT_AND_KEY")
    monkeypatch.setattr(main, "provider_json", fail)
    response = await proxy.post("/v1/operations", json=envelope(1))
    assert "PRIVATE_PROMPT_AND_KEY" not in response.text + caplog.text
    failure = next(json.loads(line) for line in response.text.splitlines() if json.loads(line)["type"] == "error")
    assert failure["status"] == 500
    diagnostic = next(json.loads(r.message) for r in caplog.records if r.name == "skellyspeak.operations")
    details = diagnostic.pop("diagnostics")
    assert details["causes"][0]["exception_type"] == diagnostic["exception_type"]
    assert details["causes"][0]["frames"][0]["source_file"] == "grouped.py"
    assert diagnostic == {"event": "operation_failure", "severity": "ERROR", "status": 500, "upstream_status": None, "category": "internal", "request_id": response.headers["x-request-id"], "item_index": 0, "code": "UNKNOWN_OUTCOME", "exception_type": "ValueError"}


@pytest.mark.asyncio
async def test_concurrent_groups_correlate_failure_and_finish_without_client_data(proxy, monkeypatch, caplog):
    import logging
    caplog.set_level(logging.INFO, logger='skellyspeak.operations')
    caplog.set_level(logging.INFO, logger='skellyspeak.requests')
    upstream(monkeypatch, lambda request: httpx.Response(422, text='PRIVATE_PROVIDER_BODY'))
    requests = [envelope(1), envelope(1)]
    requests[1]['items'][0]['attempt_id'] = requests[1]['items'][0]['attempt_id'][:-1] + 'a'
    responses = await asyncio.gather(*(proxy.post('/v1/operations', json=request,
        headers={'X-Request-ID': 'PRIVATE_CLIENT_REQUEST_ID'}) for request in requests))
    ids = {response.headers['x-request-id'] for response in responses}
    assert len(ids) == 2
    rows = [json.loads(record.message) for record in caplog.records if record.name == 'skellyspeak.operations']
    for request_id in ids:
        related = [row for row in rows if row['request_id'] == request_id]
        failure = next(row for row in related if row['event'] == 'operation_failure')
        assert failure['item_index'] == 0 and failure['code'] == 'OPENROUTER_HTTP_422'
        assert failure['exception_type'] == 'UpstreamHTTPError'
        finished = next(row for row in related if row['event'] == 'group_finished')
        assert finished == {'event': 'group_finished', 'request_id': request_id,
            'item_count': 1, 'delivered': 1, 'failures': 1, 'complete': True}
    assert 'PRIVATE_' not in caplog.text


def test_group_rejection_preserves_actionable_reason_and_scrubs_request_echoes():
    from fastapi import HTTPException
    error = HTTPException(400, 'Speech model does not support audio; echoed private learner sentence')
    error.diagnostics = {'request_id': 'req-123', 'error': {'code': 'unsupported_audio'}, 'api_key': 'sk-private-key'}
    details = grouped.failure_details(error, {'messages': [{'content': 'private learner sentence'}]})
    assert 'Speech model does not support audio' in details['message']
    assert details['request_id'] == 'req-123'
    assert details['error']['code'] == 'unsupported_audio'
    assert 'private learner sentence' not in json.dumps(details)
    assert 'sk-private-key' not in json.dumps(details)


@pytest.mark.asyncio
async def test_jev_uses_decisions_endpoint_and_preserves_actual_billing(proxy, monkeypatch):
    from server.tests.inference.test_decisions import fixture
    sent = []
    def respond(request):
        sent.append((str(request.url), json.loads(request.content)))
        return httpx.Response(200, json={"id": "jev-receipt", "model": "typesafe/jev-1.13-20260917",
            "answers": {"skill_0": {"type": "choice", "choice": "partial"}},
            "usage": {"cost": .0005, "input_tokens": 100, "output_tokens": 25}})
    upstream(monkeypatch, respond)
    request = envelope(1)
    request["items"][0]["request"] = fixture()
    response = await proxy.post("/v1/operations", json=request)
    events = [json.loads(line) for line in response.text.splitlines()]
    assert [event["type"] for event in events] == ["result", "complete"]
    assert len(sent) == 1 and sent[0][0].endswith('/api/v1/decisions')
    assert sent[0][1] == fixture()
    result = events[0]["response"]
    assert result["usage"]["cost"] == .0005
    assert result["usage"]["input_tokens"] == 100
    assert result["usage"]["output_tokens"] == 25
    assert result["answers"]["skill_0"]["choice"] == "partial"
    assert "choices" not in result
    assert main._usage_from(result) == (500, 125)


@pytest.mark.asyncio
async def test_malformed_jev_response_retains_billing_identity_and_validation(proxy, monkeypatch):
    from server.tests.inference.test_decisions import fixture
    def respond(request):
        return httpx.Response(200, json={
            'id': 'jev-malformed-receipt', 'model': 'typesafe/jev-1.13-20260917',
            'answers': None, 'usage': {'cost': .0005, 'input_tokens': 100, 'output_tokens': 25},
            'state': 'PRIVATE_RESPONSE_TEXT'})
    upstream(monkeypatch, respond)
    body = envelope(1)
    body['items'][0]['request'] = fixture()
    response = await proxy.post('/v1/operations', json=body)
    events = [json.loads(line) for line in response.text.splitlines()]
    assert [e['type'] for e in events] == ['result', 'complete']
    raw = events[0]['response']
    assert raw['answers'] is None
    assert raw['usage']['cost'] == .0005
    assert raw['state'] == 'PRIVATE_RESPONSE_TEXT'


def answering(monkeypatch) -> None:
    upstream(monkeypatch, lambda request: httpx.Response(200, json={
        "id": "generation", "choices": [{"finish_reason": "stop", "message": {"content": "hola"}}],
        "usage": {"cost": 0.00001, "total_tokens": 3}}))


def reservations(db) -> list[dict]:
    return [value for key, value in db.store.items() if "/reservations/" in key]


@pytest.mark.asyncio
@pytest.mark.parametrize("deltas", [False, True])
async def test_the_answer_goes_out_before_the_books_are_closed(ledger, monkeypatch, deltas):
    from server.tests.inference.test_grouped_deltas import USAGE, chunk, sse
    monkeypatch.setattr(main, "db", ledger)
    if deltas:
        upstream(monkeypatch, lambda request: httpx.Response(200, content=sse(chunk("hola", finish_reason="stop"), USAGE)))
    else:
        answering(monkeypatch)
    may_close = threading.Event()
    leave = entry.leave

    def slow(*args, **kwargs):
        assert may_close.wait(5), "test failed to let the books be closed"
        leave(*args, **kwargs)
    monkeypatch.setattr(entry, "leave", slow)
    request = envelope(1)
    request["items"][0]["deltas"] = deltas
    items = grouped.parse(request, max_tokens=100)
    who, places = enter(ledger, items)
    stream = grouped.results(items, places, execute=partial(main.execute_grouped_item, who=who))
    seen = []
    while not seen or seen[-1]["type"] != "complete":
        seen.append(json.loads(await anext(stream)))
    assert [event["type"] for event in seen if event["type"] != "frames"] == ["result", "complete"]
    assert [value["status"] for value in reservations(ledger)] == ["pending"], "all of it stays charged until then"
    assert main.quota.read_balance(ledger, "learner", limit=500_000).used == reservations(ledger)[0]["reserved_micros"]
    may_close.set()
    assert [line async for line in stream] == [], "the response only ends once they are closed"
    assert [(value["status"], value["actual_micros"]) for value in reservations(ledger)] == [("settled", 10)]
    assert ledger.store["users/learner/work_control/slots"]["active"] == {}


@pytest.mark.asyncio
async def test_books_that_cannot_be_closed_keep_the_whole_charge_and_the_answer(proxy, monkeypatch, caplog):
    answering(monkeypatch)

    def broken(*args, **kwargs):
        raise RuntimeError("PRIVATE_DATABASE_DETAIL")
    monkeypatch.setattr(entry, "leave", broken)
    response = await proxy.post("/v1/operations", json=envelope(1))
    assert [json.loads(line)["type"] for line in response.text.splitlines()] == ["result", "complete"]
    [reservation] = reservations(main.db)
    assert reservation["status"] == "pending"
    assert main.quota.read_balance(main.db, "learner", limit=500_000).used == reservation["reserved_micros"]
    failure = next(json.loads(row.message) for row in caplog.records if row.name == "skellyspeak.operations")
    assert (failure["event"], failure["exception_type"], failure["request_id"]) == ("operation_failure", "RuntimeError", response.headers["x-request-id"])
    assert "PRIVATE_DATABASE_DETAIL" not in caplog.text + response.text


@pytest.mark.asyncio
async def test_somebody_who_is_gone_before_the_first_line_pays_nothing(ledger, monkeypatch):
    monkeypatch.setattr(main, "db", ledger)
    upstream(monkeypatch, lambda request: pytest.fail("nobody is there any more to ask for"))
    items = grouped.parse(envelope(2), max_tokens=100)
    who, places = enter(ledger, items)
    response = main.GroupedResponse(items, places, who, request_id="0" * 32, opened_ms=0)

    async def send(message):
        raise OSError("synthetic disconnected client")

    async def receive():
        pytest.fail("ASGI 2.4 should detect disconnect on send")
    with pytest.raises(ClientDisconnect):
        await response({"type": "http", "asgi": {"spec_version": "2.4"}}, receive, send)
    assert [(value["status"], value["actual_micros"]) for value in reservations(ledger)] == [("settled", 0)] * 2
    assert main.quota.read_balance(ledger, "learner", limit=500_000).used == 0
    assert ledger.store["users/learner/work_control/slots"]["active"] == {}
    assert {value["state"] for key, value in ledger.store.items() if "/work_attempts/" in key} == {"failed"}


@pytest.mark.asyncio
async def test_a_group_counts_as_a_request_whether_or_not_it_makes_sense(proxy, monkeypatch):
    counted = f"users/learner/admission/{main.quota.utc_day()}"
    for nth, content in enumerate([b"{", b"[]", json.dumps(envelope(9)).encode()], start=1):
        assert (await proxy.post("/v1/operations", content=content)).status_code == 400
        assert main.db.store[counted]["requests"] == nth
    assert (await proxy.post("/v1/operations", content=b"x" * (main.MAX_JSON_BYTES + 1))).status_code == 413
    assert main.db.store[counted]["requests"] == 4
    main.db.store["users/learner"]["token_version"] = 1
    for content in (b"{", json.dumps(envelope(1)).encode()):
        refused = await proxy.post("/v1/operations", content=content)
        assert (refused.status_code, refused.json()["detail"]) == (401, main.SESSION_CLOSED), "that comes first"
    assert main.db.store[counted]["requests"] == 6
    monkeypatch.setattr(main.admission, "ACCOUNT_REQUESTS_PER_DAY", 6)
    full = await proxy.post("/v1/operations", json=envelope(1))
    assert (full.status_code, full.json()["code"]) == (429, "PERSONAL_ACCOUNT_DAILY_LIMIT")
    assert reservations(main.db) == []


@pytest.mark.asyncio
async def test_the_response_says_how_long_the_ledger_took(proxy, monkeypatch):
    answering(monkeypatch)
    response = await proxy.post("/v1/operations", json=envelope(1))
    assert re.fullmatch(r"ledger;dur=[0-9]+", response.headers["server-timing"])
