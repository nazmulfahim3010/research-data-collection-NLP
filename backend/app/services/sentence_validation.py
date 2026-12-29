from dataclasses import dataclass, field

from app.services.normalization import (
    classify_length,
    compute_sentence_hash,
    count_bangla_words,
    has_terminal_punctuation,
    has_unusual_whitespace,
    normalize_bangla,
)

ALLOWED_PERMISSION_STATUSES = {
    "verified_permission",
    "verified_open_license",
    "public_domain_verified",
    "permission_pending",
    "restricted",
    "unknown",
}

UNVERIFIED_RIGHTS_STATUSES = {"unknown", "permission_pending", "restricted"}


@dataclass
class ValidationResult:
    is_valid: bool
    normalized_text: str
    sentence_hash: str
    word_count: int
    length_category: str
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)


def validate_sentence_text(
    raw_text: str,
    *,
    min_tokens: int = 5,
    length_bounds: dict | None = None,
) -> ValidationResult:
    normalized = normalize_bangla(raw_text)
    sentence_hash = compute_sentence_hash(normalized)
    errors: list[str] = []
    warnings: list[str] = []

    if not normalized:
        errors.append("Sentence text cannot be empty.")
        return ValidationResult(False, normalized, sentence_hash, 0, "short", errors, warnings)

    word_count = count_bangla_words(normalized)
    if word_count == 0:
        errors.append("Punctuation-only records are not allowed.")
    elif word_count < min_tokens:
        errors.append(f"Sentence must have at least {min_tokens} tokens (found {word_count}).")

    if has_unusual_whitespace(raw_text):
        warnings.append("Repeated or unusual whitespace detected.")
    if not has_terminal_punctuation(normalized):
        warnings.append("Missing sentence-ending punctuation (e.g., ।, ?, !).")

    length_cat = classify_length(word_count, length_bounds)
    return ValidationResult(
        is_valid=len(errors) == 0,
        normalized_text=normalized,
        sentence_hash=sentence_hash,
        word_count=word_count,
        length_category=length_cat,
        errors=errors,
        warnings=warnings,
    )


def validate_source_provenance(
    *,
    source_name: str,
    source_type: str,
    source_url: str | None,
    bibliographic_ref: str | None,
    permission_status: str,
) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []

    if not source_name.strip():
        errors.append("Source name is required.")
    if not source_type.strip():
        errors.append("Source type is required.")
    if not (source_url and source_url.strip()) and not (bibliographic_ref and bibliographic_ref.strip()):
        errors.append("Either a source URL or a bibliographic reference is required.")
    if permission_status not in ALLOWED_PERMISSION_STATUSES:
        errors.append(f"Invalid permission status '{permission_status}'.")
    elif permission_status in UNVERIFIED_RIGHTS_STATUSES:
        warnings.append(
            f"Source rights status is '{permission_status}'; record cannot be included in public-release exports without rights verification."
        )
    return errors, warnings
