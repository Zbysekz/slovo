import { describe, expect, it } from "vitest";
import { buildCsp } from "./csp";

describe("buildCsp", () => {
  it("is strict without Supabase and Turnstile", () => {
    const csp = buildCsp({ supabaseUrl: null, turnstile: false });
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self';");
    expect(csp).toContain("connect-src 'self';");
    expect(csp).not.toContain("unsafe");
    expect(csp).not.toContain("frame-src");
    expect(csp).not.toContain("frame-ancestors");
  });

  it("allows the Supabase origin over https and wss", () => {
    const csp = buildCsp({ supabaseUrl: "https://abc.supabase.co", turnstile: false });
    expect(csp).toContain("connect-src 'self' https://abc.supabase.co wss://abc.supabase.co");
  });

  it("adds Turnstile only when asked", () => {
    const csp = buildCsp({ supabaseUrl: null, turnstile: true });
    expect(csp).toContain("script-src 'self' https://challenges.cloudflare.com");
    expect(csp).toContain("frame-src https://challenges.cloudflare.com");
  });
});
