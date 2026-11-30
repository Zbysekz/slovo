// Starts the game: loads the day, draws it, and wires the input and the account.

import "@fontsource/nunito/400.css";
import "@fontsource/nunito/700.css";
import "@fontsource/nunito/800.css";
import "./style.css";

import { type DayData, DataSource } from "./data";
import { addDays, pragueDate } from "./day";
import { readEnv } from "./env";
import { judge } from "./game";
import { Online } from "./online";
import { addGuess, type DayProgress, emptyDay } from "./progress";
import { Remote } from "./remote";
import { shareText } from "./share";
import { computeStats } from "./stats";
import { LocalCache } from "./storage";
import { captchaToken } from "./turnstile";
import { renderAccount, setupAccount } from "./ui/accountView";
import { byId } from "./ui/dom";
import { renderDayInfo, renderGuesses, showMessage, showYesterday, verdictMessage } from "./ui/gameView";
import { setupNav } from "./ui/nav";
import { reportError } from "./ui/status";
import { renderStats } from "./ui/statsView";

const today = pragueDate(new Date());
const cache = new LocalCache(window.localStorage);
const source = new DataSource(`${import.meta.env.BASE_URL}data/`, (url) => fetch(url));

let data: DayData | null = null;
let forms: ReadonlyMap<string, string> = new Map();
let latestWord: string | null = null;
let online: Online | null = null;

function loadToday(): DayProgress {
  try {
    return cache.load(today);
  } catch (err: unknown) {
    reportError(err);
    return emptyDay(today);
  }
}

let day = loadToday();

function redraw(): void {
  day = loadToday();
  renderGuesses(day, data?.size ?? 1, latestWord);
  renderAccount(online !== null, online?.account ?? null);
}

async function onGuess(input: HTMLInputElement): Promise<void> {
  if (data === null) return;
  const verdict = await judge(input.value, data, forms, day);
  const msg = verdictMessage(verdict);
  showMessage(msg.text, msg.error);
  if (verdict.kind === "ok" || verdict.kind === "duplicate") {
    input.value = "";
    latestWord = verdict.word;
  }
  if (verdict.kind === "ok") {
    day = addGuess(day, { w: verdict.word, r: verdict.rank, t: new Date().toISOString() });
    cache.save(day);
    online?.save(day);
  }
  renderGuesses(day, data.size, latestWord);
}

function setupGame(): void {
  const input = byId("guess-input", HTMLInputElement);
  byId("guess-form", HTMLFormElement).addEventListener("submit", (ev) => {
    ev.preventDefault();
    onGuess(input).catch(reportError);
  });
  byId("share-btn", HTMLButtonElement).addEventListener("click", () => {
    const text = shareText(day, window.location.origin + import.meta.env.BASE_URL);
    navigator.clipboard.writeText(text).then(
      () => {
        byId("share-msg", HTMLParagraphElement).textContent = "Zkopírováno. Vlož ho kamarádům.";
      },
      (err: unknown) => {
        reportError(err);
      },
    );
  });
}

async function loadData(): Promise<void> {
  const input = byId("guess-input", HTMLInputElement);
  input.disabled = true;
  const [dayRes, formsRes] = await Promise.allSettled([source.day(today), source.forms()]);
  if (formsRes.status === "fulfilled") forms = formsRes.value;
  else reportError(formsRes.reason);
  if (dayRes.status === "rejected") {
    showMessage(dayRes.reason instanceof Error ? dayRes.reason.message : "Hru nelze načíst.", true);
    return;
  }
  data = dayRes.value;
  input.disabled = false;
  input.focus();
  redraw();
}

function startOnline(): void {
  const env = readEnv(import.meta.env);
  if (env.supabase === null) return;
  const remote = new Remote({ ...env.supabase, redirectTo: window.location.origin + import.meta.env.BASE_URL });
  online = new Online(remote, cache, redraw, reportError);
  setupAccount(online);
  const siteKey = env.turnstileSiteKey;
  const captcha = (): Promise<string | undefined> =>
    siteKey === null ? Promise.resolve(undefined) : captchaToken(siteKey, byId("captcha", HTMLDivElement));
  online.start(captcha).catch(reportError);
}

function main(): void {
  renderDayInfo(today);
  setupGame();
  setupNav((view) => {
    if (view === "stats") renderStats(computeStats(cache.all(), today));
    if (view === "account") renderAccount(online !== null, online?.account ?? null);
  });
  try {
    startOnline();
  } catch (err: unknown) {
    reportError(err);
  }
  redraw();
  loadData().catch(reportError);
  source.answer(addDays(today, -1)).then(showYesterday, reportError);
  // A tab left open past midnight starts the new day when the player comes back.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && pragueDate(new Date()) !== today) window.location.reload();
  });
}

main();
