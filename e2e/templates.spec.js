import { expect, test } from "@playwright/test";

function watch(page) {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

test("the templates gallery filters, places a house, and undoes in one step", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator('[data-setup="skip"]').click();
  await expect(page.locator("#setup-wizard")).toBeHidden();
  const before = await page.locator("#status").innerText();

  await page.click("#file-btn");
  await page.locator('[data-f="templates"]').click();
  await expect(page.locator("#templates-gallery")).toBeVisible();
  await expect(page.locator(".template-card")).toHaveCount(18);
  await expect(page.locator('.template-thumb[data-thumb="queenslander"]')).toBeVisible();

  await page.locator("#template-search").fill("coastal");
  await expect(page.locator(".template-card")).toHaveCount(1);
  await expect(page.locator('[data-template-id="coastal"]')).toHaveClass(/active/);

  await page.locator("#template-foundation").selectOption("slab");
  await page.locator("#template-place-blank").click();
  await expect(page.locator("#templates-gallery")).toBeHidden();
  await expect(page.locator("#status")).toContainText("Coastal");

  await page.click("#undo-btn");
  await expect(page.locator("#status")).toHaveText(before);

  await page.click("#file-btn");
  await page.locator('[data-f="templates"]').click();
  await page.locator('[data-template-id="cabin"]').click();
  await page.locator("#template-place-terrain").click();
  await expect(page.locator("#place-panel")).toBeVisible();
  await expect(page.locator("#status")).toContainText("Bush Cabin");
  await page.click("#undo-btn");
  await page.locator("#place-close").click();
  await expect(page.locator("#status")).toContainText("9 rooms");
  expect(errors).toEqual([]);
});
