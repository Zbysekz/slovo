"""Reorder the nearest words of each secret word with a language model. One-off.

The word vectors put words close when they stand in the same place in a sentence, not when
they belong together: "hrudník" was next to "hýždě", "pivo" next to "limonáda" and far from
"chmel". A language model scores the 300 nearest words of each secret word, and that order
goes into the bundle as rerank.json. See BUILDING.md.

  candidates: batch files of the nearest words, for the model to score;
  merge:      check the scored batches and write rerank.json into the bundle.
"""

from __future__ import annotations

import argparse
import json
import logging
import re
from pathlib import Path

import numpy as np

from slovo_gen.common import RERANK_FILE, Bundle, load_bundle, write_json

log = logging.getLogger(__name__)

TOP = 300
ROW = 10
BATCH = 20
MAX_SCORE = 100
SECTION = re.compile(r"^## ", flags=re.MULTILINE)
SCORE_ROW = re.compile(r"^\d\d:")


def nearest(bundle: Bundle, secret: str, top: int = TOP) -> list[str]:
    """The top words closest to the secret by the vectors, without the secret."""
    idx = bundle.index()[secret]
    vectors = bundle.vectors.astype(np.float32)
    sims = vectors @ vectors[idx]
    sims[idx] = np.inf
    return [bundle.words[int(i)] for i in np.argsort(-sims, kind="stable")[1 : top + 1]]


def write_candidates(bundle: Bundle, secrets: list[str], out: Path, batch: int = BATCH) -> int:
    """Write cand-NNN.txt (for the model) and cand-NNN.json (for merge). Returns the batch count."""
    out.mkdir(parents=True, exist_ok=True)
    count = 0
    for start in range(0, len(secrets), batch):
        count += 1
        lists = {s: nearest(bundle, s) for s in secrets[start : start + batch]}
        lines: list[str] = []
        for secret, words in lists.items():
            lines.append(f"## {secret}")
            lines += [f"{r // ROW + 1:02d}: " + " ".join(words[r : r + ROW]) for r in range(0, len(words), ROW)]
            lines.append("")
        (out / f"cand-{count:03d}.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
        write_json(out / f"cand-{count:03d}.json", lists)
    return count


def parse_scores(text: str) -> dict[str, tuple[list[int], dict[str, int]]]:
    """Sections "## secret", rows "NN: s1 ... s10" and one "+: word:score ..." line."""
    result: dict[str, tuple[list[int], dict[str, int]]] = {}
    for section in SECTION.split(text)[1:]:
        lines = section.strip().splitlines()
        scores = [int(x) for line in lines[1:] if SCORE_ROW.match(line) for x in line.split(":", 1)[1].split()]
        extra: dict[str, int] = {}
        for line in lines[1:]:
            if line.startswith("+:"):
                for pair in line[2:].split():
                    word, _, score = pair.partition(":")
                    if score.isdigit():
                        extra[word] = int(score)
        result[lines[0].strip()] = (scores, extra)
    return result


def ordered(candidates: list[str], scores: list[int], extra: dict[str, int], known: set[str], secret: str) -> list[str]:
    """Words by score, highest first. Equal scores keep the vector order; extra words go last."""
    if len(scores) != len(candidates) or any(not 0 <= s <= MAX_SCORE for s in scores):
        msg = f"{secret}: {len(scores)} scores for {len(candidates)} words, or a score out of range"
        raise ValueError(msg)
    pool = list(zip(candidates, scores, strict=True))
    pool += [(w, s) for w, s in extra.items() if w in known and w != secret and w not in candidates]
    return list(dict.fromkeys(w for w, _ in sorted(pool, key=lambda p: -p[1])))


def merge(bundle: Bundle, dirs: list[Path]) -> dict[str, list[str]]:
    """All scored batches of the given directories. Skips a batch with no scores yet; fails
    on a batch with some scores missing."""
    known = set(bundle.words)
    result: dict[str, list[str]] = {}
    for d in dirs:
        for cand_file in sorted(d.glob("cand-*.json")):
            number = cand_file.stem.removeprefix("cand-")
            candidates: dict[str, list[str]] = json.loads(cand_file.read_text(encoding="utf-8"))
            score_files = sorted(d.glob(f"scores-{number}*.txt"))
            if not score_files:
                log.info("%s: not scored yet, skipped", cand_file)
                continue
            parsed = parse_scores("\n".join(f.read_text(encoding="utf-8") for f in score_files))
            missing = set(candidates) - set(parsed)
            if missing:
                msg = f"{cand_file}: {len(missing)} words have no scores"
                raise ValueError(msg)
            for secret, words in candidates.items():
                scores, extra = parsed[secret]
                result[secret] = ordered(words, scores, extra, known, secret)
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="cmd", required=True)
    cand = sub.add_parser("candidates", help="batch files of the nearest words")
    cand.add_argument("--bundle", type=Path, required=True)
    cand.add_argument("--secrets", type=Path, required=True, help="one secret word per line")
    cand.add_argument("--out", type=Path, required=True)
    mrg = sub.add_parser("merge", help="write rerank.json into the bundle")
    mrg.add_argument("--bundle", type=Path, required=True)
    mrg.add_argument("--scores", type=Path, nargs="+", required=True, help="directories with scored batches")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")

    bundle = load_bundle(args.bundle)
    if args.cmd == "candidates":
        known = set(bundle.words)
        lines = args.secrets.read_text(encoding="utf-8").splitlines()
        secrets = list(dict.fromkeys(w.strip() for w in lines if w.strip() in known))
        log.info("%d batches for %d words", write_candidates(bundle, secrets, args.out), len(secrets))
    else:
        rerank = merge(bundle, args.scores)
        write_json(args.bundle / RERANK_FILE, {"v": 1, "words": rerank})
        log.info("%s: %d secret words", args.bundle / RERANK_FILE, len(rerank))


if __name__ == "__main__":
    main()
