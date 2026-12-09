import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bandOf, barPercent } from "./bands";
import { readEnv } from "./env";
import { activeWeek, gameLink, kindOf, nextWord, parseGameLink, weekId, weekMonday, wordId, wordNumber } from "./games";
import { maskKey, readRanks, writeRanks, xorBytes } from "./mask";
import { checkNickname, parseGameStats, parseRanking } from "./players";
import { isValidWord, normalise, toLemma } from "./text";
import { addDays, czechShortDate, pragueMidnight, pragueMonday, timeLeftText, weekEnd } from "./week";

interface Vectors {
  cases: { id: string; ranks: number[]; bytes: string }[];
}

const vectors = JSON.parse(
  readFileSync(new URL("../../docs/test-vectors.json", import.meta.url), "utf8"),
) as Vectors;

function hex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

describe("normalise", () => {
  it("trims, lowers and composes", () => {
    expect(normalise("  Žluť  ")).toBe("žluť");
    expect(normalise("PES")).toBe("pes");
  });

  it("accepts only Czech letters", () => {
    expect(isValidWord("čtvrť")).toBe(true);
    expect(isValidWord("pes2")).toBe(false);
    expect(isValidWord("dva psi")).toBe(false);
    expect(isValidWord("straße")).toBe(false);
    expect(isValidWord("")).toBe(false);
  });

  it("maps forms to their lemma", () => {
    const forms = new Map([["psa", "pes"]]);
    expect(toLemma("psa", forms)).toBe("pes");
    expect(toLemma("kočka", forms)).toBe("kočka");
  });
});

describe("mask", () => {
  it("decodes the shared test vectors", async () => {
    expect(vectors.cases.length).toBeGreaterThan(0);
    for (const c of vectors.cases) {
      const masked = Uint8Array.from(c.bytes.match(/../gu) ?? [], (h) => parseInt(h, 16));
      expect([...readRanks(xorBytes(masked, await maskKey(c.id)))]).toEqual(c.ranks);
    }
  });

  it("encodes the shared test vectors (the fixture builder uses this)", async () => {
    for (const c of vectors.cases) {
      expect(hex(xorBytes(writeRanks(c.ranks), await maskKey(c.id)))).toBe(c.bytes);
    }
  });

  it("refuses a file of odd length", () => {
    expect(() => readRanks(new Uint8Array(3))).toThrow();
  });
});

describe("game ids", () => {
  it("builds and reads ids", () => {
    expect(wordId(12)).toBe("p12");
    expect(wordNumber("p12")).toBe(12);
    expect(wordNumber("p0")).toBeNull();
    expect(weekId("2026-11-30")).toBe("w2026-11-30");
    expect(weekMonday("w2026-11-30")).toBe("2026-11-30");
    expect(kindOf("w2026-11-30")).toBe("week");
    expect(kindOf("p3")).toBe("word");
  });

  it("picks the lowest unfinished word", () => {
    expect(gameLink("p12")).toBe("#12");
    expect(gameLink("w2026-11-30")).toBe("#megaslovo");
    expect(parseGameLink("#12", 1000)).toEqual({ kind: "word", n: 12 });
    expect(parseGameLink("#megaslovo", 1000)).toEqual({ kind: "week" });
    expect(parseGameLink("#1001", 1000)).toBeNull();
    expect(parseGameLink("#0", 1000)).toBeNull();
    expect(parseGameLink("#abc", 1000)).toBeNull();
    expect(parseGameLink("", 1000)).toBeNull();
    expect(nextWord(new Set(), 3)).toBe(1);
    expect(nextWord(new Set(["p1", "p3"]), 3)).toBe(2);
    expect(nextWord(new Set(["p1", "p2", "p3"]), 3)).toBeNull();
    expect(nextWord(new Set(), 0)).toBeNull();
  });
});

describe("activeWeek", () => {
  const published = { words: 10, week: "2026-12-07", lastWeek: "2026-11-30", nextWeek: "2026-12-14" };

  it("plays the published week during that week", () => {
    expect(activeWeek(published, "2026-12-07")).toEqual({ week: "2026-12-07", last: { from: "answer", id: "w2026-11-30" } });
  });

  it("moves to next week at midnight, before the nightly run", () => {
    expect(activeWeek(published, "2026-12-14")).toEqual({ week: "2026-12-14", last: { from: "game", id: "w2026-12-07" } });
  });

  it("stays on the published week when the file has no next week", () => {
    expect(activeWeek({ ...published, nextWeek: null }, "2026-12-14").week).toBe("2026-12-07");
  });
});

