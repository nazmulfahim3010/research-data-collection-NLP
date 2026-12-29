-- Migration 005: Allow granting annotator access to collectors
ALTER TABLE users ADD COLUMN IF NOT EXISTS can_annotate BOOLEAN NOT NULL DEFAULT FALSE;
