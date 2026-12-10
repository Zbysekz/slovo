// The built game in a real browser: data loads, guesses work, words follow each other,
// the mega word plays, progress survives a reload, and the page breaks no CSP rule.
import { expect, type Locator, test, type Page } from "@playwright/test";
import { dataFiles } from "./fixtures.ts";

/** Serves the fixture data and collects CSP violations and failed requests. */
async function prepare(page: Page, files = dataFiles()): Promise<string[]> {
  const problems: string[] = [];
  await page.route("**/data/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^.*\/data\//u, "");
    const body = files.get(path);
    if (body === undefined) {
      await route.fulfill({ status: 404, body: "" });
      return;
    }
    const contentType = path.endsWith(".bin") ? "application/octet-stream" : "application/json";
    await route.fulfill({ status: 200, contentType, body: typeof body === "string" ? body : Buffer.from(body) });
  });
  page.on("console", (msg) => {
    if (/content security policy/iu.test(msg.text())) problems.push(msg.text());
  });
  page.on("response", (res) => {
    if (res.status() >= 400 && !res.url().includes("/data/")) problems.push(`HTTP ${String(res.status())} ${res.url()}`);
  });
  page.on("dialog", (d) => {
    void d.accept();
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

function board(page: Page, view: "game" | "week"): Locator {
  return page.locator(`#view-${view}`);
}

async function guess(b: Locator, word: string): Promise<void> {
  await b.getByLabel("Tvůj tip").fill(word);
  await b.getByRole("button", { name: "Zkusit" }).click();
}

async function nav(page: Page, name: string): Promise<void> {
  await page.getByRole("navigation").getByRole("button", { name, exact: true }).click();
}

test("the built page has a CSP and breaks none of it", async ({ page }) => {
  const problems = await prepare(page);
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveCount(1);
  for (const view of ["Megaslovo", "Statistiky", "Jak hrát", "Účet", "Slovo"]) await nav(page, view);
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

test("words: unknown, forms, the win, the next word, a reload and giving up", async ({ page }) => {
  const problems = await prepare(page);
  await page.goto("/", { waitUntil: "networkidle" });
  const b = board(page, "game");
  await expect(b.getByRole("heading", { name: "Slovo č. 1" })).toBeVisible();

  await guess(b, "xyzzy");
  await expect(b.getByText("Tohle slovo neznám")).toBeVisible();
  await guess(b, "dva psi");
  await expect(b.getByText("Piš jen jedno slovo")).toBeVisible();

  await guess(b, "kočky");
  await expect(b.getByText("„kočky“ beru jako „kočka“")).toBeVisible();
  await expect(b.locator(".last .word")).toHaveText("kočka");
  await expect(b.locator(".last .rank")).toHaveText("2");
  await guess(b, "kočka");
  await expect(b.getByText("už jsi zkusil")).toBeVisible();

  await guess(b, "auto");
  await guess(b, "psa");
  await expect(b.getByRole("heading", { name: "Uhodnuto!" })).toBeVisible();
  await expect(b.getByText("Tajné slovo bylo „pes“")).toBeVisible();
  await expect(b.locator("[data-role=list] .word")).toHaveText(["pes", "kočka", "auto"]);

  await b.getByRole("button", { name: /Další slovo/u }).click();
  await expect(b.getByRole("heading", { name: "Slovo č. 2" })).toBeVisible();
  await guess(b, "les");
  await guess(b, "stromy");
  await expect(b.getByText("Uhodnuto!")).toBeVisible();

  await b.getByRole("button", { name: /Další slovo/u }).click();
  await expect(b.getByRole("heading", { name: "Slovo č. 3" })).toBeVisible();
  await guess(b, "noc");
  await guess(b, "pták");
  await page.reload({ waitUntil: "networkidle" });
  await expect(b.getByRole("heading", { name: "Slovo č. 3" })).toBeVisible();
  await expect(b.locator("[data-role=list] .word")).toHaveText(["noc", "pták"]);

  await b.getByRole("button", { name: /Vzdát se/u }).click();
  await expect(b.getByRole("heading", { name: "Vzdáno" })).toBeVisible();
  await expect(b.getByText("Tajné slovo bylo „hvězda“")).toBeVisible();
  await b.getByRole("button", { name: /Další slovo/u }).click();
  await expect(b.getByRole("heading", { name: "Všechno hotovo!" })).toBeVisible();

  await nav(page, "Statistiky");
  await expect(page.locator("#stats dd").nth(0)).toHaveText("2");
  await expect(page.locator("#stats dd").nth(1)).toHaveText("1");
  expect(problems).toEqual([]);
});

test("the mega word plays on its own tab", async ({ page }) => {
  const problems = await prepare(page);
  await page.goto("/", { waitUntil: "networkidle" });
  await nav(page, "Megaslovo");
  const w = board(page, "week");
  await expect(w.getByRole("heading", { name: "Megaslovo týdne" })).toBeVisible();
  await expect(w.getByText(/Nové megaslovo v neděli o půlnoci · zbývá/u)).toBeVisible();
  await expect(page.getByText("Minulé megaslovo bylo: slunce")).toBeVisible();
  await expect(page.getByText("Žebříček potřebuje připojení k serveru.")).toBeVisible();

  await guess(w, "noc");
  await expect(w.locator(".last .rank")).toHaveText("3");
  await guess(w, "měsíc");
  await expect(w.getByRole("heading", { name: "Uhodnuto!" })).toBeVisible();
  await expect(w.getByRole("button", { name: /Další slovo/u })).toBeHidden();

  // The word game is still at word 1: the two games keep their own progress.
  await nav(page, "Slovo");
  await expect(board(page, "game").getByRole("heading", { name: "Slovo č. 1" })).toBeVisible();
  expect(problems).toEqual([]);
});

test("after midnight on Sunday the new mega word opens before the nightly run", async ({ page }) => {
  const problems = await prepare(page, dataFiles(true));
  await page.goto("/", { waitUntil: "networkidle" });
  await nav(page, "Megaslovo");
  const w = board(page, "week");
  await expect(w.getByText(/Nové megaslovo v neděli o půlnoci · zbývá/u)).toBeVisible();
  await expect(page.getByText("Minulé megaslovo bylo: slunce")).toBeVisible();
  await guess(w, "měsíc");
  await expect(w.getByRole("heading", { name: "Uhodnuto!" })).toBeVisible();
  expect(problems).toEqual([]);
});

test("a damaged saved game does not stop the start", async ({ page }) => {
  const problems = await prepare(page);
  await page.addInitScript(() => {
    window.localStorage.setItem("slovo:game:p1", "{bad");
  });
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(board(page, "game").getByRole("heading", { name: "Slovo č. 1" })).toBeVisible();
  expect(problems).toEqual([]);
});

test("a game file that fails shows on the board, not an endless loading line", async ({ page }) => {
  await prepare(page);
  await page.route("**/data/games/p1.bin", (route) => route.fulfill({ status: 500, body: "" }));
  await page.goto("/", { waitUntil: "networkidle" });
  const b = board(page, "game");
  await expect(b.getByRole("heading", { name: "Hru nejde načíst" })).toBeVisible();
  await expect(b.getByText(/HTTP 500\)\. Obnov stránku\./u)).toBeVisible();
});

test("the title links back to the word game", async ({ page }) => {
  await prepare(page);
  await page.goto("/", { waitUntil: "networkidle" });
  await nav(page, "Jak hrát");
  await expect(page.locator("#view-game")).toBeHidden();
  await page.getByRole("link", { name: /SLOVO/u }).click();
  await expect(page.locator("#view-game")).toBeVisible();
  await expect(page.getByRole("navigation").getByRole("button", { name: "Slovo", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("dark is the default, and the switch keeps light after a reload", async ({ page }) => {
  const problems = await prepare(page);
  await page.goto("/", { waitUntil: "networkidle" });
  const root = page.locator("html");
  await expect(root).not.toHaveAttribute("data-theme", "light");
  const toggle = page.locator("#theme-toggle");
  await expect(toggle).toHaveAccessibleName("Přepnout na světlý režim");
  await toggle.click();
  await expect(root).toHaveAttribute("data-theme", "light");
  await page.reload({ waitUntil: "networkidle" });
  await expect(root).toHaveAttribute("data-theme", "light");
  await expect(toggle).toHaveAccessibleName("Přepnout na tmavý režim");
  await toggle.click();
  await expect(root).not.toHaveAttribute("data-theme", "light");
  expect(problems).toEqual([]);
});

test("a shared link opens that word, then play goes on in the normal order", async ({ page }) => {
  const problems = await prepare(page);
  await page.goto("/#2", { waitUntil: "networkidle" });
  const b = board(page, "game");
  await expect(b.getByRole("heading", { name: "Slovo č. 2" })).toBeVisible();
  await guess(b, "strom");
  await expect(b.getByRole("heading", { name: "Uhodnuto!" })).toBeVisible();
  await b.getByRole("button", { name: /Další slovo/u }).click();
  await expect(b.getByRole("heading", { name: "Slovo č. 1" })).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");

  await page.goto("/#megaslovo", { waitUntil: "networkidle" });
  await expect(board(page, "week").getByRole("heading", { name: "Megaslovo týdne" })).toBeVisible();
  // A word that is not out yet: a fresh page ignores the link and opens the next word.
  await page.goto("/#999", { waitUntil: "networkidle" });
  await page.reload({ waitUntil: "networkidle" });
  await expect(b.getByRole("heading", { name: "Slovo č. 1" })).toBeVisible();
  expect(problems).toEqual([]);
});
