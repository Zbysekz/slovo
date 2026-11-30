// Loads the static data files described in docs/DATA-FORMAT.md.

export interface DayData {
  date: string;
  size: number;
  hashLen: number;
  ranks: ReadonlyMap<string, number>;
}

export type Fetcher = (url: string) => Promise<Response>;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Checks a day file. Throws when it does not fit the contract. */
export function parseDay(v: unknown, date: string): DayData {
  if (!isRecord(v) || v.v !== 1 || v.date !== date) throw new Error("Neplatný soubor dne.");
  const { size, hashLen, ranks } = v;
  if (typeof size !== "number" || typeof hashLen !== "number" || !isRecord(ranks)) {
    throw new Error("Neplatný soubor dne.");
  }
  const map = new Map<string, number>();
  for (const [k, r] of Object.entries(ranks)) {
    if (typeof r !== "number") throw new Error("Neplatný soubor dne.");
    map.set(k, r);
  }
  return { date, size, hashLen, ranks: map };
}

/** Checks the forms file. */
export function parseForms(v: unknown): Map<string, string> {
  if (!isRecord(v) || v.v !== 1 || !isRecord(v.forms)) throw new Error("Neplatný soubor tvarů.");
  const map = new Map<string, string>();
  for (const [form, lemma] of Object.entries(v.forms)) {
    if (typeof lemma !== "string") throw new Error("Neplatný soubor tvarů.");
    map.set(form, lemma);
  }
  return map;
}

export class DataSource {
  constructor(
    private readonly base: string,
    private readonly fetcher: Fetcher,
  ) {}

  async day(date: string): Promise<DayData> {
    const res = await this.fetcher(`${this.base}days/${date}.json`);
    if (!res.ok) throw new Error(`Hra pro den ${date} není k dispozici (HTTP ${String(res.status)}).`);
    return parseDay(await res.json(), date);
  }

  async forms(): Promise<Map<string, string>> {
    const res = await this.fetcher(`${this.base}forms.json`);
    if (!res.ok) throw new Error(`Seznam tvarů slov chybí (HTTP ${String(res.status)}).`);
    return parseForms(await res.json());
  }

  /** The answer of a past day, or null when it is not published (404). */
  async answer(date: string): Promise<string | null> {
    const res = await this.fetcher(`${this.base}days/${date}.answer.json`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Včerejší slovo nelze načíst (HTTP ${String(res.status)}).`);
    const v: unknown = await res.json();
    if (!isRecord(v) || v.date !== date || typeof v.word !== "string") {
      throw new Error("Neplatný soubor s odpovědí.");
    }
    return v.word;
  }
}
