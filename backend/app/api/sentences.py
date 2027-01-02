from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.database.session import get_db
from app.models.core import (
    ChangeLog,
    Collector,
    Domain,
    DuplicateCandidate,
    GrammaticalTag,
    QuotaConfig,
    Review,
    Sentence,
    SentenceRevision,
    SentenceTag,
    Source,
    User,
)
from app.permissions.auth import get_current_user
from app.services.audit import record_change_log
from app.services.duplicate_detection import find_exact_duplicate, find_fuzzy_duplicates
from app.services.grammar_classifier import classify_bangla_grammar
from app.services.sentence_validation import validate_sentence_text, validate_source_provenance

router = APIRouter(prefix="/sentences", tags=["sentences"])


class SourceIn(BaseModel):
    source_name: str
    author: str | None = None
    publisher: str | None = None
    source_type: str
    source_url: str | None = None
    bibliographic_ref: str | None = None
    publication_date: date | None = None
    license_type: str | None = None
    license_url: str | None = None
    permission_status: str = "unknown"
    rights_notes: str | None = None


class ValidateSentenceIn(BaseModel):
    sentence_text: str


class SentenceCreateIn(BaseModel):
    sentence_text: str
    domain_id: str
    primary_structure_id: str | None = None
    secondary_tag_ids: list[str] = Field(default_factory=list)
    source: SourceIn
    notes: str | None = None
    collection_date: date | None = None
    submit: bool = True


class SentenceUpdateIn(BaseModel):
    sentence_text: str | None = None
    domain_id: str | None = None
    primary_structure_id: str | None = None
    secondary_tag_ids: list[str] | None = None
    notes: str | None = None
    source: SourceIn | None = None
    submit: bool | None = None


def _get_quota_value(db: Session, key: str, default):
    cfg = db.query(QuotaConfig).filter(QuotaConfig.key == key).first()
    return cfg.value_json if cfg else default


def _get_collector(db: Session, user: User) -> Collector:
    collector = db.query(Collector).filter(Collector.user_id == user.id).first()
    if not collector:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Collector profile required")
    return collector


def _serialize_sentence(
    s: Sentence,
    db: Session,
    warnings: list[str] | None = None,
    fuzzy: list | None = None,
    tag_ids: list[str] | None = None,
    latest_review_reason: str | None = None,
    preloaded: bool = False,
) -> dict:
    if not preloaded:
        tag_ids = [st.tag_id for st in db.query(SentenceTag).filter(SentenceTag.sentence_id == s.id).all()]
        latest_rev = db.query(Review).filter(Review.sentence_id == s.id).order_by(Review.created_at.desc()).first()
        latest_review_reason = latest_rev.review_reason if latest_rev else None
    return {
        "id": s.id,
        "sentence_text": s.sentence_text,
        "normalized_text": s.normalized_text,
        "sentence_hash": s.sentence_hash,
        "word_count": s.word_count,
        "length_category": s.length_category,
        "domain_id": s.domain_id,
        "primary_structure_id": s.primary_structure_id,
        "secondary_tag_ids": tag_ids or [],
        "source_id": s.source_id,
        "source": {
            "source_name": s.source.source_name,
            "source_type": s.source.source_type,
            "source_url": s.source.source_url,
            "bibliographic_ref": s.source.bibliographic_ref,
            "permission_status": s.source.permission_status,
            "license_type": s.source.license_type,
        },
        "collector_id": s.collector_id,
        "status": s.status,
        "latest_review_reason": latest_review_reason,
        "notes": s.notes,
        "collection_date": s.collection_date.isoformat() if s.collection_date else None,
        "created_at": s.created_at.isoformat(),
        "warnings": warnings or [],
        "fuzzy_matches": fuzzy or [],
    }


