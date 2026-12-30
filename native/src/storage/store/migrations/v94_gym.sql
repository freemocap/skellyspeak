ALTER TABLE gym_lifts RENAME TO gym_lifts_v93;
ALTER TABLE gym_rounds RENAME TO gym_rounds_v93;
DROP INDEX gym_lifts_line;
DROP INDEX gym_rounds_language;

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

-- Every line was lifted three times in a round until now.
INSERT INTO gym_rounds(id,learner_id,village_id,language_id,session_id,lines_json,lifts_per_line,started_at,finished_at,lamps,medal,coins)
SELECT id,learner_id,village_id,language_id,session_id,lines_json,3,started_at,finished_at,lamps,medal,coins FROM gym_rounds_v93 ORDER BY rowid;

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

-- It was lifted with all of it there to read, then with every other word covered, and then from what it means alone.
-- What nearly came across counts half, as it did for the lamps.
INSERT INTO gym_lifts(round_id,line_id,nth,covered,recording_id,words,came,nearly,score,lamps,coins,day,lifted_at)
SELECT round_id,line_id,
       CASE shown WHEN 'whole' THEN 0 WHEN 'half' THEN 1 ELSE 2 END,
       CASE shown WHEN 'whole' THEN 0 WHEN 'half' THEN words/2 ELSE words END,
       recording_id,words,came,nearly,MIN(100,(2*came+nearly)*50/words),lamps,coins,day,lifted_at
FROM gym_lifts_v93 ORDER BY rowid;

DROP TABLE gym_lifts_v93;
DROP TABLE gym_rounds_v93;
CREATE INDEX gym_rounds_language ON gym_rounds(learner_id, language_id);
CREATE INDEX gym_lifts_line ON gym_lifts(line_id, day);

-- What a round came to, over everything that could have been lifted in it.
UPDATE gym_rounds SET score=COALESCE((
    SELECT CAST(ROUND(1.0*SUM(l.score)/(json_array_length(gym_rounds.lines_json)*gym_rounds.lifts_per_line)) AS INTEGER)
    FROM gym_lifts l
    WHERE l.round_id=gym_rounds.id AND l.line_id IN (SELECT json_extract(value,'$.line') FROM json_each(gym_rounds.lines_json))
),0)
WHERE finished_at IS NOT NULL;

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
