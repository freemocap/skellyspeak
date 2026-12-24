-- Durable town-game state: localized villages, building tiers, NPCs, append-only currency ledger, inventory, and behavioral-shaping state.
CREATE TABLE villages (
    id TEXT PRIMARY KEY,
    learner_id TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
    region_id TEXT NOT NULL CHECK(length(trim(region_id)) > 0),
    template_id TEXT NOT NULL CHECK(length(trim(template_id)) > 0),
    name TEXT NOT NULL CHECK(length(trim(name)) > 0),
    language_id TEXT NOT NULL CHECK(length(trim(language_id)) > 0),
    variety_id TEXT NOT NULL CHECK(length(trim(variety_id)) > 0),
    globe_lat REAL NOT NULL CHECK(globe_lat BETWEEN -90.0 AND 90.0),
    globe_lon REAL NOT NULL CHECK(globe_lon BETWEEN -180.0 AND 180.0),
    town_level INTEGER NOT NULL DEFAULT 1 CHECK(town_level >= 1),
    town_xp INTEGER NOT NULL DEFAULT 0 CHECK(town_xp >= 0),
    local_momentum INTEGER NOT NULL DEFAULT 0 CHECK(local_momentum >= 0),
    flavor_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(flavor_json)),
    created_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    last_visited_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1)),
    revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1)
);
CREATE INDEX villages_learner ON villages(learner_id, archived, last_visited_at DESC);

CREATE TABLE village_buildings (
    village_id TEXT NOT NULL REFERENCES villages(id) ON DELETE CASCADE,
    slot_id TEXT NOT NULL CHECK(length(trim(slot_id)) > 0),
    archetype_id TEXT NOT NULL CHECK(length(trim(archetype_id)) > 0),
    tier INTEGER NOT NULL CHECK(tier >= 0),
    custom_name TEXT,
    updated_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    PRIMARY KEY(village_id, slot_id)
);

CREATE TABLE village_npcs (
    id TEXT PRIMARY KEY,
    village_id TEXT NOT NULL REFERENCES villages(id) ON DELETE CASCADE,
    slot_id TEXT NOT NULL CHECK(length(trim(slot_id)) > 0),
    template_npc_id TEXT NOT NULL CHECK(length(trim(template_npc_id)) > 0),
    role TEXT NOT NULL CHECK(length(trim(role)) > 0),
    display_name TEXT NOT NULL CHECK(length(trim(display_name)) > 0),
    personality_seed TEXT NOT NULL,
    contact_id TEXT REFERENCES contacts(id) ON DELETE SET NULL,
    friendship_xp INTEGER NOT NULL DEFAULT 0 CHECK(friendship_xp >= 0),
    friendship_level INTEGER NOT NULL DEFAULT 1 CHECK(friendship_level >= 1),
    story_hooks_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(story_hooks_json)),
    last_visited_at TEXT,
    UNIQUE(village_id, template_npc_id)
);
CREATE INDEX village_npcs_village ON village_npcs(village_id, slot_id);

-- Append-only, source-referenced currency ledger preserving one-time credit and auditability.
CREATE TABLE currency_ledger (
    sequence INTEGER PRIMARY KEY AUTOINCREMENT CHECK(sequence BETWEEN 1 AND 4294967295),
    id TEXT NOT NULL UNIQUE,
    learner_id TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
    village_id TEXT REFERENCES villages(id) ON DELETE SET NULL,
    currency_kind TEXT NOT NULL DEFAULT 'coins' CHECK(currency_kind IN ('coins')),
    delta INTEGER NOT NULL CHECK(delta != 0),
    reason TEXT NOT NULL CHECK(reason IN ('onboarding_stipend','turn_understood','construct_demonstrated','self_repair','favor_completed','variable_bonus','shop_purchase','building_upgrade','adjustment')),
    source_kind TEXT NOT NULL CHECK(source_kind IN ('village_arrival','turn','observation','transaction','upgrade','bonus_drop')),
    source_id TEXT NOT NULL CHECK(length(trim(source_id)) > 0),
    policy_id TEXT NOT NULL CHECK(length(trim(policy_id)) > 0),
    metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(metadata_json)),
    created_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE(learner_id, source_kind, source_id, reason)
);
CREATE INDEX currency_ledger_learner ON currency_ledger(learner_id, sequence);
CREATE TRIGGER currency_ledger_immutable BEFORE UPDATE ON currency_ledger
BEGIN SELECT RAISE(ABORT, 'Currency ledger entries are append-only'); END;

CREATE TABLE village_inventory (
    id TEXT PRIMARY KEY,
    learner_id TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
    village_id TEXT REFERENCES villages(id) ON DELETE SET NULL,
    item_id TEXT NOT NULL CHECK(length(trim(item_id)) > 0),
    quantity INTEGER NOT NULL CHECK(quantity > 0),
    purchase_mode TEXT NOT NULL CHECK(purchase_mode IN ('target_language','gesture_assisted','reward_drop','gift')),
    ledger_entry_id TEXT REFERENCES currency_ledger(id) ON DELETE SET NULL,
    acquired_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX village_inventory_learner ON village_inventory(learner_id, village_id);

-- Local pacing, return-odds/friction, onboarding progress, and quiet-mode preference.
-- Daily streak records remain owned by streak_days.
CREATE TABLE behavioral_state (
    learner_id TEXT PRIMARY KEY REFERENCES learner(id) ON DELETE CASCADE,
    policy_id TEXT NOT NULL CHECK(length(trim(policy_id)) > 0),
    active_village_id TEXT REFERENCES villages(id) ON DELETE SET NULL,
    quiet_mode_enabled INTEGER NOT NULL DEFAULT 0 CHECK(quiet_mode_enabled IN (0,1)),
    onboarding_step TEXT NOT NULL DEFAULT 'greet_neighbor',
    onboarding_completed INTEGER NOT NULL DEFAULT 0 CHECK(onboarding_completed IN (0,1)),
    consecutive_struggle_turns INTEGER NOT NULL DEFAULT 0 CHECK(consecutive_struggle_turns >= 0),
    consecutive_independent_turns INTEGER NOT NULL DEFAULT 0 CHECK(consecutive_independent_turns >= 0),
    recent_friction_sessions INTEGER NOT NULL DEFAULT 0 CHECK(recent_friction_sessions >= 0),
    last_active_at TEXT,
    last_repaired_construct_id TEXT,
    repair_payoff_turns_remaining INTEGER NOT NULL DEFAULT 0 CHECK(repair_payoff_turns_remaining >= 0),
    updated_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
