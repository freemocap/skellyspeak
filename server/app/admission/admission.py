"""Bound cheap ingress locally and admitted database work across all instances."""

from __future__ import annotations
from server.app.diagnostics.exceptions import DiagnosticValueError

from server.app.accounting import admin_controls, usage_limits

import time
from collections import deque, OrderedDict
from dataclasses import dataclass
from functools import partial
from threading import Lock
from typing import Literal

from fastapi import HTTPException
from google.cloud import firestore

import server.app.accounting.quota as quota
import server.app.transactions as transactions
from server.app.diagnostics.observability import Rejection

REQUESTS_PER_MINUTE = 240
AUTH_PER_DAY = 500
ACCOUNT_REQUESTS_PER_DAY = 2_000
GLOBAL_REQUESTS_PER_DAY = 10_000
DIAGNOSTICS_PER_DAY = 4_800
GLOBAL_DIAGNOSTICS_PER_DAY = 20_000
ADMISSION = "admission"


class Ingress:
    def __init__(self, limit: int | None = None) -> None:
        self.limit = limit
        self._hits: deque[float] = deque()
        self._lock: Lock = Lock()

    def take(self) -> None:
        now: float = time.monotonic()
        with self._lock:
            while self._hits and now - self._hits[0] >= 60:
                self._hits.popleft()
            if len(self._hits) >= (self.limit if self.limit is not None else REQUESTS_PER_MINUTE):
                raise Rejection("INGRESS_RATE_LIMIT", "Request rate limit reached. Try again in a minute.", retry=60)
            self._hits.append(now)


IngressLane = Literal["inference", "control"]
SUBJECT_LIMITS: dict[IngressLane, int] = {"inference": 600, "control": 300}
PROCESS_LIMITS: dict[IngressLane, int] = {"inference": 2400, "control": 600}
MAX_ACTIVE_SUBJECTS = 128


class AuthenticatedIngress:
    """Independent bounded lanes; the inference lane cannot consume control slots."""

    def __init__(self) -> None:
        self._subjects: OrderedDict[str, tuple[dict[IngressLane, Ingress], float]] = OrderedDict()
        self._lock: Lock = Lock()
        self._lanes: dict[IngressLane, Ingress] = {
            lane: Ingress(limit) for lane, limit in PROCESS_LIMITS.items()
        }
        self._total: Ingress = Ingress(sum(PROCESS_LIMITS.values()))

    def take(self, subject: str, *, lane: IngressLane) -> None:
        if lane not in SUBJECT_LIMITS or not subject:
            raise DiagnosticValueError("Invalid authenticated ingress lane or subject.")
        now: float = time.monotonic()
        with self._lock:
            for key, (_, touched) in list(self._subjects.items()):
                if now - touched >= 60:
                    del self._subjects[key]
            if subject not in self._subjects:
                if len(self._subjects) >= MAX_ACTIVE_SUBJECTS:
                    raise Rejection("INGRESS_RATE_LIMIT", "Authenticated ingress capacity reached. Try again in a minute.", retry=60)
                self._subjects[subject] = ({
                    name: Ingress(limit) for name, limit in SUBJECT_LIMITS.items()
                }, now)
            gates, _ = self._subjects[subject]
            self._subjects[subject] = (gates, now)
            gates[lane].take()
            self._lanes[lane].take()
            self._total.take()


Lane = Literal["auth", "account", "diagnostics"]


@dataclass(frozen=True)
class Counters:
    """Where the attempts of a day are counted, for everybody and for one account, and what the owner has set the limits to."""

    lane: Lane
    policy: firestore.DocumentReference
    shared: firestore.DocumentReference
    personal: firestore.DocumentReference | None

    @property
    def references(self) -> list[firestore.DocumentReference]:
        return [reference for reference in (self.policy, self.shared, self.personal) if reference is not None]


def counters(db: firestore.Client, *, lane: Lane, subject: str) -> Counters:
    if lane not in {"auth", "account", "diagnostics"} or not subject or "/" in subject:
        raise DiagnosticValueError("Invalid admission identity.")
    day: str = quota.utc_day()
    personal = db.collection(quota.USERS).document(subject).collection(ADMISSION).document(day)
    return Counters(lane, admin_controls.policy(db), db.collection(ADMISSION).document(day),
                    personal if lane != "auth" else None)


def count(records: transactions.Records, kept: Counters, *, enforced: bool) -> None:
    """Count an attempt, including one that fails later; never refund infrastructure work."""
    lane = kept.lane
    policy = records.get(kept.policy) or {}
    global_data = records.get(kept.shared) or {}
    user_data = (records.get(kept.personal) or {}) if kept.personal is not None else {}
    field: str = f"{lane}_requests"
    total: int = int(global_data.get(field, 0))
    limit: int = {"auth": AUTH_PER_DAY, "account": GLOBAL_REQUESTS_PER_DAY,
                  "diagnostics": GLOBAL_DIAGNOSTICS_PER_DAY}[lane]
    personal_limit = DIAGNOSTICS_PER_DAY if lane == "diagnostics" else ACCOUNT_REQUESTS_PER_DAY
    limit = policy.get({'auth': 'auth_requests', 'account': 'global_requests', 'diagnostics': 'global_diagnostics'}[lane], limit)
    personal_limit = policy.get('diagnostics_requests' if lane == 'diagnostics' else 'account_requests', personal_limit)
    personal_field = "diagnostics_requests" if lane == "diagnostics" else "requests"
    if enforced and total >= limit:
        raise Rejection(f"SHARED_{lane.upper()}_DAILY_LIMIT",
                        "Daily request limit reached. Resets at 00:00 UTC.", daily=True)
    if enforced and lane != "auth" and max(0, int(user_data.get(personal_field, 0)) - int(user_data.get(personal_field + "_credit", 0))) >= personal_limit:
        raise Rejection(f"PERSONAL_{lane.upper()}_DAILY_LIMIT",
                        "Daily request limit reached. Resets at 00:00 UTC.", daily=True)
    records.set(kept.shared, {field: firestore.Increment(1), "ttl": quota.ttl_after(2)}, merge=True)
    if kept.personal is not None:
        records.set(kept.personal, {personal_field: firestore.Increment(1), "ttl": quota.ttl_after(2)}, merge=True)


def take(db: firestore.Client, *, lane: Lane, subject: str) -> None:
    """Count one attempt in a transaction of its own."""
    kept = counters(db, lane=lane, subject=subject)
    transactions.on(db, kept.references, partial(count, kept=kept, enforced=usage_limits.enforced(db)), stage="admission")


def admit(db: firestore.Client, *, lane: Lane, user_id: str, token_version: int, default_limit: int) -> quota.Principal:
    """Count one attempt of an account, and see whether its session still holds and what it may spend."""
    kept = counters(db, lane=lane, subject=user_id)
    account = db.collection(quota.USERS).document(user_id)
    enforced = usage_limits.enforced(db)

    def look(records: transactions.Records) -> quota.Principal | quota.SessionRevoked:
        count(records, kept, enforced=enforced)
        try:
            return quota.principal(records.get(account), records.get(kept.policy), user_id=user_id,
                                   token_version=token_version, default_limit=default_limit)
        except quota.SessionRevoked as closed:
            return closed  # The attempt counts all the same.

    found = transactions.on(db, [*kept.references, account], look, stage="admission")
    if isinstance(found, quota.SessionRevoked):
        raise found
    return found
