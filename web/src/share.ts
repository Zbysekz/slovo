// Share text after a win. It shows how the game went, never the word.

import { bandOf } from "./bands";
import { czechDate, dayNumber } from "./day";
import type { DayProgress } from "./progress";

function attempts(n: number): string {
  if (n === 1) return "1 pokus";
  if (n >= 2 && n <= 4) return `${String(n)} pokusy`;
  return `${String(n)} pokusů`;
}

export function shareText(day: DayProgress, url: string): string {
  const winAt = day.guesses.findIndex((g) => g.r === 1);
  const played = winAt < 0 ? day.guesses : day.guesses.slice(0, winAt + 1);
  const count = { hot: 0, warm: 0, cold: 0 };
  for (const g of played) {
    const band = bandOf(g.r);
    if (band !== "win") count[band]++;
  }
  const head = `slovo #${String(dayNumber(day.date))} (${czechDate(day.date)})`;
  const result = winAt < 0 ? `zatím ${attempts(played.length)}` : `uhodnuto na ${attempts(played.length)}`;
  const bands = `🔥 ${String(count.hot)}  🟧 ${String(count.warm)}  🧊 ${String(count.cold)}`;
  return `${head}\n${result}\n${bands}\n${url}`;
}
