-- Advertising: advertiser requests, review status, running ads and simple stats.
CREATE TABLE ads (
  id            TEXT PRIMARY KEY,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','paused','rejected','ended')),
  placement     TEXT NOT NULL CHECK (placement IN ('banner','sponsored_school','sponsored_class')),
  business      TEXT NOT NULL,
  contact_name  TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  title         TEXT NOT NULL,
  body          TEXT NOT NULL,
  button_text   TEXT NOT NULL DEFAULT 'Learn more',
  link_url      TEXT NOT NULL,                 -- http(s) only, checked on submit
  image_url     TEXT NOT NULL DEFAULT '',
  city          TEXT NOT NULL DEFAULT '',      -- '' = show in every city
  note          TEXT NOT NULL DEFAULT '',      -- advertiser's note to us
  starts_at     INTEGER,
  ends_at       INTEGER,
  impressions   INTEGER NOT NULL DEFAULT 0,
  clicks        INTEGER NOT NULL DEFAULT 0,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX idx_ads_live ON ads (status, placement, starts_at, ends_at);
CREATE INDEX idx_ads_created ON ads (created_at);
