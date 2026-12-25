-- What was going on with a villager at a visit, and where it was held. Settled by the first words
-- of the visit. One from before this was kept has no line: its scene follows from the others.
CREATE TABLE village_visits (
    conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
    scene_id TEXT NOT NULL CHECK(length(trim(scene_id)) > 0),
    indoors INTEGER NOT NULL CHECK(indoors IN (0,1)),
    created_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- What the learner does by saying it: one line for each thing that a message does. It is read from
-- the message as that is sent, so that whoever answers knows, and comes true with the answer.
-- `offer` and `request` change nothing by themselves; a yes to what is said back does. `refused`
-- is what could not be done.
CREATE TABLE village_deeds (
    sequence INTEGER PRIMARY KEY AUTOINCREMENT CHECK(sequence BETWEEN 1 AND 4294967295),
    learner_id TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
    village_id TEXT NOT NULL REFERENCES villages(id) ON DELETE CASCADE,
    npc_id TEXT NOT NULL REFERENCES village_npcs(id) ON DELETE CASCADE,
    conversation_id TEXT NOT NULL CHECK(length(trim(conversation_id)) > 0),
    turn_id TEXT NOT NULL CHECK(length(trim(turn_id)) > 0),
    kind TEXT NOT NULL CHECK(kind IN ('goodbye','gift','offer','request','purchase','order','refused')),
    -- A shop item, or what the café serves. A goodbye is about nothing.
    item_id TEXT NOT NULL DEFAULT '',
    price INTEGER NOT NULL DEFAULT 0 CHECK(price >= 0),
    -- The words that did it, as the learner put them.
    words TEXT NOT NULL,
    done_at TEXT,
    created_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE(turn_id, kind, item_id)
);
CREATE INDEX village_deeds_conversation ON village_deeds(conversation_id);
CREATE INDEX village_deeds_villager ON village_deeds(npc_id, kind);
