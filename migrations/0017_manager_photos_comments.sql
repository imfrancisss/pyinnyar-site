-- Roles: listing_members.role is now 'manager' (= Teacher in the UI, unchanged), 'secretary' (= Manager in the UI, new) or 'student'.

-- School pictures get one row each, so 10 pictures never hit the size limit of a single database row.
CREATE TABLE listing_photos (
  id         TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  pos        INTEGER NOT NULL,
  image      TEXT NOT NULL
);
CREATE INDEX idx_listing_photos ON listing_photos (listing_id, pos);
INSERT INTO listing_photos (id, listing_id, pos, image)
  SELECT lower(hex(randomblob(16))), l.id, j.key, j.value FROM listings l, json_each(l.photos) j WHERE json_valid(l.photos);

-- Public comments on a school's page, and the school's public replies (parent_id = a comment or a review).
CREATE TABLE school_comments (
  id          TEXT PRIMARY KEY,
  listing_id  TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  author_role TEXT NOT NULL DEFAULT '',      -- '' | owner | secretary (at the time of writing)
  parent_id   TEXT NOT NULL DEFAULT '',
  body        TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX idx_school_comments ON school_comments (listing_id, created_at);

-- When each person last opened a conversation (for the unread number).
CREATE TABLE dm_reads (
  listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  pair       TEXT NOT NULL,
  email      TEXT NOT NULL,
  read_at    INTEGER NOT NULL,
  PRIMARY KEY (listing_id, pair, email)
);

-- A second identity photo: the parent's or guardian's. Only admins can open it; deleted after the decision like the first one.
CREATE TABLE id_cards_parent (
  user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  image      TEXT NOT NULL,
  doc_type   TEXT NOT NULL DEFAULT 'id',
  created_at INTEGER NOT NULL
);

-- Schools have no star ratings any more. The words people wrote in old reviews stay as ordinary comments; the old `reviews` table is no longer read.
INSERT INTO school_comments (id, listing_id, user_id, author_name, author_role, parent_id, body, created_at)
  SELECT r.id, r.listing_id, r.user_id, r.name, '', '', r.body, r.created_at FROM reviews r WHERE trim(r.body) != '' AND r.user_id IN (SELECT id FROM users);
