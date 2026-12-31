-- One round on the square of a town: people say whom they are looking for, and the learner finds those in the crowd. It lasts for
-- as long as its session of Practice does.
CREATE TABLE square_rounds (
    id TEXT PRIMARY KEY,
    learner_id TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
    village_id TEXT REFERENCES villages(id) ON DELETE SET NULL,
    language_id TEXT NOT NULL CHECK(length(trim(language_id)) > 0),
    session_id TEXT NOT NULL UNIQUE REFERENCES drill_sessions(id) ON DELETE CASCADE,
    -- How hard it was to be, from 0 to 100, and whether the learner had chosen that themself.
    challenge INTEGER NOT NULL CHECK(challenge BETWEEN 0 AND 100),
    chosen INTEGER NOT NULL DEFAULT 0 CHECK(chosen IN (0,1)),
    started_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    -- What came of it, once it is over: how many of a hundred were found at once and by ear alone, and what it paid. How hard the
    -- next one is goes by the first of these, and there is nothing in it where too few were looked for to say it.
    finished_at TEXT,
    came_off INTEGER CHECK(came_off BETWEEN 0 AND 100),
    coins INTEGER CHECK(coins >= 0)
);
CREATE INDEX square_rounds_language ON square_rounds(learner_id, language_id);

-- Somebody in it who was looking for a person.
CREATE TABLE square_calls (
    round_id TEXT NOT NULL REFERENCES square_rounds(id) ON DELETE CASCADE,
    nth INTEGER NOT NULL CHECK(nth >= 0),
    npc_id TEXT REFERENCES village_npcs(id) ON DELETE SET NULL,
    -- What they said, and who was meant, by the number that person had in the round.
    text TEXT NOT NULL CHECK(length(trim(text)) > 0),
    person INTEGER NOT NULL CHECK(person >= 0),
    -- How many others were pressed first, whether it was there to read, and whether the right one was found before all of it was
    -- said.
    misses INTEGER NOT NULL DEFAULT 0 CHECK(misses >= 0),
    read INTEGER NOT NULL DEFAULT 0 CHECK(read IN (0,1)),
    early INTEGER NOT NULL DEFAULT 0 CHECK(early IN (0,1)),
    seconds REAL CHECK(seconds >= 0),
    coins INTEGER NOT NULL DEFAULT 0 CHECK(coins >= 0),
    found_at TEXT,
    PRIMARY KEY(round_id, nth)
);
