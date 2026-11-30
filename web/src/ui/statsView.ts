// Draws the statistics view.

import type { Stats } from "../stats";
import { byId, el } from "./dom";

function item(label: string, value: string): HTMLDivElement {
  const box = el("div");
  box.append(el("dt", undefined, label), el("dd", undefined, value));
  return box;
}

export function renderStats(s: Stats): void {
  const avg = s.averageGuesses === null ? "–" : s.averageGuesses.toFixed(1).replace(".", ",");
  byId("stats", HTMLDListElement).replaceChildren(
    item("Odehráno", String(s.played)),
    item("Uhodnuto", String(s.solved)),
    item("Série", String(s.currentStreak)),
    item("Nejdelší série", String(s.bestStreak)),
    item("Průměr tipů", avg),
  );
}
