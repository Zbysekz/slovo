"""Choose the secret words: common nouns for the word games, hard nouns for the mega words.

A word is hard when its nearest words are not very near: the mean similarity of its
closest neighbours is low, so the ranks give the player less help. Very rare words are
left out, because a player must know the word. The words with the most scattered
neighbours of all are mostly noise (short foreign words, abbreviations), so a share of
them is skipped, and so are words shorter than MIN_HARD_LEN.

Output (in --out), for a person to review into generator/data/:
  words_auto.txt  common nouns, most frequent first
  hard_auto.txt   hard nouns, hardest first, with no word of words_auto.txt
"""

from __future__ import annotations

import argparse
import logging
from pathlib import Path

import numpy as np

from slovo_gen.common import Bundle, load_bundle

log = logging.getLogger(__name__)

NEIGHBOURS = 50
MIN_HARD_LEN = 5


def neighbour_closeness(bundle: Bundle, words: list[str]) -> dict[str, float]:
    """Mean similarity of the NEIGHBOURS nearest words of each word. Low means hard."""
    index = bundle.index()
    vectors = bundle.vectors.astype(np.float32)
    rows = np.array([index[w] for w in words])
    sims = vectors[rows] @ vectors.T
    sims[np.arange(len(rows)), rows] = -np.inf  # leave out the word itself
    top = np.partition(sims, -NEIGHBOURS, axis=1)[:, -NEIGHBOURS:]
    return {w: float(v) for w, v in zip(words, top.mean(axis=1), strict=True)}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--bundle", type=Path, required=True)
    parser.add_argument("--nouns", type=Path, required=True, help="nouns_auto.txt from slovo-vocab")
    parser.add_argument("--words", type=int, default=2500, help="number of common nouns for the word games")
    parser.add_argument("--hard", type=int, default=520, help="number of hard nouns (520 is ten years of weeks)")
    parser.add_argument("--hard-from", type=int, default=400, help="skip this many of the most frequent nouns")
    parser.add_argument("--hard-to", type=int, default=6000, help="do not go past this many nouns")
    parser.add_argument("--noise", type=float, default=0.1, help="share of the most scattered words to skip")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")

    bundle = load_bundle(args.bundle)
    known = set(bundle.words)
    nouns = [w for w in args.nouns.read_text(encoding="utf-8").split() if w in known]

    pool = [w for w in nouns[args.hard_from : args.hard_to] if len(w) >= MIN_HARD_LEN]
    closeness = neighbour_closeness(bundle, pool)
    by_hardness = sorted(pool, key=lambda w: closeness[w])
    skip = int(len(by_hardness) * args.noise)
    hard = by_hardness[skip : skip + args.hard]
    hard_set = set(hard)
    common = [w for w in nouns if w not in hard_set][: args.words]

    out: Path = args.out
    out.mkdir(parents=True, exist_ok=True)
    (out / "words_auto.txt").write_text("\n".join(common) + "\n", encoding="utf-8")
    (out / "hard_auto.txt").write_text("\n".join(hard) + "\n", encoding="utf-8")
    log.info("%d common nouns, %d hard nouns", len(common), len(hard))


if __name__ == "__main__":
    main()
