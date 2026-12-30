-- Everything that is said in a bout belongs to one card in Practice, so that the microphone can stay on for all of it, and whether
-- that was only made for this. Until format 95 every combination had a card of its own.
ALTER TABLE gym_bouts ADD COLUMN drill_item_id TEXT REFERENCES drill_items(id) ON DELETE SET NULL;
ALTER TABLE gym_bouts ADD COLUMN own_card INTEGER NOT NULL DEFAULT 0 CHECK(own_card IN (0,1));

-- A word that grows in the gardens of a language. All of them show the same ones.
CREATE TABLE garden_plants (
    id INTEGER PRIMARY KEY,
    learner_id TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
    language_id TEXT NOT NULL CHECK(length(trim(language_id)) > 0),
    -- The word as words are compared, so that it is there once, however often it was met.
    view TEXT NOT NULL CHECK(length(trim(view)) > 0),
    text TEXT NOT NULL CHECK(length(trim(text)) > 0),
    variety_id TEXT NOT NULL CHECK(length(trim(variety_id)) > 0),
    -- What it means: in the language that things were explained in when it was planted, or as interface text.
    gloss TEXT CHECK(length(trim(gloss)) > 0),
    gloss_language_id TEXT,
    label TEXT CHECK(length(trim(label)) > 0),
    -- What there is a picture of, as in “thing:lamp”.
    thing TEXT CHECK(length(trim(thing)) > 0),
    -- Who has said it, and in which message. That may be gone by now, or on another device.
    npc_id TEXT REFERENCES village_npcs(id) ON DELETE SET NULL,
    message_id TEXT,
    -- The learner has asked what it means.
    looked_up INTEGER NOT NULL DEFAULT 0 CHECK(looked_up IN (0,1)),
    -- A seed, a sprout, leaves, a bud and a flower, and the day from which on it can grow again. There is no such day for a
    -- seed that never came up in a round.
    step INTEGER NOT NULL DEFAULT 0 CHECK(step BETWEEN 0 AND 4),
    due_on INTEGER,
    -- How often its flower was picked.
    picked INTEGER NOT NULL DEFAULT 0 CHECK(picked >= 0),
    left_out INTEGER NOT NULL DEFAULT 0 CHECK(left_out IN (0,1)),
    created_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    CHECK(label IS NOT NULL OR (gloss IS NOT NULL AND gloss_language_id IS NOT NULL)),
    UNIQUE(learner_id, language_id, view)
);

-- One round in a garden. It lasts for as long as its session of Practice does.
CREATE TABLE garden_rounds (
    id TEXT PRIMARY KEY,
    learner_id TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
    village_id TEXT REFERENCES villages(id) ON DELETE SET NULL,
    language_id TEXT NOT NULL CHECK(length(trim(language_id)) > 0),
    session_id TEXT NOT NULL UNIQUE REFERENCES drill_sessions(id) ON DELETE CASCADE,
    game TEXT NOT NULL CHECK(game IN ('slingshot','megaphone','watering')),
    -- How hard it was to be, from 0 to 100, and whether the learner had chosen that themself.
    challenge INTEGER NOT NULL CHECK(challenge BETWEEN 0 AND 100),
    chosen INTEGER NOT NULL DEFAULT 0 CHECK(chosen IN (0,1)),
    -- Its plants in order, which of them could grow when it began, their cards where each has one, and in the end which of them
    -- did.
    plants_json TEXT NOT NULL CHECK(json_valid(plants_json)),
    -- The card that everything said in it belongs to, where there is one for all, and whether it was only made for this.
    drill_item_id TEXT REFERENCES drill_items(id) ON DELETE SET NULL,
    own_card INTEGER NOT NULL DEFAULT 0 CHECK(own_card IN (0,1)),
    started_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    -- What came of it, once it is over: how many beetles were freed and how many of them in a row at most, how much of everything
    -- came across, of a hundred, and what it paid. How hard the next one is goes by how much came off without any help, and there is
    -- nothing in that where too little came up to say it or the round was broken off.
    finished_at TEXT,
    freed INTEGER CHECK(freed >= 0),
    chain INTEGER CHECK(chain >= 0),
    score INTEGER CHECK(score BETWEEN 0 AND 100),
    came_off INTEGER CHECK(came_off BETWEEN 0 AND 100),
    coins INTEGER CHECK(coins >= 0)
);
CREATE INDEX garden_rounds_language ON garden_rounds(learner_id, language_id, game);

-- A word was called or said in a round, and this came of it.
CREATE TABLE garden_finds (
    round_id TEXT NOT NULL REFERENCES garden_rounds(id) ON DELETE CASCADE,
    nth INTEGER NOT NULL CHECK(nth >= 0),
    plant_id INTEGER NOT NULL REFERENCES garden_plants(id) ON DELETE CASCADE,
    was_right INTEGER NOT NULL CHECK(was_right IN (0,1)),
    -- What was taken for it.
    taken_id INTEGER REFERENCES garden_plants(id) ON DELETE SET NULL,
    -- It was there to read, or somebody had said it first.
    helped INTEGER NOT NULL DEFAULT 0 CHECK(helped IN (0,1)),
    -- The best that was said, as Practice keeps it, and how much of it came across, of a hundred.
    recording_id TEXT UNIQUE,
    score INTEGER CHECK(score BETWEEN 0 AND 100),
    seconds REAL CHECK(seconds >= 0),
    coins INTEGER NOT NULL DEFAULT 0 CHECK(coins >= 0),
    day INTEGER NOT NULL,
    found_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    PRIMARY KEY(round_id, nth)
);
CREATE INDEX garden_finds_plant ON garden_finds(plant_id, day);
