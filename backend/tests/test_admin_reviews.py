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


def test_admin_final_dataset_returns_approved_metadata_and_contributors(client: TestClient, db_session: Session) -> None:
    domain_id, tag_id = _seed_and_get_ids(db_session)
    _, admin_h = make_user(db_session, "admin@bdtms.org", "admin")
    owner_u, owner_h = make_user(db_session, "nazmulfahim3010@bdtms.org", "admin")
    owner_u.username = "nazmulfahim3010"
    db_session.commit()
    _, col_h = make_user(db_session, "c1@bdtms.org", "collector")

    # Non-owner (including regular admin and collector) cannot access final dataset endpoint
    assert client.get("/api/v1/admin/final-dataset", headers=col_h).status_code == 403
    assert client.get("/api/v1/admin/final-dataset", headers=admin_h).status_code == 403

    # Create one approved and one unapproved sentence
    s_app = client.post(
        "/api/v1/sentences",
        headers=col_h,
        json=_payload("শিক্ষকরা প্রতিদিন শিক্ষার্থীদের নতুন পাঠদান করেন।", domain_id, tag_id),
    ).json()["id"]
    client.post(
        "/api/v1/sentences",
        headers=col_h,
        json=_payload("রহিম আজ সকালে বিদ্যালয়ে গিয়েছিল।", domain_id, tag_id),
    )

    client.post(
        f"/api/v1/admin/reviews/{s_app}",
        headers=admin_h,
        json={"decision": "approve", "reason": "Verified for final corpus"},
    )

    res = client.get("/api/v1/admin/final-dataset", headers=owner_h)
    assert res.status_code == 200
    rows = res.json()
    assert len(rows) == 1
    row = rows[0]
    assert row["id"] == s_app
    assert row["submitted_by"] == "c1"
    assert row["submitted_by_role"] == "collector"
    assert row["approved_by"] == "admin"
    assert row["approval_reason"] == "Verified for final corpus"
    assert row["domain_name"] is not None
    assert row["primary_structure_name"] is not None
    assert row["source"]["source_name"] == "Prothom Alo"

    # Owner can edit without reason
    edit_res = client.patch(
        f"/api/v1/admin/final-dataset/{s_app}",
        headers=owner_h,
        json={
            "sentence_text": "শিক্ষকরা প্রতিদিন শিক্ষার্থীদের সুন্দরভাবে পাঠদান করেন।",
            "source_name": "Updated Owner Source",
        },
    )
    assert edit_res.status_code == 200
    assert edit_res.json()["sentence_text"] == "শিক্ষকরা প্রতিদিন শিক্ষার্থীদের সুন্দরভাবে পাঠদান করেন।"

    # Non-owner cannot delete
    assert client.delete(f"/api/v1/admin/final-dataset/{s_app}", headers=admin_h).status_code == 403

    # Owner can delete without reason
    del_res = client.delete(f"/api/v1/admin/final-dataset/{s_app}", headers=owner_h)
    assert del_res.status_code == 200
    assert del_res.json()["deleted"] is True
    assert client.get("/api/v1/admin/final-dataset", headers=owner_h).json() == []


def test_admin_bulk_approve_and_reject_with_reason(client: TestClient, db_session: Session) -> None:
    domain_id, tag_id = _seed_and_get_ids(db_session)
    _, admin_h = make_user(db_session, "admin@bdtms.org", "admin")
    _, col_h = make_user(db_session, "c1@bdtms.org", "collector")

    s1 = client.post(
        "/api/v1/sentences",
        headers=col_h,
        json=_payload("শিক্ষকরা প্রতিদিন শিক্ষার্থীদের নতুন পাঠদান করেন।", domain_id, tag_id),
    ).json()["id"]
    s2 = client.post(
        "/api/v1/sentences",
        headers=col_h,
        json=_payload("রহিম আজ সকালে বিদ্যালয়ে গিয়েছিল।", domain_id, tag_id),
    ).json()["id"]
    s3 = client.post(
        "/api/v1/sentences",
        headers=col_h,
        json=_payload("মেয়েটি প্রতিদিন সকালে বাগানে সুন্দর ফুল তুলে আনে।", domain_id, tag_id),
    ).json()["id"]

    # Non-admin denied
    assert client.post("/api/v1/admin/reviews/bulk", headers=col_h, json={"sentence_ids": [s1], "decision": "approve"}).status_code == 403

    # Bulk reject without reason fails
    no_reason = client.post(
        "/api/v1/admin/reviews/bulk",
        headers=admin_h,
        json={"sentence_ids": [s1, s2], "decision": "reject"},
    )
    assert no_reason.status_code == 422

    # Bulk approve s1 and s2
    bulk_app = client.post(
        "/api/v1/admin/reviews/bulk",
        headers=admin_h,
        json={"sentence_ids": [s1, s2], "decision": "approve", "reason": "Batch verified"},
    )
    assert bulk_app.status_code == 200
    assert bulk_app.json()["updated_count"] == 2
    assert db_session.query(Sentence).filter(Sentence.id == s1).first().status == "approved"
    assert db_session.query(Sentence).filter(Sentence.id == s2).first().status == "approved"

    # Bulk reject s3 with reason
    bulk_rej = client.post(
        "/api/v1/admin/reviews/bulk",
        headers=admin_h,
        json={"sentence_ids": [s3], "decision": "reject", "reason": "Off-topic test data"},
    )
    assert bulk_rej.status_code == 200
    assert db_session.query(Sentence).filter(Sentence.id == s3).first().status == "rejected"


