// Draws statistics: the player's own numbers, leaderboards and the guess histogram.

import { BUCKET_LABELS, type GameStats, type Ranking } from "../players";
import type { Stats } from "../stats";
import { byId, el } from "./dom";

function item(label: string, value: string): HTMLDivElement {
  const box = el("div");
  box.append(el("dt", undefined, label), el("dd", undefined, value));
  return box;
}

export function decimal(n: number | null): string {
  return n === null ? "–" : n.toFixed(1).replace(".", ",");
}

export function renderStats(s: Stats): void {
  byId("stats", HTMLDListElement).replaceChildren(
    item("Uhodnutá slova", String(s.wordsSolved)),
    item("Vzdáno", String(s.wordsGivenUp)),
    item("Průměr tipů", decimal(s.averageGuesses)),
    item("Megaslova", String(s.megaSolved)),
    item("Týdny v řadě", String(s.weekStreak)),
    item("Nejdelší řada", String(s.bestWeekStreak)),
  );
}

function medal(place: number): string {
  return ["🥇", "🥈", "🥉"][place - 1] ?? `${String(place)}.`;
}

function topRow(place: number, name: string, value: string, me: boolean): HTMLLIElement {
  const li = el("li", me ? "top-row me" : "top-row");
  li.append(el("span", "top-place", medal(place)), el("span", "top-name", name), el("span", "top-value", value));
  return li;
}

function bucketRow(label: string, count: number, max: number): HTMLLIElement {
  const li = el("li", "bucket");
  const bar = el("span", "bucket-bar");
  const fill = el("span", "bucket-fill");
  fill.style.setProperty("--w", `${String(max === 0 ? 0 : Math.round((100 * count) / max))}%`);
  bar.append(fill);
  li.append(el("span", "bucket-label", label), bar, el("span", "bucket-count", String(count)));
  return li;
}

/** The leaderboard of the weekly mega word. */
export function renderWeekBoard(s: GameStats): void {
  byId("week-lb-state", HTMLParagraphElement).textContent =
    s.players === 0 ? "Tento týden ještě nikdo nehrál. Buď první!" : "";
  byId("week-lb", HTMLDivElement).hidden = s.players === 0;
  byId("week-totals", HTMLDListElement).replaceChildren(
    item("Hraje", String(s.players)),
    item("Uhodlo", String(s.solved)),
    item("Průměr tipů", decimal(s.averageGuesses)),
  );
  const top = byId("week-top", HTMLOListElement);
  top.replaceChildren(...s.top.map((p) => topRow(p.place, p.nickname, `${String(p.guesses)} tipů`, p.me)));
  if (s.top.length === 0) top.replaceChildren(el("li", "top-empty", "Zatím nikdo neuhodl."));
  byId("week-me", HTMLParagraphElement).textContent =
    s.me === null
      ? "Až uhodneš, uvidíš tu své umístění."
      : `Jsi ${String(s.me.place)}. z ${String(s.solved)} (${String(s.me.guesses)} tipů).`;
  const max = Math.max(0, ...s.buckets);
  byId("week-buckets", HTMLUListElement).replaceChildren(
    ...BUCKET_LABELS.map((label, i) => bucketRow(label, s.buckets[i] ?? 0, max)),
  );
}

export function renderWeekBoardState(text: string): void {
  byId("week-lb", HTMLDivElement).hidden = true;
  byId("week-lb-state", HTMLParagraphElement).textContent = text;
}

/** The ranking of all players by solved words. */
export function renderRanking(r: Ranking): void {
  byId("ranking-state", HTMLParagraphElement).textContent =
    r.players === 0 ? "Zatím nikdo nic neuhodl. Buď první!" : "";
  byId("ranking", HTMLDivElement).hidden = r.players === 0;
  byId("ranking-top", HTMLOListElement).replaceChildren(
    ...r.top.map((p) => topRow(p.place, p.nickname, `${String(p.solved)} slov`, p.me)),
  );
  byId("ranking-me", HTMLParagraphElement).textContent =
    r.me === null
      ? "Až uhodneš první slovo, uvidíš tu své místo."
      : `Jsi ${String(r.me.place)}. z ${String(r.players)} hráčů (${String(r.me.solved)} slov).`;
}

export function renderRankingState(text: string): void {
  byId("ranking", HTMLDivElement).hidden = true;
  byId("ranking-state", HTMLParagraphElement).textContent = text;
}
