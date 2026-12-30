from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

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

    results = []
    for s in q.order_by(Sentence.created_at.desc()).all():
        dups = db.query(DuplicateCandidate).filter(DuplicateCandidate.sentence_id == s.id).all()
        sec_ids = [st.tag_id for st in db.query(SentenceTag).filter(SentenceTag.sentence_id == s.id).all()]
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
    domain_counts = []
    for d in db.query(Domain).order_by(Domain.name).all():
        app_cnt = db.query(Sentence).filter(Sentence.domain_id == d.id, Sentence.status == "approved").count()
        sub_cnt = db.query(Sentence).filter(Sentence.domain_id == d.id, Sentence.status != "draft").count()
        domain_counts.append({"domain": d.name, "target": d.target_count, "approved": app_cnt, "submitted": sub_cnt})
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

    collector_progress = []
    for usr, col in (
        db.query(User, Collector)
        .outerjoin(Collector, Collector.user_id == User.id)
        .filter(User.role.in_(["collector", "admin"]), User.is_active.is_(True))
        .order_by(User.full_name)
        .all()
    ):
        col_sents = db.query(Sentence).filter(Sentence.collector_id == col.id).all() if col else []
        assigned_target = col.assigned_target if col else 0
        c_approved = sum(1 for s in col_sents if s.status == "approved")
        c_submitted = sum(1 for s in col_sents if s.status != "draft")
        c_pending = sum(1 for s in col_sents if s.status in {"submitted", "under_review"})
        c_revision = sum(1 for s in col_sents if s.status == "revision_requested")
        c_drafts = sum(1 for s in col_sents if s.status == "draft")
        active_days = len({s.collection_date for s in col_sents if s.collection_date is not None})
        last_dt = max((s.updated_at or s.created_at for s in col_sents), default=None)
        pct = round((c_approved / assigned_target) * 100, 1) if assigned_target > 0 else 0.0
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
                "last_activity_at": last_dt.isoformat() if last_dt else None,
                "progress_pct": pct,
            }
        )

    admin_progress = []
    if user.role == "admin":
        for usr in db.query(User).filter(User.role == "admin").order_by(User.full_name).all():
            col = db.query(Collector).filter(Collector.user_id == usr.id).first()
            adm_sents = db.query(Sentence).filter(Sentence.collector_id == col.id).all() if col else []
            reviews_done = db.query(Review).filter(Review.reviewer_id == usr.id).count()
            last_dt = max((s.updated_at or s.created_at for s in adm_sents), default=None)
            admin_progress.append(
                {
                    "admin_id": usr.id,
                    "admin_name": usr.full_name,
                    "total_submitted": sum(1 for s in adm_sents if s.status != "draft"),
                    "total_approved": sum(1 for s in adm_sents if s.status == "approved"),
                    "total_reviews_done": reviews_done,
                    "active_days": len({s.collection_date for s in adm_sents if s.collection_date is not None}),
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
