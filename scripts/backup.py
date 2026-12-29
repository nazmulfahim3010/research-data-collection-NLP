"""BDTMS research database backup script (exports structured JSON snapshot)."""
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
sys.path.insert(0, str(BACKEND_DIR))

from app.database.session import SessionLocal  # noqa: E402
from app.models.core import ChangeLog, Domain, GrammaticalTag, Sentence, Source  # noqa: E402


def run_backup(output_dir: Path) -> Path:
    output_dir.mkdir(parents=True, exist_ok=True)
    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    out_file = output_dir / f"bdtms_backup_{ts}.json"
    with SessionLocal() as db:
        payload = {
            "exported_at": ts,
            "domains": [{"id": d.id, "name": d.name, "slug": d.slug} for d in db.query(Domain).all()],
            "grammatical_tags": [{"id": t.id, "name": t.name, "slug": t.slug} for t in db.query(GrammaticalTag).all()],
            "sources": [{"id": s.id, "source_name": s.source_name, "permission_status": s.permission_status} for s in db.query(Source).all()],
            "sentences": [
                {
                    "id": s.id,
                    "sentence_text": s.sentence_text,
                    "normalized_text": s.normalized_text,
                    "sentence_hash": s.sentence_hash,
                    "status": s.status,
                }
                for s in db.query(Sentence).all()
            ],
            "change_log_count": db.query(ChangeLog).count(),
        }
    out_file.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return out_file


if __name__ == "__main__":
    dest = run_backup(Path("backups"))
    print(f"Backup written to {dest}")
