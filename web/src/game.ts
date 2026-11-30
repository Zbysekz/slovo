// One guess: raw input in, a verdict out.

import type { DayData } from "./data";
import { wordHash } from "./hash";
import type { DayProgress } from "./progress";
import { isValidWord, normalise, toLemma } from "./text";

export type Verdict =
  | { kind: "empty" }
  | { kind: "invalid"; input: string }
  | { kind: "unknown"; word: string }
  | { kind: "duplicate"; word: string; rank: number }
  | { kind: "ok"; word: string; rank: number };

export async function judge(
  raw: string,
  data: DayData,
  forms: ReadonlyMap<string, string>,
  day: DayProgress,
): Promise<Verdict> {
  const input = normalise(raw);
  if (input === "") return { kind: "empty" };
  if (!isValidWord(input)) return { kind: "invalid", input };
  const word = toLemma(input, forms);
  const seen = day.guesses.find((g) => g.w === word);
  if (seen !== undefined) return { kind: "duplicate", word, rank: seen.r };
  const rank = data.ranks.get(await wordHash(data.date, word, data.hashLen));
  if (rank === undefined) return { kind: "unknown", word };
  return { kind: "ok", word, rank };
}
