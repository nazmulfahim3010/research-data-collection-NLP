from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.core import Sentence
from app.services.segmentation import segment_bangla_paragraph
from tests.test_bangla_collection import _payload, _seed_and_get_ids
from tests.test_rbac import make_user


def test_bangla_segmentation_cases() -> None:
    # Bangla full stop (।), question mark (?), exclamation (!), commas inside sentences
    para = (
        "রহিম, করিম এবং সাদিয়া আজ সকালে একসাথে স্কুলে গিয়েছে। "
        "তুমি কি জানো, তারা কখন বাড়ি ফিরবে? "
        "কী চমৎকার আবহাওয়া আজ!"
    )
    segs = segment_bangla_paragraph(para)
    assert segs == [
        "রহিম, করিম এবং সাদিয়া আজ সকালে একসাথে স্কুলে গিয়েছে।",
        "তুমি কি জানো, তারা কখন বাড়ি ফিরবে?",
        "কী চমৎকার আবহাওয়া আজ!",
    ]

    # Line breaks and quoted sentences
    quoted_and_lines = (
        'শিক্ষক বললেন, "তোমরা প্রতিদিন নিয়মিত পড়াশোনা করবে।"\n'
        "ছাত্ররা মনোযোগ দিয়ে তাঁর কথা শুনল।\n\n"
    )
    segs_q = segment_bangla_paragraph(quoted_and_lines)
    assert segs_q == [
        'শিক্ষক বললেন, "তোমরা প্রতিদিন নিয়মিত পড়াশোনা করবে।"',
        "ছাত্ররা মনোযোগ দিয়ে তাঁর কথা শুনল।",
    ]

    # Empty & single-sentence paragraphs
    assert segment_bangla_paragraph("   \n  ") == []
    assert segment_bangla_paragraph("একটি মাত্র সুন্দর বাংলা বাক্য এখানে আছে।") == [
        "একটি মাত্র সুন্দর বাংলা বাক্য এখানে আছে।"
    ]


def test_batch_analyze_mixed_valid_invalid_duplicates_and_nfc(client: TestClient, db_session: Session) -> None:
    domain_id, tag_id = _seed_and_get_ids(db_session)
    _, h = make_user(db_session, "c1@bdtms.org", "collector")

    # Pre-existing DB sentence (NFC)
    existing = "বাংলাদেশের রাজধানী ঢাকা একটি ঐতিহাসিক ও সুন্দর শহর।"
    assert client.post("/api/v1/sentences", headers=h, json=_payload(existing, domain_id, tag_id)).status_code == 201

    # Paragraph has:
    # 1. NFD-equivalent of existing DB sentence -> DB exact duplicate
    # 2. Short sentence (<5 tokens) -> invalid
    # 3. Valid sentence
    # 4. Intra-batch duplicate of #3
    para = (
        "বাংলাদেশের রাজধানী ঢাকা একটি ঐতিহাসিক ও সুন্দর শহর।\n"
        "ছোট বাক্য।\n"
        "আজ বিকেলে আমরা সবাই মাঠে ফুটবল খেলতে যাব।\n"
        "আজ বিকেলে আমরা সবাই মাঠে ফুটবল খেলতে যাব।"
    )
    resp = client.post("/api/v1/batches/analyze", headers=h, json={"paragraph": para})
    assert resp.status_code == 200
    data = resp.json()
    assert data["total_extracted"] == 4
    assert data["summary"]["valid_count"] == 1
    assert data["summary"]["invalid_count"] == 3
    assert data["summary"]["exact_duplicate_count"] == 2
    assert data["items"][0]["exact_duplicate_id"] is not None
    assert data["items"][1]["is_valid"] is False
    assert data["items"][2]["is_valid"] is True
    assert data["items"][3]["intra_batch_duplicate_of"] == 3

    # Manual editing re-validation via sentences_override
    edited = client.post(
        "/api/v1/batches/analyze",
        headers=h,
        json={
            "paragraph": para,
            "sentences_override": ["মেয়েটি প্রতিদিন সকালে বাগানে সুন্দর ফুল তুলে আনে।"],
        },
    )
    assert edited.status_code == 200
    assert edited.json()["summary"]["valid_count"] == 1


