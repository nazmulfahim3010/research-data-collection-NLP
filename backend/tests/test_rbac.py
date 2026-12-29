from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.core import Collector, User
from app.permissions.auth import create_access_token


def make_user(db: Session, email: str, role: str, is_active: bool = True) -> tuple[User, dict[str, str]]:
    user = User(full_name=email.split("@")[0], email=email, role=role, is_active=is_active)
    db.add(user)
    db.flush()
    if role == "collector":
        db.add(Collector(user_id=user.id, assigned_target=333, status="active" if is_active else "inactive"))
    db.commit()
    db.refresh(user)
    token = create_access_token(user.id, user.email, user.role)
    return user, {"Authorization": f"Bearer {token}"}


def test_unauthenticated_denied(client: TestClient) -> None:
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/admin/users").status_code == 401


def test_inactive_user_denied(client: TestClient, db_session: Session) -> None:
    _, headers = make_user(db_session, "inactive@bdtms.org", "collector", is_active=False)
    resp = client.get("/api/v1/auth/me", headers=headers)
    assert resp.status_code == 403


def test_collector_cannot_access_admin_api(client: TestClient, db_session: Session) -> None:
    _, collector_headers = make_user(db_session, "c1@bdtms.org", "collector")
    resp = client.get("/api/v1/admin/users", headers=collector_headers)
    assert resp.status_code == 403

    create_resp = client.post(
        "/api/v1/admin/users",
        headers=collector_headers,
        json={"full_name": "Evil", "email": "evil@bdtms.org", "role": "admin"},
    )
    assert create_resp.status_code == 403


def test_admin_creates_and_deactivates_collector(client: TestClient, db_session: Session) -> None:
    _, admin_headers = make_user(db_session, "admin@bdtms.org", "admin")
    resp = client.post(
        "/api/v1/admin/users",
        headers=admin_headers,
        json={"full_name": "Collector 01", "email": "c01@bdtms.org", "role": "collector", "assigned_target": 333},
    )
    assert resp.status_code == 201
    user_id = resp.json()["id"]

    deact = client.patch(
        f"/api/v1/admin/users/{user_id}/status",
        headers=admin_headers,
        json={"is_active": False, "reason": "Leave of absence"},
    )
    assert deact.status_code == 200
    assert deact.json()["is_active"] is False

    token = create_access_token(user_id, "c01@bdtms.org", "collector")
    me_resp = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_resp.status_code == 403


def test_username_only_login_and_superuser_multi_workspace(client: TestClient, db_session: Session) -> None:
    # Create super-user nazmulfahim3010 with admin role + collector profile (no email needed)
    su = User(username="nazmulfahim3010", full_name="Nazmul Fahim", email=None, role="admin", is_active=True)
    db_session.add(su)
    db_session.flush()
    db_session.add(Collector(user_id=su.id, assigned_target=333, status="active"))
    db_session.commit()

    login_resp = client.post("/api/v1/auth/login", json={"username": "nazmulfahim3010"})
    assert login_resp.status_code == 200
    headers = {"Authorization": f"Bearer {login_resp.json()['access_token']}"}

    # Can access Admin, Collector, and Annotator endpoints
    assert client.get("/api/v1/admin/users", headers=headers).status_code == 200
    assert client.get("/api/v1/sentences", headers=headers).status_code == 200
    assert client.get("/api/v1/annotations/assigned", headers=headers).status_code == 200


def test_collector_with_annotator_access_thasfiya(client: TestClient, db_session: Session) -> None:
    u = User(username="Thasfiya2202", full_name="Thasfiya", email=None, role="collector", can_annotate=True, is_active=True)
    db_session.add(u)
    db_session.flush()
    db_session.add(Collector(user_id=u.id, assigned_target=333, status="active"))
    db_session.commit()

    login_resp = client.post("/api/v1/auth/login", json={"username": "Thasfiya2202"})
    assert login_resp.status_code == 200
    assert login_resp.json()["user"]["can_annotate"] is True
    headers = {"Authorization": f"Bearer {login_resp.json()['access_token']}"}

    # Can access Collector & Annotator endpoints, but NOT Admin endpoints
    assert client.get("/api/v1/sentences", headers=headers).status_code == 200
    assert client.get("/api/v1/annotations/assigned", headers=headers).status_code == 200
    assert client.get("/api/v1/admin/users", headers=headers).status_code == 403
