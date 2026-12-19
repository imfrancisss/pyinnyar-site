-- What an owner (and the managers they add) can do inside an approved school or tuition.
CREATE TABLE listing_members (
  listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  email      TEXT NOT NULL,                  -- the manager's sign-in email (lowercase)
  added_by   TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  PRIMARY KEY (listing_id, email)
);
CREATE INDEX idx_members_email ON listing_members (email);
CREATE TABLE announcements (
  id          TEXT PRIMARY KEY,
  listing_id  TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  author_email TEXT NOT NULL,
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX idx_ann_listing ON announcements (listing_id, created_at);
CREATE TABLE schedule_items (
  id         TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  day        TEXT NOT NULL,
  start_time TEXT NOT NULL DEFAULT '',
  title      TEXT NOT NULL,
  note       TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_sched_listing ON schedule_items (listing_id, created_at);
