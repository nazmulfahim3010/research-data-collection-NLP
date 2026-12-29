from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.core import Annotation, AnnotationReview, AnnotationToken, Assignment, Sentence, User
from app.permissions.auth import get_current_user, require_role
from app.services.audit import record_change_log
from app.services.conllu_validator import validate_conllu_text, validate_token_list

router = APIRouter(tags=["annotations-and-conllu"])


class AssignmentIn(BaseModel):
    sentence_id: str
    annotator_id: str
    deadline: date | None = None


class TokenIn(BaseModel):
    token_id: str
    form: str
    lemma: str = "_"
    upos: str = "_"
    xpos: str = "_"
    feats: str = "_"
    head: str = "_"
    deprel: str = "_"
    deps: str = "_"
    misc: str = "_"


class AnnotationSaveIn(BaseModel):
    sentence_id: str
    guideline_version: str = "ud-bn-v1"
    tokens: list[TokenIn]
    submit: bool = False


class GoldApprovalIn(BaseModel):
    notes: str | None = None


class ConlluValidateIn(BaseModel):
    conllu_text: str


@router.post("/admin/assignments", status_code=status.HTTP_201_CREATED)
def create_assignment(
    body: AssignmentIn,
    admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> dict:
    if not db.query(Sentence).filter(Sentence.id == body.sentence_id).first():
        raise HTTPException(status_code=404, detail="Sentence not found")
    annotator = db.query(User).filter(User.id == body.annotator_id, User.role == "annotator").first()
    if not annotator:
        raise HTTPException(status_code=404, detail="Annotator not found")
    a = Assignment(sentence_id=body.sentence_id, annotator_id=body.annotator_id, assigned_by=admin.id, deadline=body.deadline)
    db.add(a)
    db.flush()
    record_change_log(db, user_id=admin.id, action_type="assignment_created", entity_type="assignment", entity_id=a.id)
    db.commit()
    return {"id": a.id, "sentence_id": a.sentence_id, "annotator_id": a.annotator_id, "status": a.status}


@router.get("/annotations/assigned")
def list_assigned(
    user: User = Depends(require_role("annotator", "admin")),
    db: Session = Depends(get_db),
) -> list[dict]:
    q = db.query(Assignment)
    if user.role == "annotator":
        q = q.filter(Assignment.annotator_id == user.id)
    return [
        {"id": a.id, "sentence_id": a.sentence_id, "annotator_id": a.annotator_id, "status": a.status}
        for a in q.all()
    ]


@router.get("/annotations/sentence/{sentence_id}")
def get_sentence_annotations(
    sentence_id: str,
    user: User = Depends(require_role("annotator", "admin")),
    db: Session = Depends(get_db),
) -> list[dict]:
    # Blind independent annotation: annotator must submit their own before viewing others
    if user.role == "annotator":
        own_submitted = (
            db.query(Annotation)
            .filter(
                Annotation.sentence_id == sentence_id,
                Annotation.annotator_id == user.id,
                Annotation.annotation_status.in_(["submitted", "adjudicated", "gold_approved"]),
            )
            .first()
        )
        anns = (
            db.query(Annotation).filter(Annotation.sentence_id == sentence_id).all()
            if own_submitted
            else db.query(Annotation).filter(Annotation.sentence_id == sentence_id, Annotation.annotator_id == user.id).all()
        )
    else:
        anns = db.query(Annotation).filter(Annotation.sentence_id == sentence_id).all()

    return [
        {
            "id": a.id,
            "sentence_id": a.sentence_id,
            "annotator_id": a.annotator_id,
            "annotation_status": a.annotation_status,
            "tokens": [
                {
                    "token_id": t.token_id,
                    "form": t.form,
                    "lemma": t.lemma,
                    "upos": t.upos,
                    "xpos": t.xpos,
                    "feats": t.feats,
                    "head": t.head,
                    "deprel": t.deprel,
                    "deps": t.deps,
                    "misc": t.misc,
                }
                for t in a.tokens
            ],
        }
        for a in anns
    ]


@router.post("/annotations", status_code=status.HTTP_201_CREATED)
def save_annotation(
    body: AnnotationSaveIn,
    user: User = Depends(require_role("annotator", "admin")),
    db: Session = Depends(get_db),
) -> dict:
    if not db.query(Sentence).filter(Sentence.id == body.sentence_id).first():
        raise HTTPException(status_code=404, detail="Sentence not found")

    if body.submit:
        issues = validate_token_list([t.model_dump() for t in body.tokens], sentence_id=body.sentence_id)
        if issues:
            raise HTTPException(
                status_code=422,
                detail=[{"token_id": i.token_id, "error_type": i.error_type, "description": i.description} for i in issues],
            )

    ann = (
        db.query(Annotation)
        .filter(Annotation.sentence_id == body.sentence_id, Annotation.annotator_id == user.id)
        .first()
    )
    if ann and ann.annotation_status == "gold_approved":
        raise HTTPException(status_code=403, detail="Cannot modify gold-approved annotation")

    if not ann:
        ann = Annotation(
            sentence_id=body.sentence_id,
            annotator_id=user.id,
            guideline_version=body.guideline_version,
            annotation_status="submitted" if body.submit else "draft",
            submitted_at=datetime.now(timezone.utc) if body.submit else None,
        )
        db.add(ann)
        db.flush()
    else:
        db.query(AnnotationToken).filter(AnnotationToken.annotation_id == ann.id).delete()
        ann.annotation_status = "submitted" if body.submit else "draft"
        if body.submit:
            ann.submitted_at = datetime.now(timezone.utc)

    for tok in body.tokens:
        db.add(AnnotationToken(annotation_id=ann.id, **tok.model_dump()))

    record_change_log(
        db,
        user_id=user.id,
        action_type="annotation_saved",
        entity_type="annotation",
        entity_id=ann.id,
        new_values={"status": ann.annotation_status, "token_count": len(body.tokens)},
    )
    db.commit()
    return {"id": ann.id, "annotation_status": ann.annotation_status}


@router.get("/annotations/agreement/{sentence_id}")
def compute_agreement(
    sentence_id: str,
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> dict:
    anns = (
        db.query(Annotation)
        .filter(Annotation.sentence_id == sentence_id, Annotation.annotation_status != "draft")
        .all()
    )
    if len(anns) < 2:
        raise HTTPException(status_code=400, detail="Need at least two submitted annotations for agreement analysis")
    a1, a2 = anns[0].tokens, anns[1].tokens
    if len(a1) != len(a2) or len(a1) == 0:
        return {"sentence_id": sentence_id, "token_count_match": False, "uas": 0.0, "las": 0.0}

    uas_hits = sum(1 for t1, t2 in zip(a1, a2) if t1.head == t2.head)
    las_hits = sum(1 for t1, t2 in zip(a1, a2) if t1.head == t2.head and t1.deprel == t2.deprel)
    n = len(a1)
    return {
        "sentence_id": sentence_id,
        "token_count_match": True,
        "token_count": n,
        "uas": round(uas_hits / n, 4),
        "las": round(las_hits / n, 4),
    }


@router.post("/annotations/{annotation_id}/gold-approve")
def gold_approve_annotation(
    annotation_id: str,
    body: GoldApprovalIn,
    admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> dict:
    ann = db.query(Annotation).filter(Annotation.id == annotation_id).first()
    if not ann:
        raise HTTPException(status_code=404, detail="Annotation not found")
    issues = validate_token_list(
        [
            {
                "token_id": t.token_id,
                "form": t.form,
                "lemma": t.lemma,
                "upos": t.upos,
                "xpos": t.xpos,
                "feats": t.feats,
                "head": t.head,
                "deprel": t.deprel,
            }
            for t in ann.tokens
        ],
        sentence_id=ann.sentence_id,
    )
    if issues:
        raise HTTPException(status_code=422, detail=[i.description for i in issues])
    ann.annotation_status = "gold_approved"
    ann.reviewed_at = datetime.now(timezone.utc)
    db.add(AnnotationReview(annotation_id=ann.id, reviewer_id=admin.id, decision="gold_approved", notes=body.notes))
    record_change_log(db, user_id=admin.id, action_type="annotation_gold_approved", entity_type="annotation", entity_id=ann.id)
    db.commit()
    return {"id": ann.id, "annotation_status": ann.annotation_status}


@router.post("/conllu/validate")
def validate_conllu_endpoint(
    body: ConlluValidateIn,
    _user: User = Depends(get_current_user),
) -> dict:
    issues = validate_conllu_text(body.conllu_text)
    return {
        "is_valid": len(issues) == 0,
        "issue_count": len(issues),
        "issues": [
            {
                "sentence_id": i.sentence_id,
                "token_id": i.token_id,
                "error_type": i.error_type,
                "description": i.description,
                "severity": i.severity,
            }
            for i in issues
        ],
    }
