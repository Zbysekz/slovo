from __future__ import annotations

import datetime as dt
import json
import subprocess
import sys
from dataclasses import replace
from pathlib import Path

import numpy as np
import pytest

from slovo_gen.common import Bundle, load_bundle, normalise, save_bundle, unit_rows
from slovo_gen.games import (
    FIRST_MONDAY,
    decode_ranks,
    encode_ranks,
    mask,
    mega_word,
    monday_of,
    prague_today,
    rank_all,
    ranks_by_index,
    shuffled,
)
from slovo_gen.publish import apply_replacements

VECTORS_FILE = Path(__file__).resolve().parents[2] / "docs" / "test-vectors.json"


def small_bundle() -> Bundle:
    words = ["pes", "kočka", "pivo", "slad", "auto"]
    vectors = np.array(
        [[1.0, 0.1, 0.0], [0.9, 0.3, 0.0], [0.0, 1.0, 0.1], [0.1, 0.9, 0.2], [0.0, 0.0, 1.0]], dtype=np.float32
    )
    return Bundle(words=words, vectors=unit_rows(vectors), forms={"psa": "pes"}, model="test")


def test_mask_matches_shared_vectors() -> None:
    doc = json.loads(VECTORS_FILE.read_text(encoding="utf-8"))
    for case in doc["cases"]:
        ranks = np.array(case["ranks"], dtype=np.uint16)
        assert encode_ranks(ranks, case["id"]).hex() == case["bytes"]
        assert decode_ranks(bytes.fromhex(case["bytes"]), case["id"]).tolist() == case["ranks"]


def test_mask_is_its_own_inverse() -> None:
    data = bytes(range(100))
    assert mask(mask(data, "p5"), "p5") == data
    assert mask(data, "p5") != mask(data, "p6")


@pytest.mark.parametrize(
    ("raw", "expected"),
    [("  Pes ", "pes"), ("KOČKA", "kočka"), ("čas", "čas"), ("pes 2", None), ("dog-house", None), ("", None)],
)
def test_normalise(raw: str, expected: str | None) -> None:
    assert normalise(raw) == expected


def test_shuffle_depends_on_seed_and_salt_only() -> None:
    words = [f"w{i}" for i in range(50)]
    seed = b"seed-one-0123456"
    assert shuffled(words, seed, "words") == shuffled(list(reversed(words)), seed, "words")
    assert shuffled(words, seed, "words") != shuffled(words, seed, "mega")
    assert shuffled(words, seed, "words") != shuffled(words, b"seed-two-0123456", "words")


def test_mega_word_changes_weekly_and_repeats_after_the_list() -> None:
    order = ["a", "b", "c"]
    assert mega_word(order, FIRST_MONDAY) == "a"
    assert mega_word(order, FIRST_MONDAY + dt.timedelta(days=7)) == "b"
    assert mega_word(order, FIRST_MONDAY + dt.timedelta(days=21)) == "a"


def test_monday_of() -> None:
    assert monday_of(dt.date(2026, 12, 6)) == dt.date(2026, 11, 30)  # Sunday
    assert monday_of(dt.date(2026, 12, 7)) == dt.date(2026, 12, 7)  # Monday


def test_week_changes_at_prague_midnight_from_sunday_to_monday() -> None:
    # Sunday 23:30 UTC in winter is Monday 00:30 in Prague.
    assert monday_of(prague_today(dt.datetime(2026, 12, 6, 23, 30, tzinfo=dt.UTC))) == dt.date(2026, 12, 7)
    # Sunday 22:30 UTC in winter is still Sunday 23:30 in Prague.
    assert monday_of(prague_today(dt.datetime(2026, 12, 6, 22, 30, tzinfo=dt.UTC))) == dt.date(2026, 11, 30)
    # Sunday 22:30 UTC in summer is Monday 00:30 in Prague.
    assert monday_of(prague_today(dt.datetime(2027, 6, 6, 22, 30, tzinfo=dt.UTC))) == dt.date(2027, 6, 7)


def test_secret_is_rank_one_and_neighbours_follow() -> None:
    ranked = rank_all(small_bundle(), "pes")
    assert ranked[0] == "pes"
    assert ranked[1] == "kočka"
    assert ranked[-1] == "auto"


def test_ranks_by_index() -> None:
    bundle = small_bundle()
    ranks = ranks_by_index(bundle, "pivo")
    assert ranks[bundle.words.index("pivo")] == 1
    assert ranks[bundle.words.index("slad")] == 2
    assert sorted(ranks.tolist()) == [1, 2, 3, 4, 5]


def test_bundle_round_trip(tmp_path: Path) -> None:
    save_bundle(small_bundle(), tmp_path)
    loaded = load_bundle(tmp_path)
    assert loaded.words == small_bundle().words
    assert loaded.forms == {"psa": "pes"}
    assert loaded.vectors.shape == (5, 3)


