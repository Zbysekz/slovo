// The player's own statistics over all saved games.

import { kindOf, weekMonday } from "./games";
import { type GameProgress, guessesToWin } from "./progress";
import { addDays } from "./week";

export interface Stats {
  wordsSolved: number;
  wordsGivenUp: number;
  /** Average number of guesses in solved words, or null with none solved. */
  averageGuesses: number | null;
  megaSolved: number;
  /** Weeks in a row with the mega word solved, up to this week (or last week). */
  weekStreak: number;
  bestWeekStreak: number;
}

function solvedWeeks(games: readonly GameProgress[]): Set<string> {
  const out = new Set<string>();
  for (const g of games) {
    const monday = weekMonday(g.game);
    if (monday !== null && g.solvedAt !== null) out.add(monday);
  }
  return out;
}

/** currentWeek is the Monday of the running mega word. */
export function computeStats(games: readonly GameProgress[], currentWeek: string): Stats {
  const words = games.filter((g) => kindOf(g.game) === "word");
  const solved = words.filter((g) => g.solvedAt !== null);
  const total = solved.reduce((sum, g) => sum + guessesToWin(g), 0);
  const weeks = solvedWeeks(games);

  let best = 0;
  for (const w of weeks) {
    if (weeks.has(addDays(w, -7))) continue;
    let len = 1;
    while (weeks.has(addDays(w, 7 * len))) len++;
    best = Math.max(best, len);
  }
  let cursor = weeks.has(currentWeek) ? currentWeek : addDays(currentWeek, -7);
  let streak = 0;
  while (weeks.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -7);
  }

  return {
    wordsSolved: solved.length,
    wordsGivenUp: words.filter((g) => g.solvedAt === null && g.gaveUpAt !== null).length,
    averageGuesses: solved.length === 0 ? null : total / solved.length,
    megaSolved: weeks.size,
    weekStreak: streak,
    bestWeekStreak: best,
  };
}

/** The ids of finished games, for picking the next word. */
export function finishedIds(games: readonly GameProgress[]): Set<string> {
  return new Set(games.filter((g) => g.solvedAt !== null || g.gaveUpAt !== null).map((g) => g.game));
}
