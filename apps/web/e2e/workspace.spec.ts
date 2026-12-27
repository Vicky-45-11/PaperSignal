import path from "node:path";
import { expect, test } from "@playwright/test";
import { signUp } from "./helpers";

test.describe("signed-in workspace", () => {
  test("protected routes send visitors to sign in", async ({ page }) => {
    await page.goto("/app/observatory");
    await page.waitForURL(/\/login\?next=/);
    await expect(page.getByRole("heading", { name: "Welcome back." })).toBeVisible();
  });

  test("sign up, onboard, upload a paper and see it processed", async ({ page }) => {
    test.setTimeout(120_000);
    await signUp(page);
    await expect(page).toHaveURL(/\/app\/onboarding/);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel("Subject name").fill("E2E Deep Learning");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Start" }).click();
    await page.waitForURL(/\/app\/subjects\//);
    await expect(page.getByRole("heading", { name: /E2E Deep Learning/ }).first()).toBeVisible();
    await page.goto("/app/upload");
    await page.setInputFiles("input[type=file]", path.resolve(__dirname, "fixtures", "sample-paper.pdf"));
    await page.getByRole("button", { name: /^Upload 1 file$/ }).click();
    await expect(page.getByText("queued · open")).toBeVisible({ timeout: 60_000 });
    await page.goto("/app/archive");
    await expect(page.getByText(/sample-paper\.pdf|Apr\/May 2025/).first()).toBeVisible();
    await expect(page.getByText(/ready|needs review/i).first()).toBeVisible({ timeout: 60_000 });
  });

  test("admin area is closed to students", async ({ page }) => {
    await signUp(page);
    await page.goto("/admin");
    await expect(page.getByText(/administrators only|not authorised|not allowed|access/i).first()).toBeVisible();
  });
});
