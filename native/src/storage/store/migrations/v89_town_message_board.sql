-- Durable Town Message Board / Postman Network state:
-- compact world news ledger, board unlock/cadence counters, threads, replies,
-- cross-language mediations, and hired bilingual translators/moderators.
CREATE TABLE world_news_ledger (
    id TEXT PRIMARY KEY,
    learner_id TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
    event_kind TEXT NOT NULL CHECK(length(trim(event_kind)) > 0),
    village_id TEXT,
    npc_id TEXT,
    language_id TEXT,
    summary_key TEXT NOT NULL CHECK(length(trim(summary_key)) > 0),
    args_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(args_json)),
    salience INTEGER NOT NULL DEFAULT 1 CHECK(salience >= 0),
    times_referenced INTEGER NOT NULL DEFAULT 0 CHECK(times_referenced >= 0),
    created_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX world_news_ledger_learner ON world_news_ledger(learner_id, times_referenced ASC, salience DESC, created_at DESC);
CREATE INDEX world_news_ledger_village ON world_news_ledger(learner_id, village_id, created_at DESC);

CREATE TABLE board_state (
    learner_id TEXT PRIMARY KEY REFERENCES learner(id) ON DELETE CASCADE,
    unlocked_at TEXT NOT NULL,
    last_generated_day INTEGER NOT NULL DEFAULT 0,
    paid_refreshes_day INTEGER NOT NULL DEFAULT 0,
    paid_refreshes_count INTEGER NOT NULL DEFAULT 0 CHECK(paid_refreshes_count >= 0),
    learner_posts_day INTEGER NOT NULL DEFAULT 0,
    learner_posts_count INTEGER NOT NULL DEFAULT 0 CHECK(learner_posts_count >= 0)
);

CREATE TABLE board_threads (
    id TEXT PRIMARY KEY,
    learner_id TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
    author_kind TEXT NOT NULL CHECK(author_kind IN ('npc','learner')),
    author_npc_id TEXT,
    author_name TEXT NOT NULL CHECK(length(trim(author_name)) > 0),
    village_id TEXT,
    village_name TEXT NOT NULL DEFAULT '',
    language_id TEXT NOT NULL CHECK(length(trim(language_id)) > 0),
    variety_id TEXT NOT NULL CHECK(length(trim(variety_id)) > 0),
    topic_tag TEXT NOT NULL DEFAULT 'news' CHECK(length(trim(topic_tag)) > 0),
    body TEXT NOT NULL CHECK(length(trim(body)) > 0),
    created_day INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1))
);
CREATE INDEX board_threads_feed ON board_threads(learner_id, archived, created_at DESC);

CREATE TABLE board_replies (
    id TEXT PRIMARY KEY,
    thread_id TEXT NOT NULL REFERENCES board_threads(id) ON DELETE CASCADE,
    author_kind TEXT NOT NULL CHECK(author_kind IN ('npc','learner')),
    author_npc_id TEXT,
    author_name TEXT NOT NULL CHECK(length(trim(author_name)) > 0),
    village_id TEXT,
    village_name TEXT NOT NULL DEFAULT '',
    language_id TEXT NOT NULL CHECK(length(trim(language_id)) > 0),
    variety_id TEXT NOT NULL CHECK(length(trim(variety_id)) > 0),
    body TEXT NOT NULL CHECK(length(trim(body)) > 0),
    created_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX board_replies_thread ON board_replies(thread_id, created_at ASC);

CREATE TABLE board_mediations (
    id TEXT PRIMARY KEY,
    thread_id TEXT NOT NULL REFERENCES board_threads(id) ON DELETE CASCADE,
    target_language_id TEXT NOT NULL CHECK(length(trim(target_language_id)) > 0),
    target_variety_id TEXT NOT NULL CHECK(length(trim(target_variety_id)) > 0),
    mediated_by TEXT NOT NULL CHECK(mediated_by IN ('learner','translator')),
    translator_npc_id TEXT,
    mediator_name TEXT NOT NULL CHECK(length(trim(mediator_name)) > 0),
    body TEXT NOT NULL CHECK(length(trim(body)) > 0),
    quality TEXT NOT NULL CHECK(quality IN ('full','partial')),
    created_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE(thread_id, target_language_id)
);
CREATE INDEX board_mediations_thread ON board_mediations(thread_id, created_at ASC);

CREATE TABLE board_translators (
    id TEXT PRIMARY KEY,
    learner_id TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
    npc_id TEXT NOT NULL CHECK(length(trim(npc_id)) > 0),
    npc_name TEXT NOT NULL CHECK(length(trim(npc_name)) > 0),
    village_id TEXT NOT NULL CHECK(length(trim(village_id)) > 0),
    village_name TEXT NOT NULL CHECK(length(trim(village_name)) > 0),
    lang_a TEXT NOT NULL CHECK(length(trim(lang_a)) > 0),
    lang_b TEXT NOT NULL CHECK(length(trim(lang_b)) > 0),
    tier INTEGER NOT NULL DEFAULT 1 CHECK(tier IN (1,2)),
    hired_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    upgraded_at TEXT,
    UNIQUE(learner_id, npc_id)
);
CREATE INDEX board_translators_learner ON board_translators(learner_id, hired_at ASC);
