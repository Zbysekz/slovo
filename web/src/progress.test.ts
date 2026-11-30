import { describe, expect, it } from "vitest";
import { parseDay, parseForms } from "./data";
import { judge } from "./game";
import { wordHash } from "./hash";
import { addGuess, type DayProgress, emptyDay, mergeDay, parseGuesses, reconcile } from "./progress";
import { shareText } from "./share";
import { computeStats } from "./stats";
import { type KeyValueStore, LocalCache } from "./storage";
import { SyncQueue } from "./sync";

const D = "2026-12-01";

function day(date: string, guesses: [string, number, string][], solvedAt: string | null = null): DayProgress {
  return { date, guesses: guesses.map(([w, r, t]) => ({ w, r, t })), solvedAt };
}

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

describe("addGuess", () => {
  it("ignores a repeated word and sets solvedAt on rank 1", () => {
    let d = addGuess(emptyDay(D), { w: "kočka", r: 2, t: "t1" });
    d = addGuess(d, { w: "kočka", r: 2, t: "t2" });
    expect(d.guesses).toHaveLength(1);
    d = addGuess(d, { w: "pes", r: 1, t: "t3" });
    expect(d.solvedAt).toBe("t3");
  });
});

describe("mergeDay", () => {
  it("takes the union by word with the earliest time", () => {
    const a = day(D, [["pes", 1, "2026-12-01T10:00:00Z"], ["vlk", 3, "2026-12-01T09:00:00Z"]], "2026-12-01T10:00:00Z");
    const b = day(D, [["vlk", 3, "2026-12-01T08:00:00Z"], ["auto", 800, "2026-12-01T08:30:00Z"]]);
    const m = mergeDay(a, b);
    expect(m.guesses.map((g) => g.w)).toEqual(["vlk", "auto", "pes"]);
    expect(m.guesses[0]?.t).toBe("2026-12-01T08:00:00Z");
    expect(m.solvedAt).toBe("2026-12-01T10:00:00Z");
  });

  it("keeps the earliest solved time", () => {
    const a = day(D, [["pes", 1, "b"]], "b");
    const b = day(D, [["pes", 1, "a"]], "a");
    expect(mergeDay(a, b).solvedAt).toBe("a");
    expect(mergeDay(b, a)).toEqual(mergeDay(a, b));
  });
});