def test_batch_submit_partial_selection_retry_and_history(client: TestClient, db_session: Session) -> None:
    domain_id, tag_id = _seed_and_get_ids(db_session)
    _, h = make_user(db_session, "c1@bdtms.org", "collector")
    _, h2 = make_user(db_session, "c2@bdtms.org", "collector")

    para = (
        "মেয়েটি প্রতিদিন সকালে বাগানে সুন্দর ফুল তুলে আনে। "
        "ছোট বাক্য। "
        "কৃষকরা ভোরবেলা থেকে মাঠে কঠোর পরিশ্রম করেন।"
    )
    submit_payload = {
        "idempotency_key": "batch-key-001",
        "original_paragraph": para,
        "total_extracted": 3,
        "domain_id": domain_id,
        "source": {
            "source_name": "Daily Ittefaq",
            "source_type": "news",
            "source_url": "https://ittefaq.com.bd/example",
            "permission_status": "verified_permission",
        },
        "sentences": [
            {"sentence_index": 1, "sentence_text": "মেয়েটি প্রতিদিন সকালে বাগানে সুন্দর ফুল তুলে আনে।", "primary_structure_id": tag_id},
            {"sentence_index": 2, "sentence_text": "ছোট বাক্য।", "primary_structure_id": tag_id},
            {
                "sentence_index": 3,
                "sentence_text": "কৃষকরা ভোরবেলা থেকে মাঠে কঠোর পরিশ্রম করেন।",
                "primary_structure_id": tag_id,
                "source_override": {
                    "source_name": "Print Book",
                    "source_type": "book",
                    "bibliographic_ref": "Rahman 2024, p. 12",
                    "permission_status": "verified_open_license",
                },
            },
        ],
    }

    r1 = client.post("/api/v1/batches/submit", headers=h, json=submit_payload)
    assert r1.status_code == 201
    assert r1.json()["idempotent_replay"] is False
    assert r1.json()["saved_count"] == 2
    assert len(r1.json()["skipped"]) == 1
    batch_id = r1.json()["batch_id"]

    # Retried batch submission does not create duplicate records
    r2 = client.post("/api/v1/batches/submit", headers=h, json=submit_payload)
    assert r2.status_code == 201
    assert r2.json()["idempotent_replay"] is True
    assert db_session.query(Sentence).filter(Sentence.batch_id == batch_id).count() == 2

    # Batch history available to owning collector, hidden from other collector
    hist = client.get("/api/v1/batches", headers=h).json()
    assert len(hist) == 1
    assert hist[0]["total_extracted"] == 3
    assert hist[0]["total_submitted"] == 2

    detail = client.get(f"/api/v1/batches/{batch_id}", headers=h).json()
    assert detail["original_paragraph"] == para
    assert len(detail["sentences"]) == 2

    assert client.get(f"/api/v1/batches/{batch_id}", headers=h2).status_code == 403

    # Conflicting idempotency_key reuse with different payload returns 409
    conflict_payload = dict(submit_payload)
    conflict_payload["original_paragraph"] = "ভিন্ন অনুচ্ছেদ।"
    assert client.post("/api/v1/batches/submit", headers=h, json=conflict_payload).status_code == 409


def test_winter_paragraph_four_sentences_end_to_end(client: TestClient, db_session: Session) -> None:
    domain_id, tag_id = _seed_and_get_ids(db_session)
    _, admin_h = make_user(db_session, "admin@bdtms.org", "admin")
    _, col_h = make_user(db_session, "c1@bdtms.org", "collector")

    winter_para = (
        "শীতকাল আমার সবচেয়ে প্রিয় ঋতু। "
        "এ সময় প্রকৃতি থাকে শান্ত ও নির্মল, আর সকালবেলায় হালকা কুয়াশা ও মিষ্টি রোদ মন ভরিয়ে দেয়। "
        "শীতকালে বাজারে নানা ধরনের তাজা শাকসবজি, খেজুরের রস ও পিঠাপুলির আয়োজন দেখা যায়। "
        "সব মিলিয়ে শীতকাল আমাকে আনন্দ ও সতেজতা এনে দেয়, তাই ঋতুটি আমার এত প্রিয়।"
    )
    an = client.post("/api/v1/batches/analyze", headers=col_h, json={"paragraph": winter_para})
    assert an.status_code == 200
    assert an.json()["total_extracted"] == 4
    assert an.json()["summary"]["valid_count"] == 4

    sub = client.post(
        "/api/v1/batches/submit",
        headers=col_h,
        json={
            "idempotency_key": "winter-batch-1",
            "original_paragraph": winter_para,
            "total_extracted": 4,
            "domain_id": domain_id,
            "source": {
                "source_name": "Prothom Alo",
                "source_type": "news",
                "source_url": "https://prothomalo.com/winter",
                "permission_status": "verified_permission",
            },
            "sentences": [
                {
                    "sentence_index": it["index"],
                    "sentence_text": it["sentence_text"],
                    "original_extracted_text": it["sentence_text"],
                    "primary_structure_id": it["suggested_primary_stratum"]["id"] or tag_id,
                }
                for it in an.json()["items"]
            ],
        },
    )
    assert sub.status_code == 201
    assert sub.json()["saved_count"] == 4

    # Sentences are submitted (NOT auto-approved by collector)
    stats = client.get("/api/v1/analytics/summary", headers=admin_h).json()
    assert stats["total_submitted"] == 4
    assert stats["total_approved"] == 0
