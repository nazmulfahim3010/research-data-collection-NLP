# Data Dictionary — BDTMS

## Core Tables

| Table | Key Columns | Purpose |
|---|---|---|
| `users` | `id (UUID PK)`, `auth_user_id`, `full_name`, `email`, `role`, `is_active`, `created_at`, `updated_at` | Application user identity & RBAC role |
| `collectors` | `id (UUID PK)`, `user_id (FK users)`, `assigned_target`, `joined_at`, `status` | Collector profile & target allocation |
| `domains` | `id (UUID PK)`, `name`, `slug`, `target_count (nullable)`, `is_active` | Configurable domain categories |
| `grammatical_tags` | `id (UUID PK)`, `name`, `slug`, `is_primary_stratum`, `target_count (nullable)` | Primary sampling strata & secondary tags |
| `quota_configs` | `id (UUID PK)`, `key (unique)`, `value_json`, `updated_by`, `updated_at` | Configurable targets & thresholds (fuzzy %, min tokens, length bounds) |
| `sources` | `id (UUID PK)`, `source_name`, `author`, `publisher`, `source_type`, `source_url`, `bibliographic_ref`, `publication_date`, `license_type`, `license_url`, `permission_status`, `rights_notes` | Traceable provenance & copyright status |
| `sentences` | `id (UUID PK)`, `sentence_text`, `normalized_text`, `sentence_hash (unique)`, `word_count`, `length_category`, `domain_id`, `primary_structure_id`, `source_id`, `collector_id`, `batch_id`, `sentence_index`, `extraction_method`, `segmentation_version`, `status`, `collection_date`, `created_at`, `updated_at` | Collected Bangla sentences |
| `collection_batches` | `id (UUID PK)`, `collector_id`, `idempotency_key (unique)`, `original_paragraph`, `source_id`, `domain_id`, `total_extracted`, `total_selected`, `status`, `created_at`, `updated_at` | Paragraph-to-sentence batch provenance |
| `sentence_tags` | `sentence_id`, `tag_id` (composite PK) | Multi-label secondary grammatical tags |
| `sentence_revisions` | `id`, `sentence_id`, `previous_text`, `new_text`, `reason`, `edited_by`, `created_at` | Immutable history of edits to approved sentences |
| `duplicate_candidates` | `id`, `sentence_id`, `candidate_sentence_id`, `similarity_score`, `review_status`, `reviewed_by`, `reviewed_at` | Fuzzy duplicate pairs (>= threshold) |
| `reviews` | `id`, `sentence_id`, `reviewer_id`, `decision`, `review_reason`, `created_at` | Admin review decisions |
| `assignments` | `id`, `sentence_id`, `annotator_id`, `assigned_by`, `status`, `deadline`, `created_at` | Annotation & review assignments |
| `annotations` | `id`, `sentence_id`, `annotator_id`, `annotation_version`, `guideline_version`, `annotation_status`, `submitted_at`, `reviewed_at` | Sentence-level annotation records |
| `annotation_tokens` | `id`, `annotation_id`, `token_id`, `form`, `lemma`, `upos`, `xpos`, `feats`, `head`, `deprel`, `deps`, `misc` | 10-column CoNLL-U token records |
| `annotation_reviews` | `id`, `annotation_id`, `reviewer_id`, `decision`, `notes`, `created_at` | Adjudication & gold approval records |
| `dataset_versions` | `id`, `version_number (unique)`, `created_by`, `sentence_count`, `guideline_version`, `validation_summary`, `metadata_json`, `change_description`, `created_at` | Reproducible release snapshots |
| `dataset_version_sentences` | `dataset_version_id`, `sentence_id`, `annotation_id` | Immutable snapshot membership |
| `exports` | `id`, `dataset_version_id`, `exported_by`, `export_format`, `filters_json`, `record_count`, `created_at` | Export audit & metadata |
| `change_logs` | `id`, `user_id`, `action_type`, `entity_type`, `entity_id`, `previous_values`, `new_values`, `reason`, `created_at` | Append-only audit trail |
