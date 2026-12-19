-- Birthday (with a "show on my profile" switch), the time the username was last changed (one change a month),
-- and automatic verification checks for schools and tuition that people send in.
ALTER TABLE users ADD COLUMN birthday TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN birthday_public INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN username_changed_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE listings ADD COLUMN checks TEXT NOT NULL DEFAULT '{}';
