from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from tests.test_bangla_collection import _payload, _seed_and_get_ids
from tests.test_rbac import make_user


def test_admin_review_approve_and_revision_reason_required(client: TestClient, db_session: Session) -> None:
    domain_id, tag_id = _seed_and_get_ids(db_session)
    _, admin_h = make_user(db_session, "admin@bdtms.org", "admin")
    _, col_h = make_user(db_session, "c1@bdtms.org", "collector")

    sub = client.post(
        "/api/v1/sentences",
        headers=col_h,
        json=_payload("শিক্ষকরা প্রতিদিন শিক্ষার্থীদের নতুন পাঠদান করেন।", domain_id, tag_id),
    )
    assert sub.status_code == 201
    sid = sub.json()["id"]

    # Revision without reason must fail
    r_no_reason = client.post(
        f"/api/v1/admin/reviews/{sid}",
        headers=admin_h,
        json={"decision": "request_revision"},
    )
    assert r_no_reason.status_code == 422

    # Approve succeeds and updates analytics + audit log
    r_app = client.post(
        f"/api/v1/admin/reviews/{sid}",
        headers=admin_h,
        json={"decision": "approve", "reason": "Clean Bangla sentence"},
    )
    assert r_app.status_code == 200
    assert r_app.json()["status"] == "approved"

    stats = client.get("/api/v1/analytics/summary", headers=admin_h).json()
    assert stats["total_approved"] == 1
    assert stats["total_submitted"] == 1

    logs = client.get("/api/v1/admin/audit-logs", headers=admin_h).json()
    assert any(l["action_type"] == "sentence_approve" and l["entity_id"] == sid for l in logs)


def test_collector_progress_visible_to_admin_and_collectors(client: TestClient, db_session: Session) -> None:
    domain_id, tag_id = _seed_and_get_ids(db_session)
    _, admin_h = make_user(db_session, "admin@bdtms.org", "admin")
    _, c1_h = make_user(db_session, "c1@bdtms.org", "collector")
    _, c2_h = make_user(db_session, "c2@bdtms.org", "collector")

    s1 = client.post(
        "/api/v1/sentences",
        headers=c1_h,
        json=_payload("রহিম আজ সকালে স্কুলে গিয়েছে।", domain_id, tag_id),
    ).json()["id"]
    client.post(f"/api/v1/admin/reviews/{s1}", headers=admin_h, json={"decision": "approve"})

    client.post(
        "/api/v1/sentences",
        headers=c2_h,
        json=_payload("মেয়েটি প্রতিদিন সকালে বাগানে সুন্দর ফুল তুলে আনে।", domain_id, tag_id),
    )

    # Both admin and collector c2 can see collector progress comparison
    for headers in (admin_h, c2_h):
        summary = client.get("/api/v1/analytics/summary", headers=headers).json()
        prog = {p["collector_name"]: p for p in summary["collector_progress"]}
        assert prog["c1"]["total_approved"] == 1
        assert prog["c1"]["active_days"] == 1
        assert prog["c1"]["last_activity_at"] is not None
        assert prog["c2"]["total_submitted"] == 1
        assert prog["c2"]["total_approved"] == 0
