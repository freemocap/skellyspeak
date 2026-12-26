-- Overland world state: place kind and deterministic seed on villages, settled resident look,
-- voice and romanized name overrides on village_npcs, and append-only place_marks recording how
-- places are seen, told, planted, freed, or lost.
ALTER TABLE villages ADD COLUMN kind TEXT NOT NULL DEFAULT 'village' CHECK(kind IN ('village','sight','flag'));
ALTER TABLE villages ADD COLUMN seed INTEGER NOT NULL DEFAULT 0 CHECK(seed >= 0);

ALTER TABLE village_npcs ADD COLUMN look_json TEXT NOT NULL DEFAULT '' CHECK(look_json = '' OR json_valid(look_json));
ALTER TABLE village_npcs ADD COLUMN voice TEXT NOT NULL DEFAULT '';
ALTER TABLE village_npcs ADD COLUMN romanized_name TEXT NOT NULL DEFAULT '';

CREATE TABLE place_marks (
    sequence INTEGER PRIMARY KEY AUTOINCREMENT CHECK(sequence BETWEEN 1 AND 4294967295),
    learner_id TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
    place_id TEXT NOT NULL CHECK(length(trim(place_id)) > 0),
    kind TEXT NOT NULL CHECK(kind IN ('seen','told','planted','freed','lost')),
    heart INTEGER NOT NULL DEFAULT 0 CHECK(heart IN (0,1)),
    told_by TEXT NOT NULL DEFAULT '',
    told_where TEXT NOT NULL DEFAULT '',
    told_turn_id TEXT CHECK(told_turn_id IS NULL OR length(trim(told_turn_id)) > 0),
    told_text TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX place_marks_learner ON place_marks(learner_id, sequence);
CREATE INDEX place_marks_place ON place_marks(learner_id, place_id, sequence);
CREATE TRIGGER place_marks_immutable BEFORE UPDATE ON place_marks
BEGIN SELECT RAISE(ABORT, 'Place marks are append-only'); END;
