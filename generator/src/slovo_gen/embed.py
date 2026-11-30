"""Turn the vocabulary into a bundle: words, unit vectors and the forms map.

Models:
  fasttext  Czech fastText vectors (cc.cs.300.vec.gz), read from a local file.
  bge       BAAI/bge-m3 through sentence-transformers, on the local CPU or GPU.
  openai    text-embedding-3-large through the OpenAI API (needs OPENAI_API_KEY).

A word the model does not know is left out of the bundle. This step runs once, on a
developer machine. The bundle then goes up as a GitHub release asset.
"""

from __future__ import annotations

import argparse
import gzip
import json
import logging
import os
import urllib.request
from pathlib import Path
from typing import TYPE_CHECKING

import numpy as np

from slovo_gen.common import Bundle, save_bundle, unit_rows

if TYPE_CHECKING:
    from numpy.typing import NDArray

log = logging.getLogger(__name__)

OPENAI_URL = "https://api.openai.com/v1/embeddings"
OPENAI_MODEL = "text-embedding-3-large"
OPENAI_BATCH = 1000


def embed_fasttext(words: list[str], vec_path: Path) -> tuple[list[str], NDArray[np.float32]]:
    """Read only the rows of our words from the 2-million-word text file."""
    wanted = set(words)
    found: dict[str, NDArray[np.float32]] = {}
    with gzip.open(vec_path, "rt", encoding="utf-8", errors="replace") as f:
        next(f)  # header: count and dimension
        for line in f:
            word, _, rest = line.partition(" ")
            if word in wanted and word not in found:
                found[word] = np.array(rest.split(), dtype=np.float32)
    kept = [w for w in words if w in found]
    return kept, np.stack([found[w] for w in kept])


def embed_bge(words: list[str]) -> tuple[list[str], NDArray[np.float32]]:
    from sentence_transformers import SentenceTransformer  # noqa: PLC0415 - optional, heavy

    model = SentenceTransformer("BAAI/bge-m3")
    vectors = model.encode(words, batch_size=256, show_progress_bar=True, convert_to_numpy=True)
    return words, np.asarray(vectors, dtype=np.float32)


def embed_openai(words: list[str]) -> tuple[list[str], NDArray[np.float32]]:
    key = os.environ.get("OPENAI_API_KEY")
    if not key:
        msg = "OPENAI_API_KEY is not set"
        raise SystemExit(msg)
    rows: list[list[float]] = []
    for start in range(0, len(words), OPENAI_BATCH):
        batch = words[start : start + OPENAI_BATCH]
        body = json.dumps({"model": OPENAI_MODEL, "input": batch}).encode()
        request = urllib.request.Request(
            OPENAI_URL, data=body, headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"}
        )
        with urllib.request.urlopen(request, timeout=120) as response:  # noqa: S310 - fixed https URL
            doc = json.load(response)
        rows.extend(item["embedding"] for item in sorted(doc["data"], key=lambda d: d["index"]))
        log.info("openai: %d / %d", len(rows), len(words))
    return words, np.array(rows, dtype=np.float32)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--vocab", type=Path, required=True, help="directory with vocab.tsv and forms.json")
    parser.add_argument("--model", choices=["fasttext", "bge", "openai"], required=True)
    parser.add_argument("--vec", type=Path, help="cc.cs.300.vec.gz (fasttext only)")
    parser.add_argument("--out", type=Path, required=True, help="bundle directory to write")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")

    vocab_dir: Path = args.vocab
    words = [line.split("\t")[0] for line in (vocab_dir / "vocab.tsv").read_text(encoding="utf-8").splitlines()]
    if args.model == "fasttext":
        if args.vec is None:
            parser.error("--vec is required for fasttext")
        kept, vectors = embed_fasttext(words, args.vec)
    elif args.model == "bge":
        kept, vectors = embed_bge(words)
    else:
        kept, vectors = embed_openai(words)
    log.info("%s: %d of %d words have a vector", args.model, len(kept), len(words))

    kept_set = set(kept)
    all_forms: dict[str, str] = json.loads((vocab_dir / "forms.json").read_text(encoding="utf-8"))["forms"]
    forms = {f: lemma for f, lemma in all_forms.items() if lemma in kept_set}
    save_bundle(Bundle(words=kept, vectors=unit_rows(vectors), forms=forms, model=args.model), args.out)


if __name__ == "__main__":
    main()
