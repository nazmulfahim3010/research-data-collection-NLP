-- Migration 003: Persist auto-tagging provenance on sentences
ALTER TABLE sentences ADD COLUMN IF NOT EXISTS grammar_provenance JSONB;
