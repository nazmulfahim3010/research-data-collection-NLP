import csv
import io
import json
import zipfile
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.core import (
    Annotation,
    DatasetVersion,
    DatasetVersionSentence,
    Export,
    Sentence,
    User,
)
from app.permissions.auth import require_role
from app.services.audit import record_change_log
from app.services.sentence_validation import UNVERIFIED_RIGHTS_STATUSES

router = APIRouter(tags=["versions-and-exports"])


class VersionCreateIn(BaseModel):
    version_number: str
    change_description: str
    guideline_version: str = "ud-bn-v1"
    is_draft: bool = False


def _format_conllu_block(s: Sentence, ann: Annotation) -> str:
    lines = [f"# sent_id = {s.id}", f"# text = {s.sentence_text}"]
    for t in ann.tokens:
        lines.append("\t".join([t.token_id, t.form, t.lemma, t.upos, t.xpos, t.feats, t.head, t.deprel, t.deps, t.misc]))
    return "\n".join(lines) + "\n\n"


@router.post("/versions", status_code=status.HTTP_201_CREATED)
def create_version(
    body: VersionCreateIn,
    admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> dict:
    if db.query(DatasetVersion).filter(DatasetVersion.version_number == body.version_number).first():
        raise HTTPException(status_code=409, detail="Version number already exists")

    approved_sentences = db.query(Sentence).filter(Sentence.status == "approved").all()
    if not body.is_draft and not approved_sentences:
        raise HTTPException(status_code=400, detail="Cannot create non-draft release with zero approved sentences")

    ver = DatasetVersion(
        version_number=body.version_number,
        created_by=admin.id,
        sentence_count=len(approved_sentences),
        guideline_version=body.guideline_version,
        change_description=body.change_description,
        is_draft=body.is_draft,
    )
    db.add(ver)
    db.flush()

    for s in approved_sentences:
        gold = (
            db.query(Annotation)
            .filter(Annotation.sentence_id == s.id, Annotation.annotation_status == "gold_approved")
            .first()
        )
        db.add(DatasetVersionSentence(dataset_version_id=ver.id, sentence_id=s.id, annotation_id=gold.id if gold else None))

    record_change_log(db, user_id=admin.id, action_type="dataset_version_created", entity_type="dataset_version", entity_id=ver.id, new_values={"version": ver.version_number, "count": ver.sentence_count})
    db.commit()
    return {"id": ver.id, "version_number": ver.version_number, "sentence_count": ver.sentence_count}


@router.get("/versions")
def list_versions(_admin: User = Depends(require_role("admin")), db: Session = Depends(get_db)) -> list[dict]:
    return [
        {
            "id": v.id,
            "version_number": v.version_number,
            "sentence_count": v.sentence_count,
            "is_draft": v.is_draft,
            "created_at": v.created_at.isoformat(),
        }
        for v in db.query(DatasetVersion).order_by(DatasetVersion.created_at.desc()).all()
    ]


@router.post("/exports/{export_format}")
def export_dataset(
    export_format: str,
    public_release_only: bool = True,
    admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
):
    if export_format not in {"csv", "json", "conllu", "zip"}:
        raise HTTPException(status_code=400, detail="Unsupported export format")

    q = db.query(Sentence).filter(Sentence.status == "approved")
    sentences = q.all()
    if public_release_only:
        sentences = [s for s in sentences if s.source.permission_status not in UNVERIFIED_RIGHTS_STATUSES]

    if export_format == "csv":
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(["id", "sentence_text", "word_count", "length_category", "domain", "source_name", "permission_status", "status"])
        for s in sentences:
            writer.writerow([s.id, s.sentence_text, s.word_count, s.length_category, s.domain.name, s.source.source_name, s.source.permission_status, s.status])
        db.add(Export(exported_by=admin.id, export_format="csv", record_count=len(sentences)))
        db.commit()
        return Response(content=buf.getvalue(), media_type="text/csv")

    if export_format == "json":
        payload = [
            {
                "id": s.id,
                "sentence_text": s.sentence_text,
                "normalized_text": s.normalized_text,
                "word_count": s.word_count,
                "length_category": s.length_category,
                "domain": s.domain.name,
                "source_name": s.source.source_name,
                "permission_status": s.source.permission_status,
            }
            for s in sentences
        ]
        db.add(Export(exported_by=admin.id, export_format="json", record_count=len(payload)))
        db.commit()
        return Response(content=json.dumps(payload, ensure_ascii=False, indent=2), media_type="application/json")

    # CoNLL-U and ZIP only include gold_approved annotations
    conllu_blocks: list[str] = []
    for s in sentences:
        gold = (
            db.query(Annotation)
            .filter(Annotation.sentence_id == s.id, Annotation.annotation_status == "gold_approved")
            .first()
        )
        if gold:
            conllu_blocks.append(_format_conllu_block(s, gold))
    conllu_str = "".join(conllu_blocks)

    if export_format == "conllu":
        db.add(Export(exported_by=admin.id, export_format="conllu", record_count=len(conllu_blocks)))
        db.commit()
        return Response(content=conllu_str, media_type="text/plain; charset=utf-8")

    # ZIP bundle
    zbuf = io.BytesIO()
    manifest = {
        "dataset_name": "Bangla Dependency Treebank (BDTMS)",
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "total_approved_sentences": len(sentences),
        "total_gold_annotated_sentences": len(conllu_blocks),
        "public_release_only": public_release_only,
    }
    with zipfile.ZipFile(zbuf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("dataset.conllu", conllu_str)
        zf.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2))
        zf.writestr("README.txt", "BDTMS Research Export\nContains gold-approved CoNLL-U trees and manifest.\n")
    db.add(Export(exported_by=admin.id, export_format="zip", record_count=len(conllu_blocks)))
    db.commit()
    return Response(content=zbuf.getvalue(), media_type="application/zip")
