-- What was heard in a message to a villager: how the talk goes on after it, and what it decided. What
-- it does is in village_deeds. A message from before this was kept has no line, and counts as an answer.
CREATE TABLE village_heard (
    turn_id TEXT PRIMARY KEY REFERENCES turns(id) ON DELETE CASCADE,
    turn TEXT NOT NULL CHECK(turn IN ('answered','asked','lost','undecided','done','request','offer','leaving')),
    -- What the learner decided for somebody: a wish of the stories, and a phrase of the phrasebook.
    wish_id TEXT,
    option_id TEXT,
    several INTEGER NOT NULL DEFAULT 0 CHECK(several IN (0,1)),
    -- The version of the model that judged it.
    model TEXT NOT NULL CHECK(length(trim(model)) > 0),
    created_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    CHECK((wish_id IS NULL) = (option_id IS NULL))
);
CREATE INDEX village_heard_decisions ON village_heard(wish_id) WHERE wish_id IS NOT NULL;
