-- Add user city (no exact address/location) to accounts.
ALTER TABLE users ADD COLUMN city TEXT NOT NULL DEFAULT '';
