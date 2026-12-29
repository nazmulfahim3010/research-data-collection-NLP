from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.core import Domain, GrammaticalTag, QuotaConfig, User
from app.permissions.auth import get_current_user, require_role
from app.services.audit import record_change_log

router = APIRouter(tags=["taxonomies-and-quotas"])


class DomainIn(BaseModel):
    name: str
    slug: str
    target_count: int | None = None


class TagIn(BaseModel):
    name: str
    slug: str
    is_primary_stratum: bool = False
    target_count: int | None = None


class QuotaUpdateIn(BaseModel):
    key: str
    value_json: dict


@router.get("/taxonomies")
def get_taxonomies(
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    domains = db.query(Domain).filter(Domain.is_active.is_(True)).order_by(Domain.name).all()
    tags = db.query(GrammaticalTag).order_by(GrammaticalTag.is_primary_stratum.desc(), GrammaticalTag.name).all()
    quotas = {q.key: q.value_json for q in db.query(QuotaConfig).all()}
    return {
        "domains": [
            {"id": d.id, "name": d.name, "slug": d.slug, "target_count": d.target_count}
            for d in domains
        ],
        "grammatical_tags": [
            {
                "id": t.id,
                "name": t.name,
                "slug": t.slug,
                "is_primary_stratum": t.is_primary_stratum,
                "target_count": t.target_count,
            }
            for t in tags
        ],
        "quotas": quotas,
    }


@router.post("/admin/domains", status_code=status.HTTP_201_CREATED)
def create_domain(
    body: DomainIn,
    admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> dict:
    if db.query(Domain).filter((Domain.slug == body.slug) | (Domain.name == body.name)).first():
        raise HTTPException(status_code=409, detail="Domain already exists")
    d = Domain(name=body.name, slug=body.slug, target_count=body.target_count)
    db.add(d)
    db.flush()
    record_change_log(db, user_id=admin.id, action_type="domain_created", entity_type="domain", entity_id=d.id, new_values=body.model_dump())
    db.commit()
    return {"id": d.id, "name": d.name, "slug": d.slug, "target_count": d.target_count}


@router.post("/admin/grammatical-tags", status_code=status.HTTP_201_CREATED)
def create_tag(
    body: TagIn,
    admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> dict:
    if db.query(GrammaticalTag).filter((GrammaticalTag.slug == body.slug) | (GrammaticalTag.name == body.name)).first():
        raise HTTPException(status_code=409, detail="Tag already exists")
    t = GrammaticalTag(**body.model_dump())
    db.add(t)
    db.flush()
    record_change_log(db, user_id=admin.id, action_type="tag_created", entity_type="grammatical_tag", entity_id=t.id, new_values=body.model_dump())
    db.commit()
    return {"id": t.id, "name": t.name, "slug": t.slug, "is_primary_stratum": t.is_primary_stratum, "target_count": t.target_count}


@router.put("/admin/quotas")
def upsert_quota(
    body: QuotaUpdateIn,
    admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> dict:
    q = db.query(QuotaConfig).filter(QuotaConfig.key == body.key).first()
    prev = q.value_json if q else None
    if q:
        q.value_json = body.value_json
        q.updated_by = admin.id
    else:
        q = QuotaConfig(key=body.key, value_json=body.value_json, updated_by=admin.id)
        db.add(q)
    db.flush()
    record_change_log(db, user_id=admin.id, action_type="quota_updated", entity_type="quota_config", entity_id=q.id, previous_values=prev, new_values=body.value_json)
    db.commit()
    return {"key": q.key, "value_json": q.value_json}
