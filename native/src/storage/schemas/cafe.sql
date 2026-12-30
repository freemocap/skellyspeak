-- A shift behind the counter of a café. It lasts for as long as its session of Practice does.
CREATE TABLE cafe_shifts (
    id TEXT PRIMARY KEY,
    learner_id TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
    village_id TEXT REFERENCES villages(id) ON DELETE SET NULL,
    language_id TEXT NOT NULL CHECK(length(trim(language_id)) > 0),
    session_id TEXT NOT NULL UNIQUE REFERENCES drill_sessions(id) ON DELETE CASCADE,
    -- With several guests at a time and a clock.
    rush INTEGER NOT NULL CHECK(rush IN (0,1)),
    -- How long the orders were, and how long they are from the next shift on.
    step INTEGER NOT NULL CHECK(step > 0),
    leads_to INTEGER CHECK(leads_to > 0),
    started_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    -- What came of it, once it is over.
    finished_at TEXT,
    coins INTEGER CHECK(coins >= 0)
);
CREATE INDEX cafe_shifts_language ON cafe_shifts(learner_id, language_id);

-- Somebody who wanted something in one of them.
CREATE TABLE cafe_guests (
    shift_id TEXT NOT NULL REFERENCES cafe_shifts(id) ON DELETE CASCADE,
    nth INTEGER NOT NULL CHECK(nth >= 0),
    npc_id TEXT REFERENCES village_npcs(id) ON DELETE SET NULL,
    -- What they said, what one says back to them, and what they wanted.
    text TEXT NOT NULL CHECK(length(trim(text)) > 0),
    back TEXT NOT NULL CHECK(length(trim(back)) > 0),
    wants_json TEXT NOT NULL CHECK(json_valid(wants_json)),
    -- The card in Practice for saying it back, and whether it was only made for that.
    drill_item_id TEXT REFERENCES drill_items(id) ON DELETE SET NULL,
    own_card INTEGER NOT NULL DEFAULT 0 CHECK(own_card IN (0,1)),
    -- How often they were brought something else first, and whether the words were there to read.
    misses INTEGER NOT NULL DEFAULT 0 CHECK(misses >= 0),
    read INTEGER NOT NULL DEFAULT 0 CHECK(read IN (0,1)),
    served_at TEXT,
    coins INTEGER NOT NULL DEFAULT 0 CHECK(coins >= 0),
    tip INTEGER NOT NULL DEFAULT 0 CHECK(tip >= 0),
    PRIMARY KEY(shift_id, nth)
);
