// Sends saved days to the server in the background, a short time after the last change.

import type { DayProgress } from "./progress";

export type SaveFn = (day: DayProgress) => Promise<void>;
export type ErrorFn = (err: unknown) => void;

export class SyncQueue {
  private readonly pending = new Map<string, DayProgress>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly save: SaveFn,
    private readonly onError: ErrorFn,
    private readonly delayMs = 800,
  ) {}

  /** Queues a day. A later change of the same day replaces the earlier one. */
  push(day: DayProgress): void {
    this.pending.set(day.date, day);
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      void this.flush();
    }, this.delayMs);
  }

  /** Sends all queued days now. A failed day goes back into the queue. */
  async flush(): Promise<void> {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    const days = [...this.pending.values()];
    this.pending.clear();
    for (const day of days) {
      try {
        await this.save(day);
      } catch (err: unknown) {
        if (!this.pending.has(day.date)) this.pending.set(day.date, day);
        this.onError(err);
      }
    }
  }
}
