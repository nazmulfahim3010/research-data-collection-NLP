# REST API Specification — BDTMS (`/api/v1`)

## Authentication & Users
- `GET /auth/me` — Current user profile & role
- `POST /admin/users/collectors` — Create collector account (Admin)
- `PATCH /admin/users/{user_id}/status` — Activate/deactivate user (Admin)
- `GET /admin/users` — List all users (Admin)

## Taxonomies & Quotas
- `GET /taxonomies` — Active domains, grammatical tags, and length/threshold configs
- `POST/PATCH /admin/domains` — Manage domains (Admin)
- `POST/PATCH /admin/grammatical-tags` — Manage grammatical strata/tags (Admin)
- `GET/PUT /admin/quotas` — View/update quota & threshold configurations (Admin)

## Sentence Collection & Validation
- `POST /sentences/validate` — Preview NFC normalization, word count, completeness warnings, and duplicate matches
- `POST /sentences` — Create draft or submit sentence
- `GET /sentences` — List sentences (scoped by role: collector sees own; admin sees all)
- `GET /sentences/{id}` — Sentence detail + source + tags + reviews
- `PATCH /sentences/{id}` — Edit own draft or revision-requested sentence (Collector) or edit with audit (Admin)
- `POST /sentences/{id}/submit` — Submit draft/revised sentence for review

## Paragraph Analyzer & Batches
- `POST /batches/analyze` — Segment Bangla paragraph and run independent validation, duplicate checks, and grammar suggestions
- `POST /batches/submit` — Idempotent transactional submission of selected sentences with shared metadata & optional overrides
- `GET /batches` — List collector's (or all, for Admin) paragraph batches with status counts
- `GET /batches/{batch_id}` — Inspect original paragraph and individual extracted sentences

## Admin Review & Analytics
- `GET /admin/reviews/queue` — Filterable review queue (`submitted`, `under_review`, `revision_requested`, `duplicate_warning`, `rights_pending`)
- `POST /admin/reviews/{sentence_id}` — Approve, reject (reason required), request revision (reason required), or archive
- `POST /admin/duplicates/{id}/resolve` — Resolve fuzzy duplicate candidate
- `GET /analytics/summary` — Live DB counts (submitted vs approved, collector, length, domain, strata, rights)
- `GET /admin/audit-logs` — Filterable append-only `change_logs`

## Annotation, CoNLL-U, Versioning & Exports (Phases 5–6)
- `POST /admin/assignments` & `GET /annotations/assigned`
- `POST/PUT /annotations` & `POST /annotations/{id}/submit`
- `GET /annotations/agreement/{sentence_id}` & `POST /annotations/adjudicate/{sentence_id}`
- `POST /conllu/validate`
- `POST/GET /versions`
- `POST /exports/{format}` (`csv`, `json`, `conllu`, `zip`)
