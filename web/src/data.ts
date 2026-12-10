// Loads the static data files described in docs/DATA-FORMAT.md.

import { maskKey, readRanks, xorBytes } from "./mask";

export type Fetcher = (url: string, signal: AbortSignal) => Promise<Response>;

export const TIMEOUT_TEXT = "Načítání dat trvá moc dlouho. Zkontroluj připojení a obnov stránku.";

/** The vocabulary: word index -> word, and word -> word index. */
export interface Vocab {
  words: readonly string[];
  index: ReadonlyMap<string, number>;
}

/** What is published now (games.json). */
export interface Published {
  words: number;
  week: string;
  lastWeek: string;
  /** The Monday of next week's mega word, published ahead; null in older files. */
  nextWeek: string | null;
}

/** One game: the rank of each word index, and the secret word (rank 1). */
export interface GameData {
  id: string;
  ranks: Uint16Array;
  secret: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/u;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function parseWords(v: unknown): Vocab {
  if (!isRecord(v) || v.v !== 2 || !Array.isArray(v.words) || !v.words.every((w) => typeof w === "string")) {
    throw new Error("Neplatný seznam slov.");
  }
  const words = v.words;
  return { words, index: new Map(words.map((w, i) => [w, i])) };
}

export function parseForms(v: unknown): Map<string, string> {
  if (!isRecord(v) || v.v !== 2 || !isRecord(v.forms)) throw new Error("Neplatný soubor tvarů.");
  const map = new Map<string, string>();
  for (const [form, lemma] of Object.entries(v.forms)) {
    if (typeof lemma !== "string") throw new Error("Neplatný soubor tvarů.");
    map.set(form, lemma);
  }
  return map;
}

export function parsePublished(v: unknown): Published {
  if (!isRecord(v) || v.v !== 2) throw new Error("Neplatný přehled her.");
  const { words, week, lastWeek, nextWeek } = v;
  if (typeof words !== "number" || !Number.isInteger(words) || words < 0) throw new Error("Neplatný počet slov.");
  if (typeof week !== "string" || !DATE.test(week) || typeof lastWeek !== "string" || !DATE.test(lastWeek)) {
    throw new Error("Neplatné datum megaslova.");
  }
  if (nextWeek !== undefined && (typeof nextWeek !== "string" || !DATE.test(nextWeek))) {
    throw new Error("Neplatné datum megaslova.");
  }
  return { words, week, lastWeek, nextWeek: nextWeek ?? null };
}

/** Unmasks and checks a rank file. It must hold one rank per word and exactly one rank 1. */
export function parseGame(id: string, masked: Uint8Array, key: Uint8Array, vocab: Vocab): GameData {
  const ranks = readRanks(xorBytes(masked, key));
  if (ranks.length !== vocab.words.length) throw new Error(`Soubor hry ${id} nesedí k seznamu slov.`);
  const at = ranks.indexOf(1);
  const secret = vocab.words[at];
  if (at < 0 || secret === undefined) throw new Error(`Soubor hry ${id} nemá tajné slovo.`);
  return { id, ranks, secret };
}

/** The rank of a word in a game, or null when the word is not in the vocabulary. */
export function rankOf(word: string, game: GameData, vocab: Vocab): number | null {
  const i = vocab.index.get(word);
  return i === undefined ? null : (game.ranks[i] ?? null);
}

export class DataSource {
  constructor(
    private readonly base: string,
    private readonly fetcher: Fetcher,
    /** Time for one file, download included. A stalled network must not hang the game. */
    private readonly timeoutMs = 30_000,
  ) {}

  /** Runs one request with its body under the time limit. */
  private timed<T>(work: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error(TIMEOUT_TEXT));
      }, this.timeoutMs);
    });
    return Promise.race([work(controller.signal), late]).finally(() => {
      clearTimeout(timer);
    });
  }

  private json(path: string, what: string): Promise<unknown> {
    return this.timed(async (signal) => {
      const res = await this.fetcher(this.base + path, signal);
      if (!res.ok) throw new Error(`${what} nelze načíst (HTTP ${String(res.status)}).`);
      return (await res.json()) as unknown;
    });
  }

  async words(): Promise<Vocab> {
    return parseWords(await this.json("words.json", "Seznam slov"));
  }

  async forms(): Promise<Map<string, string>> {
    return parseForms(await this.json("forms.json", "Seznam tvarů slov"));
  }

  async published(): Promise<Published> {
    return parsePublished(await this.json("games.json", "Přehled her"));
  }

  async game(id: string, vocab: Vocab): Promise<GameData> {
    const bytes = await this.timed(async (signal) => {
      const res = await this.fetcher(`${this.base}games/${id}.bin`, signal);
      if (!res.ok) throw new Error(`Hru ${id} nelze načíst (HTTP ${String(res.status)}).`);
      return new Uint8Array(await res.arrayBuffer());
    });
    return parseGame(id, bytes, await maskKey(id), vocab);
  }

  /** The answer of a finished week, or null when it is not published (404). */
  async weekAnswer(id: string): Promise<string | null> {
    const v = await this.timed(async (signal) => {
      const res = await this.fetcher(`${this.base}games/${id}.answer.json`, signal);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`Minulé megaslovo nelze načíst (HTTP ${String(res.status)}).`);
      return (await res.json()) as unknown;
    });
    if (v === null) return null;
    if (!isRecord(v) || v.id !== id || typeof v.word !== "string") throw new Error("Neplatný soubor s odpovědí.");
    return v.word;
  }
}
