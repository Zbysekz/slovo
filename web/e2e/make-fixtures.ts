// Writes fixture data for local development: node e2e/make-fixtures.ts public/data
// The output folder is in .gitignore. Do not run this before a production build.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { addDays, answerFile, dayFile, formsFile, pragueToday } from "./fixtures.ts";

const out = process.argv[2];
if (out === undefined) throw new Error("Usage: node e2e/make-fixtures.ts <output dir>");

const today = pragueToday();
mkdirSync(join(out, "days"), { recursive: true });
writeFileSync(join(out, "forms.json"), JSON.stringify(formsFile()));
for (const d of [today, addDays(today, 1)]) {
  writeFileSync(join(out, "days", `${d}.json`), JSON.stringify(dayFile(d)));
}
const yesterday = addDays(today, -1);
writeFileSync(join(out, "days", `${yesterday}.answer.json`), JSON.stringify(answerFile(yesterday)));
process.stdout.write(`Fixture data for ${today} written to ${out}\n`);
