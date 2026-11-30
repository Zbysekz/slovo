// Time in Prague, for the weekly mega word. A week runs from Monday 00:00 to the next
// Monday 00:00 in Europe/Prague, summer time or not.

const PARTS = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Prague",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  weekday: "short",
});

const OFFSET = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Prague", timeZoneName: "longOffset" });

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Adds whole days to a YYYY-MM-DD date. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The Monday (YYYY-MM-DD) of the Prague week that holds this moment. */
export function pragueMonday(now: Date): string {
  const parts = PARTS.formatToParts(now);
  const get = (type: string): string => parts.find((p) => p.type === type)?.value ?? "";
  const date = `${get("year")}-${get("month")}-${get("day")}`;
  const weekday = WEEKDAYS.indexOf(get("weekday"));
  if (weekday < 0) throw new Error("Nelze zjistit den v týdnu.");
  return addDays(date, -weekday);
}

/** Minutes east of UTC in Prague at this moment: 60 in winter, 120 in summer. */
function offsetMinutes(at: Date): number {
  const name = OFFSET.formatToParts(at).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const m = /GMT([+-])(\d{2}):(\d{2})/u.exec(name);
  if (m === null) return 0;
  const sign = m[1] === "-" ? -1 : 1;
  return sign * (Number(m[2]) * 60 + Number(m[3]));
}

/** The moment of 00:00 Prague time on a YYYY-MM-DD date. */
export function pragueMidnight(date: string): Date {
  const utcMidnight = Date.parse(`${date}T00:00:00Z`);
  // Midnight is never inside a clock change (those happen at 02:00 and 03:00), so the
  // offset an hour or two away from the guess is the right one after one correction.
  let guess = utcMidnight - offsetMinutes(new Date(utcMidnight)) * 60_000;
  guess = utcMidnight - offsetMinutes(new Date(guess)) * 60_000;
  return new Date(guess);
}

/** When the week that starts on this Monday ends: the next Monday at 00:00 in Prague. */
export function weekEnd(monday: string): Date {
  return pragueMidnight(addDays(monday, 7));
}

function plural(n: number, one: string, few: string, many: string): string {
  if (n === 1) return `${String(n)} ${one}`;
  if (n >= 2 && n <= 4) return `${String(n)} ${few}`;
  return `${String(n)} ${many}`;
}

/** Czech text for the time left, for example "2 dny a 5 hodin" or "35 minut". */
export function timeLeftText(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  if (days > 0) return `${plural(days, "den", "dny", "dní")} a ${plural(hours, "hodina", "hodiny", "hodin")}`;
  if (hours > 0) return plural(hours, "hodina", "hodiny", "hodin");
  return plural(minutes % 60, "minuta", "minuty", "minut");
}

/** Short Czech date, for example "30. 11.". */
export function czechShortDate(date: string): string {
  const [, m, d] = date.split("-").map(Number);
  return `${String(d)}. ${String(m)}.`;
}
