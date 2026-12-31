"""Google Drive OAuth flow, PKCE enforcement, key custody, and zero-token-storage guarantees."""

from __future__ import annotations

import base64
import logging
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient
from google.cloud import firestore

import server.app.identity.auth as auth
import server.app.identity.drive as drive
import server.app.main as main


class FakeDocRef:
    def __init__(self, store: dict[str, dict[str, object]], doc_id: str) -> None:
        self._store = store
        self._id = doc_id

    def set(self, data: dict[str, object]) -> None:
        self._store[self._id] = dict(data)

    def get(self, transaction=None):
        data = self._store.get(self._id)
        return FakeSnap(data)

    def delete(self) -> None:
        self._store.pop(self._id, None)


class FakeSnap:
    def __init__(self, data: dict[str, object] | None) -> None:
        self._data = dict(data) if data is not None else None

    @property
    def exists(self) -> bool:
        return self._data is not None

    def to_dict(self) -> dict[str, object] | None:
        return dict(self._data) if self._data is not None else None


class FakeTransaction:
    def set(self, ref: FakeDocRef, data: dict[str, object]) -> None:
        ref.set(data)

    def delete(self, ref: FakeDocRef) -> None:
        ref.delete()


class FakeCollection:
    def __init__(self, store: dict[str, dict[str, object]]) -> None:
        self._store = store

    def document(self, doc_id: str) -> FakeDocRef:
        return FakeDocRef(self._store, doc_id)


class FakeFirestore:
    def __init__(self) -> None:
        self.collections: dict[str, dict[str, dict[str, object]]] = {}

    def collection(self, name: str) -> FakeCollection:
        return FakeCollection(self.collections.setdefault(name, {}))

    def transaction(self, *, max_attempts: int = 5) -> FakeTransaction:
        return FakeTransaction()


@pytest.fixture
def drive_env(monkeypatch):
    fake_db = FakeFirestore()
    monkeypatch.setattr(firestore, "transactional", lambda fn: fn)
    monkeypatch.setattr(main, "db", fake_db)
    monkeypatch.setattr(main.admission, "take", lambda *a, **kw: None)
    monkeypatch.setattr(drive.transactions, "run", lambda db, fn: fn(db.transaction()))
    monkeypatch.setattr(main.auth_store.transactions, "run", lambda db, fn: fn(db.transaction()))
    monkeypatch.setattr(
        auth,
        "parse_google_id_token",
        lambda token, **kw: auth.GoogleIdentity(
            subject="10042",
            email="learner@example.com",
            email_verified=True,
            name="Learner",
            picture="",
        ),
    )
    client = TestClient(main.app, follow_redirects=False)
    return client, fake_db


def _start_and_callback(client: TestClient, verifier: str) -> str:
    challenge = auth.s256_challenge(verifier)
    res = client.get(
        "/auth/start",
        params={
            "provider": "google",
            "purpose": "drive",
            "redirect_uri": "http://127.0.0.1:43210/callback",
            "code_challenge": challenge,
            "code_challenge_method": "S256",
            "app_state": "sync-1",
        },
    )
    assert res.status_code == 307
    loc = urlparse(res.headers["location"])
    qs = parse_qs(loc.query)
    assert drive.DRIVE_SCOPE in qs["scope"][0]
    assert qs["access_type"] == ["offline"]
    assert qs["prompt"] == ["consent"]
    state = qs["state"][0]

    cb = client.get("/auth/callback/google", params={"code": "google-one-time-code", "state": state})
    assert cb.status_code == 307
    cb_qs = parse_qs(urlparse(cb.headers["location"]).query)
    assert cb_qs["state"] == ["sync-1"]
    return cb_qs["code"][0]


def test_whole_drive_flow_reuses_account_key_and_never_writes_tokens(drive_env, monkeypatch, caplog):
    client, fake_db = drive_env
    secret_access = "ya29.SECRET-ACCESS-TOKEN-XYZ"
    secret_refresh = "1//SECRET-REFRESH-TOKEN-ABC"

    async def fake_provider_json(_client, url, *, limit, data):
        assert url == auth.GOOGLE_TOKEN_URL
        if data["grant_type"] == "authorization_code":
            return {
                "access_token": secret_access,
                "refresh_token": secret_refresh,
                "expires_in": 3600,
                "id_token": "fake-id-token",
                "scope": drive.DRIVE_AUTH_SCOPES,
            }
        assert data["grant_type"] == "refresh_token"
        assert data["refresh_token"] == secret_refresh
        return {"access_token": "ya29.FRESH-ACCESS-TOKEN", "expires_in": 3599}

    monkeypatch.setattr(main, "provider_json", fake_provider_json)
    caplog.set_level(logging.DEBUG)

    health = client.get("/health")
    assert health.status_code == 200
    assert health.json().get("unified_drive_auth") is True

    verifier = auth.new_code_verifier()
    code = _start_and_callback(client, verifier)

    # No account or session was created by the Drive callback.
    assert "users" not in fake_db.collections

    ex = client.post("/auth/drive/exchange", json={"code": code, "code_verifier": verifier})
    assert ex.status_code == 200
    body = ex.json()
    assert body["access_token"] == secret_access
    assert body["refresh_token"] == secret_refresh
    assert body["account"] == "learner@example.com"
    assert len(base64.b64decode(body["key"])) == 32

    # Same code used twice is rejected.
    again = client.post("/auth/drive/exchange", json={"code": code, "code_verifier": verifier})
    assert again.status_code == 400

    # Second device gets the exact same sync key for the same Google account.
    verifier2 = auth.new_code_verifier()
    code2 = _start_and_callback(client, verifier2)
    ex2 = client.post("/auth/drive/exchange", json={"code": code2, "code_verifier": verifier2})
    assert ex2.status_code == 200
    assert ex2.json()["key"] == body["key"]

    # Refresh returns a new access token.
    ref = client.post("/auth/drive/refresh", json={"refresh_token": secret_refresh})
    assert ref.status_code == 200
    assert ref.json() == {"access_token": "ya29.FRESH-ACCESS-TOKEN", "expires_in": 3599}

    # No token is ever written to Firestore or to any log line.
    dump = repr(fake_db.collections) + "\n" + caplog.text
    assert secret_access not in dump
    assert secret_refresh not in dump
    assert "ya29.FRESH-ACCESS-TOKEN" not in dump


