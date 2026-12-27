import { expect, test } from "@playwright/test";
import { skipIntro, trackErrors } from "./helpers";

test.describe("public site", () => {
  test("landing shows the hero copy and a real recurrence map", async ({ page }) => {
    await skipIntro(page);
    const errs = trackErrors(page);
    await page.goto("/");
    await expect(page.getByText("Academic intelligence", { exact: false }).first()).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Find the signal in the past." })).toBeVisible();
    await expect(page.getByText("Your next exam deserves more than guesswork.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Analyse your first paper" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Explore the Observatory" }).first()).toHaveAttribute("href", "/demo/observatory");
    await expect(page.getByText("Synthetic demo", { exact: false }).first()).toBeVisible();
    errs.assertNone();
  });

  test("intro plays once and can be skipped", async ({ page }) => {
    await page.goto("/");
    const skip = page.getByRole("button", { name: /skip intro/i });
    await expect(skip).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(skip).toBeHidden();
    await page.reload();
    await expect(page.getByRole("button", { name: /skip intro/i })).toHaveCount(0);
  });

  test("intro never plays with reduced motion", async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: /skip intro/i })).toHaveCount(0);
    await ctx.close();
  });

  for (const path of ["/features", "/methodology", "/help", "/changelog", "/privacy", "/terms", "/login", "/signup"]) {
    test(`page ${path} renders without errors`, async ({ page }) => {
      const errs = trackErrors(page);
      const res = await page.goto(path);
      expect(res?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      errs.assertNone();
    });
  }

  test("methodology states the score is not a probability and shows the backtest", async ({ page }) => {
    await page.goto("/methodology");
    await expect(page.getByText("What the score is not")).toBeVisible();
    await expect(page.getByRole("cell", { name: "Historical frequency" })).toBeVisible();
  });

  test("robots and sitemap keep the workspace out of search", async ({ request }) => {
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toContain("Disallow: /app");
    expect(robots).toContain("Disallow: /admin");
    const sitemap = await (await request.get("/sitemap.xml")).text();
    expect(sitemap).toContain("/methodology");
    expect(sitemap).not.toContain("/app/");
  });

  test("unknown pages get a helpful 404", async ({ page }) => {
    const res = await page.goto("/no-such-page");
    expect(res?.status()).toBe(404);
    await expect(page.getByText("This page isn't in the archive.")).toBeVisible();
  });
});
