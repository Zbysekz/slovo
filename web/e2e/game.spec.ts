// The built game in a real browser: data loads, guesses work, progress survives a reload,
// and the page breaks no CSP rule.
import { expect, test, type Page } from "@playwright/test";
import { addDays, answerFile, dayFile, formsFile, pragueToday } from "./fixtures.ts";

/** Serves the fixture data and collects CSP violations and failed requests. */
async function prepare(page: Page): Promise<string[]> {
  const problems: string[] = [];
  const today = pragueToday();
  const yesterday = addDays(today, -1);
  await page.route("**/data/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    let body: object | null = null;
    if (path.endsWith("/data/forms.json")) body = formsFile();
    else if (path.endsWith(`/days/${today}.json`)) body = dayFile(today);
    else if (path.endsWith(`/days/${yesterday}.answer.json`)) body = answerFile(yesterday);
    if (body === null) await route.fulfill({ status: 404, body: "" });
    else await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  page.on("console", (msg) => {
    if (/content security policy/iu.test(msg.text())) problems.push(msg.text());
  });
  page.on("response", (res) => {
    if (res.status() >= 400 && !res.url().includes("/data/")) problems.push(`HTTP ${String(res.status())} ${res.url()}`);
  });
  await page.exposeFunction("reportViolation", (text: string) => problems.push(text));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      void (window as unknown as { reportViolation: (t: string) => Promise<void> }).reportViolation(
        `${event.violatedDirective} blocked ${event.blockedURI}`,
      );
    });
  });
  return problems;
}

async function guess(page: Page, word: string): Promise<void> {
  await page.getByLabel("Tvůj tip").fill(word);
  await page.getByRole("button", { name: "Zkusit" }).click();
}

test("the built page has a CSP and breaks none of it", async ({ page }) => {
  const problems = await prepare(page);
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveCount(1);
  for (const view of ["Statistiky", "Jak hrát", "Účet", "Hra"]) {
    await page.getByRole("button", { name: view, exact: true }).click();
  }
  expect(problems).toEqual([]);
});

test("the CSP check can fail: an inline script is caught", async ({ page }) => {
  const problems = await prepare(page);
  await page.route("**/", async (route) => {
    const response = await route.fetch();
    const html = (await response.text()).replace("</body>", "<script>window.injected = 1</script></body>");
    await route.fulfill({ response, body: html });
  });
  await page.goto("/", { waitUntil: "networkidle" });
  await expect.poll(() => problems.length).toBeGreaterThan(0);
  expect(problems.join("\n")).toMatch(/script-src/u);
});

test("unknown words, forms, the win and a reload", async ({ page }) => {
  const problems = await prepare(page);
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.getByText("Včerejší slovo bylo: kost")).toBeVisible();

  await guess(page, "xyzzy");
  await expect(page.getByText("Tohle slovo neznám")).toBeVisible();

  await guess(page, "dva psi");
  await expect(page.getByText("Piš jen jedno slovo")).toBeVisible();

  await guess(page, "kočky");
  await expect(page.locator("#last-guess .word")).toHaveText("kočka");
  await expect(page.locator("#last-guess .rank")).toHaveText("2");

  await guess(page, "kočka");
  await expect(page.getByText("už jsi zkusil")).toBeVisible();

  await guess(page, "auto");
  await guess(page, "psa");
  await expect(page.getByRole("heading", { name: "Uhodnuto!" })).toBeVisible();
  await expect(page.locator("#guess-list .word")).toHaveText(["pes", "kočka", "auto"]);

  await page.reload({ waitUntil: "networkidle" });
  await expect(page.locator("#guess-list .word")).toHaveText(["pes", "kočka", "auto"]);
  await expect(page.getByRole("heading", { name: "Uhodnuto!" })).toBeVisible();

  await page.getByRole("button", { name: "Statistiky", exact: true }).click();
  await expect(page.locator("#stats dd").first()).toHaveText("1");
  expect(problems).toEqual([]);
});
