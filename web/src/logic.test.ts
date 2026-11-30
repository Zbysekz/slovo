import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bandOf, barPercent } from "./bands";
import { addDays, dayNumber, daysBetween, FIRST_DAY, pragueDate } from "./day";
import { readEnv } from "./env";
import { wordHash } from "./hash";
import { isValidWord, normalise, toLemma } from "./text";

interface Vectors {
  hashLen: number;
  cases: { date: string; word: string; hash: string }[];
}

const vectors = JSON.parse(
  readFileSync(new URL("../../docs/test-vectors.json", import.meta.url), "utf8"),
) as Vectors;

describe("normalise", () => {
  it("trims, lowers and composes", () => {
    // "Žluť" with a combining caron (NFD) must equal the NFC form.
    expect(normalise("  Žluť  ")).toBe("žluť");
    expect(normalise("PES")).toBe("pes");
  });

  it("accepts only Czech letters", () => {
    expect(isValidWord("čtvrť")).toBe(true);
    expect(isValidWord("pes2")).toBe(false);
    expect(isValidWord("dva psi")).toBe(false);
    expect(isValidWord("pes-kočka")).toBe(false);
    expect(isValidWord("straße")).toBe(false);
    expect(isValidWord("")).toBe(false);
  });

  it("maps forms to their lemma", () => {
    const forms = new Map([["psa", "pes"]]);
    expect(toLemma("psa", forms)).toBe("pes");
    expect(toLemma("kočka", forms)).toBe("kočka");
  });
});

describe("wordHash", () => {
  it("matches the shared test vectors", async () => {
    expect(vectors.cases.length).toBeGreaterThan(0);
    for (const c of vectors.cases) {
      expect(await wordHash(c.date, c.word, vectors.hashLen)).toBe(c.hash);
    }
  });
});

describe("days", () => {
  it("uses Prague time in winter (UTC+1)", () => {
    expect(pragueDate(new Date("2026-12-01T22:59:59Z"))).toBe("2026-12-01");
    expect(pragueDate(new Date("2026-12-01T23:00:00Z"))).toBe("2026-12-02");
  });

  it("uses Prague time in summer (UTC+2)", () => {
    expect(pragueDate(new Date("2027-07-01T21:59:59Z"))).toBe("2027-07-01");
    expect(pragueDate(new Date("2027-07-01T22:00:00Z"))).toBe("2027-07-02");
  });

  it("handles the DST change days", () => {
    // 28 March 2027: clocks go forward at 02:00 local time.
    expect(pragueDate(new Date("2027-03-27T23:30:00Z"))).toBe("2027-03-28");
    expect(pragueDate(new Date("2027-03-28T21:59:00Z"))).toBe("2027-03-28");
    expect(pragueDate(new Date("2027-03-28T22:00:00Z"))).toBe("2027-03-29");
    // 31 October 2027: clocks go back.
    expect(pragueDate(new Date("2027-10-31T22:59:00Z"))).toBe("2027-10-31");
    expect(pragueDate(new Date("2027-10-31T23:00:00Z"))).toBe("2027-11-01");
  });

  it("does date arithmetic across months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
    expect(daysBetween("2026-12-01", "2027-03-28")).toBe(117);
    expect(dayNumber(FIRST_DAY)).toBe(1);
  });
});

describe("bands", () => {
  it("puts ranks into bands", () => {
    expect(bandOf(1)).toBe("win");
    expect(bandOf(2)).toBe("hot");
    expect(bandOf(300)).toBe("hot");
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
