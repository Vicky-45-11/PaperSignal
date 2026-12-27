import { expect, test } from "@playwright/test";
import { trackErrors } from "./helpers";

const SCREENS: [string, RegExp][] = [
  ["/demo", /Command Centre|Signal Readiness|Deep Learning/i],
  ["/demo/observatory", /Observatory/i],
  ["/demo/atlas", /Atlas/i],
  ["/demo/fingerprints", /Fingerprint/i],
  ["/demo/exam-replay", /Replay/i],
  ["/demo/evidence", /Evidence/i],
  ["/demo/optimiser", /Optimiser/i],
  ["/demo/alternate-futures", /Alternate Futures/i],
  ["/demo/war-room", /War Room/i],
  ["/demo/archive", /Archive/i],
];

test.describe("public demo", () => {
  for (const [path, title] of SCREENS) {
    test(`${path} loads real demo data`, async ({ page }) => {
      const errs = trackErrors(page);
      await page.goto(path);
      await expect(page.getByText(/demo/i).first()).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      await expect(page.locator("main").getByText(title).first()).toBeVisible();
      errs.assertNone();
    });
  }

  test("observatory heatmap has a data-table alternative", async ({ page }) => {
    await page.goto("/demo/observatory");
    await page.getByRole("button", { name: /table/i }).first().click();
    await expect(page.getByRole("table").first()).toBeVisible();
  });

  test("optimiser runs in the demo", async ({ page }) => {
    await page.goto("/demo/optimiser");
    await expect(page.getByText(/historical marks|coverage/i).first()).toBeVisible();
  });

  test("write features are read-only in the demo", async ({ page }) => {
    await page.goto("/demo/upload");
    await expect(page.getByText(/read-only|create an account|sign up/i).first()).toBeVisible();
  });

  test("command palette opens with the keyboard", async ({ page }) => {
    await page.goto("/demo");
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await page.locator("body").click({ position: { x: 5, y: 400 } });
    await page.keyboard.press("ControlOrMeta+k");
    await expect(page.getByRole("dialog")).toBeVisible();
  });
});
