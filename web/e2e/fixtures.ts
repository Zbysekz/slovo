// A tiny set of game data for tests and local development, built by the rules of
// docs/DATA-FORMAT.md. Words: p1 "pes", p2 "strom", p3 "hvězda". Mega word: "měsíc".
// Last week's mega word: "slunce".
import { createHash } from "node:crypto";
import { addDays, pragueMonday } from "../src/week.ts";

export const WORDS = [
  "pes", "kočka", "vlk", "kost", "pták", "auto", "stůl", "voda", "strom", "les",
  "list", "hvězda", "měsíc", "slunce", "ruka", "noc",
] as const;

export const FORMS: Readonly<Record<string, string>> = {
  psa: "pes",
  psovi: "pes",
  kočky: "kočka",
  stromy: "strom",
  ruce: "ruka",
};

/** Each game: the words from the secret (rank 1) to the least similar. */
const ORDER: Readonly<Record<string, readonly string[]>> = {
  pes: ["pes", "kočka", "vlk", "kost", "pták", "ruka", "auto", "stůl", "les", "strom", "list", "voda", "noc", "měsíc", "slunce", "hvězda"],
  strom: ["strom", "les", "list", "pták", "slunce", "voda", "kost", "vlk", "pes", "kočka", "ruka", "noc", "měsíc", "hvězda", "auto", "stůl"],
  hvězda: ["hvězda", "měsíc", "slunce", "noc", "pták", "les", "strom", "list", "voda", "vlk", "pes", "kočka", "kost", "ruka", "stůl", "auto"],
  měsíc: ["měsíc", "hvězda", "noc", "slunce", "voda", "les", "strom", "list", "pták", "vlk", "pes", "kočka", "kost", "ruka", "auto", "stůl"],
  slunce: ["slunce", "měsíc", "hvězda", "noc", "voda", "strom", "les", "list", "pták", "vlk", "pes", "kočka", "kost", "ruka", "auto", "stůl"],
};

export const WORD_SECRETS = ["pes", "strom", "hvězda"] as const;
export const WEEK_SECRET = "měsíc";
export const LAST_WEEK_SECRET = "slunce";

/** Masks Uint16 little-endian ranks with sha256("slovo|" + id), as the generator does. */
export function encodeGame(id: string, ranks: readonly number[]): Uint8Array {
  const key = createHash("sha256").update(`slovo|${id}`, "utf8").digest();
  const out = new Uint8Array(ranks.length * 2);
  ranks.forEach((r, i) => {
    out[i * 2] = (r & 0xff) ^ (key[(i * 2) % 32] ?? 0);
    out[i * 2 + 1] = (r >> 8) ^ (key[(i * 2 + 1) % 32] ?? 0);
  });
  return out;
}

/** The rank file of a game whose secret word is `secret`. */
export function gameFile(id: string, secret: string): Uint8Array {
  const order = ORDER[secret];
  if (order?.length !== WORDS.length) throw new Error(`No fixture order for ${secret}.`);
  const ranks = WORDS.map((w) => order.indexOf(w) + 1);
  return encodeGame(id, ranks);
}

export function currentWeek(): string {
  return pragueMonday(new Date());
}

/**
 * Every fixture file by its path under /data/. With late = true the files are as the
 * nightly run left them last week: the current week is only the published next week.
 */
export function dataFiles(late = false): Map<string, string | Uint8Array> {
  const week = currentWeek();
  const lastWeek = addDays(week, -7);
  const files = new Map<string, string | Uint8Array>();
  files.set("words.json", JSON.stringify({ v: 2, words: WORDS }));
  files.set("forms.json", JSON.stringify({ v: 2, forms: FORMS }));
  WORD_SECRETS.forEach((secret, i) => {
    const id = `p${String(i + 1)}`;
    files.set(`games/${id}.bin`, gameFile(id, secret));
  });
  files.set(`games/w${week}.bin`, gameFile(`w${week}`, WEEK_SECRET));
  if (late) {
    const published = { v: 2, words: WORD_SECRETS.length, week: lastWeek, lastWeek: addDays(week, -14), nextWeek: week };
    files.set("games.json", JSON.stringify(published));
    files.set(`games/w${lastWeek}.bin`, gameFile(`w${lastWeek}`, LAST_WEEK_SECRET));
  } else {
    const nextWeek = addDays(week, 7);
    files.set("games.json", JSON.stringify({ v: 2, words: WORD_SECRETS.length, week, lastWeek, nextWeek }));
    files.set(`games/w${nextWeek}.bin`, gameFile(`w${nextWeek}`, "hvězda"));
    files.set(`games/w${lastWeek}.answer.json`, JSON.stringify({ v: 2, id: `w${lastWeek}`, word: LAST_WEEK_SECRET }));
  }
  return files;
}
