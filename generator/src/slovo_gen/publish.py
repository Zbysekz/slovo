"""Write the data files of the site: the vocabulary, the forms map, the word games and the
mega word of the week. See docs/DATA-FORMAT.md.

The order of the words comes from a fixed shuffle of the word lists. The secret WORD_SEED
decides the shuffle, so the order is not public even though the lists are.
"""

from __future__ import annotations

import argparse
import datetime as dt
import logging
import os
import shutil
from pathlib import Path
from typing import TYPE_CHECKING

from slovo_gen.common import load_bundle, write_json
from slovo_gen.games import (
    encode_ranks,
    mega_word,
    monday_of,
    prague_today,
    ranks_by_index,
    shuffled,
    week_game_id,
    word_game_id,
)

if TYPE_CHECKING:
    from slovo_gen.common import Bundle

log = logging.getLogger(__name__)

MIN_SEED_BYTES = 16


def read_list(path: Path, bundle: Bundle) -> list[str]:
    """Words of a list file that are in the bundle, sorted. Lines starting with # are comments."""
    kept = sorted(set(read_ordered(path, bundle)))
    if not kept:
        msg = f"{path}: no word is in the bundle"
        raise ValueError(msg)
    return kept


def read_ordered(path: Path, bundle: Bundle) -> list[str]:
    """Words of a list file that are in the bundle, in file order, each once."""
    known = set(bundle.words)
    words = [w.strip() for w in path.read_text(encoding="utf-8").splitlines() if w.strip() and not w.startswith("#")]
    missing = [w for w in words if w not in known]
    if missing:
        log.warning(
            "%s: %d words are not in the bundle and are skipped: %s", path, len(missing), ", ".join(missing[:20])
        )
    return list(dict.fromkeys(w for w in words if w in known))


def read_replacements(path: Path, bundle: Bundle) -> dict[str, str]:
    """Pairs "old new": the game of the old word gets the new word instead.

    The swap is made after the shuffle, so no other game changes. Removing the old word
    from its list would change the order of all games.
    """
    known = set(bundle.words)
    pairs: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        old, new = line.split()
        if new not in known:
            msg = f"{path}: {new} is not in the bundle"
            raise ValueError(msg)
        pairs[old] = new
    return pairs


def apply_replacements(order: list[str], pairs: dict[str, str]) -> list[str]:
    taken = set(order)
    clash = [new for old, new in pairs.items() if old in taken and new in taken]
    if clash:
        msg = f"replacement words are secret words already: {', '.join(clash)}"
        raise ValueError(msg)
    return [pairs.get(w, w) for w in order]


def read_seed() -> bytes:
    seed = os.environ.get("WORD_SEED", "")
    if len(seed.encode()) < MIN_SEED_BYTES:
        msg = f"WORD_SEED must be set to a secret of at least {MIN_SEED_BYTES} bytes"
        raise SystemExit(msg)
    return seed.encode()


def write_game(bundle: Bundle, out: Path, game_id: str, secret: str) -> None:
    (out / "games").mkdir(parents=True, exist_ok=True)
    (out / "games" / f"{game_id}.bin").write_bytes(encode_ranks(ranks_by_index(bundle, secret), game_id))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--bundle", type=Path, required=True)
    parser.add_argument("--words", type=Path, required=True, help="list of secret words for the word games")
    parser.add_argument("--hard", type=Path, required=True, help="list of secret words for the mega words")
    parser.add_argument("--first", type=Path, help="easy words for the first word games, in order")
    parser.add_argument("--replace", type=Path, help='pairs "old new" of secret words to swap after the shuffle')
    parser.add_argument("--count", type=int, default=1000, help="number of word games to publish")
    parser.add_argument("--today", type=dt.date.fromisoformat, help="date in Prague (default: now)")
    parser.add_argument("--out", type=Path, required=True, help="data directory of the site")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")

    bundle = load_bundle(args.bundle)
    seed = read_seed()
    hard = read_list(args.hard, bundle)
    hard_set = set(hard)
    # The easy words come first, in their order; then the shuffled common words.
    first = [w for w in read_ordered(args.first, bundle) if w not in hard_set] if args.first else []
    first_set = set(first)
    common = [w for w in read_list(args.words, bundle) if w not in hard_set and w not in first_set]
    words = first + shuffled(common, seed, "words")
    mega_order = shuffled(hard, seed, "mega")
    if args.replace:
        pairs = read_replacements(args.replace, bundle)
        words = apply_replacements(words, pairs)
        mega_order = apply_replacements(mega_order, pairs)
    count = min(args.count, len(words))
    out: Path = args.out

    write_json(out / "words.json", {"v": 2, "words": bundle.words})
    write_json(out / "forms.json", {"v": 2, "forms": bundle.forms})
    for n in range(1, count + 1):
        write_game(bundle, out, word_game_id(n), words[n - 1])
    log.info("wrote %d word games", count)

    week = monday_of(args.today or prague_today())
    last_week = week - dt.timedelta(days=7)
    # Next week's game goes out now too. GitHub starts the nightly run hours late, and
    # the game must not wait for it at midnight on Sunday: the browser switches to next
    # week by its own clock.
    next_week = week + dt.timedelta(days=7)
    write_game(bundle, out, week_game_id(week), mega_word(mega_order, week))
    write_game(bundle, out, week_game_id(next_week), mega_word(mega_order, next_week))
    write_json(
        out / "games" / f"{week_game_id(last_week)}.answer.json",
        {"v": 2, "id": week_game_id(last_week), "word": mega_word(mega_order, last_week)},
    )
    log.info("wrote mega words of the weeks %s and %s, and the answer of %s", week, next_week, last_week)

    write_json(
        out / "games.json",
        {
            "v": 2,
            "words": count,
            "week": week.isoformat(),
            "lastWeek": last_week.isoformat(),
            "nextWeek": next_week.isoformat(),
        },
    )
    shutil.copyfile(args.bundle / "meta.json", out / "bundle-meta.json")


if __name__ == "__main__":
    main()
