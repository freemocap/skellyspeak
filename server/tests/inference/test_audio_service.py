"""Authenticated audio route, adapter and ledger integration; no paid requests."""
from dataclasses import replace
import base64
import io
import json
import wave

import httpx
import pytest

from server.app import main
from server.app.inference import voices
from server.tests.inference.test_proxy import proxy, upstream
from server.tests.accounting.test_budget import ledger


@pytest.fixture(autouse=True)
def configured(monkeypatch):
    monkeypatch.setattr(main, "CFG", replace(main.CFG,
        elevenlabs_key="test-elevenlabs-key", elevenlabs_voice_id="fixtureVoice"))


def records(ledger):
    return [v for k, v in ledger.store.items() if "/reservations/" in k]


@pytest.mark.asyncio
async def test_speech_route_converts_request_and_accounts_estimate(proxy, ledger, monkeypatch):
    def respond(request):
        assert request.headers["xi-api-key"] == "test-elevenlabs-key"
        assert "authorization" not in request.headers
        assert request.url.path == "/v1/text-to-speech/fixtureVoice/with-timestamps"
        body = json.loads(request.content)
        assert body["text"] == "[Spanish — Mexico accent]\nGracias." and body["model_id"] == "eleven_v3"
        return httpx.Response(200, json={"audio_base64": base64.b64encode(b"\0\0" * 24_000).decode(), "alignment": {"characters": ["G"], "character_start_times_seconds": [0.1], "character_end_times_seconds": [0.2]}}, headers={"request-id": "speech-receipt"})
    upstream(monkeypatch, respond)
    response = await proxy.post("/v1/audio/speech", json={"language_code": "es", "model": "eleven_v3", "text": "[Spanish — Mexico accent]\nGracias."})
    assert response.status_code == 200, response.text
    result = response.json()
    assert base64.b64decode(result["response"]["audio_base64"]) == bytes(48000)
    assert result["response"]["alignment"]["character_start_times_seconds"] == [0.1]
    assert result["usage"]["cost_micros"] is None
    assert result["usage"]["allowance_basis"] == "estimate"
    row, = records(ledger)
    assert row["status"] == "settled" and row["cost_basis"] == "estimate"
    assert row["actual_micros"] == len("[Spanish — Mexico accent]\nGracias.") * 100
    assert row["provider_id"] == "speech-receipt"


@pytest.mark.asyncio
@pytest.mark.parametrize("name, voice", [("coral", voices.VOICES["coral"]), ("ash", voices.VOICES["ash"]),
    ("alloy", "fixtureVoice"), ("../../v1/user", "fixtureVoice"), ("", "fixtureVoice"), (None, "fixtureVoice")])
@pytest.mark.parametrize("model", ["eleven_v3", "eleven_v4_turbo"])
async def test_a_known_voice_reads_and_any_other_name_leaves_it_to_the_configured_one(proxy, ledger, monkeypatch, name, voice, model):
    asked = []
    def respond(request):
        body = json.loads(request.content)
        asked.append(body["inputs"][0]["voice_id"] if "inputs" in body else request.url.path.split("/")[3])
        return httpx.Response(200, json={"audio_base64": base64.b64encode(b"\0\0").decode(), "alignment": None})
    upstream(monkeypatch, respond)
    response = await proxy.post("/v1/audio/speech", json={"language_code": None, "model": model, "text": "Hola"},
        headers={} if name is None else {voices.HEADER: name})
    assert response.status_code == 200, response.text
    assert asked == [voice]


@pytest.mark.asyncio
@pytest.mark.parametrize("status", [401, 429, 503])
async def test_audio_error_keeps_reservation_and_original_status(proxy, ledger, monkeypatch, status):
    seen = []
    def respond(request):
        seen.append(request)
        return httpx.Response(status, text="private upstream body")
    upstream(monkeypatch, respond)
    response = await proxy.post("/v1/audio/speech", json={"language_code": "es", "model": "eleven_v3", "text": "Hello"})
    assert response.status_code == 502
    assert str(status) in response.text and "private" not in response.text
    assert len(seen) == 1
    row, = records(ledger)
    assert row["status"] == "unknown" and row["actual_micros"] == row["reserved_micros"]


@pytest.mark.asyncio
@pytest.mark.parametrize("payload", [{"model": "other", "text": "hello"}, {"language_code": "es", "model": "eleven_v3", "text": " "},
    {"language_code": "es", "model": "eleven_v3", "text": "hello", "voice_id": "unapproved"}])
async def test_invalid_speech_is_rejected_before_reservation(proxy, ledger, payload):
    response = await proxy.post("/v1/audio/speech", json=payload)
    assert response.status_code == 400
    assert not records(ledger)


@pytest.mark.asyncio
async def test_missing_config_fails_without_reservation(proxy, ledger, monkeypatch):
    monkeypatch.setattr(main, "CFG", replace(main.CFG, elevenlabs_voice_id=""))
    assert (await proxy.post("/v1/audio/speech", json={"language_code": "es", "model": "eleven_v3", "text": "hello"})).status_code == 503
    assert not records(ledger)


