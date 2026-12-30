-- What it takes to join a save with one from another device.

-- When something that can be changed was changed last, by the name of the thing. Of two devices the newer one counts.
CREATE TABLE last_changes (
    item TEXT PRIMARY KEY CHECK(length(item) BETWEEN 3 AND 400),
    changed_ms INTEGER NOT NULL CHECK(changed_ms > 0)
);
-- What was deleted, here or elsewhere, so that no other device brings it back.
CREATE TABLE deleted_items (
    kind TEXT NOT NULL CHECK(kind IN ('talk','turn','partner','card','take','topic','bag')),
    id TEXT NOT NULL,
    deleted_ms INTEGER NOT NULL CHECK(deleted_ms > 0),
    PRIMARY KEY(kind,id)
);
-- Turns that were had on another device, and which one.
CREATE TABLE received_turns (
    turn_id TEXT PRIMARY KEY REFERENCES turns(id) ON DELETE CASCADE,
    device TEXT NOT NULL CHECK(length(device)=36)
);
-- The coach's notes on them. The AI records they were worked out in stay on that device.
CREATE TABLE received_notes (
    id TEXT PRIMARY KEY,
    turn_id TEXT NOT NULL REFERENCES turns(id) ON DELETE CASCADE,
    message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK(kind IN ('coach_feedback','skill_assessment')),
    result TEXT NOT NULL CHECK(json_valid(result)),
    decision TEXT CHECK(decision IS NULL OR json_valid(decision)),
    UNIQUE(turn_id,kind)
);
-- In a small save: which device it is from, what it holds, and what the Saves screen shows of it. Empty in every other save.
CREATE TABLE sent_from (
    singleton INTEGER PRIMARY KEY CHECK(singleton=1),
    device TEXT NOT NULL CHECK(length(device)=36),
    kind TEXT NOT NULL CHECK(kind IN ('windows','macos','linux','android','ios')),
    part TEXT NOT NULL CHECK(part IN ('everything','now') OR part GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    save_name TEXT NOT NULL,
    summary TEXT NOT NULL CHECK(json_valid(summary)),
    made_ms INTEGER NOT NULL CHECK(made_ms > 0)
);
-- The time of now, and later than everything known, also where a clock is slow.
CREATE VIEW change_clock AS SELECT max(CAST(unixepoch('subsec')*1000 AS INTEGER),
    1+COALESCE((SELECT MAX(changed_ms) FROM last_changes),0),1+COALESCE((SELECT MAX(deleted_ms) FROM deleted_items),0)) AS ms;

CREATE TRIGGER changed_my_languages AFTER UPDATE OF preferences ON learner
WHEN json_extract(OLD.preferences,'$.myLanguages') IS NOT json_extract(NEW.preferences,'$.myLanguages')
BEGIN INSERT INTO last_changes(item,changed_ms) SELECT 'settings/myLanguages',ms FROM change_clock WHERE true ON CONFLICT(item) DO UPDATE SET changed_ms=excluded.changed_ms; END;
CREATE TRIGGER changed_varieties AFTER UPDATE OF preferences ON learner
WHEN json_extract(OLD.preferences,'$.targetVarieties') IS NOT json_extract(NEW.preferences,'$.targetVarieties')
BEGIN INSERT INTO last_changes(item,changed_ms) SELECT 'settings/targetVarieties',ms FROM change_clock WHERE true ON CONFLICT(item) DO UPDATE SET changed_ms=excluded.changed_ms; END;
CREATE TRIGGER changed_pacing AFTER UPDATE OF preferences ON learner
WHEN json_extract(OLD.preferences,'$.pacing') IS NOT json_extract(NEW.preferences,'$.pacing')
BEGIN INSERT INTO last_changes(item,changed_ms) SELECT 'settings/pacing',ms FROM change_clock WHERE true ON CONFLICT(item) DO UPDATE SET changed_ms=excluded.changed_ms; END;
CREATE TRIGGER changed_partner AFTER UPDATE OF details ON personas WHEN OLD.details<>NEW.details
BEGIN INSERT INTO last_changes(item,changed_ms) SELECT 'partner/'||NEW.id,ms FROM change_clock WHERE true ON CONFLICT(item) DO UPDATE SET changed_ms=excluded.changed_ms; END;
CREATE TRIGGER changed_contact AFTER UPDATE OF archived ON contacts WHEN OLD.archived<>NEW.archived
BEGIN INSERT INTO last_changes(item,changed_ms) SELECT 'contact/'||NEW.id,ms FROM change_clock WHERE true ON CONFLICT(item) DO UPDATE SET changed_ms=excluded.changed_ms; END;
CREATE TRIGGER changed_talk AFTER UPDATE OF title,archived ON conversations WHEN OLD.title<>NEW.title OR OLD.archived<>NEW.archived
BEGIN INSERT INTO last_changes(item,changed_ms) SELECT 'talk/'||NEW.id,ms FROM change_clock WHERE true ON CONFLICT(item) DO UPDATE SET changed_ms=excluded.changed_ms; END;
CREATE TRIGGER changed_talk_settings AFTER UPDATE OF settings ON conversation_settings WHEN OLD.settings<>NEW.settings
BEGIN INSERT INTO last_changes(item,changed_ms) SELECT 'talk-settings/'||NEW.conversation_id,ms FROM change_clock WHERE true ON CONFLICT(item) DO UPDATE SET changed_ms=excluded.changed_ms; END;
CREATE TRIGGER changed_town AFTER UPDATE OF name,language_id,variety_id ON villages
WHEN OLD.name<>NEW.name OR OLD.language_id<>NEW.language_id OR OLD.variety_id<>NEW.variety_id
BEGIN INSERT INTO last_changes(item,changed_ms) SELECT 'town/'||NEW.region_id,ms FROM change_clock WHERE true ON CONFLICT(item) DO UPDATE SET changed_ms=excluded.changed_ms; END;
CREATE TRIGGER changed_rings AFTER UPDATE OF ring_pace_days ON behavioral_state WHEN OLD.ring_pace_days<>NEW.ring_pace_days
BEGIN INSERT INTO last_changes(item,changed_ms) SELECT 'rings/pace',ms FROM change_clock WHERE true ON CONFLICT(item) DO UPDATE SET changed_ms=excluded.changed_ms; END;
CREATE TRIGGER changed_quiet AFTER UPDATE OF quiet_mode_enabled ON behavioral_state WHEN OLD.quiet_mode_enabled<>NEW.quiet_mode_enabled
BEGIN INSERT INTO last_changes(item,changed_ms) SELECT 'quiet/mode',ms FROM change_clock WHERE true ON CONFLICT(item) DO UPDATE SET changed_ms=excluded.changed_ms; END;
CREATE TRIGGER first_skill_choice AFTER INSERT ON skill_choices
BEGIN INSERT INTO last_changes(item,changed_ms) SELECT 'skills/'||NEW.language_id,ms FROM change_clock WHERE true ON CONFLICT(item) DO UPDATE SET changed_ms=excluded.changed_ms; END;
CREATE TRIGGER changed_skill_choice AFTER UPDATE OF focus,excluded ON skill_choices WHEN OLD.focus IS NOT NEW.focus OR OLD.excluded<>NEW.excluded
BEGIN INSERT INTO last_changes(item,changed_ms) SELECT 'skills/'||NEW.language_id,ms FROM change_clock WHERE true ON CONFLICT(item) DO UPDATE SET changed_ms=excluded.changed_ms; END;
CREATE TRIGGER chosen_level AFTER INSERT ON pacing_choices
BEGIN INSERT INTO last_changes(item,changed_ms) SELECT 'level/'||NEW.language_id||'/'||NEW.variety_id,ms FROM change_clock WHERE true ON CONFLICT(item) DO UPDATE SET changed_ms=excluded.changed_ms; END;
CREATE TRIGGER changed_level AFTER UPDATE OF level ON pacing_choices WHEN OLD.level<>NEW.level
BEGIN INSERT INTO last_changes(item,changed_ms) SELECT 'level/'||NEW.language_id||'/'||NEW.variety_id,ms FROM change_clock WHERE true ON CONFLICT(item) DO UPDATE SET changed_ms=excluded.changed_ms; END;
CREATE TRIGGER left_level AFTER DELETE ON pacing_choices
BEGIN INSERT INTO last_changes(item,changed_ms) SELECT 'level/'||OLD.language_id||'/'||OLD.variety_id,ms FROM change_clock WHERE true ON CONFLICT(item) DO UPDATE SET changed_ms=excluded.changed_ms; END;
CREATE TRIGGER changed_thread_vote AFTER UPDATE OF learner_upvoted ON board_thread_meta WHEN OLD.learner_upvoted<>NEW.learner_upvoted
BEGIN INSERT INTO last_changes(item,changed_ms) SELECT 'vote/'||NEW.thread_id,ms FROM change_clock WHERE true ON CONFLICT(item) DO UPDATE SET changed_ms=excluded.changed_ms; END;
CREATE TRIGGER changed_reply_vote AFTER UPDATE OF learner_upvoted ON board_reply_votes WHEN OLD.learner_upvoted<>NEW.learner_upvoted
BEGIN INSERT INTO last_changes(item,changed_ms) SELECT 'vote/'||NEW.reply_id,ms FROM change_clock WHERE true ON CONFLICT(item) DO UPDATE SET changed_ms=excluded.changed_ms; END;

CREATE TRIGGER deleted_talk AFTER DELETE ON conversations
BEGIN INSERT INTO deleted_items(kind,id,deleted_ms) SELECT 'talk',OLD.id,ms FROM change_clock WHERE true ON CONFLICT(kind,id) DO NOTHING; END;
-- Turns that went with their whole talk need no line of their own.
CREATE TRIGGER deleted_turn AFTER DELETE ON turns WHEN EXISTS(SELECT 1 FROM conversations WHERE id=OLD.conversation_id)
BEGIN INSERT INTO deleted_items(kind,id,deleted_ms) SELECT 'turn',OLD.id,ms FROM change_clock WHERE true ON CONFLICT(kind,id) DO NOTHING; END;
CREATE TRIGGER deleted_partner AFTER DELETE ON personas
BEGIN INSERT INTO deleted_items(kind,id,deleted_ms) SELECT 'partner',OLD.id,ms FROM change_clock WHERE true ON CONFLICT(kind,id) DO NOTHING; END;
CREATE TRIGGER deleted_card AFTER DELETE ON drill_items
BEGIN INSERT INTO deleted_items(kind,id,deleted_ms) SELECT 'card',OLD.id,ms FROM change_clock WHERE true ON CONFLICT(kind,id) DO NOTHING; END;
CREATE TRIGGER deleted_take AFTER DELETE ON drill_attempts WHEN EXISTS(SELECT 1 FROM drill_items WHERE id=OLD.drill_item_id)
BEGIN INSERT INTO deleted_items(kind,id,deleted_ms) SELECT 'take',OLD.id,ms FROM change_clock WHERE true ON CONFLICT(kind,id) DO NOTHING; END;
CREATE TRIGGER deleted_topic AFTER DELETE ON saved_topics
BEGIN INSERT INTO deleted_items(kind,id,deleted_ms) SELECT 'topic',OLD.id,ms FROM change_clock WHERE true ON CONFLICT(kind,id) DO NOTHING; END;
CREATE TRIGGER deleted_from_bag AFTER DELETE ON village_inventory
BEGIN INSERT INTO deleted_items(kind,id,deleted_ms) SELECT 'bag',OLD.id,ms FROM change_clock WHERE true ON CONFLICT(kind,id) DO NOTHING; END;
