// Sends saved games to the server in the background, a short time after the last change.

import type { GameProgress } from "./progress";

export type SaveFn = (p: GameProgress) => Promise<void>;
export type ErrorFn = (err: unknown) => void;

export class SyncQueue {
  private readonly pending = new Map<string, GameProgress>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly save: SaveFn,
    private readonly onError: ErrorFn,
    private readonly delayMs = 800,
  ) {}

  /** Queues a game. A later change of the same game replaces the earlier one. */
  push(p: GameProgress): void {
    this.pending.set(p.game, p);
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      void this.flush();
    }, this.delayMs);
  }

  /** Sends all queued games now. A failed game goes back into the queue. */
  async flush(): Promise<void> {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    const games = [...this.pending.values()];
    this.pending.clear();
    for (const p of games) {
      try {
        await this.save(p);
      } catch (err: unknown) {
        if (!this.pending.has(p.game)) this.pending.set(p.game, p);
        this.onError(err);
      }
    }
  }
}
