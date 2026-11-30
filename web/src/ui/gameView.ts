// Draws the game: the latest guess, the list sorted by rank, and the win box.

import { bandOf, barPercent } from "../bands";
import { czechDate, dayNumber } from "../day";
import type { Verdict } from "../game";
import type { DayProgress, Guess } from "../progress";
import { byId, el } from "./dom";

function guessItem(g: Guess, size: number, latest: boolean): HTMLLIElement {
  const li = el("li", `guess band-${bandOf(g.r)}${latest ? " latest" : ""}`);
  const fill = el("span", "fill");
  fill.style.setProperty("--w", `${String(barPercent(g.r, size))}%`);
  li.append(fill, el("span", "word", g.w), el("span", "rank", String(g.r)));
  return li;
}

function countText(n: number): string {
  if (n === 0) return "";
  if (n === 1) return "1 tip";
  if (n <= 4) return `${String(n)} tipy`;
  return `${String(n)} tipů`;
}

export function renderDayInfo(date: string): void {
  byId("day-info", HTMLParagraphElement).textContent = `Hra č. ${String(dayNumber(date))} · ${czechDate(date)}`;
}

/** Draws the guesses. size is the number of words in the day's vocabulary. */
export function renderGuesses(day: DayProgress, size: number, latestWord: string | null): void {
  const last = byId("last-guess", HTMLOListElement);
  const list = byId("guess-list", HTMLOListElement);
  const latest = day.guesses.find((g) => g.w === latestWord);
  last.replaceChildren(...(latest ? [guessItem(latest, size, true)] : []));
  const sorted = [...day.guesses].sort((a, b) => a.r - b.r);
  list.replaceChildren(...sorted.map((g) => guessItem(g, size, false)));
  byId("guess-count", HTMLParagraphElement).textContent = countText(day.guesses.length);

  const win = byId("win", HTMLDivElement);
  win.hidden = day.solvedAt === null;
  if (day.solvedAt !== null) {
    const n = day.guesses.findIndex((g) => g.r === 1) + 1;
    const answer = day.guesses.find((g) => g.r === 1)?.w ?? "";
    byId("win-text", HTMLParagraphElement).textContent =
      `Tajné slovo bylo „${answer}“. Trvalo ti to ${countText(n)}. Zítra o půlnoci přijde nové.`;
  }
}

/** The text under the input for a verdict, and whether it is an error. */
export function verdictMessage(v: Verdict): { text: string; error: boolean } {
  switch (v.kind) {
    case "empty":
      return { text: "", error: false };
    case "invalid":
      return { text: "Piš jen jedno slovo, jen písmena.", error: true };
    case "unknown":
      return { text: `Tohle slovo neznám: „${v.word}“. Zkus jiné, nebo jeho základní tvar.`, error: true };
    case "duplicate":
      return { text: `„${v.word}“ už jsi zkusil (pořadí ${String(v.rank)}).`, error: false };
    case "ok":
      return { text: v.rank === 1 ? "Ano! To je ono." : "", error: false };
  }
}

export function showMessage(text: string, error: boolean): void {
  const p = byId("message", HTMLParagraphElement);
  p.textContent = text;
  p.classList.toggle("error", error);
}

export function showYesterday(word: string | null): void {
  const p = byId("yesterday", HTMLParagraphElement);
  p.hidden = word === null;
  p.textContent = word === null ? "" : `Včerejší slovo bylo: ${word}`;
}
