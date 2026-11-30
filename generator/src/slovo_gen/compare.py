"""Blind check of the models: the nearest words of some secret words, per model.

The models are shown as A, B, C in a random order. The key is in a separate file, so the
person who judges does not know which model is which.
"""

from __future__ import annotations

import argparse
import random
from pathlib import Path

from slovo_gen.common import load_bundle
from slovo_gen.daily import rank_all


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--bundle", type=Path, action="append", required=True, help="give it once per model")
    parser.add_argument("--candidates", type=Path, required=True)
    parser.add_argument("--words", type=int, default=20)
    parser.add_argument("--top", type=int, default=30)
    parser.add_argument("--out", type=Path, required=True, help="markdown file to write; the key goes next to it")
    args = parser.parse_args()

    bundles = [load_bundle(p) for p in args.bundle]
    common = set.intersection(*(set(b.words) for b in bundles))
    candidates = [w for w in args.candidates.read_text(encoding="utf-8").split() if w in common]
    rng = random.Random(7)  # noqa: S311 - a fixed sample for a review, not a secret
    words = rng.sample(candidates, min(args.words, len(candidates)))
    letters = "ABCDEFGH"[: len(bundles)]
    order = rng.sample(range(len(bundles)), len(bundles))

    lines = ["# Blind check of the models", "", f"Top {args.top} words for each secret word.", ""]
    for word in words:
        lines += [f"## {word}", ""]
        for letter, i in zip(letters, order, strict=True):
            near = rank_all(bundles[i], word)[1 : args.top + 1]
            lines.append(f"- **{letter}:** {', '.join(near)}")
        lines.append("")
    out: Path = args.out
    out.write_text("\n".join(lines), encoding="utf-8")
    key = [f"{letter} = {bundles[i].model}" for letter, i in zip(letters, order, strict=True)]
    out.with_suffix(".key.txt").write_text("\n".join(key) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
