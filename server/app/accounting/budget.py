"""Atomic admission and exactly-once settlement of provider requests."""

from __future__ import annotations
from server.app.diagnostics.exceptions import DiagnosticValueError, DiagnosticRuntimeError

from server.app.accounting import admin_controls, usage_limits

import secrets
from dataclasses import dataclass, replace
from datetime import date, datetime, timezone, timedelta
from functools import partial
from typing import Literal

from google.cloud import firestore

import server.app.accounting.quota as quota
import server.app.transactions as transactions

RESERVATIONS = "reservations"
CONTROLS = "service_controls"
SPENDING = "spending"
TIMELINE = "usage_timeline"


@dataclass(frozen=True)
class Reservation:
    user_id: str
    request_id: str
    day: str
    micros: int
    # The minute and the hour of the chart that it is part of, as far as they are known.
    buckets: tuple[str, ...] = ()


@dataclass(frozen=True)
class Books:
    """The documents that one reservation is written down in."""

    policy: firestore.DocumentReference
    control: firestore.DocumentReference
    usage: firestore.DocumentReference
    shared: firestore.DocumentReference
    record: firestore.DocumentReference
    timeline: dict[str, firestore.DocumentReference]

    @property
    def before(self) -> list[firestore.DocumentReference]:
        """What has to be known to set the money aside."""
        return [self.policy, self.control, self.usage, self.shared]

    @property
    def after(self) -> list[firestore.DocumentReference]:
        """What has to be known to settle it."""
        return [self.record, self.usage, self.shared, *self.timeline.values()]


def plan(*, user_id: str, micros: int) -> Reservation:
    """A reservation that has not been made yet."""
    if micros <= 0:
        raise DiagnosticValueError("Reservation must be positive and limits nonnegative.")
    stamp = int(datetime.now(timezone.utc).timestamp())
    return Reservation(user_id, secrets.token_urlsafe(24), quota.utc_day(), micros,
                       (f"m{stamp // 60 * 60}", f"h{stamp // 3600 * 3600}"))


def books(db: firestore.Client, reservation: Reservation) -> Books:
    user = db.collection(quota.USERS).document(reservation.user_id)
    return Books(admin_controls.policy(db), db.collection(CONTROLS).document(SPENDING),
                 user.collection(quota.USAGE).document(reservation.day),
                 db.collection(quota.GLOBAL_USAGE).document(reservation.day),
                 user.collection(RESERVATIONS).document(reservation.request_id),
                 {bucket: db.collection(TIMELINE).document(bucket) for bucket in reservation.buckets})


def hold(records: transactions.Records, kept: Books, reservation: Reservation, *, user_limit: int, global_limit: int,
         enforced: bool) -> None:
    """Set the money aside, or refuse. Nothing is changed if it raises."""
    if user_limit < 0 or global_limit < 0:
        raise DiagnosticValueError("Reservation must be positive and limits nonnegative.")
    micros = reservation.micros
    policy = records.get(kept.policy) or {}
    personal = records.get(kept.usage) or {}
    global_usage = records.get(kept.shared) or {}
    controls = records.get(kept.control) or {}
    if controls.get("blocked") or global_usage.get("blocked"):
        raise quota.QuotaExceeded("Hosted spending is paused while a provider billing discrepancy is investigated.", code="SPENDING_PAUSED")
    for data, limit, label in (
        (personal, user_limit + int(personal.get("micros_credit", 0)), "Your"),
        (global_usage, policy.get("global_daily_micros", global_limit), "The shared")
    ):
        if enforced and int(data.get("micros", 0)) + micros > limit:
            raise quota.QuotaExceeded(
                f"{label} remaining daily allowance cannot cover this request. "
                "Wait for pending requests to finish or for the 00:00 UTC reset.",
                code="PERSONAL_ALLOWANCE_EXHAUSTED" if label == "Your" else "SHARED_ALLOWANCE_EXHAUSTED"
            )
    entry = {
        "micros": firestore.Increment(micros),
        "requests": firestore.Increment(1),
        "day": reservation.day,
        "ttl": quota.ttl_after(quota.USAGE_RETENTION_DAYS),
    }
    for reference in (kept.usage, kept.shared, *kept.timeline.values()):
        records.set(reference, entry, merge=True)
    # Unresolved charges do not expire: they require reconciliation.
    records.set(kept.record, {
        "day": reservation.day, "reserved_micros": micros,
        "status": "pending", "created_at": firestore.SERVER_TIMESTAMP,
        "timeline_buckets": list(reservation.buckets),
    })


def reserve(
    db: firestore.Client, *, user_id: str, micros: int, user_limit: int, global_limit: int
) -> Reservation:
    """Set money aside in a transaction of its own."""
    reservation = plan(user_id=user_id, micros=micros)
    kept = books(db, reservation)
    transactions.on(db, kept.before, partial(hold, kept=kept, reservation=reservation, user_limit=user_limit,
                                             global_limit=global_limit, enforced=usage_limits.enforced(db)), stage="reservation")
    return reservation


