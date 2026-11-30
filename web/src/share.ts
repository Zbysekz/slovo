// Share text after a win. It shows how the game went, never the word.

import { BAND_ICON, bandOf } from "./bands";
import { gameLink, weekMonday, wordNumber } from "./games";
import { type GameProgress, guessesToWin } from "./progress";
import { czechShortDate } from "./week";

export function attempts(n: number): string {
  if (n === 1) return "1 pokus";
  if (n >= 2 && n <= 4) return `${String(n)} pokusy`;
  return `${String(n)} pokusů`;
}

/** "SLOVO č. 12" or "SLOVO Megaslovo týdne 30. 11." */
export function gameTitle(id: string): string {
  const monday = weekMonday(id);
  if (monday !== null) return `SLOVO Megaslovo týdne ${czechShortDate(monday)}`;
  return `SLOVO č. ${String(wordNumber(id) ?? 0)}`;
}

/** url is the page address; the text links straight to this game, so a friend can play it too. */
export function shareText(p: GameProgress, url: string): string {
  const n = guessesToWin(p);
  const played = p.guesses.slice(0, n);
  const count = { hot: 0, near: 0, warm: 0, cold: 0 };
  for (const g of played) {
    const band = bandOf(g.r);
    if (band !== "win") count[band]++;
  }
  const result = p.solvedAt === null ? `zatím ${attempts(n)}` : `uhodnuto na ${attempts(n)}`;
  const bands = [
    `${BAND_ICON.hot} ${String(count.hot)}`,
    `${BAND_ICON.near} ${String(count.near)}`,
    `${BAND_ICON.warm} ${String(count.warm)}`,
    `${BAND_ICON.cold} ${String(count.cold)}`,
  ].join("  ");
  return `${gameTitle(p.game)}\n${result}\n${bands}\n${url}${gameLink(p.game)}`;
}
