-- Migration 002: Paragraph-to-Sentence Collection Batches
CREATE TABLE IF NOT EXISTS collection_batches (
    id VARCHAR(36) PRIMARY KEY,
    collector_id VARCHAR(36) NOT NULL REFERENCES collectors(id),
    idempotency_key VARCHAR(64) UNIQUE,
    payload_hash VARCHAR(64),
    original_paragraph TEXT NOT NULL,
    source_id VARCHAR(36) NOT NULL REFERENCES sources(id),
    domain_id VARCHAR(36) NOT NULL REFERENCES domains(id),
    total_extracted INTEGER NOT NULL DEFAULT 0,
    total_selected INTEGER NOT NULL DEFAULT 0,
    status VARCHAR(32) NOT NULL DEFAULT 'completed',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE sentences ADD COLUMN IF NOT EXISTS batch_id VARCHAR(36) REFERENCES collection_batches(id);
ALTER TABLE sentences ADD COLUMN IF NOT EXISTS sentence_index INTEGER;
ALTER TABLE sentences ADD COLUMN IF NOT EXISTS extraction_method VARCHAR(32);
ALTER TABLE sentences ADD COLUMN IF NOT EXISTS segmentation_version VARCHAR(32);

CREATE INDEX IF NOT EXISTS ix_sentences_batch_id ON sentences(batch_id);
CREATE INDEX IF NOT EXISTS ix_collection_batches_collector_id ON collection_batches(collector_id);

ALTER TABLE collection_batches ENABLE ROW LEVEL SECURITY;

CREATE POLICY batches_admin_all ON collection_batches
  FOR ALL USING (public.current_app_role() = 'admin');

CREATE POLICY batches_collector_own ON collection_batches
  FOR ALL USING (
    collector_id IN (SELECT id FROM collectors WHERE user_id = public.current_app_user_id())
  );
