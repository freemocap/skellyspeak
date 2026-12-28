"""Exercise the real SDK retry decorator without network or private records."""
from unittest.mock import Mock

import pytest
from google.api_core.exceptions import Aborted, DeadlineExceeded
from google.cloud import firestore

from server.app import transactions
from server.app.diagnostics import runtime
from server.tests.accounting.test_quota import FakeDb, FakeTransaction


def transaction_client(monkeypatch, commits):
    client = Mock()
    created = []
    retry_ids = []
    outcomes = iter(commits)

    def create(*, max_attempts):
        transaction = firestore.Transaction(client, max_attempts=max_attempts)
        created.append(transaction)

        def begin(retry_id=None):
            retry_ids.append(retry_id)
            transaction._id = f"transaction-{len(retry_ids)}".encode()

        def commit():
            error = next(outcomes)
            if error is not None:
                raise error

        transaction._begin = begin
        transaction._commit = commit
        transaction._rollback = Mock()
        return transaction

    client.transaction.side_effect = create
    monkeypatch.setattr(transactions.time, "sleep", lambda _: None)
    return client, created, retry_ids


def test_aborted_commit_rolls_back_before_fresh_retry(monkeypatch):
    client, created, retry_ids = transaction_client(monkeypatch, [Aborted("contention"), None])

    @firestore.transactional
    def apply(transaction):
        if len(created) == 2:
            created[0]._rollback.assert_called_once()
        return "committed"

    assert transactions.run(client, apply) == "committed"
    assert len(created) == 2
    assert retry_ids == [None, None]


def test_exhausted_commits_fail_without_restarting_retry_budget(monkeypatch):
    client, created, retry_ids = transaction_client(monkeypatch, [Aborted("contention")] * 6)

    @firestore.transactional
    def apply(transaction):
        return "uncommitted"

    with pytest.raises(ValueError) as error:
        transactions.run(client, apply)
    assert isinstance(error.value.__cause__, Aborted)
    assert len(created) == 6 and len(retry_ids) == 6
    for transaction in created:
        transaction._rollback.assert_called_once()


def test_aborted_read_rolls_back_before_a_fresh_attempt(monkeypatch):
    client, created, _ = transaction_client(monkeypatch, [None])
    calls = 0

    @firestore.transactional
    def apply(transaction):
        nonlocal calls
        calls += 1
        if calls == 1:
            raise Aborted("read contention")
        created[0]._rollback.assert_called_once()
        return "committed"

    assert transactions.run(client, apply) == "committed"
    assert len(created) == 2


@pytest.mark.parametrize("error", [ValueError("invalid data"), DeadlineExceeded("unknown outcome")])
def test_non_abort_failures_are_never_replayed(monkeypatch, error):
    client, created, _ = transaction_client(monkeypatch, [])

    @firestore.transactional
    def apply(transaction):
        raise error

    with pytest.raises(type(error)):
        transactions.run(client, apply)
    assert len(created) == 1


def test_nobody_else_waits_while_a_transaction_backs_off(monkeypatch):
    client, _, _ = transaction_client(monkeypatch, [Aborted("contention"), None])
    held = []
    monkeypatch.setattr(transactions.time, "sleep", lambda _: held.append(transactions._local_transactions.locked()))

    @firestore.transactional
    def apply(transaction):
        assert transactions._local_transactions.locked()
        return "committed"

    assert transactions.run(client, apply) == "committed"
    assert held == [False]


def test_the_time_of_a_transaction_is_recorded_even_if_it_fails(monkeypatch):
    events = []
    monkeypatch.setattr(runtime, "emit", lambda event, **fields: events.append((event, fields)))
    client, _, _ = transaction_client(monkeypatch, [Aborted("contention"), None])

    @firestore.transactional
    def apply(transaction):
        return "committed"

    transactions.run(client, apply, stage="opening")

    @firestore.transactional
    def fail(transaction):
        raise RuntimeError("private")

    with pytest.raises(RuntimeError):
        transactions.run(transaction_client(monkeypatch, [])[0], fail, stage="closing")
    assert [(event, fields["stage"], fields["attempts"]) for event, fields in events] == [
        ("ledger_finished", "opening", 2), ("ledger_finished", "closing", 1)]
    for event, fields in events:
        safe = runtime.sanitize({"event": event, **fields})
        assert safe == {"event": event, **fields}, "nothing of it may be lost on its way to the logs"
        assert 0 <= safe["waited_ms"] <= safe["duration_ms"] + 1


class TestRecords:
    @pytest.fixture
    def db(self, monkeypatch):
        monkeypatch.setattr(firestore, "transactional", lambda function: function)
        return FakeDb()

    def test_a_change_is_seen_by_what_comes_after_it_and_written_once(self, db, monkeypatch):
        db.store["notes/one"] = {"count": 1, "kept": True}
        one, two = db.collection("notes").document("one"), db.collection("notes").document("two")
        written = []
        plain = FakeTransaction.set
        monkeypatch.setattr(FakeTransaction, "set", lambda self, ref, data, merge=False: written.append((ref.path, merge)) or plain(self, ref, data, merge=merge))

        def apply(records):
            records.set(one, {"count": firestore.Increment(2)}, merge=True)
            assert records.get(one) == {"count": 3, "kept": True}
            records.set(one, {"count": firestore.Increment(4), "last": "x"}, merge=True)
            records.set(two, {"state": "running", "count": 5})
            records.set(two, {"state": "done", "count": firestore.Increment(1)}, merge=True)
            assert records.get(two) == {"state": "done", "count": 6}
            assert written == []
        transactions.on(db, [one, two], apply, stage="other")
        assert db.store == {"notes/one": {"count": 7, "kept": True, "last": "x"}, "notes/two": {"state": "done", "count": 6}}
        assert written == [("notes/one", True), ("notes/two", False)]

    def test_what_has_not_been_read_cannot_be_looked_at_but_added_to(self, db):
        chart = db.collection("charts").document("today")

        def apply(records):
            records.set(chart, {"count": firestore.Increment(1)}, merge=True)
            with pytest.raises(KeyError):
                records.get(chart)
        for _ in range(2):
            transactions.on(db, [], apply, stage="other")
        assert db.store == {"charts/today": {"count": 2}}

    def test_nothing_is_written_if_it_raises(self, db):
        def apply(records):
            records.set(db.collection("notes").document("one"), {"count": 1})
            raise RuntimeError("stop")
        with pytest.raises(RuntimeError, match="stop"):
            transactions.on(db, [], apply, stage="other")
        assert db.store == {}