def test_publish_writes_every_file(tmp_path: Path) -> None:
    bundle_dir = tmp_path / "bundle"
    save_bundle(small_bundle(), bundle_dir)
    (tmp_path / "words.txt").write_text("pes\npivo\nauto\n", encoding="utf-8")
    (tmp_path / "hard.txt").write_text("# hard words\nslad\nkočka\n", encoding="utf-8")
    out = tmp_path / "data"
    args = ["--bundle", bundle_dir, "--words", tmp_path / "words.txt", "--hard", tmp_path / "hard.txt"]
    args += ["--count", "2", "--today", "2026-12-06", "--out", out]
    subprocess.run(  # noqa: S603 - runs this package with fixed arguments
        [sys.executable, "-m", "slovo_gen.publish", *map(str, args)],
        check=True,
        env={"WORD_SEED": "test-seed-0123456789", "PATH": ""},
    )
    games = json.loads((out / "games.json").read_text(encoding="utf-8"))
    assert games == {"v": 2, "words": 2, "week": "2026-11-30", "lastWeek": "2026-11-23", "nextWeek": "2026-12-07"}
    words = json.loads((out / "words.json").read_text(encoding="utf-8"))["words"]
    assert words == small_bundle().words
    for game_id in ["p1", "p2", "w2026-11-30", "w2026-12-07"]:
        ranks = decode_ranks((out / "games" / f"{game_id}.bin").read_bytes(), game_id)
        assert sorted(ranks.tolist()) == [1, 2, 3, 4, 5]
    secrets = {words[int(np.argmin(decode_ranks((out / "games" / f"p{n}.bin").read_bytes(), f"p{n}")))] for n in (1, 2)}
    assert secrets <= {"pes", "pivo", "auto"}
    mega = words[int(np.argmin(decode_ranks((out / "games" / "w2026-11-30.bin").read_bytes(), "w2026-11-30")))]
    assert mega in {"slad", "kočka"}
    answer = json.loads((out / "games" / "w2026-11-23.answer.json").read_text(encoding="utf-8"))
    assert answer["word"] in {"slad", "kočka"}
    assert not (out / "games" / "p3.bin").exists()


def test_first_words_come_first_in_order(tmp_path: Path) -> None:
    bundle_dir = tmp_path / "bundle"
    save_bundle(small_bundle(), bundle_dir)
    (tmp_path / "words.txt").write_text("pes\npivo\nauto\n", encoding="utf-8")
    (tmp_path / "hard.txt").write_text("slad\n", encoding="utf-8")
    (tmp_path / "first.txt").write_text("# easy\nauto\nkočka\nauto\nslad\n", encoding="utf-8")
    out = tmp_path / "data"
    args = ["--bundle", bundle_dir, "--words", tmp_path / "words.txt", "--hard", tmp_path / "hard.txt"]
    args += ["--first", tmp_path / "first.txt", "--count", "4", "--today", "2026-12-06", "--out", out]
    subprocess.run(  # noqa: S603 - runs this package with fixed arguments
        [sys.executable, "-m", "slovo_gen.publish", *map(str, args)],
        check=True,
        env={"WORD_SEED": "test-seed-0123456789", "PATH": ""},
    )
    words = json.loads((out / "words.json").read_text(encoding="utf-8"))["words"]

    def secret(n: int) -> str:
        ranks = decode_ranks((out / "games" / f"p{n}.bin").read_bytes(), f"p{n}")
        return str(words[int(np.argmin(ranks))])

    # A repeat and a hard word in first.txt are left out; the rest of the list follows.
    assert [secret(1), secret(2)] == ["auto", "kočka"]
    assert {secret(3), secret(4)} == {"pes", "pivo"}


def test_reranked_words_come_first_then_the_vectors() -> None:
    bundle = replace(small_bundle(), rerank={"pes": ["auto", "neznámé", "pes", "auto", "slad"]})
    # Unknown words, the secret and repeats in the list are skipped.
    assert rank_all(bundle, "pes") == ["pes", "auto", "slad", "kočka", "pivo"]
    # A secret without a list keeps the vector order.
    assert rank_all(bundle, "pivo") == rank_all(small_bundle(), "pivo")


def test_bundle_round_trip_keeps_the_rerank(tmp_path: Path) -> None:
    save_bundle(replace(small_bundle(), rerank={"pes": ["slad"]}), tmp_path)
    assert load_bundle(tmp_path).rerank == {"pes": ["slad"]}


def test_replacement_takes_the_place_of_the_old_word(tmp_path: Path) -> None:
    bundle_dir = tmp_path / "bundle"
    save_bundle(small_bundle(), bundle_dir)
    (tmp_path / "words.txt").write_text("pes\npivo\nauto\n", encoding="utf-8")
    (tmp_path / "hard.txt").write_text("slad\n", encoding="utf-8")
    (tmp_path / "first.txt").write_text("auto\npes\npivo\n", encoding="utf-8")
    (tmp_path / "replace.txt").write_text("# swap\npes kočka\n", encoding="utf-8")
    out = tmp_path / "data"
    args = ["--bundle", bundle_dir, "--words", tmp_path / "words.txt", "--hard", tmp_path / "hard.txt"]
    args += ["--first", tmp_path / "first.txt", "--replace", tmp_path / "replace.txt"]
    args += ["--count", "3", "--today", "2026-12-06", "--out", out]
    subprocess.run(  # noqa: S603 - runs this package with fixed arguments
        [sys.executable, "-m", "slovo_gen.publish", *map(str, args)],
        check=True,
        env={"WORD_SEED": "test-seed-0123456789", "PATH": ""},
    )
    words = json.loads((out / "words.json").read_text(encoding="utf-8"))["words"]
    secrets = [
        words[int(np.argmin(decode_ranks((out / "games" / f"p{n}.bin").read_bytes(), f"p{n}")))] for n in (1, 2, 3)
    ]
    assert secrets == ["auto", "kočka", "pivo"]


def test_apply_replacements_refuses_a_word_that_is_already_secret() -> None:
    with pytest.raises(ValueError, match="already"):
        apply_replacements(["pes", "kočka"], {"pes": "kočka"})
