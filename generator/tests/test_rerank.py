from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest

from slovo_gen.common import Bundle, unit_rows
from slovo_gen.rerank import merge, nearest, ordered, parse_scores, write_candidates


def bundle() -> Bundle:
    words = ["pes", "kočka", "fena", "pivo", "auto"]
    vectors = np.array(
        [[1.0, 0.1, 0.0], [0.9, 0.3, 0.0], [0.8, 0.1, 0.1], [0.0, 1.0, 0.1], [0.0, 0.0, 1.0]], dtype=np.float32
    )
    return Bundle(words=words, vectors=unit_rows(vectors), forms={}, model="test")


def test_nearest_leaves_out_the_secret() -> None:
    assert nearest(bundle(), "pes", top=2) == ["fena", "kočka"]


def test_parse_scores() -> None:
    text = "## pes\n01: 90 10\n02: 5\n+: štěně:95 bad\n\n## pivo\n01: 1\n+:\n"
    assert parse_scores(text) == {"pes": ([90, 10, 5], {"štěně": 95}), "pivo": ([1], {})}


def test_ordered_sorts_by_score_and_keeps_vector_order_on_ties() -> None:
    known = {"pes", "kočka", "fena", "pivo", "auto"}
    result = ordered(["fena", "kočka", "pivo"], [50, 90, 50], {"auto": 60, "vlk": 99, "fena": 99}, known, "pes")
    # "vlk" is not a known word; "fena" is a candidate already.
    assert result == ["kočka", "auto", "fena", "pivo"]


def test_ordered_refuses_a_wrong_count() -> None:
    with pytest.raises(ValueError, match="2 scores for 3 words"):
        ordered(["fena", "kočka", "pivo"], [1, 2], {}, set(), "pes")


def test_candidates_then_merge(tmp_path: Path) -> None:
    b = bundle()
    assert write_candidates(b, ["pes", "pivo"], tmp_path, batch=1) == 2
    assert json.loads((tmp_path / "cand-001.json").read_text(encoding="utf-8")) == {"pes": nearest(b, "pes")}
    assert (tmp_path / "cand-001.txt").read_text(encoding="utf-8").startswith("## pes\n01: fena kočka")
    (tmp_path / "scores-001-a.txt").write_text("## pes\n01: 10 90 0 5\n+:\n", encoding="utf-8")
    # Batch 2 has no scores yet: skipped.
    assert set(merge(b, [tmp_path])) == {"pes"}
    (tmp_path / "scores-002-a.txt").write_text("## kočka\n01: 1\n+:\n", encoding="utf-8")
    with pytest.raises(ValueError, match="no scores"):
        merge(b, [tmp_path])
    (tmp_path / "scores-002-a.txt").write_text("## pivo\n01: 0 0 0 80\n+:\n", encoding="utf-8")
    result = merge(b, [tmp_path])
    assert result["pes"][:2] == ["kočka", "fena"]
    assert result["pivo"][0] == nearest(b, "pivo")[3]
