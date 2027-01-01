import { expect, test } from "./_fixtures";

for (const emoji of ["😀", "👁", "🫩", "🇩🇪"]) {
  test(`the 字圖 page for ${emoji} requests a versioned PNG and the direct URL serves PNG`, async ({
    page,
    request,
  }) => {
    const word = encodeURIComponent(emoji);
    const pngPath = `/${word}.png`;

    // Route the public-host image to the local Worker. This fixture stubs WASM;
    // image-generation.test.ts separately verifies the actual rendered pixels.
    await page.route(`**/${word}.png?emoji=*`, async (route) => {
      const url = new URL(route.request().url());
      await route.fulfill({ response: await request.get(`${url.pathname}${url.search}`) });
    });
    const cardPng = page.waitForResponse(`**/${word}.png?emoji=*`);
    const response = await page.goto(`/${word}`);
    expect(response?.status()).toBe(404);
    const mainGlyph = page.locator(".charimg-glyph-main");
    await expect(mainGlyph).toBeVisible();
    await expect(mainGlyph).toHaveAttribute("src", new RegExp(`${word}\\.png\\?emoji=\\d+$`));
    expect((await cardPng).status()).toBe(200);
    const png = await request.get(pngPath);
    expect(png.status()).toBe(200);
    expect(png.headers()["content-type"]).toBe("image/png");
    expect(png.headers()["cloudflare-cdn-cache-control"]).toBe("no-store");
  });
}

test("keeps both regional letters as separate hollow practice grids", async ({ page }) => {
  await page.goto(`/${encodeURIComponent("🇩🇪")}`);

  const glyphs = page.getByRole("img", { name: /^🇩$|^🇪$/u });
  const hollowMode = page.getByLabel("鏤空描寫模式");
  await expect(glyphs).toHaveCount(2);

  await hollowMode.uncheck();
  await expect(glyphs).toHaveCount(0);
  await expect(page.getByRole("img", { name: "🇩🇪", exact: true })).toBeVisible();

  await hollowMode.check();
  await expect(glyphs).toHaveCount(2);
});

test("hides only the flag letters when a flag is mixed with other glyphs", async ({ page }) => {
  await page.goto(`/${encodeURIComponent("🇩🇪😀")}`);

  const letters = page.getByRole("img", { name: /^🇩$|^🇪$/u });
  const smile = page.getByRole("img", { name: "😀", exact: true });
  await expect(letters).toHaveCount(2);
  await expect(smile).toBeVisible();

  await page.getByLabel("鏤空描寫模式").uncheck();
  await expect(letters).toHaveCount(0);
  await expect(smile).toBeVisible();
});
