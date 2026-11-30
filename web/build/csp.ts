// Builds the Content-Security-Policy for the production page. GitHub Pages cannot send
// headers, so the policy goes into a <meta> tag. frame-ancestors is left out: browsers
// ignore it in a <meta> tag and log a warning.

const TURNSTILE = "https://challenges.cloudflare.com";

export interface CspInput {
  supabaseUrl: string | null;
  turnstile: boolean;
}

export function buildCsp(input: CspInput): string {
  const connect = ["'self'"];
  if (input.supabaseUrl !== null) {
    const u = new URL(input.supabaseUrl);
    connect.push(u.origin, `${u.protocol === "https:" ? "wss:" : "ws:"}//${u.host}`);
  }
  const script = ["'self'"];
  if (input.turnstile) {
    script.push(TURNSTILE);
    connect.push(TURNSTILE);
  }
  const directives: string[][] = [
    ["default-src", "'self'"],
    ["script-src", ...script],
    ["style-src", "'self'"],
    ["font-src", "'self'"],
    ["img-src", "'self'", "data:"],
    ["connect-src", ...connect],
    ["manifest-src", "'self'"],
    ["base-uri", "'self'"],
    ["form-action", "'self'"],
    ["object-src", "'none'"],
  ];
  if (input.turnstile) directives.push(["frame-src", TURNSTILE]);
  return directives.map((d) => d.join(" ")).join("; ");
}
