-- Schools and tuition that people send in. Anyone can send one (no account needed); it belongs to the email it was sent with.
-- It is reviewed by an admin before it is listed. After approval the owner signs in with that same email to manage it.
CREATE TABLE listings (
  id          TEXT PRIMARY KEY,
  user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,   -- set only when the sender was signed in
  kind        TEXT NOT NULL CHECK (kind IN ('school','tuition')),
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  name        TEXT NOT NULL,
  city        TEXT NOT NULL,
  address     TEXT NOT NULL DEFAULT '',
  phone       TEXT NOT NULL,
  email       TEXT NOT NULL DEFAULT '',        -- public contact email of the school (optional)
  link        TEXT NOT NULL DEFAULT '',
  role        TEXT NOT NULL DEFAULT 'owner',
  details     TEXT NOT NULL DEFAULT '{}',      -- JSON: type, levels, categories, subjects, grades, mode, schedule, fees, teachers, about
  owner_name  TEXT NOT NULL DEFAULT '',        -- who sent it
  owner_email TEXT NOT NULL DEFAULT '',        -- the owner's sign-in email (lowercase)
  photos      TEXT NOT NULL DEFAULT '[]',      -- JSON array of small image data URLs
  photo_n     INTEGER NOT NULL DEFAULT 0,
  admin_note  TEXT NOT NULL DEFAULT '',        -- shown to the owner, for example why something was not approved
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX idx_listings_owner ON listings (owner_email, created_at);
CREATE INDEX idx_listings_user ON listings (user_id, created_at);
CREATE INDEX idx_listings_status ON listings (status, created_at);