@dataclass(frozen=True)
class Bill:
    """What a reserved request has cost in the end, as far as anybody knows."""

    reservation: Reservation
    actual_micros: int
    tokens: int
    provider_id: str
    status: Literal["settled", "unknown"] = "settled"
    cost_basis: Literal["reported", "estimate"] = "reported"

    def __post_init__(self) -> None:
        if self.actual_micros < 0 or self.tokens < 0:
            raise DiagnosticValueError("Usage cannot be negative.")
        if self.status == "unknown" and self.actual_micros != self.reservation.micros:
            raise DiagnosticValueError("Unknown usage must retain the complete reservation.")


def correct(records: transactions.Records, kept: Books, bill: Bill, *, historical: bool = False) -> None:
    """Replace what was set aside by what it has cost, once."""
    reservation, actual_micros, tokens = bill.reservation, bill.actual_micros, bill.tokens
    stored = records.get(kept.record)
    personal = records.get(kept.usage)
    global_usage = records.get(kept.shared)
    if stored is None:
        raise DiagnosticRuntimeError("Reservation is missing; refusing an untracked charge.")
    if stored["day"] != reservation.day or stored["reserved_micros"] != reservation.micros:
        raise DiagnosticRuntimeError("Reservation identity does not match its ledger record.")
    if stored["status"] == "settled":
        if (stored["actual_micros"], stored["tokens"], stored["provider_id"], stored.get("cost_basis", "reported")) != (
            actual_micros, tokens, bill.provider_id, bill.cost_basis
        ):
            raise DiagnosticRuntimeError("Conflicting settlement for a completed request.")
        return
    if stored["status"] == "unknown" and bill.status == "unknown":
        return
    missing_ledgers = personal is None or global_usage is None
    if missing_ledgers and not historical:
        raise DiagnosticRuntimeError("Daily ledger is missing; refusing to create a negative settlement balance.")
    previous_tokens = int(stored.get("tokens", 0))
    correction = {
        "micros": firestore.Increment(actual_micros - reservation.micros),
        "tokens": firestore.Increment(tokens - previous_tokens),
    }
    # Retained historical ledgers still receive their exact correction. TTL
    # deleted ledgers stay deleted; a verified receipt finalizes only the
    # surviving reservation and any surviving aggregates.
    for reference, data in ((kept.usage, personal), (kept.shared, global_usage)):
        if data is not None:
            if int(data["micros"]) + actual_micros - reservation.micros < 0:
                raise DiagnosticRuntimeError("Settlement would make a daily balance negative.")
            records.set(reference, correction, merge=True)
    # Reservations are estimates, not provider price ceilings. Record the
    # actual charge; later admissions use the corrected daily balances.
    result: dict[str, object] = {
        "status": bill.status, "actual_micros": actual_micros, "tokens": tokens,
        "provider_id": bill.provider_id, "cost_basis": bill.cost_basis, "updated_at": firestore.SERVER_TIMESTAMP,
    }
    if historical and missing_ledgers:
        result["historical_finalization"] = True
    if bill.status == "settled":
        result["ttl"] = quota.ttl_after(quota.USAGE_RETENTION_DAYS)
    # Expired chart buckets stay absent; never recreate a negative correction.
    if not historical:
        for bucket in stored.get("timeline_buckets", []):
            if records.get(kept.timeline[bucket]) is not None:
                records.set(kept.timeline[bucket], correction, merge=True)
    records.set(kept.record, result, merge=True)


def settle(
    db: firestore.Client, *, reservation: Reservation, actual_micros: int,
    tokens: int, status: Literal["settled", "unknown"], provider_id: str,
    allow_expired_ledgers: bool = False,
    cost_basis: Literal["reported", "estimate"] = "reported",
) -> None:
    """Settle one reservation in a transaction of its own."""
    # Only receipt-verified reconciliation opts into historical finalization.
    # A whole extra day ensures every timestamp in the UTC day has expired.
    historical = allow_expired_ledgers and status == "settled" and (
        date.fromisoformat(reservation.day) + timedelta(days=quota.USAGE_RETENTION_DAYS + 1)
        <= date.fromisoformat(quota.utc_day())
    )
    bill = Bill(reservation, actual_micros, tokens, provider_id, status, cost_basis)
    known = books(db, reservation)

    def apply(records: transactions.Records) -> None:
        kept = known
        # Whoever settles from the record of a reservation learns only there which charts it is part of.
        buckets = tuple((records.get(kept.record) or {}).get("timeline_buckets", []))
        if set(buckets) - set(reservation.buckets):
            kept = books(db, replace(reservation, buckets=buckets))
            records.read(kept.timeline.values())
        correct(records, kept, bill, historical=historical)

    transactions.on(db, known.after, apply, stage="settlement")
