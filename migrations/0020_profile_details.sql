-- More about a person, each with its own "show on my public profile" switch (profile_public = JSON, see PUBLIC_DEFAULTS in src/lib.js).
ALTER TABLE users ADD COLUMN about          TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN interests      TEXT NOT NULL DEFAULT '';   -- comma separated
ALTER TABLE users ADD COLUMN address        TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN profile_public TEXT NOT NULL DEFAULT '';
CREATE TABLE certificates (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  issuer     TEXT NOT NULL DEFAULT '',
  year       TEXT NOT NULL DEFAULT '',
  image      TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_certificates_user ON certificates (user_id);
