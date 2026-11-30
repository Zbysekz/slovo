// The fixture builder must write the same bytes as the generator: the shared vectors check it.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { encodeGame } from "./fixtures.ts";

interface Vectors {
  cases: { id: string; ranks: number[]; bytes: string }[];
}

const vectors = JSON.parse(
  readFileSync(new URL("../../docs/test-vectors.json", import.meta.url), "utf8"),
) as Vectors;

describe("encodeGame", () => {
  it("matches the shared test vectors", () => {
    expect(vectors.cases.length).toBeGreaterThan(0);
    for (const c of vectors.cases) {
      expect(Buffer.from(encodeGame(c.id, c.ranks)).toString("hex")).toBe(c.bytes);
    }
  });
});
