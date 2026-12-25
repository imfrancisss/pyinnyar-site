-- One account system: a guardian has an account of their own, so nobody uploads a second person's ID any more (the table was empty on the live site).
DROP TABLE IF EXISTS id_cards_parent;
-- The library. A book is a PDF (stored in pieces in library_parts) or a link to the publisher's own page.
CREATE TABLE library_books (
  id         TEXT PRIMARY KEY,
  section    TEXT NOT NULL,               -- school | lang | hobby | exam | story
  topic      TEXT NOT NULL,               -- g10, chinese, badminton ... (LIBRARY in src/lib.js, PY.lib in site/runtime.js)
  subject    TEXT NOT NULL DEFAULT '',
  title      TEXT NOT NULL,
  author     TEXT NOT NULL DEFAULT '',
  about      TEXT NOT NULL DEFAULT '',
  lang       TEXT NOT NULL DEFAULT '',
  permission TEXT NOT NULL,               -- own | written | open | link : why it may be shared
  proof      TEXT NOT NULL DEFAULT '',    -- licence name or who gave permission
  link       TEXT NOT NULL DEFAULT '',
  pages      INTEGER NOT NULL DEFAULT 0,
  size       INTEGER NOT NULL DEFAULT 0,
  cover      TEXT NOT NULL DEFAULT '',
  status     TEXT NOT NULL DEFAULT 'draft', -- draft (still uploading) | live
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_library_live ON library_books (status, created_at);
CREATE TABLE library_parts (
  book_id TEXT NOT NULL REFERENCES library_books(id) ON DELETE CASCADE,
  n       INTEGER NOT NULL,
  data    TEXT NOT NULL,                  -- base64 of LIB_PART bytes
  PRIMARY KEY (book_id, n)
);
