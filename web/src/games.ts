// Game ids (docs/DATA-FORMAT.md): words are "p<n>", weekly mega words are "w<monday>".

import type { Published } from "./data";

export type GameKind = "word" | "week";

const WORD_ID = /^p([1-9][0-9]*)$/u;
const WEEK_ID = /^w(\d{4}-\d{2}-\d{2})$/u;

export function wordId(n: number): string {
  return `p${String(n)}`;
}

export function weekId(monday: string): string {
  return `w${monday}`;
}

/** The word number of a "p<n>" id, or null for any other id. */
export function wordNumber(id: string): number | null {
  const m = WORD_ID.exec(id);
  return m?.[1] === undefined ? null : Number(m[1]);
}

/** The Monday of a "w<monday>" id, or null for any other id. */
export function weekMonday(id: string): string | null {
  return WEEK_ID.exec(id)?.[1] ?? null;
}

export function isGameId(id: string): boolean {
  return wordNumber(id) !== null || weekMonday(id) !== null;
}

export function kindOf(id: string): GameKind {
  return weekMonday(id) === null ? "word" : "week";
}

/** The page link that opens a game: "#12" for word 12, "#megaslovo" for the mega word. */
export function gameLink(id: string): string {
  const n = wordNumber(id);
  return n === null ? "#megaslovo" : `#${String(n)}`;
}

export type LinkTarget = { kind: "word"; n: number } | { kind: "week" };

/** What a page link asks for. Null when the link is not a game, or the word is not out yet. */
export function parseGameLink(hash: string, published: number): LinkTarget | null {
  if (hash === "#megaslovo") return { kind: "week" };
  const m = /^#([1-9][0-9]{0,5})$/u.exec(hash);
  if (m?.[1] === undefined) return null;
  const n = Number(m[1]);
  return n <= published ? { kind: "word", n } : null;
}

/**
 * The word to play: the lowest number from 1 to published that the player has not
 * finished. Null when every published word is finished.
 */
export function nextWord(finished: ReadonlySet<string>, published: number): number | null {
  for (let n = 1; n <= published; n++) {
    if (!finished.has(wordId(n))) return n;
  }
  return null;
}

/** The mega word to show, and where the answer of the week before it is. */
export interface WeekPlan {
  /** Monday of the mega word to play. */
  week: string;
  /** The previous week's answer: in its answer file, or as rank 1 of its game file. */
  last: { from: "answer" | "game"; id: string };
}

/**
 * Picks the mega word by the Prague clock (monday), not by the date of the nightly run.
 * From midnight on Sunday the published next week is the current one, even when the run
 * that moves "week" on has not come yet. Its previous week is then the published "week",
 * which has no answer file yet, so the answer comes from that game file.
 */
export function activeWeek(published: Published, monday: string): WeekPlan {
  const next = published.nextWeek;
  if (next !== null && monday >= next) return { week: next, last: { from: "game", id: weekId(published.week) } };
  return { week: published.week, last: { from: "answer", id: weekId(published.lastWeek) } };
}
