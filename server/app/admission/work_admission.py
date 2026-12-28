"""Transactional, account-scoped attempt claims for grouped inference work.

Call only after authenticated infrastructure admission. No provider work belongs
inside these transactions. This module does not reserve or settle money.
"""
from __future__ import annotations
from server.app.diagnostics.exceptions import DiagnosticValueError, DiagnosticRuntimeError

import re
import secrets
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from functools import partial
from typing import Literal

from fastapi import HTTPException
from google.cloud import firestore

import server.app.accounting.quota as quota
import server.app.transactions as transactions
from server.app.diagnostics.observability import Rejection

MAX_INFLIGHT = 64
WORK_SECONDS = 180
LEASE_SECONDS = 300
SUBMISSION_SECONDS = 600
FUTURE_SKEW_SECONDS = 30
RETENTION_SECONDS = 86_400
State = Literal["running", "succeeded", "failed", "unknown"]


@dataclass(frozen=True)
class Claim:
    user_id: str
    attempt_id: str
    acquired: bool
    state: State
    owner: str | None
    expires_at: float


def identity(user_id: str, attempt_id: str, digest: str) -> int:
    if not user_id or len(user_id) > 128 or "/" in user_id:
        raise DiagnosticValueError("Invalid admission subject.")
    if not re.fullmatch(r"[0-9]{10}-[0-9a-f]{32}", attempt_id):
        raise HTTPException(400, "Invalid attempt identity.")
    if not re.fullmatch(r"[0-9a-f]{64}", digest):
        raise HTTPException(400, "Invalid request fingerprint.")
    return int(attempt_id[:10])


@dataclass(frozen=True)
class Desk:
    """Where an account's work under way is kept, and what became of one attempt."""

    slots: firestore.DocumentReference
    receipt: firestore.DocumentReference

    @property
    def references(self) -> list[firestore.DocumentReference]:
        return [self.receipt, self.slots]


def desk(db: firestore.Client, *, user_id: str, attempt_id: str) -> Desk:
    account: firestore.DocumentReference = db.collection(quota.USERS).document(user_id)
    return Desk(account.collection("work_control").document("slots"),
                account.collection("work_attempts").document(attempt_id))


def admit(records: transactions.Records, place: Desk, *, user_id: str, attempt_id: str, digest: str) -> Claim:
    """Give an attempt its turn, once, or say what became of it. Nothing is changed if it raises."""
    issued: int = identity(user_id, attempt_id, digest)
    now: float = time.time()
    # Timestamp is part of the immutable identity. Removing expired receipts
    # cannot make that same identity eligible to execute again.
    if issued < now - SUBMISSION_SECONDS or issued > now + FUTURE_SKEW_SECONDS:
        raise HTTPException(409, "Attempt submission window expired or clock is incorrect. Do not replay automatically.")
    previous: dict = records.get(place.receipt) or {}
    if previous:
        if previous["digest"] != digest:
            raise HTTPException(409, "Attempt identity was reused for different work.")
        state: State = previous["state"]
        if state not in {"running", "succeeded", "failed", "unknown"}:
            raise DiagnosticRuntimeError("Invalid stored attempt state.")
        expires: float = float(previous["expires_at"])
        if state == "running" and expires <= now:
            state = "unknown"
        return Claim(user_id, attempt_id, False, state, None, expires)
    stored: dict = records.get(place.slots) or {}
    active: dict[str, float] = {
        key: float(expiry) for key, expiry in stored.get("active", {}).items()
        if float(expiry) > now
    }
    if len(active) >= MAX_INFLIGHT:
        raise Rejection("ACCOUNT_INFLIGHT_LIMIT", "Account inference capacity is occupied.", retry=5)
    owner: str = secrets.token_hex(32)
    expires = now + LEASE_SECONDS
    active[attempt_id] = expires
    records.set(place.slots, {"active": active})
    records.set(place.receipt, {
        "digest": digest, "owner": owner, "state": "running", "expires_at": expires,
        "ttl": datetime.fromtimestamp(issued + RETENTION_SECONDS, tz=timezone.utc),
    })
    return Claim(user_id, attempt_id, True, "running", owner, expires)


def release(records: transactions.Records, place: Desk, *, claim: Claim, state: Literal["succeeded", "failed", "unknown"]) -> None:
    """End a turn, once, and say how it went."""
    if not claim.acquired or claim.owner is None or state not in {"succeeded", "failed", "unknown"}:
        raise DiagnosticValueError("Only the admitted owner can finish work.")
    previous: dict = records.get(place.receipt) or {}
    if previous.get("owner") != claim.owner:
        raise DiagnosticRuntimeError("Attempt ownership is unavailable.")
    if previous["state"] != "running":
        if previous["state"] != state:
            raise DiagnosticRuntimeError("Attempt already finished with a different outcome.")
        return
    active: dict[str, float] = dict((records.get(place.slots) or {}).get("active", {}))
    # Timeout/disconnect cannot establish that upstream stopped. Keep its
    # slot until expiry rather than immediately granting replacement work.
    if state != "unknown":
        active.pop(claim.attempt_id, None)
    records.set(place.slots, {"active": active})
    records.set(place.receipt, {"state": state}, merge=True)


def claim(db: firestore.Client, *, user_id: str, attempt_id: str, digest: str) -> Claim:
    """Give an attempt its turn in a transaction of its own."""
    identity(user_id, attempt_id, digest)
    place = desk(db, user_id=user_id, attempt_id=attempt_id)
    return transactions.on(db, place.references, partial(admit, place=place, user_id=user_id, attempt_id=attempt_id,
                                                         digest=digest), stage="claim")


def finish(db: firestore.Client, *, claim: Claim, state: Literal["succeeded", "failed", "unknown"]) -> None:
    """End a turn in a transaction of its own."""
    if not claim.acquired or claim.owner is None or state not in {"succeeded", "failed", "unknown"}:
        raise DiagnosticValueError("Only the admitted owner can finish work.")
    place = desk(db, user_id=claim.user_id, attempt_id=claim.attempt_id)
    transactions.on(db, place.references, partial(release, place=place, claim=claim, state=state), stage="release")
