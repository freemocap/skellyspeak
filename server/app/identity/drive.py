"""Google Drive appDataFolder OAuth and per-account sync key custody.

The server never receives, stores, or logs any learner save file or any Google
access/refresh token. It holds only one 32-byte random encryption key per Google
account (`sync_keys/{google:<sub}`) so the user's encrypted save files in Google
Drive can be opened on another device signed into the same Google account.
"""

from __future__ import annotations

import base64
import secrets
from urllib.parse import urlencode

from google.cloud import firestore

import server.app.identity.auth as auth
import server.app.transactions as transactions

DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata"
DRIVE_AUTH_SCOPES = f"openid email {DRIVE_SCOPE}"
ACCOUNT_DRIVE_SCOPES = f"openid email profile {DRIVE_SCOPE}"
SYNC_KEYS = "sync_keys"


def drive_authorize_url(*, client_id: str, redirect_uri: str, state: str) -> str:
    """Google OAuth URL requesting Drive appDataFolder offline access."""
    query = urlencode(
        {
            "client_id": client_id,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": DRIVE_AUTH_SCOPES,
            "state": state,
            "access_type": "offline",
            "prompt": "consent",
        }
    )
    return f"{auth.GOOGLE_AUTH_URL}?{query}"


def account_drive_authorize_url(*, client_id: str, redirect_uri: str, state: str) -> str:
    """Unified Google OAuth URL for SkellySpeak account sign-in plus Drive appDataFolder sync."""
    query = urlencode(
        {
            "client_id": client_id,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": ACCOUNT_DRIVE_SCOPES,
            "state": state,
            "access_type": "offline",
            "prompt": "select_account consent",
        }
    )
    return f"{auth.GOOGLE_AUTH_URL}?{query}"


def has_drive_scope(scope_str: str) -> bool:
    """True only when Google's token response explicitly granted drive.appdata."""
    granted = {part.strip() for part in scope_str.split() if part.strip()}
    return DRIVE_SCOPE in granted


def get_or_create_sync_key(db: firestore.Client, *, user_id: str) -> str:
    """Return the account's 32-byte base64 sync key, creating it once if absent."""
    ref = db.collection(SYNC_KEYS).document(user_id)

    @firestore.transactional
    def apply(transaction: firestore.Transaction) -> str:
        snap = ref.get(transaction=transaction)
        existing = snap.to_dict() if snap.exists else None
        if existing and isinstance(existing.get("key"), str):
            raw = base64.b64decode(existing["key"])
            if len(raw) == 32:
                return existing["key"]
        key_b64 = base64.b64encode(secrets.token_bytes(32)).decode("ascii")
        transaction.set(
            ref,
            {
                "key": key_b64,
                "created_at": firestore.SERVER_TIMESTAMP,
            },
        )
        return key_b64

    return transactions.run(db, apply)


def build_exchange_response(
    token_payload: dict[str, object],
    *,
    client_id: str,
    jwks_client,
    db: firestore.Client,
) -> dict[str, str | int]:
    """Validate Google's authorization-code token response and pair it with the account key."""
    scope = token_payload.get("scope", "")
    if not isinstance(scope, str) or not has_drive_scope(scope):
        raise auth.AuthError("Google Drive permission was not granted.")
    id_token = token_payload.get("id_token", "")
    access_token = token_payload.get("access_token", "")
    refresh_token = token_payload.get("refresh_token", "")
    expires_in = token_payload.get("expires_in", 0)
    if not isinstance(id_token, str) or not id_token:
        raise auth.AuthError("Google returned no identity token.")
    if not isinstance(access_token, str) or not access_token:
        raise auth.AuthError("Google returned no Drive access token.")
    if not isinstance(refresh_token, str) or not refresh_token:
        raise auth.AuthError("Google returned no offline refresh token. Connect Google Drive again.")
    if type(expires_in) is not int or expires_in <= 0:
        expires_in = 3600

    identity = auth.parse_google_id_token(
        id_token, client_id=client_id, jwks_client=jwks_client
    )
    key = get_or_create_sync_key(db, user_id=identity.user_id)
    return {
        "access_token": access_token,
        "expires_in": expires_in,
        "refresh_token": refresh_token,
        "account": identity.email,
        "key": key,
    }


def build_refresh_response(token_payload: dict[str, object]) -> dict[str, str | int]:
    """Validate Google's refresh-token response."""
    access_token = token_payload.get("access_token", "")
    expires_in = token_payload.get("expires_in", 0)
    if not isinstance(access_token, str) or not access_token:
        raise auth.AuthError("Google Drive access was revoked. Connect Google Drive again.")
    if type(expires_in) is not int or expires_in <= 0:
        expires_in = 3600
    return {
        "access_token": access_token,
        "expires_in": expires_in,
    }
