"""Text normalisation, command-verb intent classification and answer depth."""
from __future__ import annotations

import re

STOPWORDS = set(
    """a an the of in on for to and or with by from as at is are was were be been being this that these those it its
    into than then their there which what when where why how who whom whose can could should would will shall may
    might must do does did done using use used suitable neat diagram diagrams example examples briefly brief detail
    detailed short note notes write each any all following given your you also between about over under very such
    help role roles various different main key two three four step""".split()
)
BOILERPLATE = [
    r"with (?:a )?neat (?:sketch|diagram|figure)s?",
    r"with (?:a )?suitable (?:example|examples|diagram|illustration)s?",
    r"with (?:an? )?examples?",
    r"in detail",
    r"briefly",
]

INTENT_PATTERNS: list[tuple[str, str]] = [
    ("compare", r"\b(compare|comparison|differentiate|distinguish|contrast|difference between|differ from|how does .* differ|versus|vs\.?)\b"),
    ("derive", r"\b(derive|derivation|prove|show that)\b"),
    ("design", r"\b(design|propose|develop|construct|build)\b"),
    ("evaluate", r"\b(evaluate|assess|justify|critically|critique|appraise)\b"),
    ("apply", r"\b(compute|calculate|solve|determine|find the|apply|applied|implement|estimate the)\b"),
    ("analyse", r"\b(analy[sz]e|analysis of|examine|investigate|discuss how|discuss the .* challenges|addresses)\b"),
    ("illustrate", r"\b(illustrate|draw|sketch|with a neat diagram|depict)\b"),
    ("explain", r"\b(explain|describe|discuss|elaborate|outline|write (?:a )?short note|how does|how do|why)\b"),
    ("define", r"\b(define|definition|what is|what are|state|list|name|mention|give the meaning)\b"),
]
INTENT_ORDER = [i for i, _ in INTENT_PATTERNS]
VERB_RE = re.compile(
    r"\b(define|what is|what are|state|list|mention|explain|describe|discuss|elaborate|outline|compare|differentiate|"
    r"distinguish|contrast|derive|prove|show that|illustrate|draw|sketch|evaluate|assess|justify|design|propose|develop|"
    r"apply|compute|calculate|solve|determine|analy[sz]e|examine|why|how)\b",
    re.I,
)


def normalize(text: str) -> str:
    t = text.lower()
    for b in BOILERPLATE:
        t = re.sub(b, " ", t)
    t = re.sub(r"(\w)-(based|like|wise|level|style)\b", r"\1 \2", t)
    t = re.sub(r"[^a-z0-9\-\+ ]+", " ", t)
    return re.sub(r"\s+", " ", t).strip()


_SUFFIXES = ("izations", "isations", "ization", "isation", "ational", "fulness", "iveness", "ments", "ement", "ities",
             "ingly", "ness", "ment", "ings", "ing", "ies", "ied", "ers", "er", "ed", "es", "ly", "s")


def stem(word: str) -> str:
    if "-" in word:
        return word
    if len(word) <= 4:
        return word[:-1] if len(word) == 4 and word.endswith("s") and not word.endswith("ss") else word
    for suf in _SUFFIXES:
        if word.endswith(suf) and len(word) - len(suf) >= 4:
            w = word[: -len(suf)]
            if suf == "ies":
                w += "y"
            return w
    return word


def tokens(text: str) -> list[str]:
    return [stem(w) for w in normalize(text).split() if w not in STOPWORDS and len(w) > 1]


def analyzer(text: str) -> list[str]:
    """Unigram + bigram stemmed tokens (used by the hashing vectoriser and BM25)."""
    toks = tokens(text)
    return toks + [f"{a}_{b}" for a, b in zip(toks, toks[1:])]


def classify_intent(text: str) -> tuple[str, list[str]]:
    low = text.lower()
    verbs = sorted({m.group(1).lower() for m in VERB_RE.finditer(low)})
    # The opening command verb carries most weight; fall back to the strongest pattern anywhere.
    opening = low[:40]
    if re.match(r"^(why|how)\b", low) or re.search(r"\b(purpose|role|roles|key idea)\b", opening):
        return "explain", verbs
    if re.match(r"^(explain|describe) how\b", low) and re.search(r"\b(can be applied|applied to|fine-tuned for|used for)\b", low):
        return "apply", verbs
    for intent, pat in INTENT_PATTERNS:
        if re.search(pat, opening):
            if intent == "explain" and re.search(INTENT_PATTERNS[INTENT_ORDER.index("analyse")][1], low):
                return "analyse", verbs
            if intent in ("explain", "define") and re.search(INTENT_PATTERNS[0][1], low):
                return "compare", verbs
            if intent == "explain" and re.search(r"\bwith (?:a )?neat diagram,? (?:illustrate|describe|show)", low):
                return "illustrate", verbs
            return intent, verbs
    for intent, pat in INTENT_PATTERNS:
        if re.search(pat, low):
            return intent, verbs
    return "explain", verbs


def answer_depth(marks: float | None) -> str | None:
    if marks is None:
        return None
    if marks <= 2:
        return "recall"
    if marks <= 6:
        return "short"
    if marks <= 10:
        return "structured"
    return "comprehensive"
