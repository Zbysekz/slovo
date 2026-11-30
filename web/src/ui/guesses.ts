// Guess rows and the messages under the input. Text goes in through textContent only.

import { BAND_ICON, BAND_LABEL, bandOf, barPercent } from "../bands";
import type { Verdict } from "../game";
import type { Guess } from "../progress";
import { el } from "./dom";

/** One guess as a bar: icon, word and rank. size is the number of words in the game. */
export function guessItem(g: Guess, size: number, latest: boolean): HTMLLIElement {
  const band = bandOf(g.r);
  const li = el("li", `guess band-${band}${latest ? " latest" : ""}`);
  const fill = el("span", "fill");
  fill.style.setProperty("--w", `${String(barPercent(g.r, size))}%`);
  const icon = el("span", "icon", BAND_ICON[band]);
  icon.setAttribute("role", "img");
  icon.setAttribute("aria-label", BAND_LABEL[band]);
  li.append(fill, icon, el("span", "word", g.w), el("span", "rank", String(g.r)));
  return li;
}

/** "1 tip", "3 tipy", "7 tipů"; empty for 0. */
export function countText(n: number): string {
  if (n === 0) return "";
  if (n === 1) return "1 tip";
  if (n <= 4) return `${String(n)} tipy`;
  return `${String(n)} tipů`;
}

/** "„ruce“ beru jako „ruka“. " when the forms map changed the word, else "". */
function formNote(input: string, word: string): string {
  return input === word ? "" : `„${input}“ beru jako „${word}“. `;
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
      return {
        text: `${formNote(v.input, v.word)}„${v.word}“ už jsi zkusil (pořadí ${String(v.rank)}).`,
        error: false,
      };
    case "ok":
      return { text: (formNote(v.input, v.word) + (v.rank === 1 ? "Ano! To je ono." : "")).trim(), error: false };
  }
}
