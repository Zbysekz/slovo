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
