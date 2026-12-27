import path from "node:path";
import { expect, test } from "@playwright/test";
import { signUp, trackErrors } from "./helpers";

/**
 * Serverless-host mode: the API reports no server OCR and the job pump enabled
 * (PAPERSIGNAL_OCR_ENABLED=0 PAPERSIGNAL_JOB_PUMP_ENABLED=1 with no inline worker).
 * Skipped against a normal API.
 */
test("hosted mode: scanned photo is read in the browser and processed by the job pump", async ({ page, request }) => {
  const caps = await (await request.get("/api/capabilities")).json();
  test.skip(caps.server_ocr || !caps.job_pump, "API is not in serverless-host mode");
  test.setTimeout(240_000);
  const errors = trackErrors(page);
  await signUp(page);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Subject name").fill("Hosted Deep Learning");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await page.waitForURL(/\/app\/subjects\//);
  await page.goto("/app/upload");
  await page.setInputFiles("input[type=file]", path.resolve(process.env.HOSTED_SCAN ?? path.resolve(__dirname, "fixtures", "scan-photo.png")));
  await page.getByRole("button", { name: /^Upload 1 file$/ }).click();
  await expect(page.getByText("queued · open")).toBeVisible({ timeout: 120_000 });
  await page.goto("/app/archive");
  await expect(page.getByText(/ready|needs review/i).first()).toBeVisible({ timeout: 120_000 });
  await page.getByRole("link", { name: /Verify|Apr\/May 2025|scan-photo/ }).first().click();
  await expect(page.getByText(/single perceptron not solve the XOR problem/i).first()).toBeVisible({ timeout: 30_000 });
  errors.assertNone();
});
