# Software Requirements Specification (SRS) — BDTMS

## 1. Purpose
The **Bangla Dependency Treebank Management System (BDTMS)** manages the full lifecycle of Bangla dependency treebank creation: sentence collection (1,000 initial, 10,000+ scalable), source provenance & copyright tracking, Bangla Unicode normalization & duplicate detection, administrative review, UD dependency annotation, CoNLL-U validation, dataset versioning, and research-ready exports.

## 2. Separation of Workflows
1. **Sentence Collection (`sentences.status`):** `draft` → `submitted` → `under_review` → `approved` | `revision_requested` | `rejected` | `archived`.
2. **Dependency Annotation (`annotations.annotation_status`):** `draft` → `submitted` → `adjudicated` → `gold_approved`.
3. Approving a collected sentence **never** implies its dependency annotation is gold-approved.

## 3. Roles & Permissions (RBAC)
- **Admin (`admin`):** Full management of users/collectors, domains, grammatical tags, quotas, sentence reviews, duplicate resolution, source rights, annotation assignments, gold approvals, dataset versions, exports, and audit logs.
- **Data Collector (`collector`):** Create submissions, save/edit own drafts, edit own `revision_requested` records, view own history & progress. Cannot view/edit other collectors' records, approve own work, or modify approved records.
- **Annotator (`annotator`):** View assigned sentences, create/submit independent token-level UD annotations. Cannot view peer annotations on the same sentence until their own annotation is submitted.

## 4. Core Functional Rules
- **Unicode Normalization:** NFC normalization (`unicodedata.normalize("NFC", text.strip())`); raw `sentence_text` is always preserved alongside `normalized_text`.
- **Duplicate Detection:** Exact match via SHA-256 hash of `normalized_text` (blocked unless Admin overrides with documented reason); fuzzy match via RapidFuzz (default warning threshold `85%`, configurable).
- **Completeness:** Reject empty/punctuation-only or `< 5` tokens; warn on unusual whitespace or missing sentence-ending punctuation.
- **Rights & Provenance:** Every sentence requires traceable source + rights status (`verified_permission`, `verified_open_license`, `public_domain_verified`, `permission_pending`, `restricted`, `unknown`). Unverified rights records are excluded from public-release exports.
- **Auditability:** All mutations on research records write append-only entries to `change_logs`; approved sentence edits snapshot prior text in `sentence_revisions`.
