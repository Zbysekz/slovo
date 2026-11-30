"""The fastText step gives each word the mean of its forms."""

from __future__ import annotations

import gzip
from typing import TYPE_CHECKING

import numpy as np

from slovo_gen.embed import embed_fasttext

if TYPE_CHECKING:
    from pathlib import Path


def write_vec(path: Path, rows: dict[str, list[float]]) -> None:
    with gzip.open(path, "wt", encoding="utf-8") as f:
        f.write(f"{len(rows)} 2\n")
        for word, vector in rows.items():
            f.write(word + " " + " ".join(str(x) for x in vector) + "\n")


def test_mean_of_unit_vectors_of_all_forms(tmp_path: Path) -> None:
    vec = tmp_path / "v.vec.gz"
    write_vec(vec, {"kniha": [2.0, 0.0], "knihu": [0.0, 5.0], "pes": [1.0, 1.0]})
    kept, vectors = embed_fasttext(["kniha", "pes"], {"knihu": "kniha", "psa": "pes"}, vec)
    assert kept == ["kniha", "pes"]
    np.testing.assert_allclose(vectors[0], [1.0, 1.0])
    np.testing.assert_allclose(vectors[1], [2**-0.5, 2**-0.5], rtol=1e-6)


def test_word_without_its_own_vector_is_left_out(tmp_path: Path) -> None:
    vec = tmp_path / "v.vec.gz"
    write_vec(vec, {"knihu": [0.0, 1.0], "pes": [1.0, 0.0]})
    kept, _ = embed_fasttext(["kniha", "pes"], {"knihu": "kniha"}, vec)
    assert kept == ["pes"]
