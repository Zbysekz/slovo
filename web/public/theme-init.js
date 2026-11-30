// Sets the light theme before the first paint, if the player chose it. Dark is the
// default. A plain script, not a module, so that it runs before the page is drawn and the
// page does not flash dark first. The theme switch itself is in src/theme.ts.
try {
  if (window.localStorage.getItem("slovo:theme") === "light") {
    document.documentElement.dataset.theme = "light";
  }
} catch {
  // Storage is blocked (private mode in some browsers): stay dark.
}
