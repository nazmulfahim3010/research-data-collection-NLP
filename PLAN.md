# BDTMS Development Plan (`PLAN.md`)

## Documented Engineering Decisions (Phase 0)
1. **Database & Auth:** Standard SQLAlchemy 2.0 + Alembic targeting PostgreSQL (`DATABASE_URL`) with Supabase Auth JWT verification and PostgreSQL RLS migrations in `database/migrations/`. Backend tests use an isolated test database so `pytest` runs deterministically without external cloud dependencies.
2. **Initial Domain Targets:** Seeded `domains` (`News and Editorials`, `Literature and Textbooks`, `Social Media and Blogs`) leave `target_count = NULL` until configured by the Admin in Quota Management.
3. **Bangla Word Count:** Collection-stage word count strips surrounding Bangla/ASCII punctuation (`।`, `?`, `!`, `,`, `;`, `:`, quotes, brackets) and splits on whitespace while preserving the raw `sentence_text` untouched.
4. **UD Bangla Guidelines (Phase 5):** Initialized with standard UD v2 `UPOS`/`DEPREL` tagsets and a configurable policy validator.

---

## Phase Checklist

### Phase 0 — Repository Inspection and Planning
- [x] Inspect workspace and available tools (`Python 3.14.2`, `Node.js v24.15.0`, `Git 2.47.1`)
- [x] Create `.gitignore`, `.env.example`, `README.md`
- [x] Create `PLAN.md`, `documentation/SRS.md`, `documentation/ARCHITECTURE.md`, `documentation/DATA_DICTIONARY.md`, `documentation/API.md`
- [x] Initialize Git repository

### Phase 1 — Project Foundation
- [ ] Backend FastAPI skeleton, config, SQLAlchemy models, Alembic setup, health endpoint, `pytest` harness
- [ ] Frontend Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui base, API client
- [ ] Verify backend tests and frontend typecheck/build

### Phase 2 — Authentication and RBAC
- [ ] Supabase Auth JWT verification + role-based FastAPI dependencies (`admin`, `collector`, `annotator`)
- [ ] Account activation/deactivation and admin collector creation
- [ ] PostgreSQL RLS policy migrations
- [ ] Login/session UI and role-based route protection
- [ ] RBAC & permission boundary tests

### Phase 3 — Sentence Collection & Bangla Validation Engine
- [ ] Unicode NFC normalization (`unicodedata`), Bangla token counter, length classification (`short`/`medium`/`long`)
- [ ] Exact duplicate detection (`sentence_hash`) + RapidFuzz fuzzy duplicate warnings (configurable threshold, default 85%)
- [ ] Sentence completeness & source provenance/rights validation
- [ ] Collector submission, draft saving, revision resubmission, and history endpoints & UI
- [ ] Bangla NLP & collection tests

### Phase 4 — Admin Dashboard, Quotas & Review System
- [ ] Configurable `quota_configs` (total 1,000, collector 333/333/334, length 333/334/333, primary strata, domain targets)
- [ ] Live DB statistics & analytics endpoints + Recharts dashboard
- [ ] Review queue (approve, reject with reason, request revision with reason, edit with audit)
- [ ] Duplicate candidate comparison & source rights review
- [ ] Append-only `change_logs` audit system & UI

### Phase 5 — Dependency Annotation System
- [ ] Annotator assignments & independent annotation isolation (blind until own submission)
- [ ] Token-level editor (`ID`, `FORM`, `LEMMA`, `UPOS`, `XPOS`, `FEATS`, `HEAD`, `DEPREL`, `DEPS`, `MISC`) + tree visualization
- [ ] Agreement analysis (UAS, LAS, token/label agreement, Cohen's Kappa) & adjudication workflow
- [ ] Separate Gold Annotation approval

### Phase 6 — CoNLL-U Validation, Versioning & Export Center
- [ ] CoNLL-U structural & policy validator (`conllu` library + cycle/root/MWT/empty-node checks)
- [ ] Reproducible `dataset_versions` snapshots
- [ ] CSV, JSON, CoNLL-U (gold-only), and ZIP exports with dataset manifests & rights filtering

### Phase 7 — Testing, Security, Backup & Deployment
- [ ] Full backend `pytest`, frontend typecheck/tests, concurrency & security/RLS verification
- [ ] Backup & restore scripts (`scripts/backup.py`) + verification
- [ ] Deployment & security documentation

### Paragraph Analyzer & Batch Collection Module
- [x] `collection_batches` table + `sentences` batch provenance columns (`database/migrations/002_collection_batches.sql`)
- [x] Bangla paragraph segmentation service (`backend/app/services/segmentation.py`)
- [x] Batch analyze, idempotent submit, and history endpoints (`backend/app/api/batches.py`)
- [x] Paragraph Analyzer & My Collection Batches UI (`/collector/analyzer`, `/collector/batches`)
- [x] Automated Bangla segmentation, validation, duplicate, and retry tests (`backend/tests/test_paragraph_batches.py`)

### Collector Auto-Tagging & Linguistic Assistance System
- [x] Configurable rule registry (`CONDITIONAL_PATTERNS`, `RELATIVE_PATTERNS`, `PASSIVE_PATTERNS`, `NOUN_LIGHT_VERB_PATTERNS`, `COMPOUND_VERB_PATTERNS`, `RULESET_VERSION = "bn-rules-v1"`) in `backend/app/services/grammar_classifier.py`
- [x] Multi-pattern detection, Bangla explanations, quality labels (`Strong pattern match`, `Possible pattern match`, `Needs manual review`), and `confidence: null`
- [x] `Sentence.grammar_provenance` JSON column & migration `database/migrations/003_grammar_provenance.sql`
- [x] 1-click `Confirm Suggestion`, stale detection on edit, `CollectorCheatSheet.tsx`, and `GrammarHelpTooltip.tsx`
- [x] Unit & integration tests including false-positive guards (`backend/tests/test_grammar_classifier.py`, `frontend/tests/collector.test.tsx`)
