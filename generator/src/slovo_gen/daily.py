"""Write the day files: the ranks of every word for a day, and the answer of a past day.

The secret word of a day comes from a fixed shuffle of the candidate list. The secret
WORD_SEED decides the shuffle, so the order of the words is not public even though the
candidate list is. See docs/DATA-FORMAT.md for the files.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import hmac
import logging
import os
import shutil
from pathlib import Path
from typing import TYPE_CHECKING
from zoneinfo import ZoneInfo

import numpy as np

from slovo_gen.common import HASH_LEN, load_bundle, word_hash, write_json

if TYPE_CHECKING:
    from slovo_gen.common import Bundle

log = logging.getLogger(__name__)

PRAGUE = ZoneInfo("Europe/Prague")
# Day 0 of the shuffle. Changing it changes the word of every day.
EPOCH = dt.date(2026, 1, 1)
MIN_SEED_BYTES = 16


def shuffled(candidates: list[str], seed: bytes) -> list[str]:
    """The candidates in the order of the game. The same seed gives the same order."""
    return sorted(candidates, key=lambda w: hmac.new(seed, w.encode(), hashlib.sha256).digest())


def word_for_day(order: list[str], day: dt.date) -> str:
    """Days run through the shuffled list and start again at the end. No word repeats
    before every candidate has had its day."""
    return order[(day - EPOCH).days % len(order)]


def rank_all(bundle: Bundle, secret: str) -> list[str]:
    """All words from the most similar to the least similar. The secret word is first."""
    idx = bundle.index()[secret]
    vectors = bundle.vectors.astype(np.float32)
    sims = vectors @ vectors[idx]
    sims[idx] = np.inf  # the secret is always rank 1, even if another word has the same vector
    order = np.argsort(-sims, kind="stable")
    return [bundle.words[int(i)] for i in order]


def day_document(day: dt.date, ranked: list[str], hash_len: int = HASH_LEN) -> dict[str, object]:
    ranks: dict[str, int] = {}
    for rank, word in enumerate(ranked, start=1):
        key = word_hash(day, word, hash_len)
        if key in ranks:
            msg = f"{day}: hash collision for '{word}'; raise HASH_LEN"
            raise ValueError(msg)
        ranks[key] = rank
    return {"v": 1, "date": day.isoformat(), "size": len(ranked), "hashLen": hash_len, "ranks": ranks}


def load_candidates(path: Path, bundle: Bundle) -> list[str]:
    known = set(bundle.words)
    words = [w.strip() for w in path.read_text(encoding="utf-8").splitlines() if w.strip() and not w.startswith("#")]
    missing = [w for w in words if w not in known]
    if missing:
        log.warning("%d candidates are not in the bundle and are skipped: %s", len(missing), ", ".join(missing[:20]))
    kept = sorted(set(words) & known)
    if not kept:
        msg = "no candidate is in the bundle"
        raise ValueError(msg)
    return kept


def read_seed() -> bytes:
    seed = os.environ.get("WORD_SEED", "")
    if len(seed.encode()) < MIN_SEED_BYTES:
        msg = f"WORD_SEED must be set to a secret of at least {MIN_SEED_BYTES} bytes"
        raise SystemExit(msg)
    return seed.encode()


def prague_today(now: dt.datetime | None = None) -> dt.date:
    return (now or dt.datetime.now(tz=dt.UTC)).astimezone(PRAGUE).date()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--bundle", type=Path, required=True)
    parser.add_argument("--candidates", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True, help="data directory of the site")
    parser.add_argument("--date", type=dt.date.fromisoformat, action="append", default=[], help="day file to write")
    parser.add_argument("--answer-date", type=dt.date.fromisoformat, action="append", default=[])
    parser.add_argument(
        "--deploy", action="store_true", help="today and tomorrow (Prague time), and the answer of yesterday"
    )
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")

    days: list[dt.date] = list(args.date)
    answers: list[dt.date] = list(args.answer_date)
    if args.deploy:
        today = prague_today()
        days += [today, today + dt.timedelta(days=1)]
        answers.append(today - dt.timedelta(days=1))
    if not days and not answers:
        parser.error("give --date, --answer-date or --deploy")
    if any(a >= prague_today() for a in answers):
        parser.error("an answer can only be published after its day has ended in Prague")

    bundle = load_bundle(args.bundle)
    order = shuffled(load_candidates(args.candidates, bundle), read_seed())
    out: Path = args.out
    for day in days:
        write_json(
            out / "days" / f"{day.isoformat()}.json", day_document(day, rank_all(bundle, word_for_day(order, day)))
        )
        log.info("wrote day %s", day)
    for day in answers:
        write_json(
            out / "days" / f"{day.isoformat()}.answer.json",
            {"v": 1, "date": day.isoformat(), "word": word_for_day(order, day)},
        )
        log.info("wrote answer %s", day)
    shutil.copyfile(args.bundle / "forms.json", out / "forms.json")


if __name__ == "__main__":
    main()
