// Statistics over all saved days.

import { addDays } from "./day";
import type { DayProgress } from "./progress";

export interface Stats {
  played: number;
  solved: number;
  currentStreak: number;
  bestStreak: number;
  /** Average number of guesses in solved games, or null with no solved game. */
  averageGuesses: number | null;
}

function guessesToWin(day: DayProgress): number {
  const i = day.guesses.findIndex((g) => g.r === 1);
  return i < 0 ? day.guesses.length : i + 1;
}

/**
 * A streak is a run of solved days with no gap. The current streak ends today, or
 * yesterday when today is not solved yet.
 */
export function computeStats(days: readonly DayProgress[], today: string): Stats {
  const played = days.filter((d) => d.guesses.length > 0);
  const solvedDays = played.filter((d) => d.solvedAt !== null);
  const solvedSet = new Set(solvedDays.map((d) => d.date));

  let best = 0;
  for (const d of solvedSet) {
    if (solvedSet.has(addDays(d, -1))) continue;
    let len = 1;
    while (solvedSet.has(addDays(d, len))) len++;
    best = Math.max(best, len);
  }

  let cursor = solvedSet.has(today) ? today : addDays(today, -1);
  let current = 0;
  while (solvedSet.has(cursor)) {
    current++;
    cursor = addDays(cursor, -1);
  }

  const total = solvedDays.reduce((sum, d) => sum + guessesToWin(d), 0);
  return {
    played: played.length,
    solved: solvedDays.length,
    currentStreak: current,
    bestStreak: best,
    averageGuesses: solvedDays.length === 0 ? null : total / solvedDays.length,
  };
}
