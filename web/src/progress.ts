// Player progress for one game day, and the merge of two copies of it.

export interface Guess {
  /** The lemma, after normalisation and the forms map. */
  w: string;
  /** Its rank on that day. */
  r: number;
  /** Time of the guess, ISO 8601 UTC. */
  t: string;
}

export interface DayProgress {
  date: string;
  guesses: Guess[];
  /** ISO time of the winning guess, or null. */
  solvedAt: string | null;
}

export function emptyDay(date: string): DayProgress {
  return { date, guesses: [], solvedAt: null };
}

/** Adds a guess. A second guess of the same word changes nothing. */
export function addGuess(day: DayProgress, guess: Guess): DayProgress {
  if (day.guesses.some((g) => g.w === guess.w)) return day;
  const solvedAt = day.solvedAt ?? (guess.r === 1 ? guess.t : null);
  return { date: day.date, guesses: [...day.guesses, guess], solvedAt };
}

function earlier(a: string | null, b: string | null): string | null {
  if (a === null) return b;
  if (b === null) return a;
  return a <= b ? a : b;
}

/**
 * Merges two copies of the same day: the union of guesses by word, the earliest time of
 * each, and solved if either copy is solved.
 */
export function mergeDay(a: DayProgress, b: DayProgress): DayProgress {
  const byWord = new Map<string, Guess>();
  for (const g of [...a.guesses, ...b.guesses]) {
    const seen = byWord.get(g.w);
    if (seen === undefined || g.t < seen.t) byWord.set(g.w, g);
  }
  const guesses = [...byWord.values()].sort((x, y) => (x.t < y.t ? -1 : x.t > y.t ? 1 : 0));
  return { date: a.date, guesses, solvedAt: earlier(a.solvedAt, b.solvedAt) };
}

/** True when two copies hold the same guesses and the same solved time. */
export function sameDay(a: DayProgress, b: DayProgress): boolean {
  if (a.solvedAt !== b.solvedAt || a.guesses.length !== b.guesses.length) return false;
  return a.guesses.every((g, i) => {
    const h = b.guesses[i];
    return h?.w === g.w && h.r === g.r && h.t === g.t;
  });
}

export interface Reconciled {
  /** Every day, merged. Write these to the local cache. */
  merged: DayProgress[];
  /** The days the server does not have in this form. Send these up. */
  toPush: DayProgress[];
}

/** Merges the local cache with the rows from the server, day by day. */
export function reconcile(local: readonly DayProgress[], remote: readonly DayProgress[]): Reconciled {
  const remoteByDate = new Map(remote.map((d) => [d.date, d]));
  const localByDate = new Map(local.map((d) => [d.date, d]));
  const dates = [...new Set([...localByDate.keys(), ...remoteByDate.keys()])].sort();
  const merged: DayProgress[] = [];
  const toPush: DayProgress[] = [];
  for (const date of dates) {
    const l = localByDate.get(date) ?? emptyDay(date);
    const r = remoteByDate.get(date);
    const m = mergeDay(l, r ?? emptyDay(date));
    merged.push(m);
    if (m.guesses.length > 0 && (r === undefined || !sameDay(m, r))) toPush.push(m);
  }
  return { merged, toPush };
}

function isGuess(v: unknown): v is Guess {
  if (typeof v !== "object" || v === null) return false;
  const g = v as Record<string, unknown>;
  return typeof g.w === "string" && typeof g.r === "number" && typeof g.t === "string";
}

/** Checks data from storage or the network. Throws when it does not fit. */
export function parseGuesses(v: unknown): Guess[] {
  if (!Array.isArray(v) || !v.every(isGuess)) {
    throw new Error("Neplatný formát uložených pokusů.");
  }
  return v.map((g) => ({ w: g.w, r: g.r, t: g.t }));
}
