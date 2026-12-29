from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from tests.test_bangla_collection import _payload, _seed_and_get_ids
from tests.test_rbac import make_user


def test_conllu_validator_catches_errors(client: TestClient, db_session: Session) -> None:
    _, admin_h = make_user(db_session, "admin@bdtms.org", "admin")

    # Self-head + cycle + multiple roots + invalid columns
    bad_cols = "1\tআমি\tআমি\tPRON\t_\n"
    r1 = client.post("/api/v1/conllu/validate", headers=admin_h, json={"conllu_text": bad_cols})
    assert r1.status_code == 200
    assert r1.json()["is_valid"] is False
    assert r1.json()["issues"][0]["error_type"] == "invalid_column_count"

    self_head_and_no_root = (
        "1\tআমি\tআমি\tPRON\t_\t_\t1\tnsubj\t_\t_\n"
        "2\tযাই\tযাওয়া\tVERB\t_\t_\t1\troot\t_\t_\n\n"
    )
    r2 = client.post("/api/v1/conllu/validate", headers=admin_h, json={"conllu_text": self_head_and_no_root})
    assert r2.status_code == 200
    assert r2.json()["is_valid"] is False
    err_types = {i["error_type"] for i in r2.json()["issues"]}
    assert "self_head" in err_types
    assert "root_count" in err_types

    valid_conllu = (
        "1\tআমি\tআমি\tPRON\t_\t_\t2\tnsubj\t_\t_\n"
        "2\tযাই\tযাওয়া\tVERB\t_\t_\t0\troot\t_\t_\n\n"
    )
    r3 = client.post("/api/v1/conllu/validate", headers=admin_h, json={"conllu_text": valid_conllu})
    assert r3.status_code == 200
    assert r3.json()["is_valid"] is True


def test_blind_annotation_gold_approval_and_export(client: TestClient, db_session: Session) -> None:
    domain_id, tag_id = _seed_and_get_ids(db_session)
    _, admin_h = make_user(db_session, "admin@bdtms.org", "admin")
    _, col_h = make_user(db_session, "c1@bdtms.org", "collector")
    a1, a1_h = make_user(db_session, "a1@bdtms.org", "annotator")
    a2, a2_h = make_user(db_session, "a2@bdtms.org", "annotator")

    # Submit and approve a sentence (verified_permission)
    s_resp = client.post(
        "/api/v1/sentences",
        headers=col_h,
        json=_payload("রহিম আজ সকালে স্কুলে গিয়েছে।", domain_id, tag_id),
    )
    sid = s_resp.json()["id"]
    client.post(f"/api/v1/admin/reviews/{sid}", headers=admin_h, json={"decision": "approve"})

    # Also submit an unverified-rights approved sentence to verify public export excludes it
    s_unver = client.post(
        "/api/v1/sentences",
        headers=col_h,
        json=_payload("মেয়েটি প্রতিদিন সকালে বাগানে ফুল তুলে আনে।", domain_id, tag_id, permission_status="unknown"),
    ).json()["id"]
    client.post(f"/api/v1/admin/reviews/{s_unver}", headers=admin_h, json={"decision": "approve"})

    tokens = [
        {"token_id": "1", "form": "রহিম", "lemma": "রহিম", "upos": "PROPN", "head": "5", "deprel": "nsubj"},
        {"token_id": "2", "form": "আজ", "lemma": "আজ", "upos": "ADV", "head": "5", "deprel": "advmod"},
        {"token_id": "3", "form": "সকালে", "lemma": "সকাল", "upos": "NOUN", "head": "5", "deprel": "obl"},
        {"token_id": "4", "form": "স্কুলে", "lemma": "স্কুল", "upos": "NOUN", "head": "5", "deprel": "obl"},
        {"token_id": "5", "form": "গিয়েছে", "lemma": "যাওয়া", "upos": "VERB", "head": "0", "deprel": "root"},
    ]

    # Annotator 1 submits
    ann1 = client.post("/api/v1/annotations", headers=a1_h, json={"sentence_id": sid, "tokens": tokens, "submit": True})
    assert ann1.status_code == 201
    ann1_id = ann1.json()["id"]

    # Annotator 2 hasn't submitted yet -> cannot see Annotator 1's work
    assert client.get(f"/api/v1/annotations/sentence/{sid}", headers=a2_h).json() == []

    # Annotator 2 submits -> now sees both & agreement is 1.0
    client.post("/api/v1/annotations", headers=a2_h, json={"sentence_id": sid, "tokens": tokens, "submit": True})
    assert len(client.get(f"/api/v1/annotations/sentence/{sid}", headers=a2_h).json()) == 2
    agr = client.get(f"/api/v1/annotations/agreement/{sid}", headers=admin_h).json()
    assert agr["uas"] == 1.0 and agr["las"] == 1.0

    # Before gold approval, CoNLL-U export has 0 trees
    assert client.post("/api/v1/exports/conllu", headers=admin_h).text == ""

    # Gold approve ann1 -> CoNLL-U and CSV public exports succeed
    assert client.post(f"/api/v1/annotations/{ann1_id}/gold-approve", headers=admin_h, json={"notes": "Gold"}).status_code == 200
    conllu_out = client.post("/api/v1/exports/conllu", headers=admin_h).text
    assert f"# sent_id = {sid}" in conllu_out

    csv_out = client.post("/api/v1/exports/csv?public_release_only=true", headers=admin_h).text
    assert sid in csv_out
    assert s_unver not in csv_out
