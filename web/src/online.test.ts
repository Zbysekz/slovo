import { describe, expect, it } from "vitest";
import { Online } from "./online";
import type { Account, Remote } from "./remote";
import { type KeyValueStore, LocalCache } from "./storage";

class MemoryStore implements KeyValueStore {
  private readonly m = new Map<string, string>();
  get length(): number {
    return this.m.size;
  }
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.m.set(k, v);
  }
  removeItem(k: string): void {
    this.m.delete(k);
  }
  key(i: number): string | null {
    return [...this.m.keys()][i] ?? null;
  }
}

describe("Online", () => {
  it("asks for statistics only after the sign-in", async () => {
    const calls: string[] = [];
    let finishSignIn: (acc: Account) => void = () => undefined;
    const remote = {
      onAccountChange: () => undefined,
      ensureAccount: () =>
        new Promise<Account>((resolve) => {
          finishSignIn = (acc) => {
            calls.push("signed in");
            resolve(acc);
          };
        }),
      loadGames: () => Promise.resolve([]),
      gameStats: () => {
        calls.push("stats");
        return Promise.resolve({ players: 0, solved: 0, averageGuesses: null });
      },
    } as unknown as Remote;
    const online = new Online(remote, new LocalCache(new MemoryStore()), () => undefined, () => undefined);
    const started = online.start(() => Promise.resolve(undefined));
    const stats = online.gameStats("w2026-12-07");
    await Promise.resolve();
    expect(calls).toEqual([]);
    finishSignIn({ id: "u1", email: null, anonymous: true });
    await stats;
    await started;
    expect(calls).toEqual(["signed in", "stats"]);
  });
});
