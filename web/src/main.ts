// Starts the game: loads the word list, opens the next word and the weekly mega word, and
// wires the menu, the statistics and the account.

import "@fontsource/nunito/400.css";
import "@fontsource/nunito/700.css";
import "@fontsource/nunito/800.css";
import "@fontsource/nunito/900.css";
import "./style.css";

import { DataSource, type Published, type Vocab } from "./data";
import { readEnv } from "./env";
import { activeWeek, nextWord, parseGameLink, type WeekPlan, weekId, wordId } from "./games";
import { Online } from "./online";
import type { GameProgress } from "./progress";
import { Remote } from "./remote";
import { computeStats, finishedIds } from "./stats";
import { LocalCache } from "./storage";
import { setupTheme } from "./theme";
import { captchaToken } from "./turnstile";
import { loadNickname, renderAccount, setupAccount } from "./ui/accountView";
import { Board, othersLine } from "./ui/board";
import { byId } from "./ui/dom";
import { setupNav, showView } from "./ui/nav";
import { errorText, reportError } from "./ui/status";
import {
  renderRanking,
  renderRankingState,
  renderStats,
  renderWeekBoard,
  renderWeekBoardState,
} from "./ui/statsView";
import { pragueMonday, timeLeftText, weekEnd } from "./week";

const BASE = import.meta.env.BASE_URL;
const cache = new LocalCache(window.localStorage);
const source = new DataSource(`${BASE}data/`, (url, signal) => fetch(url, { signal }));
const shareUrl = window.location.origin + BASE;

let vocab: Vocab | null = null;
let forms: ReadonlyMap<string, string> = new Map();
let published: Published | null = null;
let online: Online | null = null;
let weekOpened = false;

const words = (): { vocab: Vocab; forms: ReadonlyMap<string, string> } | null =>
  vocab === null ? null : { vocab, forms };

const template = byId("board-template", HTMLTemplateElement);

const wordBoard = new Board(byId("word-board", HTMLDivElement), template, {
  kind: "word",
  cache,
  words,
  onSave: (p) => online?.save(p),
  onFinished: (p) => {
    showOthers(p);
  },
  onNext: () => {
    openNextWord().catch(reportError);
  },
  shareUrl,
});

const weekBoard = new Board(byId("week-board", HTMLDivElement), template, {
  kind: "week",
  cache,
  words,
  onSave: (p) => online?.save(p),
  onFinished: () => {
    refreshWeekBoard();
  },
  shareUrl,
});

/** The line about other players under a finished word. Nothing when offline. */
function showOthers(p: GameProgress): void {
  if (online === null) return;
  online.gameStats(p.game).then(
    (s) => {
      if (wordBoard.gameId() === p.game && s.players > 0) wordBoard.setOthers(othersLine(s.solved, s.players, s.averageGuesses));
    },
    (err: unknown) => {
      wordBoard.setOthers(`Statistiku ostatních teď nejde načíst: ${errorText(err)}`);
    },
  );
}

async function openWord(n: number): Promise<void> {
  if (vocab === null) return;
  wordBoard.showEmpty(`Slovo č. ${String(n)}`, "Načítám…");
  const game = await source.game(wordId(n), vocab);
  wordBoard.open(game, `Slovo č. ${String(n)}`, "Uhodni slovo podle významu. Slov můžeš hrát, kolik chceš.");
}

async function openNextWord(): Promise<void> {
  if (vocab === null || published === null) return;
  // A link to one word ("#12") is used up: the next word comes from the normal order.
  if (window.location.hash !== "") window.history.replaceState(null, "", BASE);
  const n = nextWord(finishedIds(cache.all()), published.words);
  if (n === null) {
    wordBoard.showEmpty("Všechno hotovo!", "Prošel jsi všechna slova. Nová brzy přibudou, zkus zatím megaslovo.");
    return;
  }
  await openWord(n);
}

/**
 * Opens the game in the page link, if any: "#12" is word 12 (a friend shared it),
 * "#megaslovo" is the mega word. True when the link opened a game.
 */
async function openLinkedGame(): Promise<boolean> {
  if (published === null) return false;
  const target = parseGameLink(window.location.hash, published.words);
  if (target === null) return false;
  if (target.kind === "week") {
    showView("week");
    refreshWeekBoard();
    await openWeek();
    return true;
  }
  showView("game");
  await openWord(target.n);
  return true;
}

/** The mega word for the Prague clock now; null until games.json is loaded. */
function weekPlan(): WeekPlan | null {
  return published === null ? null : activeWeek(published, pragueMonday(new Date()));
}

function weekInfo(): string {
  const plan = weekPlan();
  if (plan === null) return "";
  const left = weekEnd(plan.week).getTime() - Date.now();
  if (left <= 0) return "Nové megaslovo se právě chystá. Zkus to za chvíli.";
  return `Nové megaslovo v neděli o půlnoci · zbývá ${timeLeftText(left)}`;
}

