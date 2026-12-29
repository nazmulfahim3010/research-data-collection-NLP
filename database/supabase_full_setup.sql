-- BDTMS Complete Supabase Setup (Schema + Seed + RLS + Team Accounts)

CREATE TABLE IF NOT EXISTS domains (
	id VARCHAR(36) NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	slug VARCHAR(120) NOT NULL, 
	target_count INTEGER, 
	is_active BOOLEAN NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (name), 
	UNIQUE (slug)
);

CREATE TABLE IF NOT EXISTS grammatical_tags (
	id VARCHAR(36) NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	slug VARCHAR(120) NOT NULL, 
	is_primary_stratum BOOLEAN NOT NULL, 
	target_count INTEGER, 
	PRIMARY KEY (id), 
	UNIQUE (name), 
	UNIQUE (slug)
);

CREATE TABLE IF NOT EXISTS sources (
	id VARCHAR(36) NOT NULL, 
	source_name VARCHAR(255) NOT NULL, 
	author VARCHAR(255), 
	publisher VARCHAR(255), 
	source_type VARCHAR(64) NOT NULL, 
	source_url TEXT, 
	bibliographic_ref TEXT, 
	publication_date DATE, 
	license_type VARCHAR(120), 
	license_url TEXT, 
	permission_status VARCHAR(64) NOT NULL, 
	rights_notes TEXT, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS users (
	id VARCHAR(36) NOT NULL, 
	auth_user_id VARCHAR(128), 
	username VARCHAR(64), 
	full_name VARCHAR(150) NOT NULL, 
	email VARCHAR(255), 
	role VARCHAR(32) NOT NULL, 
	can_annotate BOOLEAN NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (auth_user_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS ix_users_username ON users (username);
CREATE UNIQUE INDEX IF NOT EXISTS ix_users_email ON users (email);

CREATE TABLE IF NOT EXISTS change_logs (
	id VARCHAR(36) NOT NULL, 
	user_id VARCHAR(36), 
	action_type VARCHAR(64) NOT NULL, 
	entity_type VARCHAR(64) NOT NULL, 
	entity_id VARCHAR(64) NOT NULL, 
	previous_values JSON, 
	new_values JSON, 
	reason TEXT, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);
CREATE INDEX IF NOT EXISTS ix_change_logs_created_at ON change_logs (created_at);
CREATE INDEX IF NOT EXISTS ix_change_logs_action_type ON change_logs (action_type);
CREATE INDEX IF NOT EXISTS ix_change_logs_entity_id ON change_logs (entity_id);
CREATE INDEX IF NOT EXISTS ix_change_logs_entity_type ON change_logs (entity_type);

CREATE TABLE IF NOT EXISTS collectors (
	id VARCHAR(36) NOT NULL, 
	user_id VARCHAR(36) NOT NULL, 
	assigned_target INTEGER NOT NULL, 
	joined_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	status VARCHAR(32) NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (user_id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS dataset_versions (
	id VARCHAR(36) NOT NULL, 
	version_number VARCHAR(32) NOT NULL, 
	created_by VARCHAR(36) NOT NULL, 
	sentence_count INTEGER NOT NULL, 
	guideline_version VARCHAR(32) NOT NULL, 
	validation_summary JSON NOT NULL, 
	metadata_json JSON NOT NULL, 
	change_description TEXT NOT NULL, 
	is_draft BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (version_number), 
	FOREIGN KEY(created_by) REFERENCES users (id)
);

CREATE TABLE IF NOT EXISTS quota_configs (
	id VARCHAR(36) NOT NULL, 
	key VARCHAR(100) NOT NULL, 
	value_json JSON NOT NULL, 
	updated_by VARCHAR(36), 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (key), 
	FOREIGN KEY(updated_by) REFERENCES users (id)
);

CREATE TABLE IF NOT EXISTS collection_batches (
	id VARCHAR(36) NOT NULL, 
	collector_id VARCHAR(36) NOT NULL, 
	idempotency_key VARCHAR(64), 
	payload_hash VARCHAR(64), 
	original_paragraph TEXT NOT NULL, 
	source_id VARCHAR(36) NOT NULL, 
	domain_id VARCHAR(36) NOT NULL, 
	total_extracted INTEGER NOT NULL, 
	total_selected INTEGER NOT NULL, 
	status VARCHAR(32) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(collector_id) REFERENCES collectors (id), 
	UNIQUE (idempotency_key), 
	FOREIGN KEY(source_id) REFERENCES sources (id), 
	FOREIGN KEY(domain_id) REFERENCES domains (id)
);
CREATE INDEX IF NOT EXISTS ix_collection_batches_collector_id ON collection_batches (collector_id);

CREATE TABLE IF NOT EXISTS exports (
	id VARCHAR(36) NOT NULL, 
	dataset_version_id VARCHAR(36), 
	exported_by VARCHAR(36) NOT NULL, 
	export_format VARCHAR(16) NOT NULL, 
	filters_json JSON NOT NULL, 
	record_count INTEGER NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(dataset_version_id) REFERENCES dataset_versions (id), 
	FOREIGN KEY(exported_by) REFERENCES users (id)
);

CREATE TABLE IF NOT EXISTS sentences (
	id VARCHAR(36) NOT NULL, 
	sentence_text TEXT NOT NULL, 
	normalized_text TEXT NOT NULL, 
	sentence_hash VARCHAR(64) NOT NULL, 
	word_count INTEGER NOT NULL, 
	length_category VARCHAR(32) NOT NULL, 
	domain_id VARCHAR(36) NOT NULL, 
	primary_structure_id VARCHAR(36) NOT NULL, 
	source_id VARCHAR(36) NOT NULL, 
	collector_id VARCHAR(36) NOT NULL, 
	batch_id VARCHAR(36), 
	sentence_index INTEGER, 
	extraction_method VARCHAR(32), 
	segmentation_version VARCHAR(32), 
	grammar_provenance JSON, 
	status VARCHAR(32) NOT NULL, 
	notes TEXT, 
	collection_date DATE NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(domain_id) REFERENCES domains (id), 
	FOREIGN KEY(primary_structure_id) REFERENCES grammatical_tags (id), 
	FOREIGN KEY(source_id) REFERENCES sources (id), 
	FOREIGN KEY(collector_id) REFERENCES collectors (id), 
	FOREIGN KEY(batch_id) REFERENCES collection_batches (id)
);
CREATE INDEX IF NOT EXISTS ix_sentences_length_category ON sentences (length_category);
CREATE INDEX IF NOT EXISTS ix_sentences_collector_id ON sentences (collector_id);
CREATE INDEX IF NOT EXISTS ix_sentences_primary_structure_id ON sentences (primary_structure_id);
CREATE UNIQUE INDEX IF NOT EXISTS ix_sentences_sentence_hash ON sentences (sentence_hash);
CREATE INDEX IF NOT EXISTS ix_sentences_status ON sentences (status);
CREATE INDEX IF NOT EXISTS ix_sentences_domain_id ON sentences (domain_id);
CREATE INDEX IF NOT EXISTS ix_sentences_batch_id ON sentences (batch_id);

CREATE TABLE IF NOT EXISTS annotations (
	id VARCHAR(36) NOT NULL, 
	sentence_id VARCHAR(36) NOT NULL, 
	annotator_id VARCHAR(36) NOT NULL, 
	annotation_version INTEGER NOT NULL, 
	guideline_version VARCHAR(32) NOT NULL, 
	annotation_status VARCHAR(32) NOT NULL, 
	submitted_at TIMESTAMP WITH TIME ZONE, 
	reviewed_at TIMESTAMP WITH TIME ZONE, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(sentence_id) REFERENCES sentences (id) ON DELETE CASCADE, 
	FOREIGN KEY(annotator_id) REFERENCES users (id)
);
CREATE INDEX IF NOT EXISTS ix_annotations_sentence_id ON annotations (sentence_id);
CREATE INDEX IF NOT EXISTS ix_annotations_annotator_id ON annotations (annotator_id);
CREATE INDEX IF NOT EXISTS ix_annotations_annotation_status ON annotations (annotation_status);

CREATE TABLE IF NOT EXISTS assignments (
	id VARCHAR(36) NOT NULL, 
	sentence_id VARCHAR(36) NOT NULL, 
	annotator_id VARCHAR(36) NOT NULL, 
	assigned_by VARCHAR(36) NOT NULL, 
	status VARCHAR(32) NOT NULL, 
	deadline DATE, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(sentence_id) REFERENCES sentences (id) ON DELETE CASCADE, 
	FOREIGN KEY(annotator_id) REFERENCES users (id), 
	FOREIGN KEY(assigned_by) REFERENCES users (id)
);
CREATE INDEX IF NOT EXISTS ix_assignments_annotator_id ON assignments (annotator_id);
CREATE INDEX IF NOT EXISTS ix_assignments_sentence_id ON assignments (sentence_id);

CREATE TABLE IF NOT EXISTS duplicate_candidates (
	id VARCHAR(36) NOT NULL, 
	sentence_id VARCHAR(36) NOT NULL, 
	candidate_sentence_id VARCHAR(36) NOT NULL, 
	similarity_score FLOAT NOT NULL, 
	review_status VARCHAR(32) NOT NULL, 
	reviewed_by VARCHAR(36), 
	reviewed_at TIMESTAMP WITH TIME ZONE, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_dup_pair UNIQUE (sentence_id, candidate_sentence_id), 
	FOREIGN KEY(sentence_id) REFERENCES sentences (id) ON DELETE CASCADE, 
	FOREIGN KEY(candidate_sentence_id) REFERENCES sentences (id) ON DELETE CASCADE, 
	FOREIGN KEY(reviewed_by) REFERENCES users (id)
);
CREATE INDEX IF NOT EXISTS ix_duplicate_candidates_sentence_id ON duplicate_candidates (sentence_id);

CREATE TABLE IF NOT EXISTS reviews (
	id VARCHAR(36) NOT NULL, 
	sentence_id VARCHAR(36) NOT NULL, 
	reviewer_id VARCHAR(36) NOT NULL, 
	decision VARCHAR(32) NOT NULL, 
	review_reason TEXT, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(sentence_id) REFERENCES sentences (id) ON DELETE CASCADE, 
	FOREIGN KEY(reviewer_id) REFERENCES users (id)
);
CREATE INDEX IF NOT EXISTS ix_reviews_sentence_id ON reviews (sentence_id);

CREATE TABLE IF NOT EXISTS sentence_revisions (
	id VARCHAR(36) NOT NULL, 
	sentence_id VARCHAR(36) NOT NULL, 
	previous_text TEXT NOT NULL, 
	new_text TEXT NOT NULL, 
	reason TEXT NOT NULL, 
	edited_by VARCHAR(36) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(sentence_id) REFERENCES sentences (id) ON DELETE CASCADE, 
	FOREIGN KEY(edited_by) REFERENCES users (id)
);
CREATE INDEX IF NOT EXISTS ix_sentence_revisions_sentence_id ON sentence_revisions (sentence_id);

CREATE TABLE IF NOT EXISTS sentence_tags (
	sentence_id VARCHAR(36) NOT NULL, 
	tag_id VARCHAR(36) NOT NULL, 
	PRIMARY KEY (sentence_id, tag_id), 
	FOREIGN KEY(sentence_id) REFERENCES sentences (id) ON DELETE CASCADE, 
	FOREIGN KEY(tag_id) REFERENCES grammatical_tags (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS annotation_reviews (
	id VARCHAR(36) NOT NULL, 
	annotation_id VARCHAR(36) NOT NULL, 
	reviewer_id VARCHAR(36) NOT NULL, 
	decision VARCHAR(32) NOT NULL, 
	notes TEXT, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(annotation_id) REFERENCES annotations (id) ON DELETE CASCADE, 
	FOREIGN KEY(reviewer_id) REFERENCES users (id)
);

CREATE TABLE IF NOT EXISTS annotation_tokens (
	id SERIAL NOT NULL, 
	annotation_id VARCHAR(36) NOT NULL, 
	token_id VARCHAR(16) NOT NULL, 
	form VARCHAR(128) NOT NULL, 
	lemma VARCHAR(128) NOT NULL, 
	upos VARCHAR(32) NOT NULL, 
	xpos VARCHAR(64) NOT NULL, 
	feats TEXT NOT NULL, 
	head VARCHAR(16) NOT NULL, 
	deprel VARCHAR(64) NOT NULL, 
	deps TEXT NOT NULL, 
	misc TEXT NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(annotation_id) REFERENCES annotations (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_annotation_tokens_annotation_id ON annotation_tokens (annotation_id);

CREATE TABLE IF NOT EXISTS dataset_version_sentences (
	dataset_version_id VARCHAR(36) NOT NULL, 
	sentence_id VARCHAR(36) NOT NULL, 
	annotation_id VARCHAR(36), 
	PRIMARY KEY (dataset_version_id, sentence_id), 
	FOREIGN KEY(dataset_version_id) REFERENCES dataset_versions (id) ON DELETE CASCADE, 
	FOREIGN KEY(sentence_id) REFERENCES sentences (id), 
	FOREIGN KEY(annotation_id) REFERENCES annotations (id)
);

-- Seed Domains
INSERT INTO domains (id, name, slug, target_count, is_active) VALUES ('899bb699-6032-43bf-9d28-6ddc153b74a5', 'News and Editorials', 'news-and-editorials', NULL, true) ON CONFLICT (slug) DO NOTHING;
INSERT INTO domains (id, name, slug, target_count, is_active) VALUES ('d13d938d-2a5f-4a8c-8900-af6b46af7523', 'Literature and Textbooks', 'literature-and-textbooks', NULL, true) ON CONFLICT (slug) DO NOTHING;
INSERT INTO domains (id, name, slug, target_count, is_active) VALUES ('8a8434e1-0712-48fa-9951-147ea62a7e41', 'Social Media and Blogs', 'social-media-and-blogs', NULL, true) ON CONFLICT (slug) DO NOTHING;

-- Seed Grammatical Strata & Secondary Tags
INSERT INTO grammatical_tags (id, name, slug, is_primary_stratum, target_count) VALUES ('595259f2-a1f2-460c-bd1b-8c347d750535', 'Noun + Light Verb', 'noun-light-verb', true, 150) ON CONFLICT (slug) DO NOTHING;
INSERT INTO grammatical_tags (id, name, slug, is_primary_stratum, target_count) VALUES ('11ad51da-2f53-44bc-b1e6-7b14683d455c', 'Compound Verb', 'compound-verb', true, 100) ON CONFLICT (slug) DO NOTHING;
INSERT INTO grammatical_tags (id, name, slug, is_primary_stratum, target_count) VALUES ('e033d0e3-ccf1-44ec-b030-056afedb326a', 'Passive Voice', 'passive-voice', true, 100) ON CONFLICT (slug) DO NOTHING;
INSERT INTO grammatical_tags (id, name, slug, is_primary_stratum, target_count) VALUES ('ae2e77a8-283e-4379-a135-27430486a6ef', 'Complex / Relative / Conditional', 'complex-relative-conditional', true, 150) ON CONFLICT (slug) DO NOTHING;
INSERT INTO grammatical_tags (id, name, slug, is_primary_stratum, target_count) VALUES ('5636bc47-7ef6-4729-9ce3-66ea20c02b7d', 'General / Standard', 'general-standard', true, 500) ON CONFLICT (slug) DO NOTHING;
INSERT INTO grammatical_tags (id, name, slug, is_primary_stratum, target_count) VALUES ('24f85ab8-76d3-46a0-a46f-db089b18c856', 'Relative Clause', 'relative-clause', false, NULL) ON CONFLICT (slug) DO NOTHING;
INSERT INTO grammatical_tags (id, name, slug, is_primary_stratum, target_count) VALUES ('bc9fd92a-04ae-4e76-9d4a-cc39f707df04', 'Conditional Clause', 'conditional-clause', false, NULL) ON CONFLICT (slug) DO NOTHING;

-- Seed Quota Configs
INSERT INTO quota_configs (id, key, value_json, updated_at) VALUES ('c2c8da68-8050-415c-b7ff-71cc8734108d', 'total_target', '{"target": 1000}'::json, NOW()) ON CONFLICT (key) DO NOTHING;
INSERT INTO quota_configs (id, key, value_json, updated_at) VALUES ('456b1250-2af1-4ffe-a356-0389cea02b04', 'length_bounds', '{"short": [5, 10], "medium": [11, 15], "long": [16, null]}'::json, NOW()) ON CONFLICT (key) DO NOTHING;
INSERT INTO quota_configs (id, key, value_json, updated_at) VALUES ('df073c21-093b-4824-bff7-88b8e6897294', 'length_targets', '{"short": 333, "medium": 334, "long": 333}'::json, NOW()) ON CONFLICT (key) DO NOTHING;
INSERT INTO quota_configs (id, key, value_json, updated_at) VALUES ('b7f80575-c2cb-475b-beaa-d29c37ae38a1', 'fuzzy_duplicate_threshold', '{"threshold": 85.0}'::json, NOW()) ON CONFLICT (key) DO NOTHING;
INSERT INTO quota_configs (id, key, value_json, updated_at) VALUES ('42ea47df-fbb0-46a6-a442-7170edf99ca0', 'min_sentence_tokens', '{"min_tokens": 5}'::json, NOW()) ON CONFLICT (key) DO NOTHING;

-- Seed Team Accounts (nazmulfahim3010, Thasfiya2202, saimon2302)
INSERT INTO users (id, username, full_name, role, can_annotate, is_active, created_at, updated_at)
VALUES
  (gen_random_uuid()::text, 'nazmulfahim3010', 'Nazmul Fahim (Admin)', 'admin', true, true, NOW(), NOW()),
  (gen_random_uuid()::text, 'Thasfiya2202', 'Thasfiya', 'collector', true, true, NOW(), NOW()),
  (gen_random_uuid()::text, 'saimon2302', 'Saimon', 'collector', false, true, NOW(), NOW())
ON CONFLICT (username) DO NOTHING;

INSERT INTO collectors (id, user_id, assigned_target, joined_at, status)
SELECT gen_random_uuid()::text, u.id, 333, NOW(), 'active'
FROM users u
WHERE u.username IN ('nazmulfahim3010', 'Thasfiya2202', 'saimon2302')
  AND NOT EXISTS (SELECT 1 FROM collectors c WHERE c.user_id = u.id);

