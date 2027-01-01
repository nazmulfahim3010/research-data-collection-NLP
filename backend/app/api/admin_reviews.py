from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.database.session import get_db
from app.models.core import (
    Annotation,
    Assignment,
    ChangeLog,
    Collector,
    DatasetVersionSentence,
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
from app.permissions.auth import get_current_user, require_role
from app.services.audit import record_change_log
from app.services.normalization import classify_length, compute_sentence_hash, count_bangla_words, normalize_bangla
from app.services.sentence_validation import ALLOWED_PERMISSION_STATUSES, UNVERIFIED_RIGHTS_STATUSES

router = APIRouter(tags=["admin-review-and-analytics"])


class ReviewDecisionIn(BaseModel):
    decision: str  # approve | reject | request_revision | archive | under_review
    reason: str | None = None
    edited_text: str | None = None
    edited_primary_structure_id: str | None = None
    edited_domain_id: str | None = None
    edited_secondary_tag_ids: list[str] | None = None
    edited_notes: str | None = None
    edited_source_name: str | None = None
    edited_source_type: str | None = None
    edited_source_url: str | None = None
    edited_bibliographic_ref: str | None = None
    edited_permission_status: str | None = None


class BulkReviewDecisionIn(BaseModel):
    sentence_ids: list[str]
    decision: str
    reason: str | None = None


class DuplicateResolveIn(BaseModel):
    review_status: str  # confirmed_duplicate | false_positive | allowed_variant


class SourceRightsUpdateIn(BaseModel):
    permission_status: str
    rights_notes: str | None = None


@router.get("/admin/reviews/queue")
def get_review_queue(
    status_filter: str | None = None,
    duplicate_warning: bool = False,
    rights_pending: bool = False,
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> list[dict]:
    q = db.query(Sentence)
    if status_filter:
        q = q.filter(Sentence.status == status_filter)
    if duplicate_warning:
        dup_ids = [d.sentence_id for d in db.query(DuplicateCandidate).filter(DuplicateCandidate.review_status == "pending").all()]
        q = q.filter(Sentence.id.in_(dup_ids)) if dup_ids else q.filter(False)
    if rights_pending:
        q = q.join(Source).filter(Source.permission_status.in_(list(UNVERIFIED_RIGHTS_STATUSES)))

    sentences = (
        q.options(
            joinedload(Sentence.domain),
            joinedload(Sentence.primary_structure),
            joinedload(Sentence.source),
            joinedload(Sentence.collector).joinedload(Collector.user),
        )
        .order_by(Sentence.created_at.desc())
        .all()
    )
    sent_ids = [s.id for s in sentences]
    dups_by_sent: dict[str, list[DuplicateCandidate]] = {}
    tags_by_sent: dict[str, list[str]] = {}
    if sent_ids:
        for d in db.query(DuplicateCandidate).filter(DuplicateCandidate.sentence_id.in_(sent_ids)).all():
            dups_by_sent.setdefault(d.sentence_id, []).append(d)
        for st in db.query(SentenceTag).filter(SentenceTag.sentence_id.in_(sent_ids)).all():
            tags_by_sent.setdefault(st.sentence_id, []).append(st.tag_id)

    results = []
    for s in sentences:
        dups = dups_by_sent.get(s.id, [])
        sec_ids = tags_by_sent.get(s.id, [])
        results.append(
            {
                "id": s.id,
                "sentence_text": s.sentence_text,
                "normalized_text": s.normalized_text,
                "word_count": s.word_count,
                "length_category": s.length_category,
                "status": s.status,
                "domain_id": s.domain_id,
                "domain_name": s.domain.name if s.domain else None,
                "primary_structure_id": s.primary_structure_id,
                "primary_structure_name": s.primary_structure.name if s.primary_structure else None,
                "secondary_tag_ids": sec_ids,
                "notes": s.notes,
                "collector_id": s.collector_id,
                "submitted_by": s.collector.user.full_name if s.collector and s.collector.user else "Unknown",
                "submitted_by_username": s.collector.user.username if s.collector and s.collector.user else None,
                "source": {
                    "id": s.source.id,
                    "source_name": s.source.source_name,
                    "source_type": s.source.source_type,
                    "source_url": s.source.source_url,
                    "bibliographic_ref": s.source.bibliographic_ref,
                    "permission_status": s.source.permission_status,
                },
                "duplicate_candidates": [
                    {
                        "id": d.id,
                        "candidate_sentence_id": d.candidate_sentence_id,
                        "similarity_score": d.similarity_score,
                        "review_status": d.review_status,
                    }
                    for d in dups
                ],
                "created_at": s.created_at.isoformat(),
            }
        )
    return results


def require_owner(user: User = Depends(require_role("admin"))) -> User:
    if (user.username or "").lower() != "nazmulfahim3010":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Restricted: only nazmulfahim3010 can access Final Approved Dataset",
        )
    return user


class FinalDatasetUpdateIn(BaseModel):
    sentence_text: str | None = None
    domain_id: str | None = None
    primary_structure_id: str | None = None
    secondary_tag_ids: list[str] | None = None
    notes: str | None = None
    source_name: str | None = None
    source_type: str | None = None
    source_url: str | None = None
    bibliographic_ref: str | None = None
    permission_status: str | None = None


@router.get("/admin/final-dataset")
def get_final_dataset(
    _owner: User = Depends(require_owner),
    db: Session = Depends(get_db),
) -> list[dict]:
    """Return all approved sentences with full linguistic, source, contributor, and approval metadata."""
    sentences = (
        db.query(Sentence)
        .filter(Sentence.status == "approved")
        .options(
            joinedload(Sentence.domain),
            joinedload(Sentence.primary_structure),
            joinedload(Sentence.source),
            joinedload(Sentence.collector).joinedload(Collector.user),
        )
        .order_by(Sentence.updated_at.desc(), Sentence.created_at.desc())
        .all()
    )
    sent_ids = [s.id for s in sentences]
    sec_names_by_sent: dict[str, list[str]] = {}
    sec_ids_by_sent: dict[str, list[str]] = {}
    approval_by_sent: dict[str, dict] = {}
    if sent_ids:
        for st, tag in (
            db.query(SentenceTag, GrammaticalTag)
            .join(GrammaticalTag, SentenceTag.tag_id == GrammaticalTag.id)
            .filter(SentenceTag.sentence_id.in_(sent_ids))
            .all()
        ):
            sec_names_by_sent.setdefault(st.sentence_id, []).append(tag.name)
            sec_ids_by_sent.setdefault(st.sentence_id, []).append(tag.id)

        for rev, reviewer in (
            db.query(Review, User)
            .join(User, Review.reviewer_id == User.id)
            .filter(Review.sentence_id.in_(sent_ids), Review.decision == "approve")
            .order_by(Review.created_at.desc())
            .all()
        ):
            if rev.sentence_id not in approval_by_sent:
                approval_by_sent[rev.sentence_id] = {
                    "approved_by": reviewer.full_name,
                    "approved_by_username": reviewer.username,
                    "approved_at": rev.created_at.isoformat(),
                    "approval_reason": rev.review_reason,
                }

    results = []
    for s in sentences:
        contrib_user = s.collector.user if s.collector else None
        appr = approval_by_sent.get(s.id, {})
        results.append(
            {
                "id": s.id,
                "sentence_text": s.sentence_text,
                "normalized_text": s.normalized_text,
                "word_count": s.word_count,
                "length_category": s.length_category,
                "domain_id": s.domain_id,
                "domain_name": s.domain.name if s.domain else None,
                "primary_structure_id": s.primary_structure_id,
                "primary_structure_name": s.primary_structure.name if s.primary_structure else None,
                "secondary_tag_ids": sec_ids_by_sent.get(s.id, []),
                "secondary_tag_names": sec_names_by_sent.get(s.id, []),
                "notes": s.notes,
                "submitted_by": contrib_user.full_name if contrib_user else "Unknown",
                "submitted_by_username": contrib_user.username if contrib_user else None,
                "submitted_by_role": contrib_user.role if contrib_user else None,
                "collection_date": s.collection_date.isoformat() if s.collection_date else None,
                "extraction_method": s.extraction_method or ("paragraph_batch" if s.batch_id else "single_entry"),
                "batch_id": s.batch_id,
                "sentence_index": s.sentence_index,
                "created_at": s.created_at.isoformat(),
                "approved_by": appr.get("approved_by"),
                "approved_by_username": appr.get("approved_by_username"),
                "approved_at": appr.get("approved_at"),
                "approval_reason": appr.get("approval_reason"),
                "source": {
                    "source_name": s.source.source_name,
                    "source_type": s.source.source_type,
                    "source_url": s.source.source_url,
                    "bibliographic_ref": s.source.bibliographic_ref,
                    "author": s.source.author,
                    "publisher": s.source.publisher,
                    "license_type": s.source.license_type,
                    "permission_status": s.source.permission_status,
                },
            }
        )
    return results


@router.patch("/admin/final-dataset/{sentence_id}")
def update_final_dataset_sentence(
    sentence_id: str,
    body: FinalDatasetUpdateIn,
    owner: User = Depends(require_owner),
    db: Session = Depends(get_db),
) -> dict:
    """Allow nazmulfahim3010 to edit final approved sentences and metadata without requiring a reason."""
    s = db.query(Sentence).filter(Sentence.id == sentence_id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Sentence not found")

    prev = {"sentence_text": s.sentence_text, "domain_id": s.domain_id, "primary_structure_id": s.primary_structure_id}
    if body.sentence_text is not None and body.sentence_text.strip() != s.sentence_text:
        norm = normalize_bangla(body.sentence_text)
        new_hash = compute_sentence_hash(norm)
        dup = db.query(Sentence).filter(Sentence.sentence_hash == new_hash, Sentence.id != s.id).first()
        if dup:
            raise HTTPException(status_code=409, detail="Exact duplicate sentence already exists")
        wc = count_bangla_words(norm)
        s.sentence_text = body.sentence_text.strip()
        s.normalized_text = norm
        s.sentence_hash = new_hash
        s.word_count = wc
        s.length_category = classify_length(wc)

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

    has_source_edit = any(
        val is not None
        for val in (body.source_name, body.source_type, body.source_url, body.bibliographic_ref, body.permission_status)
    )
    if has_source_edit and s.source:
        if body.permission_status is not None and body.permission_status not in ALLOWED_PERMISSION_STATUSES:
            raise HTTPException(status_code=422, detail="Invalid permission_status")
        shared_count = db.query(Sentence).filter(Sentence.source_id == s.source_id).count()
        if shared_count > 1:
            new_src = Source(
                source_name=(body.source_name or s.source.source_name).strip(),
                author=s.source.author,
                publisher=s.source.publisher,
                source_type=body.source_type or s.source.source_type,
                source_url=body.source_url if body.source_url is not None else s.source.source_url,
                bibliographic_ref=body.bibliographic_ref if body.bibliographic_ref is not None else s.source.bibliographic_ref,
                publication_date=s.source.publication_date,
                license_type=s.source.license_type,
                license_url=s.source.license_url,
                permission_status=body.permission_status or s.source.permission_status,
                rights_notes=s.source.rights_notes,
            )
            db.add(new_src)
            db.flush()
            s.source_id = new_src.id
        else:
            if body.source_name is not None:
                s.source.source_name = body.source_name.strip()
            if body.source_type is not None:
                s.source.source_type = body.source_type
            if body.source_url is not None:
                s.source.source_url = body.source_url
            if body.bibliographic_ref is not None:
                s.source.bibliographic_ref = body.bibliographic_ref
            if body.permission_status is not None:
                s.source.permission_status = body.permission_status

    s.updated_at = datetime.now(timezone.utc)
    record_change_log(
        db,
        user_id=owner.id,
        action_type="final_dataset_edited",
        entity_type="sentence",
        entity_id=s.id,
        previous_values=prev,
        new_values={"sentence_text": s.sentence_text, "domain_id": s.domain_id, "primary_structure_id": s.primary_structure_id},
    )
    db.commit()
    return {"id": s.id, "sentence_text": s.sentence_text, "status": s.status}


@router.delete("/admin/final-dataset/{sentence_id}")
def delete_final_dataset_sentence(
    sentence_id: str,
    owner: User = Depends(require_owner),
    db: Session = Depends(get_db),
) -> dict:
    """Allow nazmulfahim3010 to delete an approved sentence without requiring a reason."""
    s = db.query(Sentence).filter(Sentence.id == sentence_id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Sentence not found")

    prev = {"sentence_text": s.sentence_text, "status": s.status}
    db.query(SentenceTag).filter(SentenceTag.sentence_id == s.id).delete()
    db.query(SentenceRevision).filter(SentenceRevision.sentence_id == s.id).delete()
    db.query(DuplicateCandidate).filter(
        (DuplicateCandidate.sentence_id == s.id) | (DuplicateCandidate.candidate_sentence_id == s.id)
    ).delete(synchronize_session=False)
    db.query(Review).filter(Review.sentence_id == s.id).delete()
    db.query(Assignment).filter(Assignment.sentence_id == s.id).delete()
    db.query(Annotation).filter(Annotation.sentence_id == s.id).delete()
    db.query(DatasetVersionSentence).filter(DatasetVersionSentence.sentence_id == s.id).delete()
    db.delete(s)
    record_change_log(
        db,
        user_id=owner.id,
        action_type="final_dataset_deleted",
        entity_type="sentence",
        entity_id=sentence_id,
        previous_values=prev,
        new_values={"deleted": True},
    )
    db.commit()
    return {"deleted": True, "id": sentence_id}


@router.post("/admin/reviews/bulk")
def bulk_review_sentences(
    body: BulkReviewDecisionIn,
    admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> dict:
    if not body.sentence_ids:
        raise HTTPException(status_code=400, detail="Select at least one sentence")

    decision_to_status = {
        "approve": "approved",
        "reject": "rejected",
        "request_revision": "revision_requested",
        "archive": "archived",
        "under_review": "under_review",
    }
    if body.decision not in decision_to_status:
        raise HTTPException(status_code=400, detail="Invalid review decision")
    if body.decision in {"reject", "request_revision"} and not (body.reason and body.reason.strip()):
        raise HTTPException(status_code=422, detail="A documented reason is required for reject or request_revision")

    sentences = db.query(Sentence).filter(Sentence.id.in_(body.sentence_ids)).all()
    if not sentences:
        raise HTTPException(status_code=404, detail="No matching sentences found")

    new_status = decision_to_status[body.decision]
    updated_ids: list[str] = []
    for s in sentences:
        prev_status = s.status
        s.status = new_status
        s.updated_at = datetime.now(timezone.utc)
        db.add(Review(sentence_id=s.id, reviewer_id=admin.id, decision=body.decision, review_reason=body.reason))
        record_change_log(
            db,
            user_id=admin.id,
            action_type=f"sentence_{body.decision}",
            entity_type="sentence",
            entity_id=s.id,
            previous_values={"status": prev_status},
            new_values={"status": new_status},
            reason=body.reason,
        )
        updated_ids.append(s.id)

    db.commit()
    return {"updated_count": len(updated_ids), "decision": body.decision, "status": new_status, "sentence_ids": updated_ids}


@router.post("/admin/reviews/{sentence_id}")
def review_sentence(
    sentence_id: str,
    body: ReviewDecisionIn,
    admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> dict:
    s = db.query(Sentence).filter(Sentence.id == sentence_id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Sentence not found")

    decision_to_status = {
        "approve": "approved",
        "reject": "rejected",
        "request_revision": "revision_requested",
        "archive": "archived",
        "under_review": "under_review",
    }
    if body.decision not in decision_to_status:
        raise HTTPException(status_code=400, detail="Invalid review decision")
    if body.decision in {"reject", "request_revision"} and not (body.reason and body.reason.strip()):
        raise HTTPException(status_code=422, detail="A documented reason is required for reject or request_revision")

    prev = {
        "status": s.status,
        "sentence_text": s.sentence_text,
        "primary_structure_id": s.primary_structure_id,
    }
    if body.edited_text is not None and body.edited_text != s.sentence_text:
        if not (body.reason and body.reason.strip()):
            raise HTTPException(status_code=422, detail="A reason is required when editing a sentence during review")
        norm = normalize_bangla(body.edited_text)
        wc = count_bangla_words(norm)
        db.add(
            SentenceRevision(
                sentence_id=s.id,
                previous_text=s.sentence_text,
                new_text=body.edited_text,
                reason=body.reason,
                edited_by=admin.id,
            )
        )
        s.sentence_text = body.edited_text
        s.normalized_text = norm
        s.sentence_hash = compute_sentence_hash(norm)
        s.word_count = wc
        s.length_category = classify_length(wc)

    if body.edited_primary_structure_id is not None and body.edited_primary_structure_id != s.primary_structure_id:
        if not (body.reason and body.reason.strip()):
            raise HTTPException(status_code=422, detail="A reason is required when changing sentence type during review")
        if not db.query(GrammaticalTag).filter(GrammaticalTag.id == body.edited_primary_structure_id).first():
            raise HTTPException(status_code=400, detail="Invalid edited_primary_structure_id")
        s.primary_structure_id = body.edited_primary_structure_id

    if body.edited_domain_id is not None and body.edited_domain_id != s.domain_id:
        if not (body.reason and body.reason.strip()):
            raise HTTPException(status_code=422, detail="A reason is required when changing domain during review")
        if not db.query(Domain).filter(Domain.id == body.edited_domain_id).first():
            raise HTTPException(status_code=400, detail="Invalid edited_domain_id")
        s.domain_id = body.edited_domain_id

    if body.edited_secondary_tag_ids is not None:
        db.query(SentenceTag).filter(SentenceTag.sentence_id == s.id).delete()
        for tid in set(body.edited_secondary_tag_ids):
            db.add(SentenceTag(sentence_id=s.id, tag_id=tid))

    if body.edited_notes is not None:
        s.notes = body.edited_notes

    if s.source:
        if body.edited_source_name is not None and body.edited_source_name.strip():
            s.source.source_name = body.edited_source_name.strip()
        if body.edited_source_type is not None and body.edited_source_type.strip():
            s.source.source_type = body.edited_source_type.strip()
        if body.edited_source_url is not None:
            s.source.source_url = body.edited_source_url.strip() or None
        if body.edited_bibliographic_ref is not None:
            s.source.bibliographic_ref = body.edited_bibliographic_ref.strip() or None
        if body.edited_permission_status is not None:
            if body.edited_permission_status not in ALLOWED_PERMISSION_STATUSES:
                raise HTTPException(status_code=400, detail="Invalid edited_permission_status")
            s.source.permission_status = body.edited_permission_status

    s.status = decision_to_status[body.decision]
    review = Review(sentence_id=s.id, reviewer_id=admin.id, decision=body.decision, review_reason=body.reason)
    db.add(review)
    record_change_log(
        db,
        user_id=admin.id,
        action_type=f"sentence_{body.decision}",
        entity_type="sentence",
        entity_id=s.id,
        previous_values=prev,
        new_values={
            "status": s.status,
            "sentence_text": s.sentence_text,
            "primary_structure_id": s.primary_structure_id,
        },
        reason=body.reason,
    )
    db.commit()
    return {"sentence_id": s.id, "status": s.status, "decision": body.decision}


@router.post("/admin/duplicates/{dup_id}/resolve")
def resolve_duplicate(
    dup_id: str,
    body: DuplicateResolveIn,
    admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> dict:
    dup = db.query(DuplicateCandidate).filter(DuplicateCandidate.id == dup_id).first()
    if not dup:
        raise HTTPException(status_code=404, detail="Duplicate candidate not found")
    if body.review_status not in {"confirmed_duplicate", "false_positive", "allowed_variant"}:
        raise HTTPException(status_code=400, detail="Invalid duplicate review_status")
    prev = {"review_status": dup.review_status}
    dup.review_status = body.review_status
    dup.reviewed_by = admin.id
    dup.reviewed_at = datetime.now(timezone.utc)
    record_change_log(
        db,
        user_id=admin.id,
        action_type="duplicate_resolved",
        entity_type="duplicate_candidate",
        entity_id=dup.id,
        previous_values=prev,
        new_values={"review_status": dup.review_status},
    )
    db.commit()
    return {"id": dup.id, "review_status": dup.review_status}


@router.patch("/admin/sources/{source_id}/rights")
def update_source_rights(
    source_id: str,
    body: SourceRightsUpdateIn,
    admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> dict:
    src = db.query(Source).filter(Source.id == source_id).first()
    if not src:
        raise HTTPException(status_code=404, detail="Source not found")
    if body.permission_status not in ALLOWED_PERMISSION_STATUSES:
        raise HTTPException(status_code=400, detail="Invalid permission_status")
    prev = {"permission_status": src.permission_status, "rights_notes": src.rights_notes}
    src.permission_status = body.permission_status
    src.rights_notes = body.rights_notes
    record_change_log(
        db,
        user_id=admin.id,
        action_type="source_rights_updated",
        entity_type="source",
        entity_id=src.id,
        previous_values=prev,
        new_values={"permission_status": src.permission_status},
        reason=body.rights_notes,
    )
    db.commit()
    return {"id": src.id, "permission_status": src.permission_status}


@router.get("/admin/audit-logs")
def list_audit_logs(
    limit: int = 100,
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> list[dict]:
    logs = db.query(ChangeLog).order_by(ChangeLog.created_at.desc()).limit(limit).all()
    return [
        {
            "id": l.id,
            "user_id": l.user_id,
            "action_type": l.action_type,
            "entity_type": l.entity_type,
            "entity_id": l.entity_id,
            "previous_values": l.previous_values,
            "new_values": l.new_values,
            "reason": l.reason,
            "created_at": l.created_at.isoformat(),
        }
        for l in logs
    ]


@router.get("/public/stats")
def get_public_stats(db: Session = Depends(get_db)) -> dict:
    """Return non-private aggregate corpus progress and data type breakdowns for the public landing page."""
    total_approved = db.query(Sentence).filter(Sentence.status == "approved").count()
    total_submitted = db.query(Sentence).filter(Sentence.status != "draft").count()
    total_cfg = db.query(QuotaConfig).filter(QuotaConfig.key == "total_target").first()

    length_counts = dict(
        db.query(Sentence.length_category, func.count(Sentence.id))
        .filter(Sentence.status == "approved")
        .group_by(Sentence.length_category)
        .all()
    )

    domain_app = dict(
        db.query(Sentence.domain_id, func.count(Sentence.id))
        .filter(Sentence.status == "approved")
        .group_by(Sentence.domain_id)
        .all()
    )
    domain_distribution = [
        {"domain": d.name, "approved": domain_app.get(d.id, 0), "target": d.target_count}
        for d in db.query(Domain).order_by(Domain.name).all()
    ]

    strata_distribution = [
        {"stratum": t.name, "approved": cnt, "target": t.target_count}
        for t, cnt in db.query(GrammaticalTag, func.count(Sentence.id))
        .filter(GrammaticalTag.is_primary_stratum.is_(True))
        .outerjoin(Sentence, (Sentence.primary_structure_id == GrammaticalTag.id) & (Sentence.status == "approved"))
        .group_by(GrammaticalTag.id)
        .order_by(GrammaticalTag.name)
        .all()
    ]

    return {
        "total_target": total_cfg.value_json["target"] if total_cfg else 1000,
        "total_approved": total_approved,
        "total_submitted": total_submitted,
        "length_distribution": length_counts,
        "domain_distribution": domain_distribution,
        "strata_distribution": strata_distribution,
    }


@router.get("/analytics/summary")
def get_analytics_summary(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    # Collectors only see their own counts; Admin sees full dataset counts
    base_q = db.query(Sentence)
    if user.role == "collector":
        col = db.query(Collector).filter(Collector.user_id == user.id).first()
        base_q = base_q.filter(Sentence.collector_id == col.id) if col else base_q.filter(False)

    status_counts = dict(base_q.with_entities(Sentence.status, func.count(Sentence.id)).group_by(Sentence.status).all())
    length_counts = dict(
        base_q.filter(Sentence.status == "approved")
        .with_entities(Sentence.length_category, func.count(Sentence.id))
        .group_by(Sentence.length_category)
        .all()
    )
    domain_agg = (
        db.query(Sentence.domain_id, Sentence.status, func.count(Sentence.id))
        .group_by(Sentence.domain_id, Sentence.status)
        .all()
    )
    domain_app: dict[str, int] = {}
    domain_sub: dict[str, int] = {}
    for did, st, cnt in domain_agg:
        if st == "approved":
            domain_app[did] = domain_app.get(did, 0) + cnt
        if st != "draft":
            domain_sub[did] = domain_sub.get(did, 0) + cnt

    domain_counts = [
        {
            "domain": d.name,
            "target": d.target_count,
            "approved": domain_app.get(d.id, 0),
            "submitted": domain_sub.get(d.id, 0),
        }
        for d in db.query(Domain).order_by(Domain.name).all()
    ]
    strata_counts = [
        {"stratum": t.name, "target": t.target_count, "approved": cnt}
        for t, cnt in db.query(GrammaticalTag, func.count(Sentence.id))
        .filter(GrammaticalTag.is_primary_stratum.is_(True))
        .outerjoin(Sentence, (Sentence.primary_structure_id == GrammaticalTag.id) & (Sentence.status == "approved"))
        .group_by(GrammaticalTag.id)
        .all()
    ]
    dup_warnings = db.query(DuplicateCandidate).filter(DuplicateCandidate.review_status == "pending").count()
    total_cfg = db.query(QuotaConfig).filter(QuotaConfig.key == "total_target").first()

    # Fetch lightweight sentence metrics once instead of querying per contributor/admin
    sents_by_col: dict[str, list[tuple]] = {}
    for row in db.query(
        Sentence.collector_id,
        Sentence.status,
        Sentence.collection_date,
        Sentence.updated_at,
        Sentence.created_at,
    ).all():
        sents_by_col.setdefault(row[0], []).append(row)

    now_utc = datetime.now(timezone.utc)
    collector_progress = []
    for usr, col in (
        db.query(User, Collector)
        .outerjoin(Collector, Collector.user_id == User.id)
        .filter(User.role.in_(["collector", "admin"]), User.is_active.is_(True))
        .order_by(User.full_name)
        .all()
    ):
        col_sents = sents_by_col.get(col.id, []) if col else []
        assigned_target = col.assigned_target if col else 0
        c_approved = sum(1 for _, st, _, _, _ in col_sents if st == "approved")
        c_submitted = sum(1 for _, st, _, _, _ in col_sents if st != "draft")
        c_pending = sum(1 for _, st, _, _, _ in col_sents if st in {"submitted", "under_review"})
        c_revision = sum(1 for _, st, _, _, _ in col_sents if st == "revision_requested")
        c_drafts = sum(1 for _, st, _, _, _ in col_sents if st == "draft")
        active_days = len({cd for _, _, cd, _, _ in col_sents if cd is not None})
        last_dt = max((upd or crt for _, _, _, upd, crt in col_sents), default=None)
        pct = round((c_approved / assigned_target) * 100, 1) if assigned_target > 0 else 0.0
        seen_dt = usr.last_seen_at.replace(tzinfo=timezone.utc) if usr.last_seen_at and usr.last_seen_at.tzinfo is None else usr.last_seen_at
        is_working_now = bool(seen_dt and (now_utc - seen_dt).total_seconds() <= 90)
        collector_progress.append(
            {
                "collector_id": col.id if col else f"user-{usr.id}",
                "collector_name": usr.full_name,
                "assigned_target": assigned_target,
                "total_submitted": c_submitted,
                "total_approved": c_approved,
                "total_pending": c_pending,
                "total_revision_requested": c_revision,
                "total_drafts": c_drafts,
                "active_days": active_days,
                "active_seconds": usr.active_seconds or 0,
                "is_working_now": is_working_now,
                "last_seen_at": seen_dt.isoformat() if seen_dt else None,
                "last_activity_at": last_dt.isoformat() if last_dt else None,
                "progress_pct": pct,
            }
        )

    admin_progress = []
    if user.role == "admin":
        reviews_by_user = dict(
            db.query(Review.reviewer_id, func.count(Review.id)).group_by(Review.reviewer_id).all()
        )
        for usr, col in (
            db.query(User, Collector)
            .outerjoin(Collector, Collector.user_id == User.id)
            .filter(User.role == "admin")
            .order_by(User.full_name)
            .all()
        ):
            adm_sents = sents_by_col.get(col.id, []) if col else []
            last_dt = max((upd or crt for _, _, _, upd, crt in adm_sents), default=None)
            admin_progress.append(
                {
                    "admin_id": usr.id,
                    "admin_name": usr.full_name,
                    "total_submitted": sum(1 for _, st, _, _, _ in adm_sents if st != "draft"),
                    "total_approved": sum(1 for _, st, _, _, _ in adm_sents if st == "approved"),
                    "total_reviews_done": reviews_by_user.get(usr.id, 0),
                    "active_days": len({cd for _, _, cd, _, _ in adm_sents if cd is not None}),
                    "active_seconds": usr.active_seconds or 0,
                    "last_activity_at": last_dt.isoformat() if last_dt else None,
                }
            )

    return {
        "total_target": total_cfg.value_json["target"] if total_cfg else 1000,
        "total_submitted": sum(v for k, v in status_counts.items() if k != "draft"),
        "total_approved": status_counts.get("approved", 0),
        "total_pending": status_counts.get("submitted", 0) + status_counts.get("under_review", 0),
        "total_revision_requested": status_counts.get("revision_requested", 0),
        "total_rejected": status_counts.get("rejected", 0),
        "total_drafts": status_counts.get("draft", 0),
        "length_distribution_approved": length_counts,
        "domain_distribution_approved": domain_counts,
        "strata_distribution_approved": strata_counts,
        "pending_duplicate_warnings": dup_warnings,
        "collector_progress": collector_progress,
        "admin_progress": admin_progress,
    }
