-- Durable SkellyNet state: explicit reply-tree links & stances, global heartbeat level,
-- multi-scale village node ranks, permanent undersea cables, and translator operating ledgers.
CREATE TABLE board_reply_links (
    reply_id TEXT PRIMARY KEY REFERENCES board_replies(id) ON DELETE CASCADE,
    parent_reply_id TEXT,
    stance TEXT NOT NULL DEFAULT ''
);
CREATE INDEX board_reply_links_parent ON board_reply_links(parent_reply_id);

CREATE TABLE skellynet_state (
    learner_id TEXT PRIMARY KEY REFERENCES learner(id) ON DELETE CASCADE,
    heartbeat_level INTEGER NOT NULL DEFAULT 1 CHECK(heartbeat_level BETWEEN 1 AND 4),
    updated_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE skellynet_nodes (
    learner_id TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
    village_id TEXT NOT NULL CHECK(length(trim(village_id)) > 0),
    rank INTEGER NOT NULL DEFAULT 1 CHECK(rank BETWEEN 1 AND 4),
    upgraded_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    PRIMARY KEY (learner_id, village_id)
);

CREATE TABLE skellynet_cables (
    id TEXT PRIMARY KEY,
    learner_id TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
    village_a TEXT NOT NULL CHECK(length(trim(village_a)) > 0),
    village_b TEXT NOT NULL CHECK(length(trim(village_b)) > 0),
    cable_kind TEXT NOT NULL CHECK(cable_kind IN ('strait','sea','ocean')),
    distance_km INTEGER NOT NULL CHECK(distance_km >= 0),
    cost_coins INTEGER NOT NULL CHECK(cost_coins >= 0),
    created_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE(learner_id, village_a, village_b)
);
CREATE INDEX skellynet_cables_learner ON skellynet_cables(learner_id, created_at ASC);

CREATE TABLE skellynet_translator_ops (
    translator_id TEXT PRIMARY KEY REFERENCES board_translators(id) ON DELETE CASCADE,
    translations_done INTEGER NOT NULL DEFAULT 0 CHECK(translations_done >= 0),
    paused_reason TEXT,
    updated_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