def test_drive_exchange_rejects_wrong_verifier_and_missing_scope(drive_env, monkeypatch):
    client, _ = drive_env

    # Wrong PKCE verifier
    verifier = auth.new_code_verifier()
    code = _start_and_callback(client, verifier)
    bad = client.post("/auth/drive/exchange", json={"code": code, "code_verifier": auth.new_code_verifier()})
    assert bad.status_code == 400

    # Drive permission declined (Google returned only openid email)
    async def no_drive_scope(_client, url, *, limit, data):
        return {
            "access_token": "ya29.limited",
            "refresh_token": "1//limited",
            "expires_in": 3600,
            "id_token": "fake-id-token",
            "scope": "openid email",
        }

    monkeypatch.setattr(main, "provider_json", no_drive_scope)
    verifier2 = auth.new_code_verifier()
    code2 = _start_and_callback(client, verifier2)
    denied = client.post("/auth/drive/exchange", json={"code": code2, "code_verifier": verifier2})
    assert denied.status_code == 400
    assert "Drive" in denied.json()["detail"]


def test_drive_refresh_reports_revoked_access(drive_env, monkeypatch):
    client, _ = drive_env

    async def revoked(_client, url, *, limit, data):
        return {"error": "invalid_grant"}

    monkeypatch.setattr(main, "provider_json", revoked)
    res = client.post("/auth/drive/refresh", json={"refresh_token": "1//revoked-token"})
    assert res.status_code == 401


def test_unified_account_drive_sign_in_returns_session_and_drive_without_storing_tokens(
    drive_env, monkeypatch, caplog
):
    client, fake_db = drive_env
    monkeypatch.setattr(main.quota, "upsert_user", lambda *a, **kw: 0)
    secret_access = "ya29.UNIFIED-ACCESS-SECRET"
    secret_refresh = "1//UNIFIED-REFRESH-SECRET"

    async def fake_provider_json(_client, url, *, limit, data):
        assert url == auth.GOOGLE_TOKEN_URL
        return {
            "access_token": secret_access,
            "refresh_token": secret_refresh,
            "expires_in": 3600,
            "id_token": "fake-id-token",
            "scope": drive.ACCOUNT_DRIVE_SCOPES,
        }

    monkeypatch.setattr(main, "provider_json", fake_provider_json)
    caplog.set_level(logging.DEBUG)

    health = client.get("/health")
    assert health.status_code == 200
    assert health.json().get("unified_drive_auth") is True

    verifier = auth.new_code_verifier()
    challenge = auth.s256_challenge(verifier)
    start = client.get(
        "/auth/start",
        params={
            "provider": "google",
            "purpose": "account_drive",
            "redirect_uri": "skellyspeak://auth",
            "code_challenge": challenge,
            "code_challenge_method": "S256",
            "app_state": challenge,
        },
    )
    assert start.status_code == 307
    loc = urlparse(start.headers["location"])
    qs = parse_qs(loc.query)
    assert drive.DRIVE_SCOPE in qs["scope"][0]
    assert qs["access_type"] == ["offline"]
    cb = client.get("/auth/callback/google", params={"code": "g-code-1", "state": qs["state"][0]})
    assert cb.status_code == 307
    login_code = parse_qs(urlparse(cb.headers["location"]).query)["code"][0]

    ex = client.post("/auth/exchange", json={"code": login_code, "code_verifier": verifier})
    assert ex.status_code == 200
    body = ex.json()
    assert isinstance(body["token"], str) and len(body["token"]) > 20
    assert body["drive"]["access_token"] == secret_access
    assert body["drive"]["refresh_token"] == secret_refresh
    assert body["drive"]["account"] == "learner@example.com"
    assert len(base64.b64decode(body["drive"]["key"])) == 32

    # Still succeeds gracefully if the user declined Drive scope.
    async def no_drive(_client, url, *, limit, data):
        return {
            "access_token": "ya29.only-identity",
            "expires_in": 3600,
            "id_token": "fake-id-token",
            "scope": "openid email profile",
        }

    monkeypatch.setattr(main, "provider_json", no_drive)
    verifier2 = auth.new_code_verifier()
    challenge2 = auth.s256_challenge(verifier2)
    start2 = client.get(
        "/auth/start",
        params={
            "provider": "google",
            "purpose": "account_drive",
            "redirect_uri": "skellyspeak://auth",
            "code_challenge": challenge2,
            "code_challenge_method": "S256",
            "app_state": challenge2,
        },
    )
    state2 = parse_qs(urlparse(start2.headers["location"]).query)["state"][0]
    cb2 = client.get("/auth/callback/google", params={"code": "g-code-2", "state": state2})
    code2 = parse_qs(urlparse(cb2.headers["location"]).query)["code"][0]
    ex2 = client.post("/auth/exchange", json={"code": code2, "code_verifier": verifier2})
    assert ex2.status_code == 200
    assert "token" in ex2.json()
    assert "drive" not in ex2.json()

    dump = repr(fake_db.collections) + "\n" + caplog.text
    assert secret_access not in dump
    assert secret_refresh not in dump
