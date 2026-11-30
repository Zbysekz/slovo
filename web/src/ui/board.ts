// One game board: the input, the guesses, and the box shown when the game is finished.
// The word game and the weekly mega word each use one board, built from the same template.

import type { GameData, Vocab } from "../data";
import type { GameKind } from "../games";
import { judge, rerank } from "../game";
import { addGuess, type GameProgress, giveUp, guessesToWin, isFinished } from "../progress";
import { shareText } from "../share";
import type { LocalCache } from "../storage";
import { countText, guessItem, verdictMessage } from "./guesses";
import { reportError } from "./status";

export interface BoardDeps {
  kind: GameKind;
  cache: LocalCache;
  /** Word list and forms map; null until they are loaded. */
  words: () => { vocab: Vocab; forms: ReadonlyMap<string, string> } | null;
  /** Runs after each change of the progress, to send it to the server. */
  onSave: (p: GameProgress) => void;
  /** Runs when the game is solved or given up, and when a finished game opens. */
  onFinished: (p: GameProgress) => void;
  /** "Další slovo". Only the word board has it. */
  onNext?: () => void;
  shareUrl: string;
}

type Role =
  | "title" | "info" | "form" | "input" | "message" | "done" | "done-title" | "done-text" | "others"
  | "share" | "next" | "share-msg" | "last" | "count" | "list" | "giveup";

export class Board {
  private game: GameData | null = null;
  private latest: string | null = null;
  private readonly root: HTMLElement;

  constructor(
    host: HTMLElement,
    template: HTMLTemplateElement,
    private readonly deps: BoardDeps,
  ) {
    const frag = template.content.cloneNode(true);
    if (!(frag instanceof DocumentFragment)) throw new Error("Šablona hry chybí.");
    host.replaceChildren(frag);
    this.root = host;
    this.root.classList.add(`board-${deps.kind}`);
    this.wire();
  }

  private part<T extends HTMLElement>(role: Role, type: new () => T): T {
    const node = this.root.querySelector(`[data-role="${role}"]`);
    if (!(node instanceof type)) throw new Error(`Část hry ${role} chybí.`);
    return node;
  }

  private wire(): void {
    this.part("form", HTMLFormElement).addEventListener("submit", (ev) => {
      ev.preventDefault();
      this.guess();
    });
    this.part("giveup", HTMLButtonElement).addEventListener("click", () => {
      if (window.confirm("Opravdu to vzdát? Ukážu ti tajné slovo a tahle hra skončí.")) this.giveUp();
    });
    this.part("next", HTMLButtonElement).addEventListener("click", () => {
      this.deps.onNext?.();
    });
    this.part("share", HTMLButtonElement).addEventListener("click", () => {
      this.share();
    });
  }

  /** Shows a heading and a line, with no game (loading, an error, or nothing left). */
  showEmpty(title: string, info: string): void {
    this.game = null;
    this.latest = null;
    this.part("title", HTMLHeadingElement).textContent = title;
    this.setInfo(info);
    this.part("input", HTMLInputElement).disabled = true;
    this.setMessage("", false);
    this.render(null);
  }

  /** Opens a game. */
  open(game: GameData, title: string, info: string): void {
    this.game = game;
    this.latest = null;
    this.part("title", HTMLHeadingElement).textContent = title;
    this.setInfo(info);
    this.setMessage("", false);
    this.setOthers(null);
    this.part("share-msg", HTMLParagraphElement).textContent = "";
    const p = this.progress();
    this.render(p);
    if (p !== null && isFinished(p)) this.deps.onFinished(p);
    else this.part("input", HTMLInputElement).focus();
  }

  gameId(): string | null {
    return this.game?.id ?? null;
  }

  /** The line under the heading; an empty text hides it. */
  setInfo(text: string): void {
    const info = this.part("info", HTMLParagraphElement);
    info.textContent = text;
    info.hidden = text === "";
  }

  /** A line about the other players in the finished box; null hides it. */
  setOthers(text: string | null): void {
    const p = this.part("others", HTMLParagraphElement);
    p.hidden = text === null;
    p.textContent = text ?? "";
  }

  /** Draws the game again from the local cache (after a sync, for example). */
  redraw(): void {
    this.render(this.progress());
  }

