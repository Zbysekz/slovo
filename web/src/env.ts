// Build-time settings. Supabase is optional: without it the game keeps progress only in
// the browser.

export interface AppEnv {
  supabase: { url: string; publishableKey: string } | null;
  turnstileSiteKey: string | null;
}

function value(v: string | undefined): string | null {
  const t = v?.trim() ?? "";
  return t === "" ? null : t;
}

/** True for https URLs, and for plain http on this machine (local Supabase). */
function isAllowedUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol === "https:") return true;
  return u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1");
}

/** Reads and checks the settings. Throws on a half-set or wrong Supabase setting. */
export function readEnv(env: {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  VITE_TURNSTILE_SITE_KEY?: string;
}): AppEnv {
  const url = value(env.VITE_SUPABASE_URL);
  const key = value(env.VITE_SUPABASE_PUBLISHABLE_KEY);
  const turnstileSiteKey = value(env.VITE_TURNSTILE_SITE_KEY);
  if (url === null && key === null) return { supabase: null, turnstileSiteKey };
  if (url === null || key === null) {
    throw new Error("Set both VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY, or neither.");
  }
  if (!isAllowedUrl(url)) throw new Error(`VITE_SUPABASE_URL must be an https URL, got "${url}".`);
  return { supabase: { url: url.replace(/\/+$/u, ""), publishableKey: key }, turnstileSiteKey };
}
