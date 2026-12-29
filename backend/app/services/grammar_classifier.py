import re
from dataclasses import dataclass, field
from datetime import datetime, timezone

RULESET_VERSION = "bn-rules-v1"


@dataclass(frozen=True)
class GrammarRule:
    rule_id: str
    category: str
    stratum_slug: str
    secondary_slug: str | None
    pattern: re.Pattern[str]
    quality_label: str  # "Strong pattern match" | "Possible pattern match" | "Needs manual review"
    explanation_bn: str
    example: str
    enabled: bool = True


@dataclass
class GrammarSuggestion:
    rule_id: str
    category: str
    stratum_slug: str
    secondary_slug: str | None
    matched_cues: list[str]
    explanation_bn: str
    quality_label: str
    confidence: float | None = None
    detection_method: str = "rule_based"
    requires_confirmation: bool = True


@dataclass
class GrammarPrediction:
    primary_stratum_slug: str
    secondary_tag_slugs: list[str] = field(default_factory=list)
    confidence: str | None = None
    quality_label: str = "Needs manual review"
    matched_cues: list[str] = field(default_factory=list)
    suggestions: list[GrammarSuggestion] = field(default_factory=list)
    ruleset_version: str = RULESET_VERSION
    detected_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


_LIGHT_NOUNS = (
    r"(?:সাহায্য|চেষ্টা|শুরু|শেষ|সিদ্ধান্ত|প্রকাশ|গ্রহণ|তৈরি|ব্যবহার|অর্জন|"
    r"প্রদান|উত্তর|অপেক্ষা|চিন্তা|কাজ|কথা|প্রশ্ন|অনুরোধ|সম্মতি|পালন|আশা|"
    r"অভিযোগ|প্রতিবাদ|সমর্থন|আলোচনা|পরিকল্পনা|ঘোষণা|আবেদন|সমাধান|"
    r"অনুমোদন|বিবেচনা|ব্যবস্থা|ব্যাখ্যা|নির্মাণ|সংগ্রহ)"
)
_LIGHT_VERBS = (
    r"(?:করা|করে|করেন|করল|করেছে|করেছি|করছে|করবে|করলাম|"
    r"হওয়া|হয়|হয়|হলো|হয়েছে|হয়েছে|হচ্ছে|হবে|"
    r"দেওয়া|দেওয়া|দেয়|দেয়|দিল|দিয়েছে|দিয়েছে|দিচ্ছে|দেবে|"
    r"নেওয়া|নেওয়া|নেয়|নেয়|নিল|নিয়েছে|নিয়েছে|নিচ্ছে|নেবে|"
    r"রাখা|রাখে|রাখল|রেখেছে|রাখছে|রাখবে|"
    r"পাওয়া|পাওয়া|পায়|পায়|পেল|পেয়েছে|পেয়েছে|পাচ্ছে|পাবে)"
)

_VECTOR_VERBS = (
    r"(?:যাওয়া|যায়|যায়|গেল|গেছে|গিয়েছে|গিয়েছে|যাচ্ছে|যাবে|"
    r"আসা|আসে|এল|এসেছে|আসছে|আসবে|"
    r"ফেলা|ফেলে|ফেলল|ফেলেছে|ফেলছে|ফেলবে|"
    r"ওঠা|ওঠে|উঠল|উঠেছে|উঠছে|উঠবে|"
    r"পড়া|পড়ে|পড়ল|পড়েছে|পড়ছে|পড়বে|"
    r"বসা|বসে|বসল|বসেছে|বসছে|বসবে|"
    r"দেওয়া|দেয়|দিল|দিয়েছে|দিয়েছে|দিচ্ছে|দেবে|"
    r"নেওয়া|নেয়|নিল|নিয়েছে|নিয়েছে|নিচ্ছে|নেবে|"
    r"রাখা|রাখে|রাখল|রেখেছে|রাখছে|রাখবে)"
)

# Centralized configurable rule tables
CONDITIONAL_PATTERNS: list[GrammarRule] = [
    GrammarRule(
        rule_id="cond-01",
        category="Conditional Clause",
        stratum_slug="complex-relative-conditional",
        secondary_slug="conditional-clause",
        pattern=re.compile(
            r"(?:(?:^|[\s,\"'“‘(])যদি(?=[\s,])[\s\S]*?(?:[\s,])(?:তবে|তাহলে|তা\s+হলে|তবু|তবুও|অবশ্যই|না\s+হয়|না\s+হয়)(?=[\s,।?!\"'”’)]|$)|(?:^|[\s,])(?:যদিনা|নইলে|নতুবা)(?=[\s,।?!]|$))"
        ),
        quality_label="Strong pattern match",
        explanation_bn="এই বাক্যে যদি-তবে ধরনের শর্ত বোঝানো হয়েছে।",
        example="যদি সময় পাও, তবে অবশ্যই আসবে।",
    ),
]

