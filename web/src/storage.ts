// Local cache of progress in the browser. It is always written first, so the game never
// waits on the network.

import { type DayProgress, emptyDay, parseGuesses } from "./progress";

const PREFIX = "slovo:day:";

/** The part of the Web Storage API that the cache uses. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key(index: number): string | null;
  readonly length: number;
}

export class LocalCache {
  constructor(private readonly store: KeyValueStore) {}

  load(date: string): DayProgress {
    const raw = this.store.getItem(PREFIX + date);
    if (raw === null) return emptyDay(date);
    const data = JSON.parse(raw) as { guesses?: unknown; solvedAt?: unknown };
    const solvedAt = typeof data.solvedAt === "string" ? data.solvedAt : null;
    return { date, guesses: parseGuesses(data.guesses), solvedAt };
  }

  save(day: DayProgress): void {
    const value = JSON.stringify({ guesses: day.guesses, solvedAt: day.solvedAt });
    this.store.setItem(PREFIX + day.date, value);
  }

  /** Every day in the cache, oldest first. */
  all(): DayProgress[] {
    return this.dates()
      .sort()
      .map((d) => this.load(d));
  }

  clear(): void {
    for (const d of this.dates()) this.store.removeItem(PREFIX + d);
  }

  private dates(): string[] {
    const out: string[] = [];
    for (let i = 0; i < this.store.length; i++) {
      const k = this.store.key(i);
      if (k?.startsWith(PREFIX)) out.push(k.slice(PREFIX.length));
    }
    return out;
  }
}
