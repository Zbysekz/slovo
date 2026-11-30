// The dark and light themes. Dark is the default; the player's choice is kept in the
// browser. public/theme-init.js applies a saved choice before the first paint.

export type Theme = "dark" | "light";

export const THEME_KEY = "slovo:theme";

const BAR_COLOR: Readonly<Record<Theme, string>> = { dark: "#19161f", light: "#f7f0e6" };

/** The saved theme, or dark when nothing valid is saved. */
export function savedTheme(store: Pick<Storage, "getItem">): Theme {
  return store.getItem(THEME_KEY) === "light" ? "light" : "dark";
}

export function otherTheme(theme: Theme): Theme {
  return theme === "dark" ? "light" : "dark";
}

/** Shows the theme on the page and sets the switch to offer the other one. */
export function applyTheme(theme: Theme, button: HTMLButtonElement): void {
  if (theme === "light") document.documentElement.dataset.theme = "light";
  else delete document.documentElement.dataset.theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", BAR_COLOR[theme]);
  button.textContent = theme === "dark" ? "☀️" : "🌙";
  const label = theme === "dark" ? "Přepnout na světlý režim" : "Přepnout na tmavý režim";
  button.setAttribute("aria-label", label);
  button.title = label;
}

/** Wires the switch in the header. */
export function setupTheme(button: HTMLButtonElement, store: Storage): void {
  let theme = savedTheme(store);
  applyTheme(theme, button);
  button.addEventListener("click", () => {
    theme = otherTheme(theme);
    try {
      store.setItem(THEME_KEY, theme);
    } catch {
      // Storage is blocked: the switch still works until the page reloads.
    }
    applyTheme(theme, button);
  });
}
