-- Weekly timetable per class, and a switch for showing the phone number on the public profile.
CREATE TABLE timetable (
  id         TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  class_key  TEXT NOT NULL,
  weekday    INTEGER NOT NULL,              -- 1 = Monday ... 7 = Sunday
  start_time TEXT NOT NULL,                 -- HH:MM
  end_time   TEXT NOT NULL DEFAULT '',
  title      TEXT NOT NULL,                 -- the subject or lesson
  note       TEXT NOT NULL DEFAULT '',      -- room, teacher ...
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_timetable_listing ON timetable (listing_id, class_key, weekday, start_time);
ALTER TABLE users ADD COLUMN phone_public INTEGER NOT NULL DEFAULT 0;
