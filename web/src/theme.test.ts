import { describe, expect, it } from "vitest";
import { otherTheme, savedTheme, THEME_KEY } from "./theme";

function store(value: string | null): Pick<Storage, "getItem"> {
  return { getItem: (key: string) => (key === THEME_KEY ? value : null) };
}

describe("theme", () => {
  it("is dark unless the player saved light", () => {
    expect(savedTheme(store(null))).toBe("dark");
    expect(savedTheme(store("light"))).toBe("light");
    expect(savedTheme(store("dark"))).toBe("dark");
    expect(savedTheme(store("purple"))).toBe("dark");
  });

  it("switches to the other theme", () => {
    expect(otherTheme("dark")).toBe("light");
    expect(otherTheme("light")).toBe("dark");
  });
});
