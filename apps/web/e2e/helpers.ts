import { expect, type Page } from "@playwright/test";

export async function skipIntro(page: Page) {
  await page.addInitScript(() => { try { sessionStorage.setItem("ps.intro", "1"); } catch { /* ignore */ } });
}

export function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/401|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  return { assertNone: () => expect(errors, errors.join("\n")).toEqual([]) };
}

export async function signUp(page: Page) {
  const email = `e2e${Date.now()}${Math.floor(Math.random() * 1e6)}@example.com`;
  await page.goto("/signup");
  await page.fill("#email", email);
  await page.fill("#password", "correct horse battery");
  await page.check("input[value=adult]");
  await page.check("input[type=checkbox]");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/app/);
  return email;
}
