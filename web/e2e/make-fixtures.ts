// Writes fixture data for local development: node e2e/make-fixtures.ts public/data
// The output folder is in .gitignore. Do not run this before a production build.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { dataFiles } from "./fixtures.ts";

const out = process.argv[2];
if (out === undefined) throw new Error("Usage: node e2e/make-fixtures.ts <output dir>");

for (const [path, body] of dataFiles()) {
  const file = join(out, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, body);
}
process.stdout.write(`Fixture data written to ${out}\n`);
