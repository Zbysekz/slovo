// Cloudflare Turnstile: a captcha token for the anonymous sign-up. The script loads only
// when a site key is set.

export const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";

interface TurnstileApi {
  render(
    el: HTMLElement,
    opts: { sitekey: string; callback: (token: string) => void; "error-callback": () => void },
  ): string;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

function loadScript(): Promise<TurnstileApi> {
  return new Promise((resolve, reject) => {
    if (window.turnstile) {
      resolve(window.turnstile);
      return;
    }
    const s = document.createElement("script");
    s.src = `${TURNSTILE_ORIGIN}/turnstile/v0/api.js?render=explicit`;
    s.async = true;
    s.addEventListener("load", () => {
      if (window.turnstile) resolve(window.turnstile);
      else reject(new Error("Turnstile se nenačetl."));
    });
    s.addEventListener("error", () => {
      reject(new Error("Turnstile se nenačetl."));
    });
    document.head.append(s);
  });
}

/** Shows the Turnstile check in the given box and waits for its token. */
export async function captchaToken(siteKey: string, box: HTMLElement): Promise<string> {
  const api = await loadScript();
  return new Promise((resolve, reject) => {
    box.hidden = false;
    api.render(box, {
      sitekey: siteKey,
      callback: (token) => {
        box.hidden = true;
        resolve(token);
      },
      "error-callback": () => {
        reject(new Error("Ověření, že nejste robot, selhalo."));
      },
    });
  });
}
