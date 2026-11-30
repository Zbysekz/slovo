// A tiny day of data for tests and local development. The secret word is "pes".
import { createHash } from "node:crypto";

export const SECRET = "pes";
export const HASH_LEN = 10;
export const SIZE = 5000;

export const RANKS: Readonly<Record<string, number>> = {
  pes: 1,
  kočka: 2,
  vlk: 3,
  kost: 10,
  pták: 250,
  auto: 800,
  stůl: 2000,
  voda: 5000,
};

export const FORMS: Readonly<Record<string, string>> = { psa: "pes", psovi: "pes", kočky: "kočka" };

function hash(date: string, word: string): string {
  return createHash("sha256").update(`${date}|${word}`, "utf8").digest("hex").slice(0, HASH_LEN);
}

/** The day file for a date, as the generator would write it. */
export function dayFile(date: string): object {
  const ranks: Record<string, number> = {};
  for (const [w, r] of Object.entries(RANKS)) ranks[hash(date, w)] = r;
  return { v: 1, date, size: SIZE, hashLen: HASH_LEN, ranks };
}

export function formsFile(): object {
  return { v: 1, forms: FORMS };
}

export function answerFile(date: string): object {
  return { v: 1, date, word: "kost" };
}

/** Today in Prague, as the app computes it. */
export function pragueToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" }).format(new Date());
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
