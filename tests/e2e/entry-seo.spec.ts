import { expect, test } from "./_fixtures";

test.describe("詞條正文在無 JavaScript 時可讀", () => {
  test.use({ javaScriptEnabled: false });

  const cases = [
    { path: "/萌", word: "萌", reading: "ㄇㄥˊ", definition: "草木初生的芽" },
    { path: "/'一", word: "一", reading: "tsi̍t", definition: "數目。" },
    { path: "/:字", word: "字", reading: "sii⁵⁵", definition: "用來記錄語言的一種符號" },
    { path: "/~上訴", word: "上訴", reading: "shàngsù", definition: "聲明不服" },
    { path: "/~䴉", word: "䴉", reading: "xuán", definition: "長腳的涉禽" },
  ] as const;

  for (const { path, word, reading, definition } of cases) {
    test(path, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      const content = page.getByRole("main");
      await expect(content.getByRole("heading", { level: 1 })).toHaveText(word);
      await expect(content).toContainText(reading);
      await expect(content).toContainText(definition);
      await expect(content.getByRole("link", { name: "資料來源與授權說明" })).toHaveAttribute(
        "href",
        "/about",
      );
    });
  }

  test("可以循正文 href 到另一個詞條", async ({ page }) => {
    await page.goto("/萌");
    const link = page.getByRole("link", { name: "萌芽", exact: true }).first();
    await link.click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("萌芽");
  });
});

test("正文保留至 React 接手，首屏不另查詞條，站內換詞更新 canonical", async ({ page }) => {
  let releaseScript = () => {};
  const allowScript = new Promise<void>((resolve) => {
    releaseScript = resolve;
  });
  await page.route(/\/assets\/[^/]+\.js$/, async (route) => {
    await allowScript;
    await route.continue();
  });
  const entryRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/%E8%90%8C.json") {
      entryRequests.push(request.url());
    }
  });

  try {
    await page.goto("/萌/3", { waitUntil: "commit" });
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("萌");
    await expect(page.getByRole("main")).toContainText("草木初生的芽");
  } finally {
    releaseScript();
  }

  await expect(page.locator("#query")).toBeVisible();
  await expect(page.locator("[data-entry-ssr]")).toHaveCount(0);
  await expect(page.locator(".definition").first()).toContainText("草木初生的芽");
  const canonical = page.locator('link[rel="canonical"]');
  await expect(canonical).toHaveAttribute("href", "https://www.moedict.tw/%E8%90%8C");
  expect(entryRequests).toEqual([]);

  await page.locator("#query").fill("萌芽");
  await page.locator("#query").press("Enter");
  await expect(canonical).toHaveAttribute("href", "https://www.moedict.tw/%E8%90%8C%E8%8A%BD");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /草木初生/);
});

test("相容字形直接開啟及站內查詢使用同一個 canonical", async ({ page, request }) => {
  const url = "https://www.moedict.tw/%E5%B9%BF";
  const direct = await request.get("/%E2%BC%B4");
  expect(direct.status()).toBe(200);
  expect(await direct.text()).toContain(`<link rel="canonical" href="${url}"`);

  await page.goto("/萌");
  await page.locator("#query").fill("⼴");
  await page.locator("#query").press("Enter");
  await expect(page).toHaveURL(/\/%E2%BC%B4$/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", url);
});

test("robots 公告的 sitemap index 與分卷由 Worker 以 XML 提供", async ({ request }) => {
  const robots = await request.get("/robots.txt");
  expect(await robots.text()).toMatch(/^Sitemap: https:\/\/www\.moedict\.tw\/sitemap\.xml$/m);

  const response = await request.get("/sitemap.xml");
  expect(response.ok()).toBe(true);
  expect(response.headers()["content-type"]).toMatch(/xml/);
  const index = await response.text();
  expect(index).toContain('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
  const shards = [
    ...index.matchAll(/<loc>https:\/\/www\.moedict\.tw(\/sitemap-[athc]-\d+\.xml)<\/loc>/g),
  ]
    .map((match) => match[1])
    .filter((path) => path !== undefined);
  expect(new Set(shards.map((path) => path.split("-")[1]))).toEqual(new Set(["a", "t", "h", "c"]));
  for (const path of shards) {
    const part = await request.get(path);
    expect(part.ok()).toBe(true);
    expect(part.headers()["content-type"]).toMatch(/xml/);
    expect((await part.text()).match(/<url>/g)?.length).toBeLessThanOrEqual(50_000);
  }
});
