import { expect, test } from "@playwright/test";

test("the graphic loads all posts and opens one", async ({ page }) => {
  // ?test turns off smooth scrolling and transitions, so clicks land where elements settle.
  await page.goto("?test");
  await expect(page.getByRole("heading", { name: "How employers are screening for AI in senior roles" })).toBeVisible();
  await expect(page.locator("#show-n")).toHaveText("96,213", { timeout: 30_000 });
  await expect(page.locator("#loading")).toHaveCSS("opacity", "0");

  await page.getByRole("button", { name: "Random post" }).click();
  const modal = page.getByRole("dialog");
  await expect(modal).toBeVisible();
  await expect(modal.locator("[data-pay]")).not.toHaveText("…", { timeout: 15_000 });
  await modal.getByRole("button", { name: "Close" }).first().click();

  await page.getByRole("button", { name: "Filters" }).click();
  await page.getByText("AI in the role", { exact: true }).click();
  await expect(page.locator("#show-n")).toHaveText("28,347");
});
