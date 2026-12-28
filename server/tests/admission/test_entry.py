"""Opening and closing in one transaction each keep every rule of the transactions they replace."""
from __future__ import annotations

import time
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi import HTTPException

import server.app.accounting.budget as budget
import server.app.accounting.quota as quota
import server.app.admission.admission as admission
import server.app.admission.entry as entry
import server.app.admission.work_admission as work
from server.tests.accounting.test_budget import ledger  # noqa: F401  (fixture)
from server.tests.accounting.test_quota import FakeDb, FakeTransaction

DAY_LIMIT, SHARED_LIMIT = 1000, 5000


def attempt(number: int, *, micros: int = 100, digest: str = "a" * 64, fault: HTTPException | None = None) -> entry.Attempt:
    return entry.Attempt(f"{int(time.time())}-{number:032x}", digest, micros, fault)


def enter(db: FakeDb, *attempts: entry.Attempt, user: str = "learner", version: int = 0, shared: int = SHARED_LIMIT) -> list[entry.Place]:
    db.store.setdefault(f"users/{user}", {"token_version": 0})
    return entry.enter(db, user_id=user, token_version=version, default_limit=DAY_LIMIT, global_limit=shared, attempts=attempts)[1]


def requests(db: FakeDb, user: str = "learner") -> tuple[int, int]:
    """How many attempts have been counted, for everybody and for one account."""
    day = quota.utc_day()
    return (db.store.get(f"admission/{day}", {}).get("account_requests", 0),
            db.store.get(f"users/{user}/admission/{day}", {}).get("requests", 0))


def plain(db: FakeDb, attempt_id: str) -> dict:
    """The ledger without what is drawn by lot or taken from the clock."""
    def clean(data: dict) -> dict:
        return {name: sorted(value) if name == "active" else [bucket[0] for bucket in value] if name == "timeline_buckets" else value
                for name, value in data.items() if name not in {"ttl", "owner", "expires_at", "created_at", "updated_at"}}
    def named(path: str) -> str:
        return "reservation" if "/reservations/" in path else path[:16] if path.startswith("usage_timeline/") else path
    return {named(path): clean(data) for path, data in db.store.items()}


@pytest.mark.parametrize("cost", [0, 35, 100, 640])
def test_the_ledger_ends_as_if_each_part_had_been_done_by_itself(ledger: FakeDb, cost: int) -> None:
    one = attempt(1)
    [place] = enter(ledger, one)
    opened = plain(ledger, one.attempt_id)
    entry.leave(ledger, claim=place.claim, bill=budget.Bill(place.reservation, cost, 7, "generation"), state="succeeded")
    closed = plain(ledger, one.attempt_id)

    ledger.store.clear()
    ledger.store["users/learner"] = {"token_version": 0}
    who = admission.admit(ledger, lane="account", user_id="learner", token_version=0, default_limit=DAY_LIMIT)
    admission.take(ledger, lane="account", subject="learner")
    held = work.claim(ledger, user_id="learner", attempt_id=one.attempt_id, digest=one.digest)
    reservation = budget.reserve(ledger, user_id="learner", micros=one.micros, user_limit=who.daily_limit, global_limit=SHARED_LIMIT)
    assert opened == plain(ledger, one.attempt_id)
    budget.settle(ledger, reservation=reservation, actual_micros=cost, tokens=7, status="settled", provider_id="generation")
    work.finish(ledger, claim=held, state="succeeded")
    assert closed == plain(ledger, one.attempt_id)


def test_opening_and_closing_take_three_trips_each(ledger: FakeDb, monkeypatch: pytest.MonkeyPatch) -> None:
    """Begin, read, commit. Everybody who waits for an answer waits for every trip, and there used to be 33."""
    reads = []
    get_all = FakeTransaction.get_all
    monkeypatch.setattr(FakeTransaction, "get_all", lambda self, references: reads.append(len(references)) or get_all(self, references))
    monkeypatch.setattr(FakeTransaction, "get", lambda *args: pytest.fail("one document in a trip of its own"))
    begun = []
    transaction = FakeDb.transaction
    monkeypatch.setattr(FakeDb, "transaction", lambda self, **options: begun.append(1) or transaction(self, **options))
    [place] = enter(ledger, attempt(1))
    assert (len(begun), len(reads)) == (1, 1)
    entry.leave(ledger, claim=place.claim, bill=budget.Bill(place.reservation, 35, 7, "generation"), state="succeeded")
    assert (len(begun), len(reads)) == (2, 2)