describe("week in Prague", () => {
  it("finds the Monday of the week", () => {
    expect(pragueMonday(new Date("2026-12-02T12:00:00Z"))).toBe("2026-11-30");
    // Sunday 23:30 Prague (22:30 UTC in winter) is still the old week.
    expect(pragueMonday(new Date("2026-12-06T22:30:00Z"))).toBe("2026-11-30");
    // Monday 00:30 Prague (23:30 UTC on Sunday) is the new week.
    expect(pragueMonday(new Date("2026-12-06T23:30:00Z"))).toBe("2026-12-07");
    // Summer time: Monday 00:30 Prague is 22:30 UTC on Sunday.
    expect(pragueMonday(new Date("2027-07-04T22:30:00Z"))).toBe("2027-07-05");
    expect(pragueMonday(new Date("2027-07-04T21:30:00Z"))).toBe("2027-06-28");
  });

  it("knows midnight in Prague in winter and summer", () => {
    expect(pragueMidnight("2026-12-07").toISOString()).toBe("2026-12-06T23:00:00.000Z");
    expect(pragueMidnight("2027-07-05").toISOString()).toBe("2027-07-04T22:00:00.000Z");
  });

  it("ends a week at the next Monday, across the clock changes", () => {
    // Clocks go forward on Sunday 28 March 2027; the week ends at 00:00 CEST on 29 March.
    expect(weekEnd("2027-03-22").toISOString()).toBe("2027-03-28T22:00:00.000Z");
    // Clocks go back on Sunday 31 October 2027; the week ends at 00:00 CET on 1 November.
    expect(weekEnd("2027-10-25").toISOString()).toBe("2027-10-31T23:00:00.000Z");
  });

  it("writes the time left in Czech", () => {
    expect(timeLeftText((2 * 24 + 5) * 3_600_000)).toBe("2 dny a 5 hodin");
    expect(timeLeftText((5 * 24 + 1) * 3_600_000)).toBe("5 dní a 1 hodina");
    expect(timeLeftText(3 * 3_600_000)).toBe("3 hodiny");
    expect(timeLeftText(35 * 60_000)).toBe("35 minut");
  });

  it("does date arithmetic", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(czechShortDate("2026-11-30")).toBe("30. 11.");
  });
});

describe("bands", () => {
  it("puts ranks into bands", () => {
    expect(bandOf(1)).toBe("win");
    expect(bandOf(2)).toBe("hot");
    expect(bandOf(30)).toBe("hot");
    expect(bandOf(31)).toBe("near");
    expect(bandOf(300)).toBe("near");
    expect(bandOf(301)).toBe("warm");
    expect(bandOf(1500)).toBe("warm");
    expect(bandOf(1501)).toBe("cold");
  });

  it("grows the bar as the rank gets closer", () => {
    expect(barPercent(1, 40000)).toBe(100);
    expect(barPercent(10, 40000)).toBeGreaterThan(barPercent(1000, 40000));
    expect(barPercent(40000, 40000)).toBe(2);
  });
});

describe("players", () => {
  it("checks nicknames like the database does", () => {
    expect(checkNickname("  Slovožrout ")).toEqual({ ok: true, nickname: "Slovožrout" });
    expect(checkNickname("Áčko 2").ok).toBe(true);
    expect(checkNickname("ab").ok).toBe(false);
    expect(checkNickname("<b>x</b>").ok).toBe(false);
    expect(checkNickname("a".repeat(21)).ok).toBe(false);
  });

  it("reads game_stats and player_ranking", () => {
    const s = parseGameStats({
      game: "p1",
      players: 3,
      solved: 2,
      gaveUp: 0,
      averageGuesses: 2.5,
      buckets: [2, 0, 0, 0, 0],
      top: [{ nickname: "Béčko", guesses: 2, place: 1, me: false }],
      me: null,
    });
    expect(s.top[0]?.nickname).toBe("Béčko");
    expect(() => parseGameStats({ game: "p1" })).toThrow();
    const r = parseRanking({ players: 1, top: [{ nickname: "X", solved: 4, place: 1, me: true }], me: { solved: 4, place: 1 } });
    expect(r.me?.solved).toBe(4);
    expect(() => parseRanking({ players: 1, top: [{ nickname: 1 }], me: null })).toThrow();
  });
});

describe("readEnv", () => {
  it("runs local-only without Supabase", () => {
    expect(readEnv({}).supabase).toBeNull();
  });

  it("refuses a half setting and plain http", () => {
    expect(() => readEnv({ VITE_SUPABASE_URL: "https://x.supabase.co" })).toThrow();
    expect(() => readEnv({ VITE_SUPABASE_URL: "http://evil.example", VITE_SUPABASE_PUBLISHABLE_KEY: "k" })).toThrow();
  });

  it("accepts https and local http", () => {
    const env = readEnv({ VITE_SUPABASE_URL: "https://abc.supabase.co/", VITE_SUPABASE_PUBLISHABLE_KEY: "k" });
    expect(env.supabase?.url).toBe("https://abc.supabase.co");
    expect(readEnv({ VITE_SUPABASE_URL: "http://127.0.0.1:54321", VITE_SUPABASE_PUBLISHABLE_KEY: "k" }).supabase).not.toBeNull();
  });
});
