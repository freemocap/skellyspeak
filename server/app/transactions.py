"""Short transactions on the ledger, with bounded retries where another instance was quicker."""

from __future__ import annotations

import random
import time
from collections.abc import Callable, Iterable
from typing import TypeVar
from threading import Lock

from google.api_core.exceptions import Aborted
from google.cloud import firestore

from server.app.diagnostics import runtime

T = TypeVar("T")
ATTEMPTS = 6
_local_transactions = Lock()


class Records:
    """The documents that one transaction is about, read in one trip to the database and written in one.

    Each trip takes the database about 13 ms, whoever has asked waits for all of them, and so does every other request
    of this instance. Work that belongs together therefore shares one set of records. Whatever has been set is seen by
    what comes after it, as if each had been a transaction of its own.
    """

    def __init__(self, transaction: firestore.Transaction, references: Iterable[firestore.DocumentReference]) -> None:
        self._transaction = transaction
        self._data: dict[str, dict | None] = {}
        self._changes: dict[str, tuple[firestore.DocumentReference, dict[str, object], bool]] = {}
        self.read(references)

    def read(self, references: Iterable[firestore.DocumentReference]) -> None:
        """Reads whichever of these it does not have yet. That is another trip, and only possible before `write`."""
        missing = {reference.path: reference for reference in references if reference.path not in self._data}
        if missing:
            for snapshot in self._transaction.get_all(list(missing.values())):
                self._data[snapshot.reference.path] = snapshot.to_dict()

    def get(self, reference: firestore.DocumentReference) -> dict | None:
        """What it says by now, or None if it is not there. It has to be one of those that have been read."""
        return self._data[reference.path]

    def set(self, reference: firestore.DocumentReference, data: dict[str, object], *, merge: bool = False) -> None:
        """Changes it, as `Transaction.set` does. With `merge`, a document need not have been read."""
        path = reference.path
        view: dict[str, object] = dict(self._data.get(path) or {}) if merge else {}
        _, change, merged = self._changes.get(path, (reference, {}, True)) if merge else (reference, {}, False)
        change = dict(change)
        for name, value in data.items():
            if isinstance(value, firestore.Increment):
                view[name] = int(view.get(name) or 0) + value.value
                before = change.get(name)
                if isinstance(before, firestore.Increment):
                    value = firestore.Increment(before.value + value.value)
                elif name in change:
                    value = int(before or 0) + value.value
            else:
                view[name] = value
            change[name] = value
        if path in self._data or not merge:
            self._data[path] = view
        self._changes[path] = (reference, change, merged)

    def write(self) -> None:
        for reference, data, merge in self._changes.values():
            self._transaction.set(reference, data, merge=merge)


def on(db: firestore.Client, references: Iterable[firestore.DocumentReference], operation: Callable[[Records], T],
       *, stage: str) -> T:
    """Runs an operation on these documents in one transaction. Nothing is written if it raises."""
    references = list(references)

    @firestore.transactional
    def apply(transaction: firestore.Transaction) -> T:
        records = Records(transaction, references)
        result = operation(records)
        records.write()
        return result

    return run(db, apply, stage=stage)


def run(db: firestore.Client, operation: Callable[[firestore.Transaction], T], *, stage: str = "other") -> T:
    began = time.monotonic()
    waited = 0.0
    attempt = 0
    try:
        while True:
            attempt += 1
            asked = time.monotonic()
            try:
                # Serialize local ledger work; Firestore transactions arbitrate other instances.
                with _local_transactions:
                    waited += time.monotonic() - asked
                    # A fresh transaction releases contention locks before the backoff.
                    result = operation(db.transaction(max_attempts=1))
                break
            except (Aborted, ValueError) as error:
                if not isinstance(error, Aborted) and not isinstance(error.__cause__, Aborted):
                    raise
                if attempt == ATTEMPTS:
                    raise
                # Give competing instances time to commit before re-entering the
                # same document locks. Tiny delays kept emulator contenders aligned
                # across all six attempts; neither add attempts nor retry ambiguity.
                # Other work of this instance goes on in the meantime.
                time.sleep(random.uniform(0.1, min(5.0, 0.5 * 2 ** (attempt - 1))))
    finally:
        runtime.emit("ledger_finished", stage=stage, attempts=attempt, waited_ms=round(waited * 1000),
                     duration_ms=round((time.monotonic() - began) * 1000))
    from server.app.diagnostics.admin_events import notify
    notify()
    return result
