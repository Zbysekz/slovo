import { afterEach, describe, expect, it, vi } from "vitest";
import { DataSource, type GameData, parseForms, parseGame, parsePublished, parseWords, rankOf, TIMEOUT_TEXT } from "./data";
import { judge, rerank } from "./game";
import { writeRanks } from "./mask";
import {
  addGuess,
  emptyGame,
  type GameProgress,
  giveUp,
  isFinished,
  mergeGame,
  parseGuesses,
  reconcile,
} from "./progress";
import { gameTitle, shareText } from "./share";
import { computeStats, finishedIds } from "./stats";
import { type KeyValueStore, LocalCache } from "./storage";
import { SyncQueue } from "./sync";

function game(
  id: string,
  guesses: [string, number, string][],
  solvedAt: string | null = null,
  gaveUpAt: string | null = null,
): GameProgress {
  return { game: id, guesses: guesses.map(([w, r, t]) => ({ w, r, t })), solvedAt, gaveUpAt };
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

/** A key of zeros leaves the bytes as they are, so the tests can skip sha256. */
const NO_MASK = new Uint8Array(32);

describe("addGuess and giveUp", () => {
  it("ignores a repeated word and sets solvedAt on rank 1", () => {
    let p = addGuess(emptyGame("p1"), { w: "kočka", r: 2, t: "t1" });
    p = addGuess(p, { w: "kočka", r: 2, t: "t2" });
    expect(p.guesses).toHaveLength(1);
    p = addGuess(p, { w: "pes", r: 1, t: "t3" });
    expect(p.solvedAt).toBe("t3");
    expect(addGuess(p, { w: "vlk", r: 3, t: "t4" })).toBe(p);
  });

  it("gives up once and then takes no guesses", () => {
    const p = giveUp(game("p2", [["les", 40, "t1"]]), "t2");
    expect(p.gaveUpAt).toBe("t2");
    expect(isFinished(p)).toBe(true);
    expect(addGuess(p, { w: "strom", r: 1, t: "t3" })).toBe(p);
    expect(giveUp(p, "t9").gaveUpAt).toBe("t2");
  });
});

describe("mergeGame", () => {
  it("takes the union by word with the earliest time", () => {
    const a = game("p1", [["pes", 1, "2026-12-01T10:00:00Z"], ["vlk", 3, "2026-12-01T09:00:00Z"]], "2026-12-01T10:00:00Z");
    const b = game("p1", [["vlk", 3, "2026-12-01T08:00:00Z"], ["auto", 800, "2026-12-01T08:30:00Z"]]);
    const m = mergeGame(a, b);
    expect(m.guesses.map((g) => g.w)).toEqual(["vlk", "auto", "pes"]);
    expect(m.guesses[0]?.t).toBe("2026-12-01T08:00:00Z");
    expect(m.solvedAt).toBe("2026-12-01T10:00:00Z");
  });

  it("keeps the earliest solved and given-up times", () => {
    const a = game("p1", [["pes", 1, "b"]], "b", "y");
    const b = game("p1", [["pes", 1, "a"]], "a", "x");
    expect(mergeGame(a, b).solvedAt).toBe("a");
    expect(mergeGame(a, b).gaveUpAt).toBe("x");
    expect(mergeGame(b, a)).toEqual(mergeGame(a, b));
  });
});

describe("reconcile", () => {
  it("pushes only games that the server lacks or holds differently", () => {
    const same = game("p1", [["pes", 1, "a"]], "a");
    const localOnly = game("p2", [["vlk", 3, "b"]]);
    const remoteOnly = game("p3", [["auto", 800, "c"]]);
    const localPart = game("w2026-11-30", [["les", 50, "d"]]);
    const remotePart = game("w2026-11-30", [["strom", 60, "e"]]);
    const gaveUpHere = game("p4", [], null, "f");
    const r = reconcile([same, localOnly, localPart, gaveUpHere], [same, remoteOnly, remotePart]);
    expect(r.merged.map((p) => p.game)).toEqual(["p1", "p2", "p3", "p4", "w2026-11-30"]);
    expect(r.toPush.map((p) => p.game)).toEqual(["p2", "p4", "w2026-11-30"]);
    expect(r.merged[4]?.guesses).toHaveLength(2);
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
  it("saves, lists and clears games, and drops the old daily keys", () => {
    const store = new MemoryStore();
    store.setItem("other", "keep");
    store.setItem("slovo:day:2026-11-30", "{}");
    const cache = new LocalCache(store);
    cache.save(game("p2", [["vlk", 3, "b"]]));
    cache.save(game("p1", [["pes", 1, "a"]], "a"));
    cache.save(game("w2026-11-30", [["les", 40, "c"]], null, "d"));
    expect(cache.load("p1").solvedAt).toBe("a");
    expect(cache.load("w2026-11-30").gaveUpAt).toBe("d");
    expect(cache.load("p9").guesses).toEqual([]);
    expect(cache.all().map((p) => p.game)).toEqual(["p1", "p2", "w2026-11-30"]);
    cache.dropLegacy();
    expect(store.getItem("slovo:day:2026-11-30")).toBeNull();
    cache.clear();
    expect(cache.all()).toEqual([]);
    expect(store.getItem("other")).toBe("keep");
  });

  it("leaves out a damaged entry and keeps it as it is", () => {
    const store = new MemoryStore();
    const cache = new LocalCache(store);
    cache.save(game("p1", [["pes", 1, "a"]], "a"));
    store.setItem("slovo:game:p2", "{bad");
    store.setItem("slovo:game:p3", JSON.stringify({ guesses: [{ w: 1 }] }));
    store.setItem("slovo:game:p4", "null");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(cache.all().map((p) => p.game)).toEqual(["p1"]);
    expect(store.getItem("slovo:game:p2")).toBe("{bad");
    expect(() => cache.load("p4")).toThrow();
  });
});

describe("DataSource", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("gives up on a file that does not come, and aborts the request", async () => {
    vi.useFakeTimers();
    let aborted = false;
    const source = new DataSource(
      "/data/",
      (_url, signal) =>
        new Promise<Response>(() => {
          signal.addEventListener("abort", () => {
            aborted = true;
          });
        }),
      1000,
    );
    const result = source.published().catch((err: unknown) => err);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await result).toEqual(new Error(TIMEOUT_TEXT));
    expect(aborted).toBe(true);
  });

  it("reads a file that comes in time", async () => {
    const body = { v: 2, words: 3, week: "2026-12-07", lastWeek: "2026-11-30", nextWeek: "2026-12-14" };
    const source = new DataSource("/data/", () => Promise.resolve(new Response(JSON.stringify(body))), 1000);
    expect((await source.published()).words).toBe(3);
  });
});

describe("computeStats", () => {
  const won = (id: string, n: number): GameProgress =>
    game(id, [...Array.from({ length: n - 1 }, (_, i): [string, number, string] => [`w${String(i)}`, 500, "t"]), ["pes", 1, "t"]], "t");

  it("counts words, give-ups, averages and mega words", () => {
    const games = [won("p1", 3), won("p2", 5), game("p3", [["x", 9, "t"]], null, "t"), game("p4", [["x", 9, "t"]]), won("w2026-11-30", 7)];
    expect(computeStats(games, "2026-11-30")).toEqual({
      wordsSolved: 2,
      wordsGivenUp: 1,
      averageGuesses: 4,
      megaSolved: 1,
      weekStreak: 1,
      bestWeekStreak: 1,
    });
  });

  it("counts week streaks; the running week may still be open", () => {
    const weeks = [won("w2026-11-16", 2), won("w2026-11-23", 2), won("w2026-11-02", 2)];
    expect(computeStats(weeks, "2026-11-30").weekStreak).toBe(2);
    expect(computeStats(weeks, "2026-11-30").bestWeekStreak).toBe(2);
    expect(computeStats(weeks, "2026-12-07").weekStreak).toBe(0);
    expect(computeStats([], "2026-11-30").averageGuesses).toBeNull();
  });

  it("lists finished games", () => {
    expect(finishedIds([won("p1", 2), game("p2", [["a", 5, "t"]]), game("p3", [], null, "t")])).toEqual(new Set(["p1", "p3"]));
  });
});

describe("shareText", () => {
  it("counts bands and never shows the word", () => {
    const p = game(
      "p12",
      [["auto", 4000, "a"], ["vlk", 900, "b"], ["koza", 120, "c"], ["kočka", 2, "d"], ["pes", 1, "e"]],
      "e",
    );
    const text = shareText(p, "https://slovo.zz-doupe.com/");
    expect(text).toContain("SLOVO č. 12");
    expect(text).toContain("uhodnuto na 5 pokusů");
    expect(text).toContain("🔥 1  ♨️ 1  🌡️ 1  🧊 1");
    expect(text).not.toContain("pes");
    expect(text.endsWith("\nhttps://slovo.zz-doupe.com/#12")).toBe(true);
    expect(gameTitle("w2026-11-30")).toBe("SLOVO Megaslovo týdne 30. 11.");
  });
});

describe("data files", () => {
  const vocab = parseWords({ v: 2, words: ["pes", "kočka", "auto"] });

  it("reads a rank file and finds the secret", () => {
    const g = parseGame("p1", writeRanks([1, 2, 3]), NO_MASK, vocab);
    expect(g.secret).toBe("pes");
    expect(rankOf("auto", g, vocab)).toBe(3);
    expect(rankOf("xyz", g, vocab)).toBeNull();
  });

  it("refuses a rank file that does not fit", () => {
    expect(() => parseGame("p1", writeRanks([1, 2]), NO_MASK, vocab)).toThrow();
    expect(() => parseGame("p1", writeRanks([2, 3, 4]), NO_MASK, vocab)).toThrow();
  });

  it("checks games.json", () => {
    expect(parsePublished({ v: 2, words: 10, week: "2026-11-30", lastWeek: "2026-11-23" }).nextWeek).toBeNull();
    expect(parsePublished({ v: 2, words: 10, week: "2026-11-30", lastWeek: "2026-11-23", nextWeek: "2026-12-07" }).nextWeek).toBe(
      "2026-12-07",
    );
    expect(() => parsePublished({ v: 2, words: 10, week: "2026-11-30", lastWeek: "2026-11-23", nextWeek: 7 })).toThrow();
    expect(() => parsePublished({ v: 2, words: -1, week: "2026-11-30", lastWeek: "2026-11-23" })).toThrow();
    expect(() => parsePublished({ v: 1, words: 1, week: "x", lastWeek: "y" })).toThrow();
  });
});

describe("judge", () => {
  it("returns each kind of verdict", () => {
    const vocab = parseWords({ v: 2, words: ["pes", "kočka"] });
    const g: GameData = parseGame("p1", writeRanks([1, 2]), NO_MASK, vocab);
    const forms = parseForms({ v: 2, forms: { psa: "pes" } });
    const played = game("p1", [["kočka", 2, "t"]]);
    expect(judge("  ", g, vocab, forms, played)).toEqual({ kind: "empty" });
    expect(judge("dva psi", g, vocab, forms, played)).toEqual({ kind: "invalid", input: "dva psi" });
    expect(judge("Kočka", g, vocab, forms, played)).toEqual({ kind: "duplicate", input: "kočka", word: "kočka", rank: 2 });
    expect(judge("xyz", g, vocab, forms, played)).toEqual({ kind: "unknown", input: "xyz", word: "xyz" });
    expect(judge("PSA", g, vocab, forms, played)).toEqual({ kind: "ok", input: "psa", word: "pes", rank: 1 });
  });
});

describe("rerank", () => {
  const vocab = parseWords({ v: 2, words: ["pes", "kočka", "auto"] });
  const g = parseGame("p1", writeRanks([1, 2, 3]), NO_MASK, vocab);

  it("takes the ranks from the game file again", () => {
    const old = game("p1", [["auto", 50, "t1"], ["kočka", 2, "t2"], ["xyz", 9, "t3"]]);
    expect(rerank(old, g, vocab).guesses.map((x) => x.r)).toEqual([3, 2, 9]);
  });

  it("returns the same object when no rank changes", () => {
    const same = game("p1", [["kočka", 2, "t1"]]);
    expect(rerank(same, g, vocab)).toBe(same);
  });
});

describe("SyncQueue", () => {
  it("sends the latest copy and retries a failed game", async () => {
    const sent: string[] = [];
    let fail = true;
    const errors: unknown[] = [];
    const q = new SyncQueue(
      (p) => {
        if (fail) return Promise.reject(new Error("offline"));
        sent.push(`${p.game}:${String(p.guesses.length)}`);
        return Promise.resolve();
      },
      (e) => errors.push(e),
      10_000,
    );
    q.push(game("p1", [["a", 5, "t"]]));
    q.push(game("p1", [["a", 5, "t"], ["b", 6, "t"]]));
    await q.flush();
    expect(errors).toHaveLength(1);
    fail = false;
    await q.flush();
    expect(sent).toEqual(["p1:2"]);
  });
});