@router.post("/validate")
def preview_validation(
    body: ValidateSentenceIn,
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    min_tokens = _get_quota_value(db, "min_sentence_tokens", {"min_tokens": settings.min_sentence_tokens})["min_tokens"]
    bounds = _get_quota_value(db, "length_bounds", None)
    threshold = _get_quota_value(db, "fuzzy_duplicate_threshold", {"threshold": settings.fuzzy_duplicate_threshold})["threshold"]

    res = validate_sentence_text(body.sentence_text, min_tokens=min_tokens, length_bounds=bounds)
    exact = find_exact_duplicate(db, res.sentence_hash)
    fuzzy = find_fuzzy_duplicates(db, res.normalized_text, threshold=threshold)
    pred = classify_bangla_grammar(res.normalized_text)
    pred_tag = db.query(GrammaticalTag).filter(GrammaticalTag.slug == pred.primary_stratum_slug).first()
    return {
        "is_valid": res.is_valid and exact is None,
        "normalized_text": res.normalized_text,
        "word_count": res.word_count,
        "length_category": res.length_category,
        "errors": res.errors + (["Exact duplicate sentence already exists."] if exact else []),
        "warnings": res.warnings,
        "exact_duplicate_id": exact.id if exact else None,
        "fuzzy_matches": [
            {
                "sentence_id": m.sentence_id,
                "sentence_text": m.sentence_text,
                "similarity_score": m.similarity_score,
                "status": m.status,
            }
            for m in fuzzy
        ],
        "suggested_primary_stratum": {
            "id": pred_tag.id if pred_tag else None,
            "slug": pred.primary_stratum_slug,
            "name": pred_tag.name if pred_tag else pred.primary_stratum_slug,
            "detection_method": "rule_based",
            "quality_label": pred.quality_label,
            "confidence": pred.confidence,
            "matched_cues": pred.matched_cues,
            "ruleset_version": pred.ruleset_version,
            "detected_at": pred.detected_at,
        },
        "suggestions": [
            {
                "rule_id": sg.rule_id,
                "category": sg.category,
                "stratum_slug": sg.stratum_slug,
                "secondary_slug": sg.secondary_slug,
                "matched_cues": sg.matched_cues,
                "explanation_bn": sg.explanation_bn,
                "quality_label": sg.quality_label,
                "confidence": sg.confidence,
                "detection_method": sg.detection_method,
                "requires_confirmation": sg.requires_confirmation,
            }
            for sg in pred.suggestions
        ],
        "suggested_secondary_slugs": pred.secondary_tag_slugs,
        "requires_human_confirmation": True,
    }


@router.post("", status_code=status.HTTP_201_CREATED)
def create_sentence(
    body: SentenceCreateIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    if user.role not in {"collector", "admin"}:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not permitted to submit sentences")
    collector = _get_collector(db, user)

    if not db.query(Domain).filter(Domain.id == body.domain_id).first():
        raise HTTPException(status_code=400, detail="Invalid domain_id")

    min_tokens = _get_quota_value(db, "min_sentence_tokens", {"min_tokens": settings.min_sentence_tokens})["min_tokens"]
    bounds = _get_quota_value(db, "length_bounds", None)
    threshold = _get_quota_value(db, "fuzzy_duplicate_threshold", {"threshold": settings.fuzzy_duplicate_threshold})["threshold"]

    val = validate_sentence_text(body.sentence_text, min_tokens=min_tokens, length_bounds=bounds)

    primary_structure_id = body.primary_structure_id
    if not primary_structure_id:
        pred = classify_bangla_grammar(val.normalized_text)
        tag = db.query(GrammaticalTag).filter(GrammaticalTag.slug == pred.primary_stratum_slug).first()
        if not tag:
            tag = db.query(GrammaticalTag).filter(GrammaticalTag.is_primary_stratum.is_(True)).first()
        if not tag:
            raise HTTPException(status_code=400, detail="No primary grammatical strata configured")
        primary_structure_id = tag.id
    elif not db.query(GrammaticalTag).filter(GrammaticalTag.id == primary_structure_id).first():
        raise HTTPException(status_code=400, detail="Invalid primary_structure_id")
    src_errors, src_warnings = validate_source_provenance(
        source_name=body.source.source_name,
        source_type=body.source.source_type,
        source_url=body.source.source_url,
        bibliographic_ref=body.source.bibliographic_ref,
        permission_status=body.source.permission_status,
    )
    all_errors = val.errors + src_errors
    if all_errors:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=all_errors)

    exact = find_exact_duplicate(db, val.sentence_hash)
    if exact:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"message": "Exact duplicate sentence already exists.", "duplicate_id": exact.id},
        )

    source = Source(**body.source.model_dump())
    db.add(source)
    db.flush()

    sentence = Sentence(
        sentence_text=body.sentence_text,
        normalized_text=val.normalized_text,
        sentence_hash=val.sentence_hash,
        word_count=val.word_count,
        length_category=val.length_category,
        domain_id=body.domain_id,
        primary_structure_id=primary_structure_id,
        source_id=source.id,
        collector_id=collector.id,
        status="submitted" if body.submit else "draft",
        notes=body.notes,
        collection_date=body.collection_date or date.today(),
    )
    db.add(sentence)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Concurrent duplicate sentence detected") from exc

    for tid in set(body.secondary_tag_ids):
        db.add(SentenceTag(sentence_id=sentence.id, tag_id=tid))

    fuzzy_matches = find_fuzzy_duplicates(db, val.normalized_text, threshold=threshold, exclude_sentence_id=sentence.id)
    for m in fuzzy_matches:
        db.add(
            DuplicateCandidate(
                sentence_id=sentence.id,
                candidate_sentence_id=m.sentence_id,
                similarity_score=m.similarity_score,
                review_status="pending",
            )
        )

    record_change_log(
        db,
        user_id=user.id,
        action_type="sentence_created",
        entity_type="sentence",
        entity_id=sentence.id,
        new_values={"status": sentence.status, "word_count": sentence.word_count},
    )
    db.commit()
    db.refresh(sentence)
    return _serialize_sentence(
        sentence,
        db,
        warnings=val.warnings + src_warnings,
        fuzzy=[
            {
                "sentence_id": m.sentence_id,
                "sentence_text": m.sentence_text,
                "similarity_score": m.similarity_score,
                "status": m.status,
            }
            for m in fuzzy_matches
        ],
    )


