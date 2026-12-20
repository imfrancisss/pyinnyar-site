-- Nested replies on announcement comments (Facebook-style replies)
ALTER TABLE ann_comments ADD COLUMN parent_id TEXT NOT NULL DEFAULT '';
