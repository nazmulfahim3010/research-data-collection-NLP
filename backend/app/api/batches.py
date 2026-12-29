import hashlib
import json
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.sentences import SourceIn, _get_collector, _get_quota_value
from app.core.config import settings
from app.database.session import get_db
from app.models.core import (
    CollectionBatch,
    Domain,
    DuplicateCandidate,
    GrammaticalTag,
    Sentence,
    SentenceTag,
    Source,
    User,
)
from app.permissions.auth import get_current_user
from app.services.audit import record_change_log
from app.services.duplicate_detection import find_exact_duplicate, find_fuzzy_duplicates
from app.services.grammar_classifier import classify_bangla_grammar
from app.services.segmentation import SEGMENTATION_VERSION, segment_bangla_paragraph
from app.services.sentence_validation import validate_sentence_text, validate_source_provenance

router = APIRouter(prefix="/batches", tags=["paragraph-batches"])


class AnalyzeParagraphIn(BaseModel):
    paragraph: str = ""
    sentences_override: list[str] | None = None


class BatchSentenceIn(BaseModel):
    sentence_index: int
    sentence_text: str
    original_extracted_text: str | None = None
    primary_structure_id: str | None = None
    secondary_tag_ids: list[str] = Field(default_factory=list)
    notes: str | None = None
    domain_id: str | None = None
    source_override: SourceIn | None = None
    grammar_provenance: dict | None = None


class BatchSubmitIn(BaseModel):
    idempotency_key: str | None = None
    original_paragraph: str
    total_extracted: int
    domain_id: str
    source: SourceIn
    collection_date: date | None = None
    notes: str | None = None
    submit: bool = True
    sentences: list[BatchSentenceIn]


