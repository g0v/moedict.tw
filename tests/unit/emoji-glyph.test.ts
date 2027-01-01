import { describe, expect, it } from "vite-plus/test";
import { hasRegionalFlag, isRegionalLetter } from "../../src/utils/emoji-glyph";

describe("hasRegionalFlag", () => {
  it.each(["🇩🇪", "🇹🇼", "🇩🇪🇹🇼", "🇩🇪😀", "國旗🇩🇪"])("finds a regional flag in %s", (text) => {
    expect(hasRegionalFlag(text)).toBe(true);
  });

  it.each(["", "🇩", "🇩 🇪", "😀", "👩‍💻", "DE"])("finds no regional flag in %j", (text) => {
    expect(hasRegionalFlag(text)).toBe(false);
  });
});

describe("isRegionalLetter", () => {
  it("recognizes a lone regional indicator", () => {
    expect(isRegionalLetter("🇩")).toBe(true);
  });

  it.each(["", "🇩🇪", "D", "😀", "旗"])("rejects %j", (text) => {
    expect(isRegionalLetter(text)).toBe(false);
  });
});
