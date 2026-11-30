// Switches between the views (word game, mega word, stats, help, account).

export type ViewName = "game" | "week" | "stats" | "help" | "account";

function isView(v: string | undefined): v is ViewName {
  return v === "game" || v === "week" || v === "stats" || v === "help" || v === "account";
}

export function showView(name: ViewName): void {
  for (const section of document.querySelectorAll<HTMLElement>("section.view")) {
    section.hidden = section.dataset.view !== name;
  }
  for (const btn of document.querySelectorAll<HTMLButtonElement>(".nav-btn")) {
    if (btn.dataset.view === name) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  }
}

/** Wires the menu buttons. onShow runs each time a view opens. */
export function setupNav(onShow: (name: ViewName) => void): void {
  for (const btn of document.querySelectorAll<HTMLButtonElement>(".nav-btn")) {
    btn.addEventListener("click", () => {
      const name = btn.dataset.view;
      if (!isView(name)) return;
      showView(name);
      onShow(name);
    });
  }
}
