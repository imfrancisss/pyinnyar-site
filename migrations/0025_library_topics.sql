-- A book can be in several categories at once (JSON list of topics; `section` and `topic` stay as the first one). cover_v changes with every new cover so browsers load it.
ALTER TABLE library_books ADD COLUMN topics TEXT NOT NULL DEFAULT '';
ALTER TABLE library_books ADD COLUMN cover_v INTEGER NOT NULL DEFAULT 0;
