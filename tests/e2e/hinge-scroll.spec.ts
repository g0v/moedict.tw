import { test, expect } from "./_fixtures";

test("a fold in the same frame as scrolling preserves position in both directions", async ({
  page,
}) => {
  await page.setViewportSize({ width: 540, height: 820 });
  await page.goto("/萌");
  await expect(page.locator("h1.title").first()).toBeVisible();
  // Keep the scroll range independent of the length of the fixture definition.
  await page.addStyleTag({
    content: "#main-content::after { content: ''; display: block; height: 2400px }",
  });
  await page.evaluate(async () => {
    await document.fonts.ready;
    const root = document.documentElement;
    root.style.setProperty("--moe-hinge-start", "398px");
    root.style.setProperty("--moe-hinge-end", "422px");
    // Match the native bridge: scroll and change the geometry in one JS task.
    window.scrollTo(0, 230);
    if (window.scrollY !== 230) throw new Error("Document must be scrollable before folding");
    root.dataset.moeHinge = "horizontal";
  });
  const pane = page.locator("#main-content");
  await expect.poll(() => pane.evaluate((el) => el.scrollTop)).toBe(230);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);

  await pane.evaluate((el) => {
    el.scrollTop = 175;
    if (el.scrollTop !== 175) throw new Error("Lower pane must be scrollable before unfolding");
    const root = document.documentElement;
    delete root.dataset.moeHinge;
    root.style.removeProperty("--moe-hinge-start");
    root.style.removeProperty("--moe-hinge-end");
  });
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(175);
  await expect.poll(() => pane.evaluate((el) => el.scrollTop)).toBe(0);
});
