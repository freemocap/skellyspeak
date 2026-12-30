-- A line that is lifted in the gym, and how long it rests. Mostly somebody in a village has said it.
CREATE TABLE gym_lines (
    id INTEGER PRIMARY KEY,
    learner_id TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
    language_id TEXT NOT NULL CHECK(length(trim(language_id)) > 0),
    -- The line as lines are compared, so that it is there once, however often it was said.
    view TEXT NOT NULL CHECK(length(trim(view)) > 0),
    -- Its card in Practice. Whoever throws the card away does not want the line here either.
    drill_item_id TEXT UNIQUE REFERENCES drill_items(id) ON DELETE SET NULL,
    -- Who has said it. Nobody, if it came with the language.
    npc_id TEXT REFERENCES village_npcs(id) ON DELETE SET NULL,
    -- How many rests it has earned one after the other, each longer than the one before, and the day from which on it is
    -- rested again. There is no such day for a line that was never lifted.
    step INTEGER NOT NULL DEFAULT 0 CHECK(step >= 0),
    rested_on INTEGER,
    left_out INTEGER NOT NULL DEFAULT 0 CHECK(left_out IN (0,1)),
    created_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE(learner_id, language_id, view)
);

-- One round at the bar. It lasts for as long as its session of Practice does.
CREATE TABLE gym_rounds (
    id TEXT PRIMARY KEY,
    learner_id TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
    village_id TEXT REFERENCES villages(id) ON DELETE SET NULL,
    language_id TEXT NOT NULL CHECK(length(trim(language_id)) > 0),
    session_id TEXT NOT NULL UNIQUE REFERENCES drill_sessions(id) ON DELETE CASCADE,
    -- Its lines in order, and which of them were rested when it began.
    lines_json TEXT NOT NULL CHECK(json_valid(lines_json)),
    -- How often each of them can be lifted in it.
    lifts_per_line INTEGER NOT NULL CHECK(lifts_per_line > 0),
    started_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    -- What came of it, once it is over: how much of everything that could have been lifted, of a hundred, and its lamps.
    finished_at TEXT,
    score INTEGER CHECK(score BETWEEN 0 AND 100),
    lamps INTEGER CHECK(lamps >= 0),
    medal TEXT CHECK(medal IN ('bronze','silver','gold')),
    coins INTEGER CHECK(coins >= 0)
);
CREATE INDEX gym_rounds_language ON gym_rounds(learner_id, language_id);

-- One line lifted once, with so much of it.
CREATE TABLE gym_lifts (
    round_id TEXT NOT NULL REFERENCES gym_rounds(id) ON DELETE CASCADE,
    line_id INTEGER NOT NULL REFERENCES gym_lines(id) ON DELETE CASCADE,
    -- Which time around it was, from 0, and how many of its words were not there to read.
    nth INTEGER NOT NULL CHECK(nth >= 0),
    covered INTEGER NOT NULL CHECK(covered BETWEEN 0 AND words),
    -- The best that was said that time, as Practice keeps it.
    recording_id TEXT NOT NULL UNIQUE,
    words INTEGER NOT NULL CHECK(words > 0),
    came INTEGER NOT NULL CHECK(came BETWEEN 0 AND words),
    nearly INTEGER NOT NULL CHECK(nearly BETWEEN 0 AND words),
    -- How much of it came across, of a hundred.
    score INTEGER NOT NULL CHECK(score BETWEEN 0 AND 100),
    lamps INTEGER NOT NULL CHECK(lamps BETWEEN 0 AND 3),
    coins INTEGER NOT NULL CHECK(coins >= 0),
    day INTEGER NOT NULL,
    lifted_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    PRIMARY KEY(round_id, line_id, nth)
);
CREATE INDEX gym_lifts_line ON gym_lifts(line_id, day);
