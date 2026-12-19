-- Accounts, email codes and sessions for Pyinnyar.
CREATE TABLE users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,          -- stored lower-case
  role          TEXT NOT NULL CHECK (role IN ('student','teacher')),
  name          TEXT NOT NULL,
  phone         TEXT NOT NULL,                 -- NOT verified
  grades        TEXT NOT NULL DEFAULT '[]',    -- JSON array: what a student wants to learn / a teacher teaches
  learn_other   TEXT NOT NULL DEFAULT '',
  goal          TEXT NOT NULL DEFAULT '',
  id_status     TEXT NOT NULL DEFAULT 'none',  -- none | review | approved | rejected
  email_verified_at INTEGER,
  created_at    INTEGER NOT NULL
);

CREATE TABLE email_codes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  email       TEXT NOT NULL,
  purpose     TEXT NOT NULL CHECK (purpose IN ('signup','login')),
  code_hash   TEXT NOT NULL,                   -- SHA-256(pepper:email:code); the code itself is never stored
  payload     TEXT,                            -- validated sign-up profile (JSON) for purpose='signup'
  attempts    INTEGER NOT NULL DEFAULT 0,
  used_at     INTEGER,
  expires_at  INTEGER NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX idx_email_codes_email ON email_codes (email, created_at);

CREATE TABLE sessions (
  token_hash  TEXT PRIMARY KEY,                -- SHA-256 of the cookie value
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  INTEGER NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions (user_id);

CREATE TABLE rate_events (
  key         TEXT NOT NULL,                   -- e.g. 'ip:<hash>' or 'email:<hash>'
  created_at  INTEGER NOT NULL
);
CREATE INDEX idx_rate_events ON rate_events (key, created_at);
