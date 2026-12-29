from dataclasses import dataclass

from rapidfuzz import fuzz
from sqlalchemy.orm import Session

from app.models.core import Sentence


@dataclass
class FuzzyMatch:
    sentence_id: str
    sentence_text: str
    similarity_score: float
    status: str


def find_exact_duplicate(
    db: Session,
    sentence_hash: str,
    exclude_sentence_id: str | None = None,
) -> Sentence | None:
    q = db.query(Sentence).filter(Sentence.sentence_hash == sentence_hash)
    if exclude_sentence_id:
        q = q.filter(Sentence.id != exclude_sentence_id)
    return q.first()


def find_fuzzy_duplicates(
    db: Session,
    normalized_text: str,
    *,
    threshold: float = 85.0,
    exclude_sentence_id: str | None = None,
    limit: int = 5,
) -> list[FuzzyMatch]:
    q = db.query(Sentence.id, Sentence.sentence_text, Sentence.normalized_text, Sentence.status)
    if exclude_sentence_id:
        q = q.filter(Sentence.id != exclude_sentence_id)

    matches: list[FuzzyMatch] = []
    for sid, raw_text, norm_text, status in q.all():
        score = float(fuzz.ratio(normalized_text, norm_text))
        if score >= threshold:
            matches.append(
                FuzzyMatch(
                    sentence_id=sid,
                    sentence_text=raw_text,
                    similarity_score=round(score, 2),
                    status=status,
                )
            )
    matches.sort(key=lambda m: m.similarity_score, reverse=True)
    return matches[:limit]
