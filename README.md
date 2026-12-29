# Bangla Dependency Treebank Management System (BDTMS)

Research-grade platform for collecting, validating, reviewing, annotating, versioning, and exporting Bangla dependency treebank datasets (1,000 sentences initial target, scalable to 10,000+).

## Structure

- `frontend/` — Next.js (App Router, TypeScript, Tailwind CSS, shadcn/ui, TanStack Query, Recharts)
- `backend/` — FastAPI, SQLAlchemy, Alembic, Pydantic, `unicodedata`, `rapidfuzz`, `conllu`, `pandas`, `pytest`
- `database/` — PostgreSQL migrations, RLS policies, and seed scripts
- `documentation/` — `SRS.md`, `ARCHITECTURE.md`, `DATA_DICTIONARY.md`, `API.md`
- `scripts/` — CLI utilities for CoNLL-U validation, statistics, and backups

## Quick Start

See `PLAN.md` for phase status and `documentation/ARCHITECTURE.md` for setup details.
