from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.api.admin_reviews import router as admin_reviews_router
from app.api.annotations import router as annotations_router
from app.api.auth import router as auth_router
from app.api.batches import router as batches_router
from app.api.sentences import router as sentences_router
from app.api.taxonomies import router as taxonomies_router
from app.api.versions_exports import router as versions_exports_router
from app.core.config import settings
from app.database.seed import seed_initial_data
from app.database.session import Base, SessionLocal, engine
from app.models.core import Collector, User


def _ensure_user_active_seconds_column() -> None:
    """Safely add user tracking columns if missing on existing DBs."""
    try:
        with engine.begin() as conn:
            if settings.database_url.startswith("sqlite"):
                cols = {row[1] for row in conn.execute(text("PRAGMA table_info(users)")).fetchall()}
                if cols and "active_seconds" not in cols:
                    conn.execute(text("ALTER TABLE users ADD COLUMN active_seconds INTEGER NOT NULL DEFAULT 0"))
                if cols and "last_seen_at" not in cols:
                    conn.execute(text("ALTER TABLE users ADD COLUMN last_seen_at DATETIME"))
                if cols and "last_notification_read_at" not in cols:
                    conn.execute(text("ALTER TABLE users ADD COLUMN last_notification_read_at DATETIME"))
            else:
                conn.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS active_seconds INTEGER NOT NULL DEFAULT 0"))
                conn.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ"))
                conn.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS last_notification_read_at TIMESTAMPTZ"))
    except Exception:
        # Table may not exist yet before create_all or migrations; ignore safely.
        pass


@asynccontextmanager
async def lifespan(_app: FastAPI):
    _ensure_user_active_seconds_column()
    if settings.app_env == "development":
        Base.metadata.create_all(bind=engine)
        with SessionLocal() as db:
            seed_initial_data(db)
            # Primary super-user: Admin + Collector + Annotator access
            if not db.query(User).filter(User.username == "nazmulfahim3010").first():
                su = User(
                    username="nazmulfahim3010",
                    full_name="Nazmul Fahim (Admin)",
                    email="nazmulfahim3010@bdtms.org",
                    role="admin",
                    is_active=True,
                )
                db.add(su)
                db.flush()
                db.add(Collector(user_id=su.id, assigned_target=333, status="active"))

            dev_accounts = [
                ("Principal Researcher", "admin", "admin@bdtms.org", "admin", True, None),
                ("Thasfiya", "Thasfiya2202", None, "collector", True, 333),
                ("Saimon", "saimon2302", None, "collector", False, 333),
                ("Annotator 01", "annotator01", "annotator01@bdtms.org", "annotator", True, None),
            ]
            for name, uname, email, role, can_ann, target in dev_accounts:
                if not db.query(User).filter(User.username == uname).first():
                    u = User(
                        username=uname,
                        full_name=name,
                        email=email,
                        role=role,
                        can_annotate=can_ann,
                        is_active=True,
                    )
                    db.add(u)
                    db.flush()
                    if role == "collector" and target is not None:
                        db.add(Collector(user_id=u.id, assigned_target=target, status="active"))
            db.commit()
    yield


app = FastAPI(
    title="BDTMS API",
    description="Bangla Dependency Treebank Management System",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router, prefix="/api/v1")
app.include_router(taxonomies_router, prefix="/api/v1")
app.include_router(sentences_router, prefix="/api/v1")
app.include_router(batches_router, prefix="/api/v1")
app.include_router(admin_reviews_router, prefix="/api/v1")
app.include_router(annotations_router, prefix="/api/v1")
app.include_router(versions_exports_router, prefix="/api/v1")


@app.get("/api/v1/health")
def health_check() -> dict[str, str]:
    return {"status": "ok", "env": settings.app_env}
