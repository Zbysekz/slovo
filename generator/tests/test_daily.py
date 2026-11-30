from __future__ import annotations

import datetime as dt
import json
from pathlib import Path

import numpy as np
import pytest

from slovo_gen.common import Bundle, load_bundle, normalise, save_bundle, unit_rows, word_hash
from slovo_gen.daily import EPOCH, day_document, prague_today, rank_all, shuffled, word_for_day

VECTORS_FILE = Path(__file__).resolve().parents[2] / "docs" / "test-vectors.json"


def small_bundle() -> Bundle:
    words = ["pes", "kočka", "pivo", "slad", "auto"]
    vectors = np.array(
        [[1.0, 0.1, 0.0], [0.9, 0.3, 0.0], [0.0, 1.0, 0.1], [0.1, 0.9, 0.2], [0.0, 0.0, 1.0]], dtype=np.float32
    )
    return Bundle(words=words, vectors=unit_rows(vectors), forms={"psa": "pes"}, model="test")


def test_hash_matches_shared_vectors() -> None:
    doc = json.loads(VECTORS_FILE.read_text(encoding="utf-8"))
    for case in doc["cases"]:
        assert word_hash(dt.date.fromisoformat(case["date"]), case["word"], doc["hashLen"]) == case["hash"]


@pytest.mark.parametrize(
    ("raw", "expected"),
    [("  Pes ", "pes"), ("KOČKA", "kočka"), ("čas", "čas"), ("pes 2", None), ("dog-house", None), ("", None)],
)
def test_normalise(raw: str, expected: str | None) -> None:
    assert normalise(raw) == expected


def test_same_seed_gives_same_word() -> None:
    words = [f"w{i}" for i in range(50)]
    day = dt.date(2026, 12, 1)
    assert word_for_day(shuffled(words, b"seed-one-0123456"), day) == word_for_day(
        shuffled(list(reversed(words)), b"seed-one-0123456"), day
    )
    assert shuffled(words, b"seed-one-0123456") != shuffled(words, b"seed-two-0123456")


def test_no_repeat_within_a_cycle() -> None:
    words = [f"w{i}" for i in range(30)]
    order = shuffled(words, b"seed-one-0123456")
    picked = [word_for_day(order, EPOCH + dt.timedelta(days=i)) for i in range(30)]
    assert sorted(picked) == sorted(words)


def test_secret_is_rank_one_and_neighbours_follow() -> None:
    ranked = rank_all(small_bundle(), "pes")
    assert ranked[0] == "pes"
    assert ranked[1] == "kočka"
    assert ranked[-1] == "auto"


def test_day_document_ranks() -> None:
    day = dt.date(2026, 12, 1)
    doc = day_document(day, rank_all(small_bundle(), "pivo"))
    ranks = doc["ranks"]
    assert isinstance(ranks, dict)
    assert ranks[word_hash(day, "pivo")] == 1
    assert ranks[word_hash(day, "slad")] == 2
    assert doc["size"] == 5
    assert sorted(ranks.values()) == [1, 2, 3, 4, 5]


def test_bundle_round_trip(tmp_path: Path) -> None:
    save_bundle(small_bundle(), tmp_path)
    loaded = load_bundle(tmp_path)
    assert loaded.words == small_bundle().words
    assert loaded.forms == {"psa": "pes"}
    assert loaded.vectors.shape == (5, 3)


def test_prague_day_changes_at_local_midnight() -> None:
    # 23:30 UTC in winter is 00:30 the next day in Prague.
    assert prague_today(dt.datetime(2026, 12, 1, 23, 30, tzinfo=dt.UTC)) == dt.date(2026, 12, 2)
    # 21:30 UTC in summer is 23:30 the same day in Prague.
    assert prague_today(dt.datetime(2026, 7, 1, 21, 30, tzinfo=dt.UTC)) == dt.date(2026, 7, 1)
    # 22:30 UTC in summer is 00:30 the next day in Prague.
    assert prague_today(dt.datetime(2026, 7, 1, 22, 30, tzinfo=dt.UTC)) == dt.date(2026, 7, 2)