@router.get("")
def list_sentences(
    status_filter: str | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict]:
    if user.role not in {"collector", "admin"}:
        raise HTTPException(status_code=403, detail="Not permitted")
    q = db.query(Sentence)
    if user.role == "collector":
        collector = _get_collector(db, user)
        q = q.filter(Sentence.collector_id == collector.id)
    else:
        collector = db.query(Collector).filter(Collector.user_id == user.id).first()
        if not collector:
            return []
        q = q.filter(Sentence.collector_id == collector.id)
    if status_filter:
        q = q.filter(Sentence.status == status_filter)
    sentences = q.options(joinedload(Sentence.source)).order_by(Sentence.created_at.desc()).all()
    sent_ids = [s.id for s in sentences]
    tags_by_sent: dict[str, list[str]] = {}
    reason_by_sent: dict[str, str | None] = {}
    if sent_ids:
        for st in db.query(SentenceTag).filter(SentenceTag.sentence_id.in_(sent_ids)).all():
            tags_by_sent.setdefault(st.sentence_id, []).append(st.tag_id)
        for rev in db.query(Review).filter(Review.sentence_id.in_(sent_ids)).order_by(Review.created_at.desc()).all():
            if rev.sentence_id not in reason_by_sent:
                reason_by_sent[rev.sentence_id] = rev.review_reason
    return [
        _serialize_sentence(
            s,
            db,
            tag_ids=tags_by_sent.get(s.id, []),
            latest_review_reason=reason_by_sent.get(s.id),
            preloaded=True,
        )
        for s in sentences
    ]