  /** The saved progress, with ranks from the current game file (see rerank). */
  private progress(): GameProgress | null {
    if (this.game === null) return null;
    try {
      const saved = this.deps.cache.load(this.game.id);
      const vocab = this.deps.words()?.vocab;
      if (vocab === undefined) return saved;
      const p = rerank(saved, this.game, vocab);
      if (p !== saved) {
        this.deps.cache.save(p);
        this.deps.onSave(p);
      }
      return p;
    } catch (err: unknown) {
      reportError(err);
      return null;
    }
  }

  private setMessage(text: string, error: boolean): void {
    const m = this.part("message", HTMLParagraphElement);
    m.textContent = text;
    m.classList.toggle("error", error);
  }

  private save(p: GameProgress): void {
    this.deps.cache.save(p);
    this.deps.onSave(p);
  }

  private guess(): void {
    const game = this.game;
    const words = this.deps.words();
    const p = this.progress();
    if (game === null || words === null || p === null || isFinished(p)) return;
    const input = this.part("input", HTMLInputElement);
    const verdict = judge(input.value, game, words.vocab, words.forms, p);
    const msg = verdictMessage(verdict);
    this.setMessage(msg.text, msg.error);
    if (verdict.kind === "ok" || verdict.kind === "duplicate") {
      input.value = "";
      this.latest = verdict.word;
    }
    if (verdict.kind !== "ok") {
      this.render(p);
      return;
    }
    const next = addGuess(p, { w: verdict.word, r: verdict.rank, t: new Date().toISOString() });
    this.save(next);
    this.render(next);
    if (isFinished(next)) this.deps.onFinished(next);
  }

  private giveUp(): void {
    const p = this.progress();
    if (p === null || isFinished(p)) return;
    const next = giveUp(p, new Date().toISOString());
    this.save(next);
    this.setMessage("", false);
    this.render(next);
    this.deps.onFinished(next);
  }

  private share(): void {
    const p = this.progress();
    if (p === null) return;
    navigator.clipboard.writeText(shareText(p, this.deps.shareUrl)).then(
      () => {
        this.part("share-msg", HTMLParagraphElement).textContent = "Zkopírováno. Vlož ho kamarádům.";
      },
      (err: unknown) => {
        reportError(err);
      },
    );
  }

  private render(p: GameProgress | null): void {
    const size = this.game?.ranks.length ?? 1;
    const guesses = p?.guesses ?? [];
    const latest = guesses.find((g) => g.w === this.latest);
    this.part("last", HTMLOListElement).replaceChildren(...(latest ? [guessItem(latest, size, true)] : []));
    const sorted = [...guesses].sort((a, b) => a.r - b.r);
    this.part("list", HTMLOListElement).replaceChildren(...sorted.map((g) => guessItem(g, size, false)));
    this.part("count", HTMLParagraphElement).textContent = countText(guesses.length);

    const finished = p !== null && isFinished(p);
    this.part("input", HTMLInputElement).disabled = this.game === null || finished;
    this.part("giveup", HTMLButtonElement).hidden = this.game === null || finished || guesses.length === 0;
    this.renderDone(p);
  }

  private renderDone(p: GameProgress | null): void {
    const done = this.part("done", HTMLDivElement);
    const secret = this.game?.secret ?? "";
    done.hidden = p === null || !isFinished(p);
    if (p === null || !isFinished(p)) return;
    const solved = p.solvedAt !== null;
    done.classList.toggle("gave-up", !solved);
    this.part("done-title", HTMLHeadingElement).textContent = solved ? "Uhodnuto!" : "Vzdáno";
    const text = solved
      ? `Tajné slovo bylo „${secret}“. Trvalo ti to ${countText(guessesToWin(p))}.`
      : `Tajné slovo bylo „${secret}“. Nevadí, příště to vyjde.`;
    this.part("done-text", HTMLParagraphElement).textContent =
      this.deps.kind === "week" ? `${text} Nové megaslovo přijde v neděli o půlnoci.` : text;
    this.part("share", HTMLButtonElement).hidden = !solved;
    this.part("next", HTMLButtonElement).hidden = this.deps.onNext === undefined;
  }
}

/** The line about the other players under a finished word. */
export function othersLine(solved: number, players: number, average: number | null): string {
  const avg = average === null ? "" : `, v průměru na ${average.toFixed(1).replace(".", ",")} tipu`;
  return `Ostatní: uhodlo ${String(solved)} z ${String(players)} hráčů${avg}.`;
}
