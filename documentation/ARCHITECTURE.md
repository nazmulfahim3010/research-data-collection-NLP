# System Architecture — BDTMS

## High-Level Architecture

```mermaid
flowchart LR
    U["Users (Admin / Collector / Annotator)"] -->|"HTTPS"| FE["Next.js App Router\n(TypeScript, Tailwind, shadcn/ui)"]
    FE -->|"Auth (Anon Key)"| SA["Supabase Auth"]
    FE -->|"REST + Bearer JWT"| BE["FastAPI Backend\n(Pydantic, SQLAlchemy, NLP)"]
    BE -->|"Verify JWT / Admin API\n(Service Role Key)"| SA
    BE -->|"SQLAlchemy + RLS"| DB[("Supabase PostgreSQL")]
    BE -->|"Exports / Backups"| ST["Supabase Storage"]
```

## Request & Security Boundaries
1. **Frontend (`frontend/`):** Next.js App Router with TypeScript, Tailwind CSS, shadcn/ui, React Hook Form + Zod, TanStack Query, and Recharts. Holds only `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `NEXT_PUBLIC_API_URL`.
2. **Backend (`backend/`):** FastAPI handles all business logic, NLP validation (`unicodedata`, `rapidfuzz`, `conllu`, `pandas`), quota transactions, audit logging, and export generation. `SUPABASE_SERVICE_ROLE_KEY` is strictly server-side.
3. **Database (`database/`):** PostgreSQL with normalized schema, unique hash constraints, transactional quota updates, and Row Level Security (RLS) policies for `admin`, `collector`, and `annotator`.
