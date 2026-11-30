// Player progress in one game, and the merge of two copies of it (docs/DATA-FORMAT.md).

export interface Guess {
  /** The base word, after normalisation and the forms map. */
  w: string;
  /** Its rank in this game. */
  r: number;
  /** Time of the guess, ISO 8601 UTC. */
  t: string;
}

export interface GameProgress {
  /** Game id: "p<n>" or "w<monday>". */
  game: string;
  guesses: Guess[];
  /** ISO time of the winning guess, or null. */
  solvedAt: string | null;
  /** ISO time when the player gave up, or null. */
  gaveUpAt: string | null;
}

export function emptyGame(game: string): GameProgress {
  return { game, guesses: [], solvedAt: null, gaveUpAt: null };
}

/** A game is finished when it is solved or given up. */
export function isFinished(p: GameProgress): boolean {
  return p.solvedAt !== null || p.gaveUpAt !== null;
}

/** Number of guesses up to and with the winning one, or all guesses if not solved. */
export function guessesToWin(p: GameProgress): number {
  const i = p.guesses.findIndex((g) => g.r === 1);
  return i < 0 ? p.guesses.length : i + 1;
}

/** Adds a guess. A repeated word, or any guess in a finished game, changes nothing. */
export function addGuess(p: GameProgress, guess: Guess): GameProgress {
  if (isFinished(p) || p.guesses.some((g) => g.w === guess.w)) return p;
  return { ...p, guesses: [...p.guesses, guess], solvedAt: guess.r === 1 ? guess.t : null };
}

/** Marks the game as given up. A finished game stays as it is. */
export function giveUp(p: GameProgress, at: string): GameProgress {
  return isFinished(p) ? p : { ...p, gaveUpAt: at };
}

function earlier(a: string | null, b: string | null): string | null {
  if (a === null) return b;
  if (b === null) return a;
  return a <= b ? a : b;
}

/**
 * Merges two copies of the same game: the union of guesses by word with the earliest
 * time of each; solvedAt and gaveUpAt are each the earliest of the two copies.
 */
export function mergeGame(a: GameProgress, b: GameProgress): GameProgress {
  const byWord = new Map<string, Guess>();
  for (const g of [...a.guesses, ...b.guesses]) {
    const seen = byWord.get(g.w);
    if (seen === undefined || g.t < seen.t) byWord.set(g.w, g);
  }
  const guesses = [...byWord.values()].sort((x, y) => (x.t < y.t ? -1 : x.t > y.t ? 1 : 0));
  return {
    game: a.game,
    guesses,
    solvedAt: earlier(a.solvedAt, b.solvedAt),
    gaveUpAt: earlier(a.gaveUpAt, b.gaveUpAt),
  };
}

/** True when two copies hold the same guesses and the same times. */
export function sameGame(a: GameProgress, b: GameProgress): boolean {
  if (a.solvedAt !== b.solvedAt || a.gaveUpAt !== b.gaveUpAt || a.guesses.length !== b.guesses.length) return false;
  return a.guesses.every((g, i) => {
    const h = b.guesses[i];
    return h?.w === g.w && h.r === g.r && h.t === g.t;
  });
}

export interface Reconciled {
  /** Every game, merged. Write these to the local cache. */
  merged: GameProgress[];
  /** The games the server does not have in this form. Send these up. */
  toPush: GameProgress[];
}

function hasContent(p: GameProgress): boolean {
  return p.guesses.length > 0 || isFinished(p);
}

/** Merges the local cache with the rows from the server, game by game. */
export function reconcile(local: readonly GameProgress[], remote: readonly GameProgress[]): Reconciled {
  const remoteById = new Map(remote.map((p) => [p.game, p]));
  const localById = new Map(local.map((p) => [p.game, p]));
  const ids = [...new Set([...localById.keys(), ...remoteById.keys()])].sort();
  const merged: GameProgress[] = [];
  const toPush: GameProgress[] = [];
  for (const id of ids) {
    const r = remoteById.get(id);
    const m = mergeGame(localById.get(id) ?? emptyGame(id), r ?? emptyGame(id));
    merged.push(m);
    if (hasContent(m) && (r === undefined || !sameGame(m, r))) toPush.push(m);
  }
  return { merged, toPush };
}

function isGuess(v: unknown): v is Guess {
  if (typeof v !== "object" || v === null) return false;
  const g = v as Record<string, unknown>;
  return typeof g.w === "string" && typeof g.r === "number" && typeof g.t === "string";
}

/** Checks guesses from storage or the network. Throws when they do not fit. */
export function parseGuesses(v: unknown): Guess[] {
  if (!Array.isArray(v) || !v.every(isGuess)) {
    throw new Error("Neplatný formát uložených pokusů.");
  }
  return v.map((g) => ({ w: g.w, r: g.r, t: g.t }));
}
