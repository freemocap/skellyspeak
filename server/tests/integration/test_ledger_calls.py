"""What the ledger asks of the database, call by call, through the real client library. Nothing goes over the network."""
from __future__ import annotations

import time
from datetime import datetime, timezone
from functools import partial

import pytest
from google.cloud import firestore
from google.cloud.firestore_v1 import _helpers
from google.cloud.firestore_v1.types import document, firestore as calls, write

import server.app.accounting.budget as budget
import server.app.accounting.quota as quota
import server.app.admission.admission as admission
import server.app.admission.entry as entry


class Database:
    """The four calls that a transaction consists of, on a dictionary."""

    def __init__(self) -> None:
        self.documents: dict[str, dict] = {}
        self.asked: list[str] = []
        self.written: list[str] = []

    def begin_transaction(self, request, metadata, **options):
        self.asked.append("begin")
        return calls.BeginTransactionResponse(transaction=b"one")

    def batch_get_documents(self, request, metadata, **options):
        self.asked.append("read")
        assert request["transaction"] == b"one", "what is read outside of the transaction may have changed by its end"
        assert len(set(request["documents"])) == len(request["documents"])
        now = datetime.now(timezone.utc)
        for name in reversed(request["documents"]):
            if name in self.documents:
                found = document.Document(name=name, fields=_helpers.encode_dict(self.documents[name]), create_time=now, update_time=now)
                yield calls.BatchGetDocumentsResponse(found=found, read_time=now)
            else:
                yield calls.BatchGetDocumentsResponse(missing=name, read_time=now)

    def commit(self, request, metadata, **options):
        self.asked.append("commit")
        for one in request["writes"]:
            name = one.update.name
            self.written.append(name)
            data = _helpers.decode_dict(one.update.fields, None)
            before = self.documents.get(name, {}) if one.update_mask or one.update_transforms and not data else {}
            self.documents[name] = {**before, **data}
            for transform in one.update_transforms:
                field = transform.field_path.strip("`")
                self.documents[name][field] = (self.documents[name].get(field, 0) + _helpers.decode_value(transform.increment, None)
                                               if "increment" in transform else datetime.now(timezone.utc))
        return calls.CommitResponse(write_results=[write.WriteResult() for _ in request["writes"]])

    def rollback(self, request, metadata, **options):
        self.asked.append("rollback")


@pytest.fixture
def database() -> Database:
    return Database()


@pytest.fixture
def client(database: Database) -> firestore.Client:
    client = firestore.Client(project="test-project")
    client._firestore_api_internal = database
    return client


def content(client: firestore.Client, database: Database, *path: str) -> dict:
    return database.documents[client.document(*path)._document_path]


def test_one_answer_costs_six_calls_and_each_document_one_write(client: firestore.Client, database: Database) -> None:
    learner = client.collection(quota.USERS).document("learner")
    database.documents[learner._document_path] = {"token_version": 0}
    attempt = f"{int(time.time())}-{1:032x}"
    who, [place] = entry.enter(client, user_id="learner", token_version=0, default_limit=1000, global_limit=5000,
                               attempts=[entry.Attempt(attempt, "a" * 64, 100)])
    assert who.daily_limit == 1000 and place.reservation is not None
    assert database.asked == ["begin", "read", "commit"]
    assert len(set(database.written)) == len(database.written)
    day = quota.utc_day()
    assert content(client, database, "users", "learner", "admission", day)["requests"] == 2
    assert content(client, database, "admission", day)["account_requests"] == 2
    for path in (("users", "learner", "usage", day), ("global_usage", day), ("usage_timeline", place.reservation.buckets[0])):
        found = content(client, database, *path)
        assert (found["micros"], found["requests"]) == (100, 1), path

    database.asked.clear()
    database.written.clear()
    entry.leave(client, claim=place.claim, bill=budget.Bill(place.reservation, 35, 7, "generation"), state="succeeded")
    assert database.asked == ["begin", "read", "commit"]
    assert len(set(database.written)) == len(database.written)
    for path in (("users", "learner", "usage", day), ("global_usage", day), ("usage_timeline", place.reservation.buckets[1])):
        found = content(client, database, *path)
        assert (found["micros"], found["requests"], found["tokens"]) == (35, 1, 7), path
    assert content(client, database, "users", "learner", "work_control", "slots")["active"] == {}
    receipt = content(client, database, "users", "learner", "work_attempts", attempt)
    assert (receipt["state"], receipt["digest"]) == ("succeeded", "a" * 64), "the rest of it is still there"
    settled = content(client, database, "users", "learner", "reservations", place.reservation.request_id)
    assert (settled["status"], settled["actual_micros"], settled["reserved_micros"]) == ("settled", 35, 100)


def test_sound_is_counted_and_has_its_money_set_aside_in_three_calls(client: firestore.Client, database: Database) -> None:
    learner = client.collection(quota.USERS).document("learner")
    database.documents[learner._document_path] = {"token_version": 0}
    book = partial(entry.book, client, user_id="learner", default_limit=150, global_limit=5000, micros=100)
    reservation = book(token_version=0)
    assert database.asked == ["begin", "read", "commit"]
    day = quota.utc_day()
    held = content(client, database, "users", "learner", "reservations", reservation.request_id)
    assert (held["status"], held["reserved_micros"]) == ("pending", 100)
    # Neither one without money nor one with a closed session leaves a reservation behind, and both are counted.
    with pytest.raises(quota.QuotaExceeded):
        book(token_version=0)
    database.documents[learner._document_path]["token_version"] = 1
    with pytest.raises(quota.SessionRevoked):
        book(token_version=0)
    assert content(client, database, "users", "learner", "admission", day)["requests"] == 3
    assert content(client, database, "users", "learner", "usage", day)["micros"] == 100
    assert len([name for name in database.documents if "/reservations/" in name]) == 1


def test_letting_somebody_in_and_paying_take_three_calls_each(client: firestore.Client, database: Database) -> None:
    learner = client.collection(quota.USERS).document("learner")
    database.documents[learner._document_path] = {"token_version": 0}
    admission.admit(client, lane="diagnostics", user_id="learner", token_version=0, default_limit=1000)
    reservation = budget.reserve(client, user_id="learner", micros=100, user_limit=1000, global_limit=1000)
    budget.settle(client, reservation=reservation, actual_micros=35, tokens=7, status="settled", provider_id="generation")
    assert database.asked == ["begin", "read", "commit"] * 3


def test_a_refused_group_is_rolled_back(client: firestore.Client, database: Database, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(admission, "ACCOUNT_REQUESTS_PER_DAY", 0)
    with pytest.raises(admission.Rejection):
        entry.enter(client, user_id="learner", token_version=0, default_limit=1000, global_limit=5000, attempts=[])
    assert database.asked == ["begin", "read", "rollback"]
    assert database.written == []
