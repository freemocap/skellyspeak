"""What has to be settled before an AI is asked, and after it has answered, each in one transaction.

The same rules apply as where each part has a transaction of its own (admission, work_admission, budget), in the same
order. Only the trips to the database are shared: there were 33 of them for one answer, one after the other, and every
other request of the instance waited for them too.
"""
from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal

from fastapi import HTTPException
from google.cloud import firestore

import server.app.accounting.budget as budget
import server.app.accounting.quota as quota
import server.app.admission.admission as admission
import server.app.admission.work_admission as work
import server.app.transactions as transactions
from server.app.accounting import usage_limits
from server.app.diagnostics.observability import Rejection


@dataclass(frozen=True)
class Attempt:
    """One item of a request: who it is, what it asks for, and how much money it may need."""

    attempt_id: str
    digest: str
    micros: int
    # Why it cannot be asked at all. It has its turn then like any other, but no money is set aside for it.
    fault: HTTPException | None = None


@dataclass(frozen=True)
class Place:
    """What an attempt has got: its turn and the money for it, or the reason why it has to stay out."""

    claim: work.Claim | None = None
    reservation: budget.Reservation | None = None
    refusal: HTTPException | None = None


def refusal(error: quota.QuotaExceeded) -> Rejection:
    return Rejection(error.code, str(error), daily=error.code != "SPENDING_PAUSED")


def enter(db: firestore.Client, *, user_id: str, token_version: int, default_limit: int, global_limit: int,
          attempts: Sequence[Attempt]) -> tuple[quota.Principal, list[Place]]:
    """Count the request, see whether the session still holds, and give every attempt its turn and its money.

    Raises if there is no room for the request itself or if the session is closed. A closed session counts all the same.
    What an attempt is refused for concerns only that one.
    """
    kept = admission.counters(db, lane="account", subject=user_id)
    account = db.collection(quota.USERS).document(user_id)
    enforced = usage_limits.enforced(db)
    wanted = []
    for attempt in attempts:
        work.identity(user_id, attempt.attempt_id, attempt.digest)
        reservation = budget.plan(user_id=user_id, micros=attempt.micros)
        wanted.append((attempt, work.desk(db, user_id=user_id, attempt_id=attempt.attempt_id), reservation, budget.books(db, reservation)))

    def admit(records: transactions.Records, who: quota.Principal, attempt: Attempt, desk: work.Desk,
              reservation: budget.Reservation, books: budget.Books) -> Place:
        try:
            # Each item consumes infrastructure admission, including duplicates.
            admission.count(records, kept, enforced=enforced)
            claim = work.admit(records, desk, user_id=user_id, attempt_id=attempt.attempt_id, digest=attempt.digest)
        except HTTPException as error:
            return Place(refusal=error)
        if not claim.acquired:
            return Place(claim)
        fault = attempt.fault
        if fault is None:
            try:
                budget.hold(records, books, reservation, user_limit=who.daily_limit, global_limit=global_limit, enforced=enforced)
                return Place(claim, reservation)
            except quota.QuotaExceeded as error:
                fault = refusal(error)
        work.release(records, desk, claim=claim, state="failed")
        return Place(claim, refusal=fault)

    def apply(records: transactions.Records) -> tuple[quota.Principal | quota.SessionRevoked, list[Place]]:
        admission.count(records, kept, enforced=enforced)
        try:
            who = quota.principal(records.get(account), records.get(kept.policy), user_id=user_id,
                                  token_version=token_version, default_limit=default_limit)
        except quota.SessionRevoked as closed:
            return closed, []
        return who, [admit(records, who, *one) for one in wanted]

    references = [*kept.references, account]
    for _, desk, _, books in wanted:
        references += [*desk.references, *books.before]
    who, places = transactions.on(db, references, apply, stage="opening")
    if isinstance(who, quota.SessionRevoked):
        raise who
    return who, places


def book(db: firestore.Client, *, user_id: str, token_version: int, default_limit: int, global_limit: int,
         micros: int) -> budget.Reservation:
    """Count a request that has no turn to wait for, see whether its session still holds, and set its money aside.

    One that is refused its money, or whose session is closed, counts all the same.
    """
    kept = admission.counters(db, lane="account", subject=user_id)
    account = db.collection(quota.USERS).document(user_id)
    enforced = usage_limits.enforced(db)
    reservation = budget.plan(user_id=user_id, micros=micros)
    books = budget.books(db, reservation)

    def apply(records: transactions.Records) -> quota.SessionRevoked | quota.QuotaExceeded | None:
        admission.count(records, kept, enforced=enforced)
        try:
            who = quota.principal(records.get(account), records.get(kept.policy), user_id=user_id,
                                  token_version=token_version, default_limit=default_limit)
            budget.hold(records, books, reservation, user_limit=who.daily_limit, global_limit=global_limit, enforced=enforced)
        except (quota.SessionRevoked, quota.QuotaExceeded) as refused:
            return refused
        return None

    refused = transactions.on(db, [*kept.references, account, *books.before], apply, stage="opening")
    if refused is not None:
        raise refused
    return reservation


def leave(db: firestore.Client, *, claim: work.Claim, bill: budget.Bill,
          state: Literal["succeeded", "failed", "unknown"]) -> None:
    """Write down what an attempt has cost, and end its turn."""
    desk = work.desk(db, user_id=claim.user_id, attempt_id=claim.attempt_id)
    books = budget.books(db, bill.reservation)

    def apply(records: transactions.Records) -> None:
        budget.correct(records, books, bill)
        work.release(records, desk, claim=claim, state=state)

    transactions.on(db, [*books.after, *desk.references], apply, stage="closing")
