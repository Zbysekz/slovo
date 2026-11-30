// Game days. A day starts at midnight in Prague, summer time or not.

const PRAGUE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Prague",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The first game day. Day numbers count from it. */
export const FIRST_DAY = "2026-12-01";

/** The game day (YYYY-MM-DD) in Prague at the given moment. */
export function pragueDate(now: Date): string {
  // en-CA formats as YYYY-MM-DD.
  return PRAGUE.format(now);
}

/** Adds whole days to a YYYY-MM-DD date. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Number of days from a to b (b - a). */
export function daysBetween(a: string, b: string): number {
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/** Day number shown to the player, 1 on FIRST_DAY. */
export function dayNumber(date: string): number {
  return daysBetween(FIRST_DAY, date) + 1;
}

/** Czech display form, for example "1. 12. 2026". */
export function czechDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return `${String(d)}. ${String(m)}. ${String(y)}`;
}
