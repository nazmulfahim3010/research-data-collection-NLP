from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr
from sqlalchemy.orm import Session

from app.core.config import settings
from app.database.session import get_db
from app.models.core import Collector, User
from app.permissions.auth import create_access_token, get_current_user, require_role
from app.services.audit import record_change_log

router = APIRouter(tags=["auth-and-users"])


class UserOut(BaseModel):
    id: str
    username: str | None = None
    full_name: str
    email: str | None = None
    role: str
    can_annotate: bool = False
    is_active: bool
    active_seconds: int = 0
    last_seen_at: datetime | None = None
    is_working_now: bool = False

    model_config = {"from_attributes": True}


class CreateUserIn(BaseModel):
    username: str | None = None
    full_name: str
    email: EmailStr | None = None
    role: str = "collector"
    can_annotate: bool = False
    assigned_target: int = 333


class UpdateUserStatusIn(BaseModel):
    is_active: bool
    reason: str | None = None


class LoginIn(BaseModel):
    username: str | None = None
    email: EmailStr | None = None


class HeartbeatIn(BaseModel):
    seconds: int = 30


@router.post("/auth/heartbeat")
def record_heartbeat(
    body: HeartbeatIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    delta = max(1, min(120, int(body.seconds)))
    user.active_seconds = (user.active_seconds or 0) + delta
    user.last_seen_at = datetime.now(timezone.utc)
    db.commit()
    return {"active_seconds": user.active_seconds, "last_seen_at": user.last_seen_at.isoformat()}


@router.get("/auth/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)) -> User:
    return current_user


@router.post("/auth/login")
def username_login(body: LoginIn, db: Session = Depends(get_db)) -> dict:
    ident = (body.username or body.email or "").strip()
    if not ident:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Username or email is required")
    user = db.query(User).filter((User.username == ident) | (User.email == ident)).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is deactivated")
    token = create_access_token(user.id, user.email or user.username or user.id, user.role)
    return {"access_token": token, "token_type": "bearer", "user": UserOut.model_validate(user)}


@router.post("/auth/dev-login")
def dev_login(body: LoginIn, db: Session = Depends(get_db)) -> dict:
    if settings.app_env != "development":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Disabled outside development")
    return username_login(body, db)


@router.get("/admin/users", response_model=list[UserOut])
def list_users(
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> list[dict]:
    now_utc = datetime.now(timezone.utc)
    users = db.query(User).order_by(User.created_at.desc()).all()
    out = []
    for u in users:
        seen_dt = u.last_seen_at.replace(tzinfo=timezone.utc) if u.last_seen_at and u.last_seen_at.tzinfo is None else u.last_seen_at
        out.append(
            {
                "id": u.id,
                "username": u.username,
                "full_name": u.full_name,
                "email": u.email,
                "role": u.role,
                "can_annotate": u.can_annotate,
                "is_active": u.is_active,
                "active_seconds": u.active_seconds or 0,
                "last_seen_at": seen_dt,
                "is_working_now": bool(seen_dt and (now_utc - seen_dt).total_seconds() <= 90),
            }
        )
    return out


@router.post("/admin/users", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(
    body: CreateUserIn,
    admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> User:
    if body.role not in {"admin", "collector", "annotator"}:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid role")
    if not body.username and not body.email:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Username or email is required")
    if body.username and db.query(User).filter(User.username == body.username).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Username already registered")
    if body.email and db.query(User).filter(User.email == body.email).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered")

    user = User(
        username=body.username,
        full_name=body.full_name,
        email=body.email,
        role=body.role,
        can_annotate=body.can_annotate,
        is_active=True,
    )
    db.add(user)
    db.flush()

    if body.role in {"collector", "admin"}:
        db.add(Collector(user_id=user.id, assigned_target=body.assigned_target, status="active"))

    record_change_log(
        db,
        user_id=admin.id,
        action_type="user_created",
        entity_type="user",
        entity_id=user.id,
        new_values={"username": user.username, "email": user.email, "role": user.role},
    )
    db.commit()
    db.refresh(user)
    return user


@router.patch("/admin/users/{user_id}/status", response_model=UserOut)
def update_user_status(
    user_id: str,
    body: UpdateUserStatusIn,
    admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> User:
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    prev = {"is_active": user.is_active}
    user.is_active = body.is_active
    if user.collector_profile:
        user.collector_profile.status = "active" if body.is_active else "inactive"
    record_change_log(
        db,
        user_id=admin.id,
        action_type="user_status_updated",
        entity_type="user",
        entity_id=user.id,
        previous_values=prev,
        new_values={"is_active": body.is_active},
        reason=body.reason,
    )
    db.commit()
    db.refresh(user)
    return user
