-- People are looked up by lower(email) almost everywhere.
CREATE INDEX IF NOT EXISTS idx_users_email_lower ON users (lower(email));
CREATE INDEX IF NOT EXISTS idx_members_school ON listing_members (listing_id, role, status);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions (expires_at);
