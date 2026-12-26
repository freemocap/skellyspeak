-- Living ring decay pace setting in days (0 = off, 1/2/4/7/14 = days between outermost losses).
ALTER TABLE behavioral_state ADD COLUMN ring_pace_days INTEGER NOT NULL DEFAULT 7 CHECK(ring_pace_days IN (0, 1, 2, 4, 7, 14));
