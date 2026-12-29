import re

SEGMENTATION_VERSION = "bn-seg-v1"

# Common Bangla/English abbreviations before '.' that should not end a sentence
_ABBREV_RE = re.compile(r"(?:ড|মো|প্রফেসর|অধ্যাপক|নং|খ্রি|ইং|ডা|মি|Mrs|Mr|Dr|Prof)\.$")

_OPEN_QUOTES = {'"', "'", "“", "‘", "(", "["}
_CLOSE_QUOTES = {'"', "'", "”", "’", ")", "]"}
_END_PUNCT = {"।", "॥", "?", "!"}


def segment_bangla_paragraph(paragraph: str) -> list[str]:
    """Segment a Bangla paragraph into ordered sentences, preserving raw text.

    Handles Bengali dari (।), double dari (॥), ?, !, quoted spans, and line breaks
    without splitting on commas or decimals.
    """
    text = paragraph.strip()
    if not text:
        return []

    sentences: list[str] = []
    for raw_line in re.split(r"\r?\n+", text):
        line = raw_line.strip()
        if not line:
            continue

        buf: list[str] = []
        quote_depth = 0
        n = len(line)
        i = 0

        while i < n:
            ch = line[i]
            buf.append(ch)

            if ch in _OPEN_QUOTES and not (ch in {'"', "'"} and quote_depth > 0):
                quote_depth += 1
            elif ch in _CLOSE_QUOTES and quote_depth > 0:
                quote_depth -= 1

            is_boundary = False
            if ch in _END_PUNCT:
                # If closing quote follows immediately, consume it into the same sentence
                while i + 1 < n and line[i + 1] in _CLOSE_QUOTES:
                    i += 1
                    buf.append(line[i])
                    if quote_depth > 0:
                        quote_depth -= 1
                is_boundary = quote_depth == 0
            elif ch == ".":
                # Avoid splitting decimals (১.৫ / 1.5) or abbreviations
                prev_char = line[i - 1] if i > 0 else ""
                next_char = line[i + 1] if i + 1 < n else ""
                is_decimal = prev_char.isdigit() and next_char.isdigit()
                current_str = "".join(buf)
                if not is_decimal and not _ABBREV_RE.search(current_str) and quote_depth == 0:
                    while i + 1 < n and line[i + 1] in _CLOSE_QUOTES:
                        i += 1
                        buf.append(line[i])
                    is_boundary = True

            if is_boundary:
                seg = "".join(buf).strip()
                if seg:
                    sentences.append(seg)
                buf = []
            i += 1

        tail = "".join(buf).strip()
        if tail:
            sentences.append(tail)

    return sentences
