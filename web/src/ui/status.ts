// A small status line at the bottom of the page, for network news and errors. It never
// blocks the game.

import { byId } from "./dom";

let timer: ReturnType<typeof setTimeout> | null = null;

export function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function showStatus(text: string, kind: "info" | "error" = "info"): void {
  const box = byId("status", HTMLParagraphElement);
  box.textContent = text;
  box.classList.toggle("error", kind === "error");
  box.hidden = false;
  if (timer !== null) clearTimeout(timer);
  timer = setTimeout(
    () => {
      box.hidden = true;
    },
    kind === "error" ? 10_000 : 5_000,
  );
}

/** Shows an error in the status line and on the console. */
export function reportError(err: unknown): void {
  console.error(err);
  showStatus(errorText(err), "error");
}
