import hashlib
import re
import unicodedata

# Bangla & ASCII punctuation stripped from token edges for collection-stage word count
_EDGE_PUNCT = "।॥?!,;:\"'“”‘’()[]{}—–-."
_TERMINAL_PUNCT = ("।", "॥", "?", "!", ".", "”", "’", '"', "'")


def normalize_bangla(text: str) -> str:
    """Return NFC-normalized, edge-trimmed Bangla text without altering spelling."""
    return unicodedata.normalize("NFC", text.strip())


def compute_sentence_hash(normalized_text: str) -> str:
    return hashlib.sha256(normalized_text.encode("utf-8")).hexdigest()


def tokenize_bangla_words(normalized_text: str) -> list[str]:
    """Split on whitespace and strip edge punctuation; drop punctuation-only tokens."""
    tokens: list[str] = []
    for raw in normalized_text.split():
        cleaned = raw.strip(_EDGE_PUNCT)
        if cleaned and any(not unicodedata.category(ch).startswith("P") for ch in cleaned):
            tokens.append(cleaned)
    return tokens


def count_bangla_words(normalized_text: str) -> int:
    return len(tokenize_bangla_words(normalized_text))


def has_unusual_whitespace(raw_text: str) -> bool:
    return bool(re.search(r"[ \t]{2,}|\n|\r", raw_text.strip()))


def has_terminal_punctuation(normalized_text: str) -> bool:
    return bool(normalized_text) and normalized_text.endswith(_TERMINAL_PUNCT)


def classify_length(word_count: int, bounds: dict | None = None) -> str:
    cfg = bounds or {"short": [5, 10], "medium": [11, 15], "long": [16, None]}
    short_max = cfg["short"][1]
    med_max = cfg["medium"][1]
    if word_count <= short_max:
        return "short"
    if word_count <= med_max:
        return "medium"
    return "long"