RELATIVE_PATTERNS: list[GrammarRule] = [
    GrammarRule(
        rule_id="rel-01",
        category="Relative Clause",
        stratum_slug="complex-relative-conditional",
        secondary_slug="relative-clause",
        pattern=re.compile(
            r"(?:(?:^|[\s,\"'“‘(])(?:যে|যিনি|যারা|যার|যাকে|যেটি|যখন|যেখানে|যেমন|যত|যেহেতু)(?=[\s,])[\s\S]*?(?:[\s,])(?:সে|তিনি|তারা|তার|তাকে|সেটি|তখন|সেখানে|তেমন|তত|সেহেতু|তা)(?=[\s,।?!\"'”’)]|$)|(?:^|[\s,])যদিও(?=[\s,])[\s\S]*?(?:[\s,])(?:তবু|তবুও)(?=[\s,।?!]|$))"
        ),
        quality_label="Strong pattern match",
        explanation_bn="এই বাক্যে যে ব্যক্তি বা বস্তুর কথা বলা হচ্ছে, তার সম্পর্কে অতিরিক্ত তথ্য দেওয়া হয়েছে।",
        example="যিনি গতকাল এসেছিলেন, তিনি আমার শিক্ষক।",
    ),
]

PASSIVE_PATTERNS: list[GrammarRule] = [
    GrammarRule(
        rule_id="pass-01",
        category="Passive Voice",
        stratum_slug="passive-voice",
        secondary_slug=None,
        pattern=re.compile(
            r"(?:পাস\s+করা|অনুমোদিত|করা|দেওয়া|দেওয়া|নেওয়া|নেওয়া|বলা|জানা|দেখা|শোনা|পাওয়া|পাওয়া|রাখা|লেখা|পড়া|পড়া|ধরা|গঠন\s+করা|নির্মাণ\s+করা|প্রকাশ\s+করা)\s+"
            r"(?:হয়|হয়|হয়েছে|হয়েছে|হয়েছিল|হয়েছিল|হচ্ছে|হবে|হলো|হয়ে\s+থাকে|হয়ে\s+থাকে|গেল|গেছে)(?=[\s,।?!\"'”’)]|$)"
        ),
        quality_label="Possible pattern match",
        explanation_bn="এখানে কাজটি কীভাবে সম্পন্ন হয়েছে তা বলা হয়েছে; কে কাজটি করেছে তা প্রধানভাবে উল্লেখ করা হয়নি।",
        example="গতকাল সংসদে নতুন বাজেট পাস করা হয়েছে।",
    ),
    GrammarRule(
        rule_id="pass-02",
        category="Passive Voice",
        stratum_slug="passive-voice",
        secondary_slug=None,
        pattern=re.compile(
            r"(?:^|\s)(?:কর্তৃক|দ্বারা)(?=\s)[\s\S]*?(?:হয়|হয়|হয়েছে|হয়েছে|হয়েছিল|হয়েছিল|হবে|হলো)(?=[\s,।?!]|$)"
        ),
        quality_label="Possible pattern match",
        explanation_bn="এখানে 'কর্তৃক' বা 'দ্বারা' ব্যবহার করে কর্মবাচ্যের গঠন বোঝানো হয়েছে।",
        example="সমিতির দ্বারা প্রস্তাবটি অনুমোদিত হয়েছে।",
    ),
]

NOUN_LIGHT_VERB_PATTERNS: list[GrammarRule] = [
    GrammarRule(
        rule_id="nlv-01",
        category="Noun + Light Verb",
        stratum_slug="noun-light-verb",
        secondary_slug=None,
        pattern=re.compile(rf"(?:^|[\s,\"'“‘(]){_LIGHT_NOUNS}\s+{_LIGHT_VERBS}(?=[\s,।?!\"'”’)]|$)"),
        quality_label="Possible pattern match",
        explanation_bn="এখানে একটি বিশেষ্য শব্দের সঙ্গে সহায়ক ক্রিয়া যুক্ত হয়ে একটি কাজ বা অর্থ প্রকাশ করছে।",
        example="আমি আবেদন করেছি।",
    ),
]

