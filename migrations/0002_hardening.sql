-- Stream Chat D1 Schema (v2): ownership, room privacy, and cached live counts

ALTER TABLE videos ADD COLUMN owner_id TEXT NOT NULL DEFAULT '';
ALTER TABLE videos ADD COLUMN delete_token_hash TEXT NOT NULL DEFAULT '';

ALTER TABLE rooms ADD COLUMN is_public INTEGER NOT NULL DEFAULT 0;
ALTER TABLE rooms ADD COLUMN participant_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE rooms ADD COLUMN is_playing INTEGER NOT NULL DEFAULT 0;
ALTER TABLE rooms ADD COLUMN last_active_at INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_rooms_public_active ON rooms(is_public, is_active, last_active_at DESC);
