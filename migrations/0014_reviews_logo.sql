-- School logo and student reviews.
ALTER TABLE listings ADD COLUMN logo TEXT NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS reviews (
  id         TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  name       TEXT NOT NULL DEFAULT '',
  rating     INTEGER NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS reviews_one_per_user ON reviews (listing_id, user_id);
CREATE INDEX IF NOT EXISTS reviews_listing ON reviews (listing_id, created_at);
