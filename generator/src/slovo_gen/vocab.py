"""Build the vocabulary, the forms map and the list of nouns that can be secret words.

Input: the Czech Wiktionary extract from kaikki.org (JSON Lines, gzip).
Output (in --out):
  vocab.tsv            lemma, frequency score, word classes; most frequent first
  forms.json           inflected form -> lemma (see docs/DATA-FORMAT.md)
  nouns_auto.txt       plain nouns, most frequent first; slovo-select picks the secret
                       words from them

This step runs once, on a developer machine. CI does not run it.
"""

from __future__ import annotations

import argparse
import gzip
import json
import logging
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from slovo_gen.common import normalise, write_json

log = logging.getLogger(__name__)

WORD_CLASSES = {"noun", "adj", "verb", "adv", "num"}

# A form counts as an inflection of its lemma if it has one of these tags...
INFLECTION_TAGS = {
    "nominative",
    "genitive",
    "dative",
    "accusative",
    "vocative",
    "locative",
    "instrumental",
    "present",
    "past",
    "future",
    "imperative",
    "infinitive",
    "participle",
    "transgressive",
    "first-person",
    "second-person",
    "third-person",
    "comparative",
    "superlative",
}
# ...and none of these. These mark a different word (a derived word or a related form)
# or a row of the table that is not a word.
NOT_INFLECTION_TAGS = {
    "table-tags",
    "inflection-template",
    "adjective",
    "relational",
    "diminutive",
    "noun-from-verb",
    "adverb",
    "possessive",
    "adjectival",
    "abbreviation",
    "error-unrecognized-form",
    "error-unknown-tag",
}
# A noun with one of these sense tags in every sense is not a good secret word.
BAD_SECRET_TAGS = {
    "vulgar",
    "derogatory",
    "offensive",
    "slang",
    "archaic",
    "obsolete",
    "dated",
    "rare",
    "dialectal",
    "colloquial",
    "informal",
    "historical",
    "abbreviation",
    "literary",
}


@dataclass
class Lemma:
    word: str
    classes: set[str] = field(default_factory=set)
    forms: set[str] = field(default_factory=set)
    good_secret: bool = False
    # Set when the same spelling is also a function word, a proper name or an inflected
    # form of another word ("jak" is also "how", "Štěpán" is a name, "dne" is a form of
    # "den"). Such a word is a bad secret.
    ambiguous: bool = False


def is_lemma_entry(entry: dict[str, Any]) -> bool:
    """True if at least one sense is a real meaning, not 'form of X' or 'alternative of X'."""
    senses: list[dict[str, Any]] = entry.get("senses", [])
    return any("form_of" not in s and "alt_of" not in s and "form-of" not in s.get("tags", []) for s in senses)


def inflected_forms(entry: dict[str, Any]) -> set[str]:
    found: set[str] = set()
    for form in entry.get("forms", []):
        tags = set(form.get("tags", []))
        if tags & INFLECTION_TAGS and not tags & NOT_INFLECTION_TAGS:
            word = normalise(str(form.get("form", "")))
            if word:
                found.add(word)
    return found


def has_plain_sense(entry: dict[str, Any]) -> bool:
    """True if some sense of the noun is neither vulgar, rare, dated nor similar."""
    for sense in entry.get("senses", []):
        if "form_of" in sense or "alt_of" in sense:
            continue
        if not set(sense.get("tags", [])) & BAD_SECRET_TAGS:
            return True
    return False