describe("reconcile", () => {
  it("pushes only days that the server lacks or holds differently", () => {
    const same = day("2026-12-01", [["pes", 1, "a"]], "a");
    const localOnly = day("2026-12-02", [["vlk", 3, "b"]]);
    const remoteOnly = day("2026-12-03", [["auto", 800, "c"]]);
    const localPart = day("2026-12-04", [["les", 50, "d"]]);
    const remotePart = day("2026-12-04", [["strom", 60, "e"]]);
    const r = reconcile([same, localOnly, localPart], [same, remoteOnly, remotePart]);
    expect(r.merged.map((d) => d.date)).toEqual(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"]);
    expect(r.toPush.map((d) => d.date)).toEqual(["2026-12-02", "2026-12-04"]);
    expect(r.merged[3]?.guesses).toHaveLength(2);
  });
});

describe("parseGuesses", () => {
  it("refuses bad data", () => {
    expect(() => parseGuesses({})).toThrow();
    expect(() => parseGuesses([{ w: "pes" }])).toThrow();
    expect(parseGuesses([{ w: "pes", r: 1, t: "x", extra: 1 }])).toEqual([{ w: "pes", r: 1, t: "x" }]);
  });
});

describe("LocalCache", () => {
  it("saves, lists and clears days", () => {
    const store = new MemoryStore();
    store.setItem("other", "keep");
    const cache = new LocalCache(store);
    cache.save(day("2026-12-02", [["vlk", 3, "b"]]));
    cache.save(day("2026-12-01", [["pes", 1, "a"]], "a"));
    expect(cache.load("2026-12-01").solvedAt).toBe("a");
    expect(cache.load("2026-12-05").guesses).toEqual([]);
    expect(cache.all().map((d) => d.date)).toEqual(["2026-12-01", "2026-12-02"]);
    cache.clear();
    expect(cache.all()).toEqual([]);
    expect(store.getItem("other")).toBe("keep");
  });
});

describe("computeStats", () => {
  const won = (date: string, n: number): DayProgress =>
    day(date, [...Array.from({ length: n - 1 }, (_, i): [string, number, string] => [`w${String(i)}`, 500, "t"]), ["pes", 1, "t"]], "t");

  it("counts streaks and averages", () => {
    const days = [won("2026-12-01", 3), won("2026-12-02", 5), day("2026-12-03", [["x", 9, "t"]]), won("2026-12-04", 4), won("2026-12-05", 2)];
    const s = computeStats(days, "2026-12-06");
    expect(s).toEqual({ played: 5, solved: 4, currentStreak: 2, bestStreak: 2, averageGuesses: 3.5 });
  });

  it("keeps the streak while today is not solved yet", () => {
    expect(computeStats([won("2026-12-05", 2)], "2026-12-06").currentStreak).toBe(1);
    expect(computeStats([won("2026-12-04", 2)], "2026-12-06").currentStreak).toBe(0);
    expect(computeStats([], "2026-12-06").averageGuesses).toBeNull();
  });
});

describe("shareText", () => {
  it("counts bands and never shows the word", () => {
    const d = day(D, [["auto", 4000, "a"], ["vlk", 900, "b"], ["kočka", 2, "c"], ["pes", 1, "d"]], "d");
    const text = shareText(d, "https://slovo.zz-doupe.com/");
    expect(text).toContain("uhodnuto na 4 pokusy");
    expect(text).toContain("🔥 1  🟧 1  🧊 1");
    expect(text).not.toContain("pes");
  });
});

describe("judge", () => {
  it("returns each kind of verdict", async () => {
    const ranks: Record<string, number> = {};
    for (const [w, r] of [["pes", 1], ["kočka", 2]] as const) ranks[await wordHash(D, w, 10)] = r;
    const data = parseDay({ v: 1, date: D, size: 100, hashLen: 10, ranks }, D);
    const forms = parseForms({ v: 1, forms: { psa: "pes" } });
    const played = day(D, [["kočka", 2, "t"]]);
    expect(await judge("  ", data, forms, played)).toEqual({ kind: "empty" });
    expect(await judge("dva psi", data, forms, played)).toEqual({ kind: "invalid", input: "dva psi" });
    expect(await judge("Kočka", data, forms, played)).toEqual({ kind: "duplicate", word: "kočka", rank: 2 });
    expect(await judge("xyz", data, forms, played)).toEqual({ kind: "unknown", word: "xyz" });
    expect(await judge("PSA", data, forms, played)).toEqual({ kind: "ok", word: "pes", rank: 1 });
  });

  it("refuses a day file for another date", () => {
    expect(() => parseDay({ v: 1, date: "2026-12-02", size: 1, hashLen: 10, ranks: {} }, D)).toThrow();
  });
});

describe("SyncQueue", () => {
  it("sends the latest copy and retries a failed day", async () => {
    const sent: string[] = [];
    let fail = true;
    const errors: unknown[] = [];
    const q = new SyncQueue(
      (d) => {
        if (fail) return Promise.reject(new Error("offline"));
        sent.push(`${d.date}:${String(d.guesses.length)}`);
        return Promise.resolve();
      },
      (e) => errors.push(e),
      10_000,
    );
    q.push(day(D, [["a", 5, "t"]]));
    q.push(day(D, [["a", 5, "t"], ["b", 6, "t"]]));
    await q.flush();
    expect(errors).toHaveLength(1);
    fail = false;
    await q.flush();
    expect(sent).toEqual([`${D}:2`]);
  });
});