async function openWeek(): Promise<void> {
  const plan = weekPlan();
  if (vocab === null || plan === null || weekOpened) return;
  weekOpened = true;
  weekBoard.showEmpty("Megaslovo týdne", "Načítám…");
  try {
    weekBoard.open(await source.game(weekId(plan.week), vocab), "Megaslovo týdne", weekInfo());
  } catch (err: unknown) {
    weekOpened = false;
    weekBoard.showEmpty("Megaslovo týdne", errorText(err));
  }
  const last =
    plan.last.from === "answer" ? await source.weekAnswer(plan.last.id) : (await source.game(plan.last.id, vocab)).secret;
  const p = byId("week-last", HTMLParagraphElement);
  p.hidden = last === null;
  p.textContent = last === null ? "" : `Minulé megaslovo bylo: ${last}`;
}

/**
 * Keeps the mega word in step with the clock. At midnight on Sunday an open board moves
 * to the new week. If the files do not have the new week yet, the page loads again when
 * the player comes back to it, to get newer files.
 */
function checkWeek(reloadIfStale: boolean): void {
  const plan = weekPlan();
  if (plan === null) return;
  const open = weekBoard.gameId();
  if (open !== null && open !== weekId(plan.week)) {
    weekOpened = false;
    openWeek().catch(reportError);
    refreshWeekBoard();
  } else if (open !== null) {
    weekBoard.setInfo(weekInfo());
  }
  if (reloadIfStale && Date.now() >= weekEnd(plan.week).getTime()) window.location.reload();
}

function refreshWeekBoard(): void {
  const plan = weekPlan();
  if (plan === null) return;
  if (online === null) {
    renderWeekBoardState("Žebříček potřebuje připojení k serveru.");
    return;
  }
  online.gameStats(weekId(plan.week)).then(renderWeekBoard, (err: unknown) => {
    renderWeekBoardState(`Žebříček teď nejde načíst: ${errorText(err)}`);
  });
}

function showStats(): void {
  renderStats(computeStats(cache.all(), weekPlan()?.week ?? pragueMonday(new Date())));
  if (online === null) {
    renderRankingState("Žebříček hráčů potřebuje připojení k serveru.");
    return;
  }
  renderRankingState("Načítám…");
  online.playerRanking().then(renderRanking, (err: unknown) => {
    renderRankingState(`Žebříček teď nejde načíst: ${errorText(err)}`);
  });
}

/** Draws everything that depends on the cache or the account again. */
function redraw(): void {
  wordBoard.redraw();
  weekBoard.redraw();
  renderAccount(online !== null, online?.account ?? null);
}

async function loadData(): Promise<void> {
  wordBoard.showEmpty("SLOVO", "Načítám slova…");
  const [wordsRes, formsRes, pubRes] = await Promise.allSettled([source.words(), source.forms(), source.published()]);
  if (formsRes.status === "fulfilled") forms = formsRes.value;
  else reportError(formsRes.reason);
  if (wordsRes.status === "rejected" || pubRes.status === "rejected") {
    const reason: unknown = wordsRes.status === "rejected" ? wordsRes.reason : (pubRes as PromiseRejectedResult).reason;
    wordBoard.showEmpty("Hru nejde načíst", errorText(reason));
    return;
  }
  vocab = wordsRes.value;
  published = pubRes.value;
  // A player who chose the mega word before the data came sees it now, not an empty board.
  if (!byId("view-week", HTMLElement).hidden) {
    openWeek().catch(reportError);
    refreshWeekBoard();
  }
  if (!(await openLinkedGame())) await openNextWord();
}

function startOnline(): void {
  const env = readEnv(import.meta.env);
  if (env.supabase === null) return;
  const remote = new Remote({ ...env.supabase, redirectTo: shareUrl });
  online = new Online(remote, cache, redraw, reportError);
  setupAccount(online);
  const siteKey = env.turnstileSiteKey;
  const captcha = (): Promise<string | undefined> =>
    siteKey === null ? Promise.resolve(undefined) : captchaToken(siteKey, byId("captcha", HTMLDivElement));
  online.start(captcha).catch(reportError);
}

function setupHome(): void {
  const link = byId("home-link", HTMLAnchorElement);
  link.href = BASE;
  link.addEventListener("click", (ev) => {
    ev.preventDefault();
    showView("game");
    window.scrollTo({ top: 0 });
  });
}

function main(): void {
  setupTheme(byId("theme-toggle", HTMLButtonElement), window.localStorage);
  cache.dropLegacy();
  setupHome();
  // A game link pasted into an open tab ("#12") opens that game too.
  window.addEventListener("hashchange", () => {
    openLinkedGame().catch(reportError);
  });
  setupNav((view) => {
    if (view === "week") {
      openWeek().catch(reportError);
      refreshWeekBoard();
    }
    if (view === "stats") showStats();
    if (view === "account") {
      renderAccount(online !== null, online?.account ?? null);
      if (online?.account) loadNickname(online);
    }
  });
  try {
    startOnline();
  } catch (err: unknown) {
    reportError(err);
  }
  redraw();
  // Any error on the way to the first word shows on the board. The status line alone
  // goes away after 10 s and leaves "Načítám slova…" for ever.
  loadData().catch((err: unknown) => {
    reportError(err);
    wordBoard.showEmpty("Hru nejde načíst", `${errorText(err)} Obnov stránku.`);
  });
  // Once a minute the countdown moves, and at midnight on Sunday the new mega word opens.
  setInterval(() => {
    checkWeek(false);
  }, 60_000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkWeek(true);
  });
}

main();
