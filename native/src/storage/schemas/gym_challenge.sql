-- How hard the lines of a round at the bar were to be, from 0 to 100, and whether the learner had chosen that themself. Rounds
-- from before format 96 say nothing about it.
ALTER TABLE gym_rounds ADD COLUMN challenge INTEGER CHECK(challenge BETWEEN 0 AND 100);
ALTER TABLE gym_rounds ADD COLUMN chosen INTEGER NOT NULL DEFAULT 0 CHECK(chosen IN (0,1));
-- So many coins were in its purse when it began, and so many of them were left and paid in the end.
ALTER TABLE gym_rounds ADD COLUMN purse INTEGER NOT NULL DEFAULT 0 CHECK(purse >= 0);
ALTER TABLE gym_rounds ADD COLUMN purse_paid INTEGER NOT NULL DEFAULT 0 CHECK(purse_paid BETWEEN 0 AND purse);

-- The same for a bout. Since format 96 there are some with words, phrases and sentences together.
ALTER TABLE gym_bouts ADD COLUMN challenge INTEGER CHECK(challenge BETWEEN 0 AND 100);
ALTER TABLE gym_bouts ADD COLUMN chosen INTEGER NOT NULL DEFAULT 0 CHECK(chosen IN (0,1));
ALTER TABLE gym_bouts RENAME COLUMN kind TO kind_v95;
ALTER TABLE gym_bouts ADD COLUMN kind TEXT NOT NULL DEFAULT 'words' CHECK(kind IN ('words','phrases','sentences','mixed'));
UPDATE gym_bouts SET kind=kind_v95;
ALTER TABLE gym_bouts DROP COLUMN kind_v95;

-- Help with a line of which some was covered: a word that was opened, or all of the line in its voice.
CREATE TABLE gym_peeks (
    round_id TEXT NOT NULL REFERENCES gym_rounds(id) ON DELETE CASCADE,
    -- One after the other in a round, from 0.
    peek INTEGER NOT NULL CHECK(peek >= 0),
    line_id INTEGER NOT NULL REFERENCES gym_lines(id) ON DELETE CASCADE,
    -- Which time around it was, from 0.
    nth INTEGER NOT NULL CHECK(nth >= 0),
    -- The place of the word in the line, from 0. None where the line was heard.
    word INTEGER CHECK(word >= 0),
    -- What it took out of the purse.
    cost INTEGER NOT NULL CHECK(cost >= 0),
    peeked_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    PRIMARY KEY(round_id, peek),
    -- A word is opened once for each time around, and a line can be heard as often as one likes.
    UNIQUE(round_id, line_id, nth, word)
);
CREATE INDEX gym_peeks_line ON gym_peeks(line_id);