def test_every_item_of_a_group_sees_what_the_ones_before_it_have_taken(ledger: FakeDb) -> None:
    places = enter(ledger, *[attempt(number, micros=400) for number in range(4)])
    assert [place.reservation is not None for place in places] == [True, True, False, False]
    assert {place.refusal.code for place in places[2:]} == {"PERSONAL_ALLOWANCE_EXHAUSTED"}
    assert quota.read_balance(ledger, "learner", limit=DAY_LIMIT).used == 800
    assert requests(ledger) == (5, 5), "the request and four items"
    states = {path.rsplit("/", 1)[-1]: data["state"] for path, data in ledger.store.items() if "/work_attempts/" in path}
    assert [states[place.claim.attempt_id] for place in places] == ["running", "running", "failed", "failed"]
    assert set(ledger.store["users/learner/work_control/slots"]["active"]) == {place.claim.attempt_id for place in places[:2]}


def test_what_cannot_be_asked_costs_nothing(ledger: FakeDb) -> None:
    fault = HTTPException(400, "Invalid structured request for the selected provider.")
    broken, fine = enter(ledger, attempt(1, fault=fault), attempt(2))
    assert broken.refusal is fault and broken.reservation is None
    assert fine.reservation is not None
    assert sum("/reservations/" in path for path in ledger.store) == 1


def test_a_request_without_room_leaves_no_trace(ledger: FakeDb, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(admission, "ACCOUNT_REQUESTS_PER_DAY", 3)
    first, second = enter(ledger, attempt(1), attempt(2))
    assert first.reservation is not None and second.reservation is not None
    before = dict(ledger.store)
    with pytest.raises(admission.Rejection) as refused:
        enter(ledger, attempt(3))
    assert refused.value.code == "PERSONAL_ACCOUNT_DAILY_LIMIT"
    assert ledger.store == before


def test_the_limit_can_be_reached_in_the_middle_of_a_group(ledger: FakeDb, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(admission, "GLOBAL_REQUESTS_PER_DAY", 2)
    first, second = enter(ledger, attempt(1), attempt(2))
    assert first.reservation is not None
    assert second.claim is None and second.refusal.code == "SHARED_ACCOUNT_DAILY_LIMIT"
    assert requests(ledger) == (2, 2)
    assert sum("/work_attempts/" in path for path in ledger.store) == 1


def test_a_closed_session_counts_and_gets_nothing(ledger: FakeDb) -> None:
    ledger.store["users/learner"] = {"token_version": 3}
    with pytest.raises(quota.SessionRevoked):
        enter(ledger, attempt(1), version=2)
    assert requests(ledger) == (1, 1)
    assert not any("/work_attempts/" in path or "/reservations/" in path for path in ledger.store)


def test_an_attempt_has_its_turn_once_and_is_paid_for_once(ledger: FakeDb) -> None:
    one = attempt(1)
    with ThreadPoolExecutor(max_workers=8) as pool:
        places = [place for [place] in pool.map(lambda _: enter(ledger, one), range(16))]
    assert sum(place.reservation is not None for place in places) == 1
    assert sum(place.claim.acquired for place in places) == 1
    assert quota.read_balance(ledger, "learner", limit=DAY_LIMIT).used == 100
    [other] = enter(ledger, entry.Attempt(one.attempt_id, "b" * 64, 100))
    assert other.refusal.status_code == 409 and other.reservation is None


def test_simultaneous_groups_cannot_overspend(ledger: FakeDb) -> None:
    def ask(number: int) -> bool:
        [place] = enter(ledger, attempt(number), user=f"learner-{number}", shared=600)
        return place.reservation is not None
    with ThreadPoolExecutor(max_workers=12) as pool:
        assert sum(pool.map(ask, range(24))) == 6
    assert ledger.store[f"global_usage/{quota.utc_day()}"]["micros"] == 600


def test_paused_spending_stops_every_item(ledger: FakeDb) -> None:
    ledger.store["service_controls/spending"] = {"blocked": True}
    [place] = enter(ledger, attempt(1))
    assert place.refusal.code == "SPENDING_PAUSED"
    assert place.refusal.resets_at is None


def test_closing_twice_or_for_somebody_else_changes_nothing(ledger: FakeDb) -> None:
    [place] = enter(ledger, attempt(1))
    bill = budget.Bill(place.reservation, 35, 7, "generation")
    entry.leave(ledger, claim=place.claim, bill=bill, state="succeeded")
    before = dict(ledger.store)
    entry.leave(ledger, claim=place.claim, bill=bill, state="succeeded")
    assert ledger.store == before
    with pytest.raises(RuntimeError):
        entry.leave(ledger, claim=place.claim, bill=budget.Bill(place.reservation, 36, 7, "generation"), state="succeeded")
    assert ledger.store == before
