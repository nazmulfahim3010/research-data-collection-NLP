from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.core import Domain, GrammaticalTag, Sentence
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

    # Both admin and collector c2 can see collector + admin progress comparison
    for headers in (admin_h, c2_h):
        summary = client.get("/api/v1/analytics/summary", headers=headers).json()
        prog = {p["collector_name"]: p for p in summary["collector_progress"]}
        assert "admin" in prog
        assert prog["c1"]["total_approved"] == 1
        assert prog["c1"]["active_days"] == 1
        assert prog["c1"]["last_activity_at"] is not None
        assert prog["c2"]["total_submitted"] == 1
        assert prog["c2"]["total_approved"] == 0


def test_full_revision_and_admin_edit_workflow(client: TestClient, db_session: Session) -> None:
    domain_id, tag_id = _seed_and_get_ids(db_session)
    _, admin_h = make_user(db_session, "admin@bdtms.org", "admin")
    _, col_h = make_user(db_session, "c1@bdtms.org", "collector")

    sub = client.post(
        "/api/v1/sentences",
        headers=col_h,
        json=_payload("শিক্ষকরা প্রতিদিন শিক্ষার্থীদের নতুন পাঠদান করেন।", domain_id, tag_id),
    )
    sid = sub.json()["id"]

    # 1. Admin requests revision with reason
    rev = client.post(
        f"/api/v1/admin/reviews/{sid}",
        headers=admin_h,
        json={"decision": "request_revision", "reason": "Add clearer punctuation"},
    )
    assert rev.status_code == 200
    assert rev.json()["status"] == "revision_requested"

    # 2. Contributer sees latest_review_reason and resubmits edited text
    mine = client.get("/api/v1/sentences", headers=col_h).json()
    assert mine[0]["latest_review_reason"] == "Add clearer punctuation"
    resub = client.patch(
        f"/api/v1/sentences/{sid}",
        headers=col_h,
        json={"sentence_text": "শিক্ষকরা প্রতিদিন শিক্ষার্থীদের নতুন ও সুন্দর পাঠদান করেন।", "submit": True},
    )
    assert resub.status_code == 200
    assert resub.json()["status"] == "submitted"

    # 3. Queue shows submitted_by and Admin edits sentence + sentence type + domain + source & approves
    q = client.get("/api/v1/admin/reviews/queue?status_filter=submitted", headers=admin_h).json()
    assert q[0]["submitted_by"] == "c1"
    alt_tag = db_session.query(GrammaticalTag).filter(GrammaticalTag.is_primary_stratum.is_(True), GrammaticalTag.id != tag_id).first()
    alt_dom = db_session.query(Domain).filter(Domain.id != domain_id).first()

    adm_edit = client.post(
        f"/api/v1/admin/reviews/{sid}",
        headers=admin_h,
        json={
            "decision": "approve",
            "edited_text": "শিক্ষকরা প্রতিদিন শিক্ষার্থীদের মনোযোগ দিয়ে পাঠদান করেন।",
            "edited_primary_structure_id": alt_tag.id,
            "edited_domain_id": alt_dom.id,
            "edited_source_name": "Updated Newspaper",
            "edited_permission_status": "verified_open_license",
            "reason": "Minor phrasing, domain, and sentence type cleanup by admin",
        },
    )
    assert adm_edit.status_code == 200
    assert adm_edit.json()["status"] == "approved"
    updated_sent = db_session.query(Sentence).filter(Sentence.id == sid).first()
    assert updated_sent.primary_structure_id == alt_tag.id
    assert updated_sent.domain_id == alt_dom.id
    assert updated_sent.source.source_name == "Updated Newspaper"
    assert updated_sent.source.permission_status == "verified_open_license"

    # 4. Admin progress includes reviews_done >= 2
    adm_summary = client.get("/api/v1/analytics/summary", headers=admin_h).json()
    assert len(adm_summary["admin_progress"]) == 1
    assert adm_summary["admin_progress"][0]["total_reviews_done"] >= 2
