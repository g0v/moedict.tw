import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "./_fixtures";
import { waitForAppReady } from "./readiness";

const citation = "《集韻．平聲．支韻》：「釃，以水䍤糟。」";

test("離線多語檢索直接讀本機索引，用原圖的語義找回詞條", async ({ page }) => {
  const requests: string[] = [];
  await page.addInitScript(() => Object.defineProperty(window, "Capacitor", { value: {} }));
  await page.route("**/dictionary/pack/12.txt", (route) =>
    route.fulfill({ path: "data/dictionary/pack/12.txt" }),
  );
  await page.route("**/search-index/a.json", (route) => {
    requests.push(new URL(route.request().url()).pathname);
    return route.fulfill({ path: "data/dictionary/search-index/a.json" });
  });
  await page.goto("/");
  await waitForAppReady(page, "dictionary-lang");
  const input = page.locator(".fulltext-search-input:visible").first();
  await input.fill("以水䍤糟");
  const results = page.getByRole("listbox").filter({ hasText: "以水䍤糟" });
  // The real index is 29 MB; loading and indexing it can exceed the default 5 s on a CI runner.
  await expect(results).toContainText("釃", { timeout: 20_000 });
  expect(requests).toEqual(["/search-index/a.json"]);
});

test("離線全文索引暫時失敗後，鍵盤重新聚焦會重試原查詢", async ({ page }) => {
  let indexAvailable = false;
  await page.addInitScript(() => Object.defineProperty(window, "Capacitor", { value: {} }));
  await page.route("**/dictionary/pack/12.txt", (route) =>
    route.fulfill({ path: "data/dictionary/pack/12.txt" }),
  );
  await page.route("/search-index/a.json", (route) =>
    indexAvailable
      ? route.fulfill({ json: [{ t: "釃", c: "以水䍤糟。" }] })
      : route.fulfill({ status: 503 }),
  );

  await page.goto("/");
  await waitForAppReady(page, "dictionary-lang");
  const input = page.locator(".fulltext-search-input:visible").first();
  const indexError = page.getByText("全文索引讀取失敗：503");
  await input.focus();
  await expect(indexError).toBeVisible();
  await Promise.all([
    page.waitForResponse((response) => new URL(response.url()).pathname === "/search-index/a.json"),
    input.fill("以水䍤糟"),
  ]);
  await expect(indexError).toBeVisible();

  indexAvailable = true;
  await page.keyboard.press("Tab");
  await expect(input).not.toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(input).toBeFocused();
  await expect(page.getByRole("option", { name: /釃.*以水䍤糟/ })).toBeVisible();
});

test.describe("#204 釃的伺服器正文", () => {
  test.use({ javaScriptEnabled: false });

  test("ㄌㄧˊ 的《集韻》引文顯示䍤，水仍有可直接開啟的連結", async ({ page }) => {
    await page.goto("/釃");
    const reading = page.locator("main section").filter({ hasText: "ㄌㄧˊ" });
    const quote = reading.locator("blockquote").filter({ hasText: "集韻" });
    await expect(quote).toHaveText(citation);
    await expect(quote.getByRole("link", { name: "䍤" })).toHaveAttribute(
      "href",
      "https://dict.revised.moe.edu.tw/char/4364_.gif",
    );
    await expect(quote.locator("img")).toHaveAttribute("src", /^data:image\/gif;base64,/);
    await expect(quote.getByRole("link", { name: "水", exact: true })).toHaveAttribute(
      "href",
      `/${encodeURIComponent("水")}`,
    );
  });
});

