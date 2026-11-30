// One guess: raw input in, a verdict out.

import { type GameData, rankOf, type Vocab } from "./data";
import type { GameProgress } from "./progress";
import { isValidWord, normalise, toLemma } from "./text";

/** input is what the player typed (normalised); word is its base form from the forms map. */
export type Verdict =
  | { kind: "empty" }
  | { kind: "invalid"; input: string }
  | { kind: "unknown"; input: string; word: string }
  | { kind: "duplicate"; input: string; word: string; rank: number }
  | { kind: "ok"; input: string; word: string; rank: number };

export function judge(
  raw: string,
  game: GameData,
  vocab: Vocab,
  forms: ReadonlyMap<string, string>,
  progress: GameProgress,
): Verdict {
  const input = normalise(raw);
  if (input === "") return { kind: "empty" };
  if (!isValidWord(input)) return { kind: "invalid", input };
  const word = toLemma(input, forms);
  const seen = progress.guesses.find((g) => g.w === word);
  if (seen !== undefined) return { kind: "duplicate", input, word, rank: seen.r };
  const rank = rankOf(word, game, vocab);
  if (rank === null) return { kind: "unknown", input, word };
  return { kind: "ok", input, word, rank };
}

/**
 * Takes the rank of each saved guess from the game file again. The ranks change when the
 * word bundle changes; a game started before that would show old and new ranks side by
 * side. A word the vocabulary no longer has keeps its old rank. Returns the same object
 * when nothing changes.
 */
export function rerank(p: GameProgress, game: GameData, vocab: Vocab): GameProgress {
  const guesses = p.guesses.map((g) => {
    const r = rankOf(g.w, game, vocab);
    return r === null || r === g.r ? g : { ...g, r };
  });
  return guesses.every((g, i) => g === p.guesses[i]) ? p : { ...p, guesses };
}
