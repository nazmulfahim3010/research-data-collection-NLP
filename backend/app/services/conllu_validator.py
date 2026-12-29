import re
from dataclasses import dataclass

import conllu

UD_UPOS = {
    "ADJ", "ADP", "ADV", "AUX", "CCONJ", "DET", "INTJ", "NOUN",
    "NUM", "PART", "PRON", "PROPN", "PUNCT", "SCONJ", "SYM", "VERB", "X",
}

UD_DEPRELS = {
    "acl", "advcl", "advmod", "amod", "appos", "aux", "case", "cc", "ccomp",
    "clf", "compound", "conj", "cop", "csubj", "dep", "det", "discourse",
    "dislocated", "expl", "fixed", "flat", "goeswith", "iobj", "list", "mark",
    "nmod", "nsubj", "nummod", "obj", "obl", "orphan", "parataxis", "punct",
    "reparandum", "root", "vocative", "xcomp",
}

_FEATS_RE = re.compile(r"^([A-Za-z0-9\[\]]+=[A-Za-z0-9,_-]+)(\|[A-Za-z0-9\[\]]+=[A-Za-z0-9,_-]+)*$")


@dataclass
class ConlluIssue:
    sentence_id: str
    token_id: str
    error_type: str
    description: str
    severity: str = "error"


def validate_token_list(tokens: list[dict], sentence_id: str = "1") -> list[ConlluIssue]:
    issues: list[ConlluIssue] = []
    if not tokens:
        issues.append(ConlluIssue(sentence_id, "0", "empty_sentence", "No tokens provided"))
        return issues

    ordinary_ids: list[int] = []
    head_map: dict[int, int] = {}
    roots: list[int] = []

    for tok in tokens:
        tid_str = str(tok.get("token_id", ""))
        # MWT (e.g., 1-2) or empty node (e.g., 1.1) are not ordinary syntactic words
        if "-" in tid_str or "." in tid_str:
            continue
        if not tid_str.isdigit():
            issues.append(ConlluIssue(sentence_id, tid_str, "invalid_token_id", f"Invalid token ID '{tid_str}'"))
            continue
        tid = int(tid_str)
        ordinary_ids.append(tid)

        upos = tok.get("upos", "_")
        if upos not in UD_UPOS:
            issues.append(ConlluIssue(sentence_id, tid_str, "invalid_upos", f"Invalid UPOS '{upos}'"))

        deprel = str(tok.get("deprel", "_"))
        base_deprel = deprel.split(":")[0]
        if base_deprel not in UD_DEPRELS:
            issues.append(ConlluIssue(sentence_id, tid_str, "invalid_deprel", f"Invalid DEPREL '{deprel}'"))

        feats = str(tok.get("feats", "_"))
        if feats != "_" and not _FEATS_RE.match(feats):
            issues.append(ConlluIssue(sentence_id, tid_str, "invalid_feats", f"Invalid FEATS format '{feats}'"))

        head_str = str(tok.get("head", "_"))
        if not head_str.isdigit():
            issues.append(ConlluIssue(sentence_id, tid_str, "invalid_head", f"HEAD must be an integer, got '{head_str}'"))
            continue
        head = int(head_str)
        if head == tid:
            issues.append(ConlluIssue(sentence_id, tid_str, "self_head", f"Token {tid} cannot depend on itself"))
        head_map[tid] = head
        if head == 0:
            roots.append(tid)

    # Sequential ordering 1..N
    expected = list(range(1, len(ordinary_ids) + 1))
    if ordinary_ids != expected:
        issues.append(ConlluIssue(sentence_id, "-", "token_ordering", f"Expected sequential IDs {expected}, got {ordinary_ids}"))

    valid_id_set = set(ordinary_ids)
    for tid, head in head_map.items():
        if head != 0 and head not in valid_id_set:
            issues.append(ConlluIssue(sentence_id, str(tid), "invalid_head_ref", f"HEAD {head} does not exist"))

    if len(roots) != 1:
        issues.append(ConlluIssue(sentence_id, "-", "root_count", f"Expected exactly 1 root, found {len(roots)}"))

    # Cycle detection
    for start in head_map:
        visited: set[int] = set()
        curr = start
        while curr in head_map and head_map[curr] != 0:
            if curr in visited:
                issues.append(ConlluIssue(sentence_id, str(start), "dependency_cycle", f"Dependency cycle involving token {start}"))
                break
            visited.add(curr)
            curr = head_map[curr]

    return issues


def validate_conllu_text(conllu_text: str) -> list[ConlluIssue]:
    issues: list[ConlluIssue] = []
    if not conllu_text.strip():
        return [ConlluIssue("0", "0", "empty_input", "CoNLL-U input is empty")]

    # Raw 10-column check before parsing
    sent_idx = 1
    for line_no, line in enumerate(conllu_text.splitlines(), start=1):
        if not line.strip():
            sent_idx += 1
            continue
        if line.startswith("#"):
            continue
        cols = line.split("\t")
        if len(cols) != 10:
            issues.append(
                ConlluIssue(
                    str(sent_idx),
                    cols[0] if cols else "?",
                    "invalid_column_count",
                    f"Line {line_no}: expected 10 tab-separated columns, found {len(cols)}",
                )
            )
    if issues:
        return issues

    try:
        parsed = conllu.parse(conllu_text)
    except Exception as exc:
        return [ConlluIssue("0", "0", "parse_error", str(exc))]

    for idx, sent in enumerate(parsed, start=1):
        sid = str(sent.metadata.get("sent_id", idx))
        toks = [
            {
                "token_id": "-".join(map(str, t["id"])) if isinstance(t["id"], tuple) else str(t["id"]),
                "form": t["form"],
                "lemma": t["lemma"],
                "upos": t["upos"],
                "xpos": t["xpos"],
                "feats": "_".join([f"{k}={v}" for k, v in t["feats"].items()]) if isinstance(t["feats"], dict) else (t["feats"] or "_"),
                "head": str(t["head"]) if t["head"] is not None else "_",
                "deprel": t["deprel"] or "_",
            }
            for t in sent
        ]
        # Re-serialize FEATS with '|' for regex check
        for i, t in enumerate(sent):
            if isinstance(t["feats"], dict):
                toks[i]["feats"] = "|".join(f"{k}={v}" for k, v in t["feats"].items()) if t["feats"] else "_"
        issues.extend(validate_token_list(toks, sentence_id=sid))
    return issues
