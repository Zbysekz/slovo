// Local cache of progress in the browser, one entry per game. It is always written first,
// so the game never waits on the network.

import { isGameId } from "./games";
import { emptyGame, type GameProgress, parseGuesses } from "./progress";

const PREFIX = "slovo:game:";
/** Keys of the old daily game. They are dropped on start. */
const LEGACY_PREFIX = "slovo:day:";

/** The part of the Web Storage API that the cache uses. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key(index: number): string | null;
  readonly length: number;
}

function timeOrNull(v: unknown): string | null {
  return typeof v === "string" ? v : null;
}

export class LocalCache {
  constructor(private readonly store: KeyValueStore) {}

  load(game: string): GameProgress {
    const raw = this.store.getItem(PREFIX + game);
    if (raw === null) return emptyGame(game);
    const data = JSON.parse(raw) as { guesses?: unknown; solvedAt?: unknown; gaveUpAt?: unknown };
    return {
      game,
      guesses: parseGuesses(data.guesses),
      solvedAt: timeOrNull(data.solvedAt),
      gaveUpAt: timeOrNull(data.gaveUpAt),
    };
  }

  save(p: GameProgress): void {
    const value = JSON.stringify({ guesses: p.guesses, solvedAt: p.solvedAt, gaveUpAt: p.gaveUpAt });
    this.store.setItem(PREFIX + p.game, value);
  }

  /** Every game in the cache, sorted by id. */
  all(): GameProgress[] {
    return this.keysWith(PREFIX)
      .filter(isGameId)
      .sort()
      .map((id) => this.load(id));
  }

  clear(): void {
    for (const id of this.keysWith(PREFIX)) this.store.removeItem(PREFIX + id);
  }

  /** Removes the entries of the old daily game. */
  dropLegacy(): void {
    for (const k of this.keysWith(LEGACY_PREFIX)) this.store.removeItem(LEGACY_PREFIX + k);
  }

  private keysWith(prefix: string): string[] {
    const out: string[] = [];
    for (let i = 0; i < this.store.length; i++) {
      const k = this.store.key(i);
      if (k?.startsWith(prefix)) out.push(k.slice(prefix.length));
    }
    return out;
  }
}
