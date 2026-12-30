-- What the learner has put into the gym of a village besides the bar.
CREATE TABLE gym_equipment (
    village_id TEXT NOT NULL REFERENCES villages(id) ON DELETE CASCADE,
    station TEXT NOT NULL CHECK(station IN ('bag','speed_bag')),
    price INTEGER NOT NULL CHECK(price >= 0),
    added_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    PRIMARY KEY(village_id, station)
);

-- One bout at a bag. It lasts for as long as its session of Practice does.
CREATE TABLE gym_bouts (
    id TEXT PRIMARY KEY,
    learner_id TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
    village_id TEXT REFERENCES villages(id) ON DELETE SET NULL,
    language_id TEXT NOT NULL CHECK(length(trim(language_id)) > 0),
    session_id TEXT NOT NULL UNIQUE REFERENCES drill_sessions(id) ON DELETE CASCADE,
    station TEXT NOT NULL CHECK(station IN ('bag','speed_bag')),
    kind TEXT NOT NULL CHECK(kind IN ('words','phrases','sentences')),
    -- What was said in it, in the order it was picked: the card in Practice of each, and whether it was only made for this.
    items_json TEXT NOT NULL CHECK(json_valid(items_json)),
    -- So many combinations make all of it. None where one goes on for as long as one likes.
    combos INTEGER CHECK(combos > 0),
    started_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    -- What came of it, once it is over: how much of everything, of a hundred, and how many right words to the minute.
    finished_at TEXT,
    score INTEGER CHECK(score BETWEEN 0 AND 100),
    words_per_minute INTEGER CHECK(words_per_minute >= 0),
    coins INTEGER CHECK(coins >= 0)
);
CREATE INDEX gym_bouts_language ON gym_bouts(learner_id, language_id, station);

-- Several of its items said in one go.
CREATE TABLE gym_combos (
    bout_id TEXT NOT NULL REFERENCES gym_bouts(id) ON DELETE CASCADE,
    nth INTEGER NOT NULL CHECK(nth >= 0),
    -- The places of the items in the order in which they were to be said, from 0.
    order_json TEXT NOT NULL CHECK(json_valid(order_json)),
    -- The card in Practice that a recording of all of it belongs to, and whether it was only made for this.
    drill_item_id TEXT REFERENCES drill_items(id) ON DELETE SET NULL,
    own_card INTEGER NOT NULL DEFAULT 0 CHECK(own_card IN (0,1)),
    -- The best that was said, as Practice keeps it, and how much of each item came across, of a hundred.
    recording_id TEXT UNIQUE,
    hits_json TEXT CHECK(json_valid(hits_json)),
    -- So many words were right, and so long it took.
    words_right INTEGER NOT NULL DEFAULT 0 CHECK(words_right >= 0),
    seconds REAL CHECK(seconds > 0),
    score INTEGER CHECK(score BETWEEN 0 AND 100),
    coins INTEGER NOT NULL DEFAULT 0 CHECK(coins >= 0),
    landed_at TEXT,
    PRIMARY KEY(bout_id, nth)
);
