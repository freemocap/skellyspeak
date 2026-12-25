-- What was understood in a village, one line for each reply, and never changed. A line that names a
-- place is a dewdrop that made one patch of thorns let go there; a place is open once all of its
-- patches have. A line without one was understood as well and cleared nothing: the finished visit
-- it belongs to had cleared that patch already, or no thorns were left.
CREATE TABLE village_dewdrops (
    sequence INTEGER PRIMARY KEY AUTOINCREMENT CHECK(sequence BETWEEN 1 AND 4294967295),
    learner_id TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
    village_id TEXT NOT NULL REFERENCES villages(id) ON DELETE CASCADE,
    npc_id TEXT NOT NULL REFERENCES village_npcs(id) ON DELETE CASCADE,
    conversation_id TEXT NOT NULL CHECK(length(trim(conversation_id)) > 0),
    source_kind TEXT NOT NULL CHECK(source_kind IN ('understood','whole_visit')),
    source_id TEXT NOT NULL CHECK(length(trim(source_id)) > 0),
    slot_id TEXT CHECK(slot_id IS NULL OR length(trim(slot_id)) > 0),
    policy_id TEXT NOT NULL CHECK(length(trim(policy_id)) > 0),
    created_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE(learner_id, source_kind, source_id)
);
CREATE INDEX village_dewdrops_place ON village_dewdrops(village_id, slot_id);
CREATE INDEX village_dewdrops_conversation ON village_dewdrops(conversation_id);
CREATE TRIGGER village_dewdrops_immutable BEFORE UPDATE ON village_dewdrops
BEGIN SELECT RAISE(ABORT, 'Dewdrops are append-only'); END;

-- What the learner decided for a villager by saying it, and the turn that said it.
CREATE TABLE village_wishes (
    village_id TEXT NOT NULL REFERENCES villages(id) ON DELETE CASCADE,
    wish_id TEXT NOT NULL CHECK(length(trim(wish_id)) > 0),
    option_id TEXT NOT NULL CHECK(length(trim(option_id)) > 0),
    npc_id TEXT NOT NULL REFERENCES village_npcs(id) ON DELETE CASCADE,
    turn_id TEXT NOT NULL CHECK(length(trim(turn_id)) > 0),
    created_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    PRIMARY KEY(village_id, wish_id)
);

-- Since when a learner's practice pays coins: their first village, or the change to coins for
-- every kind of practice. Whatever is older was paid for under the rules of its time.
CREATE TABLE practice_coins (
    learner_id TEXT PRIMARY KEY REFERENCES learner(id) ON DELETE CASCADE,
    counted_from TEXT NOT NULL CHECK(length(trim(counted_from)) > 0)
);