def test_collector_revision_updates_full_content_and_metadata(client: TestClient, db_session: Session) -> None:
    domain_id, tag_id = _seed_and_get_ids(db_session)
    alt_dom = Domain(name="Literature Revision", slug="lit-revision", target_count=100)
    alt_tag = GrammaticalTag(name="Passive Revision", slug="passive-revision", is_primary_stratum=True, target_count=50)
    db_session.add_all([alt_dom, alt_tag])
    db_session.commit()

    _, admin_h = make_user(db_session, "admin@bdtms.org", "admin")
    _, col_h = make_user(db_session, "c1@bdtms.org", "collector")

    sub = client.post(
        "/api/v1/sentences",
        headers=col_h,
        json=_payload("শিক্ষকরা প্রতিদিন শিক্ষার্থীদের নতুন পাঠদান করেন।", domain_id, tag_id),
    ).json()
    sid = sub["id"]

    client.post(
        f"/api/v1/admin/reviews/{sid}",
        headers=admin_h,
        json={"decision": "request_revision", "reason": "Fix source and domain"},
    )

    patch = client.patch(
        f"/api/v1/sentences/{sid}",
        headers=col_h,
        json={
            "sentence_text": "শিক্ষকরা প্রতিদিন শিক্ষার্থীদের মনোযোগ দিয়ে নতুন পাঠদান করেন।",
            "domain_id": alt_dom.id,
            "primary_structure_id": alt_tag.id,
            "notes": "Updated by contributor",
            "source": {
                "source_name": "Updated Source",
                "source_type": "book",
                "bibliographic_ref": "Chapter 3",
                "permission_status": "verified_permission",
            },
            "submit": True,
        },
    )
    assert patch.status_code == 200
    data = patch.json()
    assert data["status"] == "submitted"
    assert data["domain_id"] == alt_dom.id
    assert data["primary_structure_id"] == alt_tag.id
    assert data["notes"] == "Updated by contributor"
    assert data["source"]["source_name"] == "Updated Source"
    assert data["source"]["source_type"] == "book"
    assert data["source"]["permission_status"] == "verified_permission"


def test_user_heartbeat_tracks_active_working_time(client: TestClient, db_session: Session) -> None:
    _, admin_h = make_user(db_session, "admin@bdtms.org", "admin")
    _, col_h = make_user(db_session, "c1@bdtms.org", "collector")

    hb1 = client.post("/api/v1/auth/heartbeat", headers=col_h, json={"seconds": 30})
    assert hb1.status_code == 200
    assert hb1.json()["active_seconds"] == 30

    # Clamped at max 120s per heartbeat
    hb2 = client.post("/api/v1/auth/heartbeat", headers=col_h, json={"seconds": 999})
    assert hb2.status_code == 200
    assert hb2.json()["active_seconds"] == 150

    summary = client.get("/api/v1/analytics/summary", headers=admin_h).json()
    prog = {p["collector_name"]: p for p in summary["collector_progress"]}
    assert prog["c1"]["active_seconds"] == 150
    assert prog["c1"]["is_working_now"] is True
    assert prog["c1"]["last_seen_at"] is not None

    users = {u["full_name"]: u for u in client.get("/api/v1/admin/users", headers=admin_h).json()}
    assert users["c1"]["active_seconds"] == 150
    assert users["c1"]["last_seen_at"] is not None


def test_public_stats_returns_only_non_private_aggregates(client: TestClient, db_session: Session) -> None:
    domain_id, tag_id = _seed_and_get_ids(db_session)
    _, admin_h = make_user(db_session, "admin@bdtms.org", "admin")
    _, col_h = make_user(db_session, "c1@bdtms.org", "collector")

    s1 = client.post(
        "/api/v1/sentences",
        headers=col_h,
        json=_payload("শিক্ষকরা প্রতিদিন শিক্ষার্থীদের নতুন পাঠদান করেন।", domain_id, tag_id),
    ).json()["id"]
    client.post(f"/api/v1/admin/reviews/{s1}", headers=admin_h, json={"decision": "approve"})

    # No auth header required
    res = client.get("/api/v1/public/stats")
    assert res.status_code == 200
    data = res.json()
    assert data["total_approved"] == 1
    assert data["total_submitted"] == 1
    assert "domain_distribution" in data
    assert "strata_distribution" in data
    # Must not expose private contributor names or raw sentence text
    raw = str(data)
    assert "c1@bdtms.org" not in raw
    assert "শিক্ষকরা" not in raw


