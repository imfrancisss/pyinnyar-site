-- Profile photos and ID card review.
ALTER TABLE users ADD COLUMN avatar  TEXT NOT NULL DEFAULT '';   -- small square JPEG as a data URL (set by the person)
ALTER TABLE users ADD COLUMN id_note TEXT NOT NULL DEFAULT '';   -- why an ID was not approved (shown to the person)

-- The ID card photo itself. It is only readable by admins, and it is deleted as soon as it has been approved or rejected.
CREATE TABLE id_cards (
  user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  image      TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- Accounts that said "ID added" before photos were really stored have nothing to review yet.
UPDATE users SET id_status = 'none' WHERE id_status = 'review' AND id NOT IN (SELECT user_id FROM id_cards);
