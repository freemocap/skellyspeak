-- Where a learner stands in every variety of every language they talk: one line for each talk that began
-- and for each message that somebody could judge, also where it changed nothing. The last line of a side
-- is where they stand. No foreign key to the conversation: deleting a talk takes nobody back.
CREATE TABLE pacing_moves (
    sequence INTEGER PRIMARY KEY AUTOINCREMENT CHECK(sequence BETWEEN 1 AND 4294967295),
    learner_id TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
    language_id TEXT NOT NULL CHECK(length(trim(language_id)) > 0),
    variety_id TEXT NOT NULL CHECK(length(trim(variety_id)) > 0),
    side TEXT NOT NULL CHECK(side IN ('understanding','speaking')),
    conversation_id TEXT,
    source_kind TEXT NOT NULL CHECK(source_kind IN ('talk','turn','choice','upgrade')),
    source_id TEXT NOT NULL CHECK(length(trim(source_id)) > 0),
    cause TEXT NOT NULL CHECK(cause IN ('answered','whole_sentence','lost','looked_up','translated','all_words','heavy_lookup','missed','not_made_out','few_words','given','ready_used','always_translated','began','chosen')),
    looked_up INTEGER NOT NULL DEFAULT 0 CHECK(looked_up >= 0),
    message_units INTEGER NOT NULL DEFAULT 0 CHECK(message_units >= 0),
    step INTEGER NOT NULL CHECK(step BETWEEN 0 AND 4),
    in_a_row INTEGER NOT NULL CHECK(in_a_row >= 0),
    found INTEGER NOT NULL CHECK(found IN (0,1)),
    below INTEGER NOT NULL CHECK(below BETWEEN 0 AND step),
    policy_id TEXT NOT NULL CHECK(length(trim(policy_id)) > 0),
    created_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE(learner_id, side, source_kind, source_id)
);
CREATE INDEX pacing_moves_place ON pacing_moves(learner_id, language_id, variety_id, side, sequence);
CREATE INDEX pacing_moves_talk ON pacing_moves(conversation_id, side, sequence);

-- A level somebody has chosen for a variety themselves. No line means that it follows them.
CREATE TABLE pacing_choices (
    learner_id TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
    language_id TEXT NOT NULL CHECK(length(trim(language_id)) > 0),
    variety_id TEXT NOT NULL CHECK(length(trim(variety_id)) > 0),
    level TEXT NOT NULL CHECK(level IN ('absolute_zero','beginner','intermediate','advanced','fluent')),
    chosen_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    PRIMARY KEY(learner_id, language_id, variety_id)
);