def test_list_sentences_returns_only_own_submissions_for_admin_too(client: TestClient, db_session: Session) -> None:
    domain_id, tag_id = _seed_and_get_ids(db_session)
    _, admin_h = make_user(db_session, "admin@bdtms.org", "admin")
    _, col_h = make_user(db_session, "c1@bdtms.org", "collector")

    # Collector submits a sentence
    client.post(
        "/api/v1/sentences",
        headers=col_h,
        json=_payload("শিক্ষকরা প্রতিদিন শিক্ষার্থীদের নতুন পাঠদান করেন।", domain_id, tag_id),
    )

    # Admin should NOT see collector's sentence in GET /api/v1/sentences (My Submissions)
    assert client.get("/api/v1/sentences", headers=admin_h).json() == []


def test_contributor_notification_center_lists_reviews_and_marks_read(client: TestClient, db_session: Session) -> None:
    domain_id, tag_id = _seed_and_get_ids(db_session)
    _, admin_h = make_user(db_session, "admin@bdtms.org", "admin")
    _, c1_h = make_user(db_session, "c1@bdtms.org", "collector")
    _, c2_h = make_user(db_session, "c2@bdtms.org", "collector")

    s1 = client.post(
        "/api/v1/sentences",
        headers=c1_h,
        json=_payload("শিক্ষকরা প্রতিদিন শিক্ষার্থীদের নতুন পাঠদান করেন।", domain_id, tag_id),
    ).json()["id"]

    client.post(
        f"/api/v1/admin/reviews/{s1}",
        headers=admin_h,
        json={"decision": "request_revision", "reason": "Fix source URL"},
    )

    # c1 sees unread revision notification; c2 sees nothing
    n1 = client.get("/api/v1/sentences/notifications", headers=c1_h)
    assert n1.status_code == 200
    d1 = n1.json()
    assert d1["unread_count"] == 1
    assert d1["items"][0]["decision"] == "request_revision"
    assert d1["items"][0]["review_reason"] == "Fix source URL"
    assert d1["items"][0]["reviewer_name"] == "admin"

    assert client.get("/api/v1/sentences/notifications", headers=c2_h).json()["unread_count"] == 0

    # Mark all read clears unread count
    mark = client.post("/api/v1/sentences/notifications/read", headers=c1_h)
    assert mark.status_code == 200
    assert mark.json()["unread_count"] == 0
    assert client.get("/api/v1/sentences/notifications", headers=c1_h).json()["unread_count"] == 0


def test_personal_progress_tracks_clean_modified_revision_and_pending(client: TestClient, db_session: Session) -> None:
    domain_id, tag_id = _seed_and_get_ids(db_session)
    _, admin_h = make_user(db_session, "admin@bdtms.org", "admin")
    _, c1_h = make_user(db_session, "c1@bdtms.org", "collector")

    # 1. Clean approved
    s1 = client.post("/api/v1/sentences", headers=c1_h, json=_payload("শিক্ষকরা প্রতিদিন শিক্ষার্থীদের নতুন পাঠদান করেন।", domain_id, tag_id)).json()["id"]
    client.post(f"/api/v1/admin/reviews/{s1}", headers=admin_h, json={"decision": "approve"})

    # 2. Modified by reviewer & approved
    s2 = client.post("/api/v1/sentences", headers=c1_h, json=_payload("রহিম আজ সকালে বিদ্যালয়ে গিয়েছিল।", domain_id, tag_id)).json()["id"]
    client.post(
        f"/api/v1/admin/reviews/{s2}",
        headers=admin_h,
        json={"decision": "approve", "edited_text": "রহিম আজ সকালে দ্রুত বিদ্যালয়ে গিয়েছিল।", "reason": "Added missing word"},
    )

    # 3. Needs modification (revision_requested)
    s3 = client.post("/api/v1/sentences", headers=c1_h, json=_payload("মেয়েটি প্রতিদিন সকালে বাগানে সুন্দর ফুল তুলে আনে।", domain_id, tag_id)).json()["id"]
    client.post(f"/api/v1/admin/reviews/{s3}", headers=admin_h, json={"decision": "request_revision", "reason": "Fix source"})

    # 4. Pending
    client.post("/api/v1/sentences", headers=c1_h, json=_payload("আমি প্রতিদিন সকালে বাংলা বই পড়ি এবং লিখি।", domain_id, tag_id))

    prog = client.get("/api/v1/sentences/personal-progress", headers=c1_h)
    assert prog.status_code == 200
    d = prog.json()
    assert d["total_submitted"] == 4
    assert d["approved_clean_count"] == 1
    assert d["modified_by_reviewer_count"] == 1
    assert d["needs_modification_count"] == 1
    assert d["pending_count"] == 1
    assert d["right_pct"] == 25.0
    assert d["accuracy_of_reviewed_pct"] == 33.3
