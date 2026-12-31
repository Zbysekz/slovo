"""Rules shared by every step: word normalisation and the bundle files.

docs/DATA-FORMAT.md is the contract. The web app follows the same rules.
"""

from __future__ import annotations

import json
import re
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path
from typing import TYPE_CHECKING

import numpy as np

if TYPE_CHECKING:
    from numpy.typing import NDArray

VALID_WORD = re.compile(r"^[a-záčďéěíňóřšťúůýž]+$")


def normalise(raw: str) -> str | None:
    """Return the word in its lookup form, or None if it is not a valid word."""
    word = unicodedata.normalize("NFC", raw).strip().lower()
    return word if VALID_WORD.match(word) else None


RERANK_FILE = "rerank.json"


@dataclass(frozen=True)
class Bundle:
    """Words with their unit vectors (row i belongs to words[i]) and the forms map.

    rerank maps a secret word to its nearest words, closest first, as a language model
    ordered them. Those words take ranks 2, 3, ...; the vectors order the rest.
    """

    words: list[str]
    vectors: NDArray[np.float16]
    forms: dict[str, str]
    model: str
    rerank: dict[str, list[str]] = field(default_factory=dict)

    def index(self) -> dict[str, int]:
        return {w: i for i, w in enumerate(self.words)}


def save_bundle(bundle: Bundle, out_dir: Path) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "words.txt").write_text("\n".join(bundle.words) + "\n", encoding="utf-8")
    np.save(out_dir / "vectors.f16.npy", bundle.vectors)
    write_json(out_dir / "forms.json", {"v": 1, "forms": bundle.forms})
    meta = {"model": bundle.model, "count": len(bundle.words), "dim": int(bundle.vectors.shape[1])}
    write_json(out_dir / "meta.json", meta)
    if bundle.rerank:
        write_json(out_dir / RERANK_FILE, {"v": 1, "words": bundle.rerank})


def load_bundle(bundle_dir: Path) -> Bundle:
    words = (bundle_dir / "words.txt").read_text(encoding="utf-8").split()
    vectors: NDArray[np.float16] = np.load(bundle_dir / "vectors.f16.npy")
    forms_doc = json.loads((bundle_dir / "forms.json").read_text(encoding="utf-8"))
    meta = json.loads((bundle_dir / "meta.json").read_text(encoding="utf-8"))
    if vectors.shape[0] != len(words):
        msg = f"{bundle_dir}: {len(words)} words but {vectors.shape[0]} vectors"
        raise ValueError(msg)
    rerank: dict[str, list[str]] = {}
    rerank_path = bundle_dir / RERANK_FILE
    if rerank_path.exists():
        rerank = {
            str(k): [str(w) for w in v] for k, v in json.loads(rerank_path.read_text(encoding="utf-8"))["words"].items()
        }
    return Bundle(words=words, vectors=vectors, forms=dict(forms_doc["forms"]), model=str(meta["model"]), rerank=rerank)


def unit_rows(matrix: NDArray[np.floating]) -> NDArray[np.float16]:
    """Scale each row to length 1, so a dot product is the cosine similarity."""
    m = matrix.astype(np.float32)
    norms = np.linalg.norm(m, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    scaled: NDArray[np.float16] = (m / norms).astype(np.float16)
    return scaled


def write_json(path: Path, doc: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(doc, ensure_ascii=False, separators=(",", ":"))
    path.write_text(text + "\n", encoding="utf-8")