def read_lemmas(kaikki_path: Path) -> dict[str, Lemma]:
    lemmas: dict[str, Lemma] = {}
    other_uses: set[str] = set()
    with gzip.open(kaikki_path, "rt", encoding="utf-8") as f:
        for line in f:
            entry = json.loads(line)
            pos = entry.get("pos")
            if pos not in WORD_CLASSES or not is_lemma_entry(entry):
                # A proper name ("Štěpán") makes the common noun ("štěpán") a bad secret.
                other_uses.add(str(entry.get("word", "")).lower() if pos == "name" else str(entry.get("word", "")))
                continue
            word = normalise(str(entry.get("word", "")))
            if word is None or word != str(entry.get("word", "")).strip():
                continue  # proper names and words with capitals or odd letters
            lemma = lemmas.setdefault(word, Lemma(word))
            lemma.classes.add(pos)
            lemma.forms |= inflected_forms(entry)
            if pos == "noun" and has_plain_sense(entry):
                lemma.good_secret = True
    all_forms: set[str] = set()
    for lemma in lemmas.values():
        lemma.forms.discard(lemma.word)
        all_forms |= lemma.forms
    for lemma in lemmas.values():
        lemma.ambiguous = lemma.word in other_uses or lemma.word in all_forms
    return lemmas


def frequency_scores(lemmas: dict[str, Lemma]) -> dict[str, tuple[float, float]]:
    """(score of the lemma with all its forms, frequency of the base form alone).

    Forms that never occur in the frequency list are dropped from the lemma. This keeps
    the forms map, which every player downloads, small.
    """
    from wordfreq import word_frequency  # noqa: PLC0415 - optional dependency of this step only

    scores: dict[str, tuple[float, float]] = {}
    for word, lemma in lemmas.items():
        base = float(word_frequency(word, "cs"))
        form_freqs = {f: float(word_frequency(f, "cs")) for f in lemma.forms}
        lemma.forms = {f for f, freq in form_freqs.items() if freq > 0}
        scores[word] = (base + sum(form_freqs.values()), base)
    return scores


def build_forms_map(chosen: list[Lemma], scores: dict[str, tuple[float, float]]) -> dict[str, str]:
    """Map each form to its lemma. A form that is itself a lemma stays itself.

    A form of two lemmas ("ženu": žena or hnát) goes to the more frequent lemma.
    """
    lemma_words = {lemma.word for lemma in chosen}
    owners: dict[str, list[str]] = defaultdict(list)
    for lemma in chosen:
        for form in lemma.forms:
            if form not in lemma_words:
                owners[form].append(lemma.word)
    return {form: max(words, key=lambda w: scores[w][0]) for form, words in sorted(owners.items())}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--kaikki", type=Path, required=True, help="kaikki.org-dictionary-Czech.jsonl.gz")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--size", type=int, default=40000, help="number of words in the vocabulary")
    parser.add_argument("--nouns", type=int, default=8000, help="number of nouns to keep as possible secret words")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")

    lemmas = read_lemmas(args.kaikki)
    log.info("lemmas in the extract: %d", len(lemmas))
    scores = frequency_scores(lemmas)
    ranked = sorted((lm for lm in lemmas.values() if scores[lm.word][0] > 0), key=lambda lm: -scores[lm.word][0])
    chosen = ranked[: args.size]
    log.info("vocabulary: %d words (lowest score %.2e)", len(chosen), scores[chosen[-1].word][0])

    out: Path = args.out
    out.mkdir(parents=True, exist_ok=True)
    rows = [f"{lm.word}\t{scores[lm.word][0]:.3e}\t{','.join(sorted(lm.classes))}" for lm in chosen]
    (out / "vocab.tsv").write_text("\n".join(rows) + "\n", encoding="utf-8")
    forms = build_forms_map(chosen, scores)
    write_json(out / "forms.json", {"v": 1, "forms": forms})
    log.info("forms map: %d forms", len(forms))

    nouns = [
        lm
        for lm in chosen
        if lm.good_secret and not lm.ambiguous and lm.classes == {"noun"} and 3 <= len(lm.word) <= 12  # noqa: PLR2004
    ]
    nouns.sort(key=lambda lm: -scores[lm.word][1])
    kept = [lm.word for lm in nouns[: args.nouns]]
    (out / "nouns_auto.txt").write_text("\n".join(kept) + "\n", encoding="utf-8")
    log.info("possible secret words: %d nouns", len(kept))


if __name__ == "__main__":
    main()
