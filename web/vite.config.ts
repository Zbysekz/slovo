import { loadEnv, type Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { buildCsp } from "./build/csp.ts";

/** Puts the CSP <meta> tag into the built page. Dev mode stays without it: Vite injects
 * inline styles there. */
function cspPlugin(supabaseUrl: string | null, turnstile: boolean): Plugin {
  const policy = buildCsp({ supabaseUrl, turnstile });
  return {
    name: "slovo-csp",
    apply: "build",
    transformIndexHtml() {
      return [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: policy }, injectTo: "head-prepend" }];
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const supabaseUrl = env.VITE_SUPABASE_URL?.trim() ?? "";
  const turnstile = (env.VITE_TURNSTILE_SITE_KEY?.trim() ?? "") !== "";
  return {
    plugins: [cspPlugin(supabaseUrl === "" ? null : supabaseUrl, turnstile)],
    build: {
      // No data: URLs for fonts or images, so font-src and img-src can stay at 'self'.
      assetsInlineLimit: 0,
      target: "es2022",
    },
    test: {
      include: ["src/**/*.test.ts", "build/**/*.test.ts", "e2e/**/*.test.ts"],
      environment: "node",
    },
  };
});
