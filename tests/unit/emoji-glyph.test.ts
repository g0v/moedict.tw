import { describe, expect, it } from "vite-plus/test";
import { isRegionalFlag } from "../../src/utils/emoji-glyph";

describe("isRegionalFlag", () => {
  it.each(["🇩🇪", "🇹🇼"])("recognizes the regional indicator pair %s", (text) => {
    expect(isRegionalFlag(text)).toBe(true);
  });

  it.each(["🇩", "🇩🇪🇹", "🇩🇪🇹🇼", "國旗🇩🇪", "👩‍💻"])(
    "does not treat %s as a single regional flag",
    (text) => {
      expect(isRegionalFlag(text)).toBe(false);
    },
  );
});
