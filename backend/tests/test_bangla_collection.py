from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.database.seed import seed_initial_data
from app.models.core import Domain, GrammaticalTag
from tests.test_rbac import make_user


def _seed_and_get_ids(db: Session) -> tuple[str, str]:
    seed_initial_data(db)
    domain = db.query(Domain).first()
    tag = db.query(GrammaticalTag).filter(GrammaticalTag.is_primary_stratum.is_(True)).first()
    return domain.id, tag.id


def _payload(text: str, domain_id: str, tag_id: str, **source_overrides) -> dict:
    src = {
        "source_name": "Prothom Alo",
        "source_type": "news",
        "source_url": "https://www.prothomalo.com/example",
        "permission_status": "verified_permission",
    }
    src.update(source_overrides)
    return {
        "sentence_text": text,
        "domain_id": domain_id,
        "primary_structure_id": tag_id,
        "source": src,
        "submit": True,
    }


def test_validation_rejects_empty_and_short_bangla(client: TestClient, db_session: Session) -> None:
    domain_id, tag_id = _seed_and_get_ids(db_session)
    _, headers = make_user(db_session, "c1@bdtms.org", "collector")

    r_empty = client.post("/api/v1/sentences", headers=headers, json=_payload("   ", domain_id, tag_id))
    assert r_empty.status_code == 422

    r_punct = client.post("/api/v1/sentences", headers=headers, json=_payload("। ? !", domain_id, tag_id))
    assert r_punct.status_code == 422

    r_short = client.post("/api/v1/sentences", headers=headers, json=_payload("আমি ভাত খাই।", domain_id, tag_id))
    assert r_short.status_code == 422


def test_nfc_normalization_and_exact_duplicate_blocked(client: TestClient, db_session: Session) -> None:
    domain_id, tag_id = _seed_and_get_ids(db_session)
    _, h1 = make_user(db_session, "c1@bdtms.org", "collector")
    _, h2 = make_user(db_session, "c2@bdtms.org", "collector")

    # NFC composed "রহিম আজ সকালে স্কুলে গিয়েছে।" (6 tokens)
    nfc_text = "রহিম আজ সকালে স্কুলে গিয়েছে।"
    # NFD-decomposed য় (\u09AF\u09BC)
    nfd_equiv = "রহিম আজ সকালে স্কুলে গি\u09af\u09bcেছে।"

    r1 = client.post("/api/v1/sentences", headers=h1, json=_payload(nfc_text, domain_id, tag_id))
    assert r1.status_code == 201
    assert r1.json()["word_count"] == 5
    assert r1.json()["length_category"] == "short"

    r2 = client.post("/api/v1/sentences", headers=h2, json=_payload(nfd_equiv, domain_id, tag_id))
    assert r2.status_code == 409


def test_fuzzy_duplicate_warns_without_blocking(client: TestClient, db_session: Session) -> None:
    domain_id, tag_id = _seed_and_get_ids(db_session)
    _, h1 = make_user(db_session, "c1@bdtms.org", "collector")

    s1 = "বাংলাদেশের রাজধানী ঢাকা একটি ঐতিহাসিক ও সুন্দর শহর।"
    s2 = "বাংলাদেশের রাজধানী ঢাকা একটি ঐতিহাসিক এবং সুন্দর শহর।"

    r1 = client.post("/api/v1/sentences", headers=h1, json=_payload(s1, domain_id, tag_id))
    assert r1.status_code == 201

    r2 = client.post("/api/v1/sentences", headers=h1, json=_payload(s2, domain_id, tag_id))
    assert r2.status_code == 201
    assert len(r2.json()["fuzzy_matches"]) == 1
    assert r2.json()["fuzzy_matches"][0]["similarity_score"] >= 85.0


def test_missing_source_and_unknown_license_flag(client: TestClient, db_session: Session) -> None:
    domain_id, tag_id = _seed_and_get_ids(db_session)
    _, h1 = make_user(db_session, "c1@bdtms.org", "collector")

    r_missing = client.post(
        "/api/v1/sentences",
        headers=h1,
        json=_payload(
            "আজ বিকেলে আমরা সবাই মাঠে ফুটবল খেলতে যাব।",
            domain_id,
            tag_id,
            source_url=None,
            bibliographic_ref=None,
        ),
    )
    assert r_missing.status_code == 422

    r_unknown = client.post(
        "/api/v1/sentences",
        headers=h1,
        json=_payload(
            "আজ বিকেলে আমরা সবাই মাঠে ফুটবল খেলতে যাব।",
            domain_id,
            tag_id,
            permission_status="unknown",
        ),
    )
    assert r_unknown.status_code == 201
    assert any("unknown" in w for w in r_unknown.json()["warnings"])


def test_collector_isolation_and_draft_edit(client: TestClient, db_session: Session) -> None:
    domain_id, tag_id = _seed_and_get_ids(db_session)
    _, h1 = make_user(db_session, "c1@bdtms.org", "collector")
    _, h2 = make_user(db_session, "c2@bdtms.org", "collector")

    payload = _payload("মেয়েটি প্রতিদিন সকালে বাগানে সুন্দর ফুল তুলে আনে।", domain_id, tag_id)
    payload["submit"] = False
    r1 = client.post("/api/v1/sentences", headers=h1, json=payload)
    assert r1.status_code == 201
    sid = r1.json()["id"]
    assert r1.json()["status"] == "draft"

    # Collector 2 cannot see or edit Collector 1's draft
    assert client.get("/api/v1/sentences", headers=h2).json() == []
    r_forbidden = client.patch(f"/api/v1/sentences/{sid}", headers=h2, json={"notes": "hijack"})
    assert r_forbidden.status_code == 403

    # Collector 1 can edit and submit their draft
    r_ok = client.patch(f"/api/v1/sentences/{sid}", headers=h1, json={"submit": True})
    assert r_ok.status_code == 200
    assert r_ok.json()["status"] == "submitted"
