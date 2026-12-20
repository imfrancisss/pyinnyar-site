-- School space v2: students join a school, announcements get comments with pictures, a grade calendar, direct messages, mute switch.
ALTER TABLE listing_members ADD COLUMN role   TEXT NOT NULL DEFAULT 'manager';   -- manager (teacher) | student
ALTER TABLE listing_members ADD COLUMN status TEXT NOT NULL DEFAULT 'active';    -- active | pending (a student who asked to join)
ALTER TABLE listing_members ADD COLUMN grade  TEXT NOT NULL DEFAULT '';          -- a student's class, e.g. "10"
ALTER TABLE listing_members ADD COLUMN muted  INTEGER NOT NULL DEFAULT 0;        -- 1 = this person turned the school's notifications off
ALTER TABLE announcements   ADD COLUMN grade  TEXT NOT NULL DEFAULT '';          -- '' = everyone, else one class
ALTER TABLE announcements   ADD COLUMN image  TEXT NOT NULL DEFAULT '';          -- optional small picture (data URL)
ALTER TABLE schedule_items  ADD COLUMN event_date TEXT NOT NULL DEFAULT '';      -- YYYY-MM-DD for the calendar
ALTER TABLE schedule_items  ADD COLUMN grade  TEXT NOT NULL DEFAULT '';
CREATE TABLE ann_comments (
  id          TEXT PRIMARY KEY,
  announcement_id TEXT NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  listing_id  TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  author_email TEXT NOT NULL,
  author_name TEXT NOT NULL,
  body        TEXT NOT NULL DEFAULT '',
  image       TEXT NOT NULL DEFAULT '',
  created_at  INTEGER NOT NULL
);
CREATE INDEX idx_comments_ann ON ann_comments (announcement_id, created_at);
CREATE TABLE dm_messages (
  id          TEXT PRIMARY KEY,
  listing_id  TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  pair        TEXT NOT NULL,                 -- the two emails, sorted, joined by "|"
  sender_email TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  body        TEXT NOT NULL DEFAULT '',
  image       TEXT NOT NULL DEFAULT '',
  created_at  INTEGER NOT NULL
);
CREATE INDEX idx_dm_pair ON dm_messages (listing_id, pair, created_at);
