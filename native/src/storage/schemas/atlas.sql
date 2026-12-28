-- Durable real-world discoveries unlocked during grounded talks, with Wikipedia provenance.
CREATE TABLE atlas_discoveries (
    id TEXT PRIMARY KEY,
    learner_id TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
    place_id TEXT NOT NULL CHECK(length(trim(place_id)) > 0),
    dossier_id TEXT NOT NULL CHECK(length(trim(dossier_id)) > 0),
    fact_id TEXT NOT NULL CHECK(length(trim(fact_id)) > 0),
    atlas_label TEXT NOT NULL CHECK(length(trim(atlas_label)) > 0),
    summary TEXT NOT NULL CHECK(length(trim(summary)) > 0),
    source_url TEXT NOT NULL CHECK(length(trim(source_url)) > 0),
    conversation_id TEXT,
    turn_id TEXT,
    unlocked_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE(learner_id, place_id, fact_id)
);
CREATE INDEX atlas_discoveries_learner_place ON atlas_discoveries(learner_id, place_id, unlocked_at);

-- Real geographic story threads connecting visited places to neighboring destinations.
CREATE TABLE cross_town_leads (
    id TEXT PRIMARY KEY,
    learner_id TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
    from_place_id TEXT NOT NULL CHECK(length(trim(from_place_id)) > 0),
    to_place_id TEXT NOT NULL CHECK(length(trim(to_place_id)) > 0),
    shared_thread TEXT NOT NULL CHECK(length(trim(shared_thread)) > 0),
    hook TEXT NOT NULL CHECK(length(trim(hook)) > 0),
    distance_km INTEGER NOT NULL DEFAULT 0 CHECK(distance_km >= 0),
    status TEXT NOT NULL DEFAULT 'pinned' CHECK(status IN ('pinned','visited','resolved')),
    pinned_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    resolved_at TEXT,
    UNIQUE(learner_id, from_place_id, to_place_id)
);
CREATE INDEX cross_town_leads_learner_status ON cross_town_leads(learner_id, status, pinned_at);
