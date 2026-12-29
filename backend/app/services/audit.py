from sqlalchemy.orm import Session

from app.models.core import ChangeLog


def record_change_log(
    db: Session,
    *,
    user_id: str | None,
    action_type: str,
    entity_type: str,
    entity_id: str,
    previous_values: dict | None = None,
    new_values: dict | None = None,
    reason: str | None = None,
) -> ChangeLog:
    entry = ChangeLog(
        user_id=user_id,
        action_type=action_type,
        entity_type=entity_type,
        entity_id=entity_id,
        previous_values=previous_values,
        new_values=new_values,
        reason=reason,
    )
    db.add(entry)
    return entry
