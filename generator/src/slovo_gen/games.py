"""The games: which word each game has, the ranks of all words, and the masked rank file.

See docs/DATA-FORMAT.md. Word games are p1, p2, ... Mega word games are w<monday>.
"""

from __future__ import annotations

import datetime as dt
import hashlib
import hmac
from typing import TYPE_CHECKING
from zoneinfo import ZoneInfo

import numpy as np

if TYPE_CHECKING:
    from numpy.typing import NDArray

    from slovo_gen.common import Bundle

PRAGUE = ZoneInfo("Europe/Prague")
# Week 0 of the mega words. Changing it changes the mega word of every week.
FIRST_MONDAY = dt.date(2026, 11, 30)
MAX_RANK = 0xFFFF


def shuffled(words: list[str], seed: bytes, salt: str) -> list[str]:
    """The words in the order of the game. The same seed and salt give the same order."""
    key = seed + b"|" + salt.encode()
    return sorted(words, key=lambda w: hmac.new(key, w.encode(), hashlib.sha256).digest())


def word_game_id(number: int) -> str:
    return f"p{number}"


def week_game_id(monday: dt.date) -> str:
    return f"w{monday.isoformat()}"


def monday_of(day: dt.date) -> dt.date:
    return day - dt.timedelta(days=day.weekday())


def prague_today(now: dt.datetime | None = None) -> dt.date:
    return (now or dt.datetime.now(tz=dt.UTC)).astimezone(PRAGUE).date()


def mega_word(order: list[str], monday: dt.date) -> str:
    """Weeks run through the shuffled hard words and start again at the end."""
    weeks = (monday - FIRST_MONDAY).days // 7
    return order[weeks % len(order)]


def similarity_order(bundle: Bundle, secret: str) -> NDArray[np.intp]:
    """Word indices from the most similar to the least similar. The secret word is first.

    If the bundle has a reranked list for the secret, its words come next, in its order.
    The vectors order the rest.
    """
    index = bundle.index()
    idx = index[secret]
    vectors = bundle.vectors.astype(np.float32)
    sims = vectors @ vectors[idx]
    sims[idx] = np.inf  # the secret is always rank 1, even if another word has the same vector
    by_vector = np.argsort(-sims, kind="stable")
    listed = bundle.rerank.get(secret)
    if not listed:
        return by_vector
    head = list(dict.fromkeys([idx] + [index[w] for w in listed if w in index]))
    placed = np.zeros(len(bundle.words), dtype=bool)
    placed[head] = True
    return np.concatenate([np.array(head, dtype=np.intp), by_vector[~placed[by_vector]]])


def rank_all(bundle: Bundle, secret: str) -> list[str]:
    """All words from the most similar to the least similar. The secret word is first."""
    return [bundle.words[int(i)] for i in similarity_order(bundle, secret)]


def ranks_by_index(bundle: Bundle, secret: str) -> NDArray[np.uint16]:
    """ranks[i] is the rank of bundle.words[i]."""
    if len(bundle.words) > MAX_RANK:
        msg = f"{len(bundle.words)} words do not fit in 16-bit ranks"
        raise ValueError(msg)
    order = similarity_order(bundle, secret)
    ranks = np.empty(len(order), dtype=np.uint16)
    ranks[order] = np.arange(1, len(order) + 1, dtype=np.uint16)
    return ranks


def mask(data: bytes, game_id: str) -> bytes:
    """XOR with sha256("slovo|" + id), repeated. The same call unmasks."""
    key = np.frombuffer(hashlib.sha256(f"slovo|{game_id}".encode()).digest(), dtype=np.uint8)
    raw = np.frombuffer(data, dtype=np.uint8)
    return (raw ^ np.resize(key, raw.size)).tobytes()


def encode_ranks(ranks: NDArray[np.uint16], game_id: str) -> bytes:
    return mask(ranks.astype("<u2").tobytes(), game_id)


def decode_ranks(data: bytes, game_id: str) -> NDArray[np.uint16]:
    return np.frombuffer(mask(data, game_id), dtype="<u2").astype(np.uint16)
