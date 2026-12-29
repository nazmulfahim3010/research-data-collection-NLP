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
    full_name: str
    email: str
    role: str
    is_active: bool

    model_config = {"from_attributes": True}


class CreateUserIn(BaseModel):
    full_name: str
    email: EmailStr
    role: str = "collector"
    assigned_target: int = 333


class UpdateUserStatusIn(BaseModel):
    is_active: bool
    reason: str | None = None


class DevLoginIn(BaseModel):
    email: EmailStr


@router.get("/auth/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)) -> User:
    return current_user


@router.post("/auth/dev-login")
def dev_login(body: DevLoginIn, db: Session = Depends(get_db)) -> dict:
    if settings.app_env != "development":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Disabled outside development")
    user = db.query(User).filter(User.email == body.email).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is deactivated")
    token = create_access_token(user.id, user.email, user.role)
    return {"access_token": token, "token_type": "bearer", "user": UserOut.model_validate(user)}


@router.get("/admin/users", response_model=list[UserOut])
def list_users(
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> list[User]:
    return db.query(User).order_by(User.created_at.desc()).all()


@router.post("/admin/users", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(
    body: CreateUserIn,
    admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> User:
    if body.role not in {"admin", "collector", "annotator"}:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid role")
    if db.query(User).filter(User.email == body.email).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered")

    user = User(full_name=body.full_name, email=body.email, role=body.role, is_active=True)
    db.add(user)
    db.flush()

    if body.role == "collector":
        db.add(Collector(user_id=user.id, assigned_target=body.assigned_target, status="active"))

    record_change_log(
        db,
        user_id=admin.id,
        action_type="user_created",
        entity_type="user",
        entity_id=user.id,
        new_values={"email": user.email, "role": user.role},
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
