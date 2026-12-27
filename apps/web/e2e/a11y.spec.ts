import { expect, test } from "@playwright/test";
import { skipIntro } from "./helpers";

test("skip link and landmarks on the landing page", async ({ page }) => {
  await skipIntro(page);
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await expect(page.locator("main#main")).toHaveCount(1);
  await expect(page.getByRole("banner")).toBeVisible();
  await expect(page.getByRole("contentinfo")).toBeVisible();
});

test("every image-like svg on the landing hero is labelled or hidden", async ({ page }) => {
  await skipIntro(page);
  await page.goto("/");
  const unlabelled = await page.locator("svg[role=img]:not([aria-label]):not([aria-labelledby])").count();
  expect(unlabelled).toBe(0);
});

test("no horizontal overflow on small screens", async ({ page }) => {
  await skipIntro(page);
  for (const p of ["/", "/features", "/methodology", "/login"]) {
    await page.goto(p);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, p).toBeLessThanOrEqual(1);
  }
});
