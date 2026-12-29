-- Migration 004: Unique username login (email optional)
ALTER TABLE users ADD COLUMN IF NOT EXISTS username VARCHAR(64) UNIQUE;
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
CREATE INDEX IF NOT EXISTS ix_users_username ON users(username);