@router.get("/personal-progress")
def get_personal_progress(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Return personal accuracy, reviewer modifications, revision-needed, and pending counts for the logged-in user."""
    empty = {
        "total_submitted": 0,
        "approved_clean_count": 0,
        "modified_by_reviewer_count": 0,
        "needs_modification_count": 0,
        "pending_count": 0,
        "rejected_count": 0,
        "right_pct": 0.0,
        "accuracy_of_reviewed_pct": 0.0,
    }
    if user.role not in {"collector", "admin"}:
        return empty
    collector = db.query(Collector).filter(Collector.user_id == user.id).first()
    if not collector:
        return empty

    sents = (
        db.query(Sentence.id, Sentence.status)
        .filter(Sentence.collector_id == collector.id, Sentence.status != "draft")
        .all()
    )
    if not sents:
        return empty

    sent_ids = [sid for sid, _ in sents]
    reviewer_modified_ids = {
        row[0]
        for row in db.query(SentenceRevision.sentence_id)
        .filter(SentenceRevision.sentence_id.in_(sent_ids))
        .all()
    }
    for cl in (
        db.query(ChangeLog)
        .filter(
            ChangeLog.entity_type == "sentence",
            ChangeLog.entity_id.in_(sent_ids),
            ChangeLog.user_id != user.id,
        )
        .all()
    ):
        prev = cl.previous_values or {}
        curr = cl.new_values or {}
        if (
            cl.action_type == "final_dataset_edited"
            or (prev.get("sentence_text") is not None and prev.get("sentence_text") != curr.get("sentence_text"))
            or (prev.get("primary_structure_id") is not None and prev.get("primary_structure_id") != curr.get("primary_structure_id"))
        ):
            reviewer_modified_ids.add(cl.entity_id)

    had_revision_ids = {
        row[0]
        for row in db.query(Review.sentence_id)
        .filter(Review.sentence_id.in_(sent_ids), Review.decision == "request_revision")
        .all()
    }

    total_submitted = len(sents)
    pending_count = sum(1 for _, st in sents if st in {"submitted", "under_review"})
    needs_modification_count = sum(1 for _, st in sents if st == "revision_requested")
    rejected_count = sum(1 for _, st in sents if st == "rejected")
    modified_by_reviewer_count = sum(1 for sid, _ in sents if sid in reviewer_modified_ids)
    approved_clean_count = sum(
        1 for sid, st in sents if st == "approved" and sid not in reviewer_modified_ids and sid not in had_revision_ids
    )
    reviewed_total = total_submitted - pending_count
    right_pct = round((approved_clean_count / total_submitted) * 100, 1) if total_submitted > 0 else 0.0
    accuracy_of_reviewed_pct = round((approved_clean_count / reviewed_total) * 100, 1) if reviewed_total > 0 else 0.0

    return {
        "total_submitted": total_submitted,
        "approved_clean_count": approved_clean_count,
        "modified_by_reviewer_count": modified_by_reviewer_count,
        "needs_modification_count": needs_modification_count,
        "pending_count": pending_count,
        "rejected_count": rejected_count,
        "right_pct": right_pct,
        "accuracy_of_reviewed_pct": accuracy_of_reviewed_pct,
    }


@router.get("/notifications")
def list_my_notifications(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Return review/revision notifications for the current user's submitted sentences."""
    if user.role not in {"collector", "admin"}:
        return {"unread_count": 0, "items": []}
    collector = db.query(Collector).filter(Collector.user_id == user.id).first()
    if not collector:
        return {"unread_count": 0, "items": []}

    rows = (
        db.query(Review, Sentence, User)
        .join(Sentence, Review.sentence_id == Sentence.id)
        .join(User, Review.reviewer_id == User.id)
        .filter(Sentence.collector_id == collector.id)
        .order_by(Review.created_at.desc())
        .limit(50)
        .all()
    )

    read_at = user.last_notification_read_at
    if read_at and read_at.tzinfo is None:
        read_at = read_at.replace(tzinfo=timezone.utc)

    items = []
    unread_count = 0
    for rev, sent, reviewer in rows:
        created_dt = rev.created_at.replace(tzinfo=timezone.utc) if rev.created_at.tzinfo is None else rev.created_at
        is_unread = bool(read_at is None or created_dt > read_at)
        if is_unread:
            unread_count += 1
        items.append(
            {
                "id": rev.id,
                "sentence_id": sent.id,
                "sentence_text": sent.sentence_text,
                "sentence_status": sent.status,
                "decision": rev.decision,
                "review_reason": rev.review_reason,
                "reviewer_name": reviewer.full_name,
                "created_at": created_dt.isoformat(),
                "is_unread": is_unread,
            }
        )
    return {"unread_count": unread_count, "items": items}


@router.post("/notifications/read")
def mark_notifications_read(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    user.last_notification_read_at = datetime.now(timezone.utc)
    db.commit()
    return {"unread_count": 0}


@router.patch("/{sentence_id}")
def update_sentence(
    sentence_id: str,
    body: SentenceUpdateIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    s = db.query(Sentence).filter(Sentence.id == sentence_id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Sentence not found")

    if user.role == "collector":
        collector = _get_collector(db, user)
        if s.collector_id != collector.id:
            raise HTTPException(status_code=403, detail="Cannot edit another collector's record")
        if s.status not in {"draft", "revision_requested"}:
            raise HTTPException(status_code=403, detail="Collectors can only edit draft or revision_requested records")
    elif user.role != "admin":
        raise HTTPException(status_code=403, detail="Not permitted")

    prev = {"sentence_text": s.sentence_text, "status": s.status}
    if body.sentence_text is not None:
        min_tokens = _get_quota_value(db, "min_sentence_tokens", {"min_tokens": settings.min_sentence_tokens})["min_tokens"]
        bounds = _get_quota_value(db, "length_bounds", None)
        val = validate_sentence_text(body.sentence_text, min_tokens=min_tokens, length_bounds=bounds)
        if not val.is_valid:
            raise HTTPException(status_code=422, detail=val.errors)
        exact = find_exact_duplicate(db, val.sentence_hash, exclude_sentence_id=s.id)
        if exact:
            raise HTTPException(status_code=409, detail="Exact duplicate sentence already exists")
        s.sentence_text = body.sentence_text
        s.normalized_text = val.normalized_text
        s.sentence_hash = val.sentence_hash
        s.word_count = val.word_count
        s.length_category = val.length_category

    if body.domain_id is not None:
        s.domain_id = body.domain_id
    if body.primary_structure_id is not None:
        s.primary_structure_id = body.primary_structure_id
    if body.notes is not None:
        s.notes = body.notes
    if body.secondary_tag_ids is not None:
        db.query(SentenceTag).filter(SentenceTag.sentence_id == s.id).delete()
        for tid in set(body.secondary_tag_ids):
            db.add(SentenceTag(sentence_id=s.id, tag_id=tid))
    if body.source is not None:
        src_errors, _ = validate_source_provenance(
            source_name=body.source.source_name,
            source_type=body.source.source_type,
            source_url=body.source.source_url,
            bibliographic_ref=body.source.bibliographic_ref,
            permission_status=body.source.permission_status,
        )
        if src_errors:
            raise HTTPException(status_code=422, detail=src_errors)
        shared_count = db.query(Sentence).filter(Sentence.source_id == s.source_id).count()
        if shared_count > 1:
            new_src = Source(
                source_name=body.source.source_name.strip(),
                author=body.source.author,
                publisher=body.source.publisher,
                source_type=body.source.source_type,
                source_url=body.source.source_url,
                bibliographic_ref=body.source.bibliographic_ref,
                publication_date=body.source.publication_date,
                license_type=body.source.license_type,
                license_url=body.source.license_url,
                permission_status=body.source.permission_status,
                rights_notes=body.source.rights_notes,
            )
            db.add(new_src)
            db.flush()
            s.source_id = new_src.id
        elif s.source:
            s.source.source_name = body.source.source_name.strip()
            s.source.author = body.source.author
            s.source.publisher = body.source.publisher
            s.source.source_type = body.source.source_type
            s.source.source_url = body.source.source_url
            s.source.bibliographic_ref = body.source.bibliographic_ref
            s.source.publication_date = body.source.publication_date
            s.source.license_type = body.source.license_type
            s.source.license_url = body.source.license_url
            s.source.permission_status = body.source.permission_status
            s.source.rights_notes = body.source.rights_notes
    if body.submit:
        s.status = "submitted"

    record_change_log(
        db,
        user_id=user.id,
        action_type="sentence_updated",
        entity_type="sentence",
        entity_id=s.id,
        previous_values=prev,
        new_values={"sentence_text": s.sentence_text, "status": s.status},
    )
    db.commit()
    db.refresh(s)
    return _serialize_sentence(s, db)
