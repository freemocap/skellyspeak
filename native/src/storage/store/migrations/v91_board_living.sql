CREATE TABLE board_thread_meta (
    thread_id TEXT PRIMARY KEY REFERENCES board_threads(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT '',
    context_kind TEXT NOT NULL DEFAULT '',
    context_label TEXT NOT NULL DEFAULT '',
    npc_upvotes INTEGER NOT NULL DEFAULT 1 CHECK(npc_upvotes >= 0),
    learner_upvoted INTEGER NOT NULL DEFAULT 0 CHECK(learner_upvoted IN (0,1)),
    lead_kind TEXT NOT NULL DEFAULT '',
    lead_village_id TEXT,
    lead_place_id TEXT,
    lead_npc_name TEXT NOT NULL DEFAULT '',
    lead_reward_coins INTEGER NOT NULL DEFAULT 0 CHECK(lead_reward_coins >= 0),
    lead_resolved INTEGER NOT NULL DEFAULT 0 CHECK(lead_resolved IN (0,1)),
    last_activity_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX board_thread_meta_activity ON board_thread_meta(last_activity_at DESC);

CREATE TABLE board_reply_votes (
    reply_id TEXT PRIMARY KEY REFERENCES board_replies(id) ON DELETE CASCADE,
    npc_upvotes INTEGER NOT NULL DEFAULT 1 CHECK(npc_upvotes >= 0),
    learner_upvoted INTEGER NOT NULL DEFAULT 0 CHECK(learner_upvoted IN (0,1))
);

CREATE TABLE board_seen_state (
    learner_id TEXT PRIMARY KEY REFERENCES learner(id) ON DELETE CASCADE,
    last_seen_at TEXT NOT NULL DEFAULT ''
);

INSERT OR IGNORE INTO board_thread_meta(thread_id, npc_upvotes, last_activity_at)
SELECT t.id,
       1 + (SELECT COUNT(*) FROM board_replies r WHERE r.thread_id = t.id),
       COALESCE((SELECT MAX(r.created_at) FROM board_replies r WHERE r.thread_id = t.id), t.created_at)
FROM board_threads t;

INSERT OR IGNORE INTO board_reply_votes(reply_id, npc_upvotes)
SELECT r.id, 1
FROM board_replies r;