@pytest.mark.asyncio
async def test_transcription_forwards_original_provider_words(proxy, ledger, monkeypatch):
    def respond(request):
        assert request.url.path == "/v1/speech-to-text"
        body = request.read()
        assert b'name="language_code"\r\n\r\ngle' in body
        assert b'name="prompt"' not in body
        return httpx.Response(200, json={"text": "Go raibh maith agat", "language_code": "gle",
            "words": [{"type": "word", "text": "Go", "start": 0.1, "end": 0.4}]})
    output = io.BytesIO()
    with wave.open(output, "wb") as writer:
        writer.setnchannels(1); writer.setsampwidth(2); writer.setframerate(16_000)
        writer.writeframes(b"\0\0" * 16_000)
    upstream(monkeypatch, respond)
    response = await proxy.post("/v1/audio/transcriptions", data={"model": "scribe_v2", "language": "gle", "response_format": "json"},
                                files={"file": ("audio.wav", output.getvalue(), "audio/wav")})
    assert response.status_code == 200, response.text
    value = response.json()
    assert value["response"]["text"] == "Go raibh maith agat"
    assert value["response"]["words"] == [{"type":"word", "text": "Go", "start": 0.1, "end": 0.4}]
    assert "segments" not in value and value["usage"]["cost_micros"] is None
    row, = records(ledger)
    assert row["cost_basis"] == "estimate" and row["status"] == "settled"


@pytest.mark.asyncio
async def test_speech_requires_authentication():
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://test") as client:
        response = await client.post("/v1/audio/speech", json={"language_code": "es", "model": "eleven_v3", "text": "hello"})
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_tts_provider_reason_reaches_client_with_secrets_and_source_redacted(proxy, ledger, monkeypatch):
    seen = []
    def respond(request):
        seen.append(request)
        return httpx.Response(401, json={"detail": {
            "status": "missing_permissions",
            "message": "Missing permission text_to_speech. test-elevenlabs-key private learner sentence",
            "request": "private learner sentence", "api_key": "test-elevenlabs-key",
        }})
    upstream(monkeypatch, respond)
    response = await proxy.post("/v1/audio/speech", json={"language_code": "es",
        "model": "eleven_v3", "text": "private learner sentence",
    })
    assert response.status_code == 502
    assert response.json()["code"] == "ELEVENLABS_HTTP_401"
    detail = response.json()["provider_error"]
    assert detail["code"] == "missing_permissions"
    assert "Missing permission text_to_speech" in detail["message"]
    assert "ElevenLabs missing_permissions (provider HTTP 401)" in response.json()["detail"]
    assert "Missing permission text_to_speech" in response.json()["detail"]
    assert "test-elevenlabs-key" not in response.text
    assert "private learner sentence" not in response.text
    assert set(detail) == {"code", "message"}
    assert len(seen) == 1
    row, = records(ledger)
    assert row["status"] == "unknown"


@pytest.mark.asyncio
@pytest.mark.parametrize("language", ["", " ", 42, [], "Spanish [laughs]", "Spanish\nMexico", "x" * 257])
async def test_invalid_provider_code_fails_before_spending(proxy, ledger, language):
    response = await proxy.post("/v1/audio/speech", json={"language_code": language,
        "model": "eleven_v3", "text": "Gracias.",
    })
    assert response.status_code == 400
    assert not records(ledger)


@pytest.mark.asyncio
async def test_missing_wire_field_fails_before_spending(proxy, ledger):
    response = await proxy.post("/v1/audio/speech", json={"model": "eleven_v3", "text": "[Spanish — Mexico accent]\nGracias."})
    assert response.status_code == 400
    assert not records(ledger)


@pytest.mark.asyncio
async def test_accent_cue_counts_toward_provider_limit(proxy, ledger):
    response = await proxy.post("/v1/audio/speech", json={"language_code": "es",
        "model": "eleven_v3", "text": "a" * 5001,
    })
    assert response.status_code == 400
    assert not records(ledger)


@pytest.mark.asyncio
async def test_provider_busy_reason_is_in_primary_error_without_retry(proxy, ledger, monkeypatch):
    calls = []
    def respond(request):
        calls.append(request)
        return httpx.Response(429, json={"detail": {
            "status": "system_busy", "code": "system_busy", "type": "rate_limit_error",
            "message": "The system is experiencing heavy traffic, please try again.",
            "request_id": "provider-busy-request",
        }})
    upstream(monkeypatch, respond)
    response = await proxy.post("/v1/audio/speech", json={"language_code": "es",
        "model": "eleven_v3", "text": "Gracias.",
    })
    assert response.status_code == 502
    body = response.json()
    assert body["detail"] == "ElevenLabs system_busy (provider HTTP 429): The system is experiencing heavy traffic, please try again."
    assert body["diagnostics"]["detail"]["request_id"] == "provider-busy-request"
    assert len(calls) == 1
    row, = records(ledger)
    assert row["status"] == "unknown"  # HTTP status alone does not prove zero billing.


@pytest.mark.asyncio
@pytest.mark.parametrize('model', ['whisper-large-v3', 'scribe_v2'])
async def test_invalid_optional_timing_does_not_discard_transcript(proxy, ledger, monkeypatch, model):
    def respond(_request):
        word = {'start': .5, 'end': 1.06}
        word.update({'word': 'fixture'} if model == 'whisper-large-v3' else {'type': 'word', 'text': 'fixture'})
        return httpx.Response(200, json={'text': 'fixture', 'words': [word]},
                              headers={'request-id': 'bounded-timing'})
    output = io.BytesIO()
    with wave.open(output, 'wb') as writer:
        writer.setnchannels(1); writer.setsampwidth(2); writer.setframerate(16000)
        writer.writeframes(bytes(32000))
    upstream(monkeypatch, respond)
    response = await proxy.post('/v1/audio/transcriptions',
        data={'model': model, 'language': 'en', 'response_format': 'verbose_json'},
        files={'file': ('audio.wav', output.getvalue(), 'audio/wav')})
    assert response.status_code == 200, response.text
    result = response.json()
    assert result['response']['text'] == 'fixture'
    assert result['response']['words'][0]['end'] == 1.06
    assert 'timing' not in result
    row, = records(ledger)
    assert row['status'] == 'settled'
    assert row['provider_id'] == 'bounded-timing'
