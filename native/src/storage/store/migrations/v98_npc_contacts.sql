-- Per-language conversation partners for multilingual villagers and café guests.
-- Each (npc_id, language_id) maps to one single-language contact while the villager
-- keeps one shared identity (friendship, brambles, village progress).
CREATE TABLE village_npc_contacts (
    npc_id TEXT NOT NULL REFERENCES village_npcs(id) ON DELETE CASCADE ON UPDATE CASCADE,
    language_id TEXT NOT NULL CHECK(length(trim(language_id)) > 0),
    contact_id TEXT NOT NULL UNIQUE REFERENCES contacts(id) ON DELETE CASCADE,
    PRIMARY KEY(npc_id, language_id)
);