test("#204 釃：React 接手後可複製完整引文並點選䍤前的水", async ({ page }) => {
  await page.goto("/釃");
  await waitForAppReady(page, "dictionary-lang");
  const quote = page.locator('.entry[data-reading="lí"] .quote').filter({ hasText: "集韻" });
  await expect(quote).toHaveText(citation);
  const source = quote.getByRole("link", { name: "䍤" });
  await expect(source).toHaveAttribute("aria-label", "䍤");
  await source.press("Enter");
  const dialog = page.getByRole("dialog", { name: "教育部原字圖" });
  await expect(dialog.getByRole("link", { name: /C10518/ })).toHaveAttribute(
    "href",
    "https://dict.variants.moe.edu.tw/search.jsp?ID=7&WORD=C10518&WORD=",
  );
  await page.evaluate(() => {
    Object.defineProperty(window.speechSynthesis, "speak", {
      value: (utterance: SpeechSynthesisUtterance) => {
        document.body.dataset.spoken = `${utterance.lang}:${utterance.text}`;
      },
    });
  });
  await dialog.getByRole("button", { name: "朗讀這一段" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-spoken", `zh-TW:${citation}`);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(source).toBeFocused();
  await source.click();
  await dialog.getByRole("button", { name: "關閉" }).click();
  await expect(source).toBeFocused();

  await page.evaluate(() => {
    let text = "";
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          text = value;
        },
        readText: async () => text,
      },
    });
  });
  await page.getByRole("button", { name: "複製解釋" }).click();
  await expect(page.locator(".entry-copy-status")).toHaveText("已複製");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain(citation);
  expect(copied).not.toContain("4364_.gif;");

  await quote.getByRole("link", { name: "水", exact: true }).click();
  await expect(page).toHaveURL(/\/%E6%B0%B4$/);
  await expect(page.locator(".definition").first()).toContainText("無色無臭的液體");
});

test.describe("#204 手機版 Capacitor 離線查詞", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  for (const [word, bucket, text] of [
    ["釃", 451, citation],
    ["𠀍", 13, "「世」的異體字。"],
  ] as const) {
    test(`${word} 從本機 pack/${bucket}.txt 顯示完整文字`, async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(window, "Capacitor", {
          value: { isNative: true, getPlatform: () => "ios" },
        });
      });
      await page.route("**/api/**", (route) => route.abort("failed"));
      const pack = `pack/${bucket}.txt`;
      for (const key of [pack, "a/index.json", "a/xref.json", "a/xref-by-id.json"]) {
        await page.route(`/dictionary/${key}`, (route) =>
          route.fulfill({
            body: readFileSync(join(import.meta.dirname, "../../data/dictionary", key)),
            contentType: "application/json; charset=utf-8",
          }),
        );
      }

      // The server sees only "/" and cannot bootstrap the entry from SSR.
      const [response] = await Promise.all([
        page.waitForResponse(`/dictionary/${pack}`),
        page.goto(`/#${word}`),
      ]);
      expect(response.status()).toBe(200);
      await waitForAppReady(page, "dictionary-lang");
      await expect(page.locator("h1.title").first()).toContainText(word);
      await expect(page.locator(".entry").getByText(text, { exact: true })).toBeVisible();
      if (word === "釃") {
        const image = page.locator(".quote .moe-gif img");
        await expect(image).toBeVisible();
        expect(await image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(20);
      }
      if (word === "𠀍") {
        // DOM text and clipboard content can be correct while Chrome draws a missing-glyph box.
        const rendered = await page
          .locator("h1.title")
          .first()
          .evaluate(async (title, glyph) => {
            await document.fonts.ready;
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = 96;
            const ctx = canvas.getContext("2d");
            if (!ctx) throw new Error("Canvas unavailable");
            ctx.font = `64px ${getComputedStyle(title).fontFamily}`;
            const raster = (value: string) => {
              ctx.clearRect(0, 0, 96, 96);
              ctx.fillText(value, 8, 72);
              return canvas.toDataURL();
            };
            const pixels = raster(glyph);
            return pixels !== raster("") && pixels !== raster("\u{10FFFF}");
          }, word);
        expect(rendered, "𠀍 must have visible ink distinct from a missing glyph").toBe(true);
      }
    });
  }
});