COMPOUND_VERB_PATTERNS: list[GrammarRule] = [
    GrammarRule(
        rule_id="cv-01",
        category="Compound Verb",
        stratum_slug="compound-verb",
        secondary_slug=None,
        pattern=re.compile(rf"(?:^|\s)\S+(?:ে|য়ে|িয়া|িয়া)\s+{_VECTOR_VERBS}(?=[\s,।?!\"'”’)]|$)"),
        quality_label="Possible pattern match",
        explanation_bn="এখানে একাধিক ক্রিয়া মিলে যৌগিক ক্রিয়ার অর্থ প্রকাশ করছে।",
        example="সে কাজটি করে ফেলেছে।",
    ),
]

ALL_GRAMMAR_RULES: list[GrammarRule] = (
    CONDITIONAL_PATTERNS
    + RELATIVE_PATTERNS
    + PASSIVE_PATTERNS
    + NOUN_LIGHT_VERB_PATTERNS
    + COMPOUND_VERB_PATTERNS
)

GENERAL_EXPLANATION_BN = "এই বাক্যে নির্দিষ্ট কোনো বিশেষ ব্যাকরণগত pattern স্বয়ংক্রিয়ভাবে শনাক্ত করা যায়নি।"


def _extract_cues(rule: GrammarRule, match: re.Match[str]) -> list[str]:
    span = match.group(0).strip(" ,।?!\"'“”‘’()")
    if rule.category == "Conditional Clause":
        cues = [w for w in ("যদি", "তবে", "তাহলে", "তা হলে", "অবশ্যই", "না হয়", "যদিনা", "নইলে", "নতুবা") if w in span]
        return cues or [span]
    if rule.category == "Relative Clause":
        cues = [w for w in ("যিনি", "তিনি", "যে", "সে", "যার", "তার", "যাকে", "তাকে", "যেটি", "সেটি", "যারা", "তারা", "যখন", "তখন", "যদিও", "তবুও") if re.search(rf"(?:^|\s){w}(?=[\s,]|$)", span)]
        return cues or [span]
    return [span]


def classify_bangla_grammar(normalized_text: str) -> GrammarPrediction:
    """Detect all plausible Bangla grammatical patterns and suggest a primary stratum."""
    suggestions: list[GrammarSuggestion] = []
    secondary_slugs: list[str] = []

    for rule in ALL_GRAMMAR_RULES:
        if not rule.enabled:
            continue
        m = rule.pattern.search(normalized_text)
        if not m:
            continue
        cues = _extract_cues(rule, m)
        suggestions.append(
            GrammarSuggestion(
                rule_id=rule.rule_id,
                category=rule.category,
                stratum_slug=rule.stratum_slug,
                secondary_slug=rule.secondary_slug,
                matched_cues=cues,
                explanation_bn=rule.explanation_bn,
                quality_label=rule.quality_label,
                confidence=None,
                detection_method="rule_based",
                requires_confirmation=True,
            )
        )
        if rule.secondary_slug and rule.secondary_slug not in secondary_slugs:
            secondary_slugs.append(rule.secondary_slug)

    if not suggestions:
        suggestions.append(
            GrammarSuggestion(
                rule_id="gen-01",
                category="General / Standard",
                stratum_slug="general-standard",
                secondary_slug=None,
                matched_cues=[],
                explanation_bn=GENERAL_EXPLANATION_BN,
                quality_label="Needs manual review",
                confidence=None,
                detection_method="rule_based",
                requires_confirmation=True,
            )
        )
        return GrammarPrediction(
            primary_stratum_slug="general-standard",
            secondary_tag_slugs=[],
            confidence=None,
            quality_label="Needs manual review",
            matched_cues=[],
            suggestions=suggestions,
        )

    # Primary stratum priority: Complex/Relative/Conditional > Passive > Noun+Light Verb > Compound Verb
    priority = [
        "complex-relative-conditional",
        "passive-voice",
        "noun-light-verb",
        "compound-verb",
    ]
    chosen = suggestions[0]
    for slug in priority:
        found = next((s for s in suggestions if s.stratum_slug == slug), None)
        if found:
            chosen = found
            break

    all_cues: list[str] = []
    for s in suggestions:
        for c in s.matched_cues:
            if c not in all_cues:
                all_cues.append(c)

    return GrammarPrediction(
        primary_stratum_slug=chosen.stratum_slug,
        secondary_tag_slugs=secondary_slugs,
        confidence=None,
        quality_label=chosen.quality_label,
        matched_cues=all_cues,
        suggestions=suggestions,
    )
