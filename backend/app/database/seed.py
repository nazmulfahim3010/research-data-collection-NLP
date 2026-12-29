from sqlalchemy.orm import Session

from app.models.core import Domain, GrammaticalTag, QuotaConfig

DEFAULT_DOMAINS = [
    ("News and Editorials", "news-and-editorials"),
    ("Literature and Textbooks", "literature-and-textbooks"),
    ("Social Media and Blogs", "social-media-and-blogs"),
]

DEFAULT_PRIMARY_STRATA = [
    ("Noun + Light Verb", "noun-light-verb", 150),
    ("Compound Verb", "compound-verb", 100),
    ("Passive Voice", "passive-voice", 100),
    ("Complex / Relative / Conditional", "complex-relative-conditional", 150),
    ("General / Standard", "general-standard", 500),
]

DEFAULT_SECONDARY_TAGS = [
    ("Relative Clause", "relative-clause"),
    ("Conditional Clause", "conditional-clause"),
]

DEFAULT_QUOTAS = {
    "total_target": {"target": 1000},
    "length_bounds": {"short": [5, 10], "medium": [11, 15], "long": [16, None]},
    "length_targets": {"short": 333, "medium": 334, "long": 333},
    "fuzzy_duplicate_threshold": {"threshold": 85.0},
    "min_sentence_tokens": {"min_tokens": 5},
}


def seed_initial_data(db: Session) -> None:
    for name, slug in DEFAULT_DOMAINS:
        if not db.query(Domain).filter(Domain.slug == slug).first():
            db.add(Domain(name=name, slug=slug, target_count=None, is_active=True))

    for name, slug, target in DEFAULT_PRIMARY_STRATA:
        if not db.query(GrammaticalTag).filter(GrammaticalTag.slug == slug).first():
            db.add(
                GrammaticalTag(
                    name=name, slug=slug, is_primary_stratum=True, target_count=target
                )
            )

    for name, slug in DEFAULT_SECONDARY_TAGS:
        if not db.query(GrammaticalTag).filter(GrammaticalTag.slug == slug).first():
            db.add(
                GrammaticalTag(
                    name=name, slug=slug, is_primary_stratum=False, target_count=None
                )
            )

    for key, value in DEFAULT_QUOTAS.items():
        if not db.query(QuotaConfig).filter(QuotaConfig.key == key).first():
            db.add(QuotaConfig(key=key, value_json=value))

    db.commit()
