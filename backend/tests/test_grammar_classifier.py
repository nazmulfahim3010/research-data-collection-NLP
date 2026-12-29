from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.database.seed import seed_initial_data
from app.models.core import Domain, GrammaticalTag, Sentence
from app.services.grammar_classifier import RULESET_VERSION, classify_bangla_grammar
from app.services.normalization import normalize_bangla
from tests.test_rbac import make_user


def test_grammar_classifier_detects_all_categories_with_explanations() -> None:
    cond = classify_bangla_grammar("যদি সময় পাও, তবে অবশ্যই আসবে।")
    assert cond.primary_stratum_slug == "complex-relative-conditional"
    assert any(s.category == "Conditional Clause" and "যদি" in s.matched_cues for s in cond.suggestions)
    assert cond.confidence is None
    assert cond.ruleset_version == RULESET_VERSION

    rel = classify_bangla_grammar("যিনি গতকাল এসেছিলেন, তিনি আমার শিক্ষক।")
    assert rel.primary_stratum_slug == "complex-relative-conditional"
    assert any(s.category == "Relative Clause" and "যিনি" in s.matched_cues for s in rel.suggestions)

    nlv = classify_bangla_grammar("আমি আবেদন করেছি।")
    assert nlv.primary_stratum_slug == "noun-light-verb"
    assert any(s.category == "Noun + Light Verb" for s in nlv.suggestions)

    pas = classify_bangla_grammar("গতকাল সংসদে নতুন বাজেট পাস করা হয়েছে।")
    assert pas.primary_stratum_slug == "passive-voice"
    assert any(s.category == "Passive Voice" for s in pas.suggestions)

    cv = classify_bangla_grammar("সে কাজটি করে ফেলেছে।")
    assert cv.primary_stratum_slug == "compound-verb"

    gen = classify_bangla_grammar("আমি প্রতিদিন সকালে খবরের কাগজ পড়ি।")
    assert gen.primary_stratum_slug == "general-standard"
    assert gen.quality_label == "Needs manual review"


def test_multiple_patterns_and_false_positive_guards() -> None:
    # Multiple patterns: Conditional + Noun+Light Verb
    multi = classify_bangla_grammar("যদি তুমি সময়মতো আবেদন করো, তবে আমরা সাহায্য করব।")
    cats = {s.category for s in multi.suggestions}
    assert "Conditional Clause" in cats

    # False-positive guard: standalone "তবে" without "যদি" must NOT trigger Conditional Clause
    fp_cond = classify_bangla_grammar("তবে আমি আজ আর বাজারে যাব না।")
    assert all(s.category != "Conditional Clause" for s in fp_cond.suggestions)

    # False-positive guard: ordinary "হয়েছে" without passive verbal host must NOT trigger Passive Voice
    fp_pass = classify_bangla_grammar("আজ খুব সুন্দর সকাল হয়েছে।")
    assert all(s.category != "Passive Voice" for s in fp_pass.suggestions)

    # NFC normalization equivalence
    nfd = normalize_bangla("সে কাজটি করে ফেলেছে।")
    assert classify_bangla_grammar(nfd).primary_stratum_slug == "compound-verb"


def test_analyze_returns_suggestions_and_batch_persists_provenance(client: TestClient, db_session: Session) -> None:
    seed_initial_data(db_session)
    domain_id = db_session.query(Domain).first().id
    tag_id = db_session.query(GrammaticalTag).filter(GrammaticalTag.is_primary_stratum.is_(True)).first().id
    _, h = make_user(db_session, "c1@bdtms.org", "collector")

    text = "যদি সময় পাও, তবে অবশ্যই আসবে।"
    an = client.post("/api/v1/batches/analyze", headers=h, json={"paragraph": text})
    assert an.status_code == 200
    item = an.json()["items"][0]
    assert item["requires_human_confirmation"] is True
    assert item["suggestions"][0]["category"] == "Conditional Clause"
    assert item["suggestions"][0]["explanation_bn"]
    assert item["suggestions"][0]["confidence"] is None

    provenance = {
        "suggested_primary_slug": item["suggested_primary_stratum"]["slug"],
        "matched_cues": item["suggested_primary_stratum"]["matched_cues"],
        "detection_method": "rule_based",
        "ruleset_version": item["suggested_primary_stratum"]["ruleset_version"],
        "confirmation_status": "corrected",
    }
    sub = client.post(
        "/api/v1/batches/submit",
        headers=h,
        json={
            "idempotency_key": "prov-test-1",
            "original_paragraph": text,
            "total_extracted": 1,
            "domain_id": domain_id,
            "source": {
                "source_name": "Manual Test",
                "source_type": "other",
                "bibliographic_ref": "Self 2026",
                "permission_status": "verified_permission",
            },
            "sentences": [
                {
                    "sentence_index": 1,
                    "sentence_text": text,
                    "primary_structure_id": tag_id,
                    "grammar_provenance": provenance,
                }
            ],
        },
    )
    assert sub.status_code == 201
    sid = sub.json()["saved_sentence_ids"][0]
    saved = db_session.query(Sentence).filter(Sentence.id == sid).first()
    assert saved.grammar_provenance["confirmation_status"] == "corrected"
    assert saved.grammar_provenance["ruleset_version"] == RULESET_VERSION
