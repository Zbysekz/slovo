// Statistics of all players (public.game_stats, public.player_ranking) and the nickname
// rules. The server answer is checked here before the UI uses it.

export interface TopPlayer {
  nickname: string;
  guesses: number;
  place: number;
  me: boolean;
}

export interface GameStats {
  game: string;
  players: number;
  solved: number;
  gaveUp: number;
  averageGuesses: number | null;
  /** Solvers with 1–10, 11–25, 26–50, 51–100 and over 100 guesses. */
  buckets: number[];
  top: TopPlayer[];
  me: { guesses: number; place: number } | null;
}

export interface RankedPlayer {
  nickname: string;
  solved: number;
  place: number;
  me: boolean;
}

export interface Ranking {
  players: number;
  top: RankedPlayer[];
  me: { solved: number; place: number } | null;
}

export const BUCKET_LABELS = ["1–10", "11–25", "26–50", "51–100", "100+"] as const;

const NICK_CHAR = "0-9A-Za-záčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ_.\\-";
/** Same rule as the check constraint on public.profiles.nickname. */
const NICK = new RegExp(`^[${NICK_CHAR}][${NICK_CHAR} ]{1,18}[${NICK_CHAR}]$`, "u");

/** The nickname to save, or an error text for the player. */
export function checkNickname(raw: string): { ok: true; nickname: string } | { ok: false; error: string } {
  const nickname = raw.normalize("NFC").trim();
  if (nickname.length < 3 || nickname.length > 20) return { ok: false, error: "Přezdívka má mít 3 až 20 znaků." };
  if (!NICK.test(nickname)) {
    return { ok: false, error: "Přezdívka smí mít jen písmena, číslice, mezery a znaky _ . -" };
  }
  return { ok: true, nickname };
}

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function num(o: Obj, key: string): number {
  const v = o[key];
  if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`Statistika: chybí číslo ${key}.`);
  return v;
}

function bad(what: string): never {
  throw new Error(`Statistika: ${what}.`);
}

function parseTop(v: unknown): TopPlayer {
  if (!isObj(v) || typeof v.nickname !== "string" || typeof v.me !== "boolean") bad("špatný řádek žebříčku");
  return { nickname: v.nickname, guesses: num(v, "guesses"), place: num(v, "place"), me: v.me };
}

function parseRanked(v: unknown): RankedPlayer {
  if (!isObj(v) || typeof v.nickname !== "string" || typeof v.me !== "boolean") bad("špatný řádek žebříčku");
  return { nickname: v.nickname, solved: num(v, "solved"), place: num(v, "place"), me: v.me };
}

/** Checks the JSON from public.game_stats. Throws on anything unexpected. */
export function parseGameStats(v: unknown): GameStats {
  if (!isObj(v) || typeof v.game !== "string") bad("neplatná odpověď serveru");
  const avg = v.averageGuesses;
  if (avg !== null && typeof avg !== "number") bad("špatný průměr");
  const buckets = v.buckets;
  if (!Array.isArray(buckets) || !buckets.every((b): b is number => typeof b === "number")) bad("špatné rozložení");
  if (!Array.isArray(v.top)) bad("špatný žebříček");
  const me = v.me;
  if (me !== null && !isObj(me)) bad("špatné vlastní umístění");
  return {
    game: v.game,
    players: num(v, "players"),
    solved: num(v, "solved"),
    gaveUp: num(v, "gaveUp"),
    averageGuesses: avg,
    buckets,
    top: v.top.map(parseTop),
    me: me === null ? null : { guesses: num(me, "guesses"), place: num(me, "place") },
  };
}

/** Checks the JSON from public.player_ranking. Throws on anything unexpected. */
export function parseRanking(v: unknown): Ranking {
  if (!isObj(v) || !Array.isArray(v.top)) bad("neplatný žebříček hráčů");
  const me = v.me;
  if (me !== null && !isObj(me)) bad("špatné vlastní umístění");
  return {
    players: num(v, "players"),
    top: v.top.map(parseRanked),
    me: me === null ? null : { solved: num(me, "solved"), place: num(me, "place") },
  };
}