@router.post("/analyze")
def analyze_paragraph(
    body: AnalyzeParagraphIn,
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    raw_sentences = (
        [s.strip() for s in body.sentences_override if s.strip()]
        if body.sentences_override is not None
        else segment_bangla_paragraph(body.paragraph)
    )

    min_tokens = _get_quota_value(db, "min_sentence_tokens", {"min_tokens": settings.min_sentence_tokens})["min_tokens"]
    bounds = _get_quota_value(db, "length_bounds", None)
    threshold = _get_quota_value(db, "fuzzy_duplicate_threshold", {"threshold": settings.fuzzy_duplicate_threshold})["threshold"]

    seen_hashes: dict[str, int] = {}
    items: list[dict] = []

    valid_count = 0
    warning_count = 0
    invalid_count = 0
    exact_dup_count = 0
    fuzzy_dup_count = 0

    for idx, sent_text in enumerate(raw_sentences, start=1):
        val = validate_sentence_text(sent_text, min_tokens=min_tokens, length_bounds=bounds)
        db_exact = find_exact_duplicate(db, val.sentence_hash)
        intra_dup_of = seen_hashes.get(val.sentence_hash)
        if val.sentence_hash not in seen_hashes:
            seen_hashes[val.sentence_hash] = idx

        fuzzy = find_fuzzy_duplicates(db, val.normalized_text, threshold=threshold)
        pred = classify_bangla_grammar(val.normalized_text)
        pred_tag = db.query(GrammaticalTag).filter(GrammaticalTag.slug == pred.primary_stratum_slug).first()

        errors = list(val.errors)
        if db_exact:
            errors.append("Exact duplicate already exists in database.")
        if intra_dup_of is not None:
            errors.append(f"Duplicate of sentence #{intra_dup_of} in this paragraph.")

        is_valid = len(errors) == 0
        if is_valid:
            valid_count += 1
        else:
            invalid_count += 1
        if val.warnings:
            warning_count += 1
        if db_exact or intra_dup_of is not None:
            exact_dup_count += 1
        if fuzzy:
            fuzzy_dup_count += 1

        items.append(
            {
                "index": idx,
                "sentence_text": sent_text,
                "normalized_text": val.normalized_text,
                "word_count": val.word_count,
                "char_count": len(sent_text),
                "length_category": val.length_category,
                "is_valid": is_valid,
                "errors": errors,
                "warnings": val.warnings,
                "exact_duplicate_id": db_exact.id if db_exact else None,
                "intra_batch_duplicate_of": intra_dup_of,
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
                "requires_human_confirmation": True,
            }
        )

    return {
        "segmentation_version": SEGMENTATION_VERSION,
        "original_paragraph": body.paragraph,
        "total_extracted": len(items),
        "summary": {
            "total_extracted": len(items),
            "valid_count": valid_count,
            "warning_count": warning_count,
            "invalid_count": invalid_count,
            "exact_duplicate_count": exact_dup_count,
            "fuzzy_duplicate_count": fuzzy_dup_count,
        },
        "items": items,
    }


@router.post("/submit", status_code=status.HTTP_201_CREATED)
def submit_batch(
    body: BatchSubmitIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    if user.role not in {"collector", "admin"}:
        raise HTTPException(status_code=403, detail="Not permitted to submit batches")
    collector = _get_collector(db, user)

    payload_canonical = json.dumps(
        {
            "original_paragraph": body.original_paragraph,
            "domain_id": body.domain_id,
            "source": body.source.model_dump(mode="json"),
            "sentences": [s.model_dump(mode="json") for s in body.sentences],
        },
        sort_keys=True,
        ensure_ascii=False,
    )
    payload_hash = hashlib.sha256(payload_canonical.encode("utf-8")).hexdigest()

    if body.idempotency_key:
        existing_batch = (
            db.query(CollectionBatch)
            .filter(CollectionBatch.idempotency_key == body.idempotency_key)
            .first()
        )
        if existing_batch:
            if existing_batch.payload_hash and existing_batch.payload_hash != payload_hash:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Idempotency key reused with a different payload",
                )
            saved_count = db.query(Sentence).filter(Sentence.batch_id == existing_batch.id).count()
            return {
                "batch_id": existing_batch.id,
                "idempotent_replay": True,
                "saved_count": saved_count,
                "skipped": [],
            }

    if not db.query(Domain).filter(Domain.id == body.domain_id).first():
        raise HTTPException(status_code=400, detail="Invalid domain_id")

    src_errors, _ = validate_source_provenance(
        source_name=body.source.source_name,
        source_type=body.source.source_type,
        source_url=body.source.source_url,
        bibliographic_ref=body.source.bibliographic_ref,
        permission_status=body.source.permission_status,
    )
    if src_errors:
        raise HTTPException(status_code=422, detail=src_errors)

    shared_source = Source(**body.source.model_dump())
    db.add(shared_source)
    db.flush()

    batch = CollectionBatch(
        collector_id=collector.id,
        idempotency_key=body.idempotency_key,
        payload_hash=payload_hash,
        original_paragraph=body.original_paragraph,
        source_id=shared_source.id,
        domain_id=body.domain_id,
        total_extracted=body.total_extracted,
        total_selected=len(body.sentences),
        status="completed",
    )
    db.add(batch)
    db.flush()

    min_tokens = _get_quota_value(db, "min_sentence_tokens", {"min_tokens": settings.min_sentence_tokens})["min_tokens"]
    bounds = _get_quota_value(db, "length_bounds", None)
    threshold = _get_quota_value(db, "fuzzy_duplicate_threshold", {"threshold": settings.fuzzy_duplicate_threshold})["threshold"]

    saved_ids: list[str] = []
    skipped: list[dict] = []

    for item in body.sentences:
        val = validate_sentence_text(item.sentence_text, min_tokens=min_tokens, length_bounds=bounds)
        if not val.is_valid:
            skipped.append({"sentence_index": item.sentence_index, "reasons": val.errors})
            continue
        if find_exact_duplicate(db, val.sentence_hash):
            skipped.append({"sentence_index": item.sentence_index, "reasons": ["Exact duplicate exists"]})
            continue

        domain_id = item.domain_id or body.domain_id
        if not db.query(Domain).filter(Domain.id == domain_id).first():
            skipped.append({"sentence_index": item.sentence_index, "reasons": ["Invalid domain_id"]})
            continue

        primary_id = item.primary_structure_id
        if not primary_id:
            skipped.append({"sentence_index": item.sentence_index, "reasons": ["Primary grammatical classification is required"]})
            continue
        if not db.query(GrammaticalTag).filter(GrammaticalTag.id == primary_id).first():
            skipped.append({"sentence_index": item.sentence_index, "reasons": ["Invalid primary_structure_id"]})
            continue

        src_id = shared_source.id
        if item.source_override is not None:
            ov_err, _ = validate_source_provenance(
                source_name=item.source_override.source_name,
                source_type=item.source_override.source_type,
                source_url=item.source_override.source_url,
                bibliographic_ref=item.source_override.bibliographic_ref,
                permission_status=item.source_override.permission_status,
            )
            if ov_err:
                skipped.append({"sentence_index": item.sentence_index, "reasons": ov_err})
                continue
            ov_src = Source(**item.source_override.model_dump())
            db.add(ov_src)
            db.flush()
            src_id = ov_src.id

        sent = Sentence(
            sentence_text=item.sentence_text,
            normalized_text=val.normalized_text,
            sentence_hash=val.sentence_hash,
            word_count=val.word_count,
            length_category=val.length_category,
            domain_id=domain_id,
            primary_structure_id=primary_id,
            source_id=src_id,
            collector_id=collector.id,
            batch_id=batch.id,
            sentence_index=item.sentence_index,
            extraction_method="paragraph_analyzer",
            segmentation_version=SEGMENTATION_VERSION,
            grammar_provenance=item.grammar_provenance,
            status="submitted" if body.submit else "draft",
            notes=item.notes or body.notes,
            collection_date=body.collection_date or date.today(),
        )
        db.add(sent)
        db.flush()
        saved_ids.append(sent.id)

        for tid in set(item.secondary_tag_ids):
            db.add(SentenceTag(sentence_id=sent.id, tag_id=tid))

        for m in find_fuzzy_duplicates(db, val.normalized_text, threshold=threshold, exclude_sentence_id=sent.id):
            db.add(
                DuplicateCandidate(
                    sentence_id=sent.id,
                    candidate_sentence_id=m.sentence_id,
                    similarity_score=m.similarity_score,
                    review_status="pending",
                )
            )

        record_change_log(
            db,
            user_id=user.id,
            action_type="sentence_created_from_batch",
            entity_type="sentence",
            entity_id=sent.id,
            previous_values=(
                {"original_extracted_text": item.original_extracted_text}
                if item.original_extracted_text and item.original_extracted_text != item.sentence_text
                else None
            ),
            new_values={"batch_id": batch.id, "sentence_index": item.sentence_index, "status": sent.status},
        )

    record_change_log(
        db,
        user_id=user.id,
        action_type="collection_batch_created",
        entity_type="collection_batch",
        entity_id=batch.id,
        new_values={"saved_count": len(saved_ids), "skipped_count": len(skipped)},
    )
    db.commit()
    return {
        "batch_id": batch.id,
        "idempotent_replay": False,
        "saved_count": len(saved_ids),
        "saved_sentence_ids": saved_ids,
        "skipped": skipped,
    }


@router.get("")
def list_batches(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict]:
    q = db.query(CollectionBatch)
    if user.role == "collector":
        col = _get_collector(db, user)
        q = q.filter(CollectionBatch.collector_id == col.id)
    elif user.role != "admin":
        raise HTTPException(status_code=403, detail="Not permitted")

    out = []
    for b in q.order_by(CollectionBatch.created_at.desc()).all():
        sents = db.query(Sentence).filter(Sentence.batch_id == b.id).all()
        out.append(
            {
                "id": b.id,
                "original_paragraph": b.original_paragraph,
                "created_at": b.created_at.isoformat(),
                "total_extracted": b.total_extracted,
                "total_submitted": sum(1 for s in sents if s.status != "draft"),
                "total_approved": sum(1 for s in sents if s.status == "approved"),
                "total_pending": sum(1 for s in sents if s.status in {"submitted", "under_review"}),
                "total_revision_requested": sum(1 for s in sents if s.status == "revision_requested"),
            }
        )
    return out


@router.get("/{batch_id}")
def get_batch_detail(
    batch_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    b = db.query(CollectionBatch).filter(CollectionBatch.id == batch_id).first()
    if not b:
        raise HTTPException(status_code=404, detail="Batch not found")
    if user.role == "collector":
        col = _get_collector(db, user)
        if b.collector_id != col.id:
            raise HTTPException(status_code=403, detail="Cannot view another collector's batch")
    elif user.role != "admin":
        raise HTTPException(status_code=403, detail="Not permitted")

    sents = db.query(Sentence).filter(Sentence.batch_id == b.id).order_by(Sentence.sentence_index).all()
    return {
        "id": b.id,
        "original_paragraph": b.original_paragraph,
        "created_at": b.created_at.isoformat(),
        "total_extracted": b.total_extracted,
        "sentences": [
            {
                "id": s.id,
                "sentence_index": s.sentence_index,
                "sentence_text": s.sentence_text,
                "word_count": s.word_count,
                "length_category": s.length_category,
                "status": s.status,
            }
            for s in sents
        ],
    }
