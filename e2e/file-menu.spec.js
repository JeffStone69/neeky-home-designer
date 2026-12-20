import { expect, test } from "@playwright/test";
import fs from "node:fs";

function watch(page) {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

test("the File menu loads, saves, and opens the setup wizard", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator('[data-setup="skip"]').click();

  const menu = page.locator("#file-menu");
  const fileBtn = page.locator("#file-btn");
  await expect(fileBtn).toHaveText("File");
  await expect(fileBtn).toHaveAttribute("aria-haspopup", "menu");
  await fileBtn.click();
  await expect(menu).toBeVisible();
  await expect(fileBtn).toHaveAttribute("aria-expanded", "true");
  await expect(menu.locator('[data-f="open"]')).toHaveText("Load");
  await expect(menu.locator('[data-f="import-plans"]')).toHaveText("Import Plans");
  await expect(menu.locator('[data-f="save"]')).toHaveText("Save");
  await expect(menu.locator('[data-f="wizard"]')).toHaveText("Setup wizard");
  await expect(menu.locator('[data-f="svg"]')).toHaveCount(0);
  await expect(page.locator("#export-btn")).toHaveText("Export");

  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(fileBtn).toHaveAttribute("aria-expanded", "false");

  await fileBtn.click();
  await page.locator("#plan-canvas").click({ position: { x: 480, y: 640 } });
  await expect(menu).toBeHidden();

  await fileBtn.click();
  const downloadPromise = page.waitForEvent("download");
  await menu.locator('[data-f="save"]').click();
  const saved = JSON.parse(fs.readFileSync(await (await downloadPromise).path(), "utf8"));
  expect(saved.app).toBe("neeky-home-designer");
  expect(saved.version).toBe(7);
  await expect(menu).toBeHidden();

  await fileBtn.click();
  await menu.locator('[data-f="wizard"]').click();
  await expect(menu).toBeHidden();
  await expect(page.locator("#setup-wizard")).toBeVisible();
  await expect(page.locator("#setup-title")).toHaveText("Setup Wizard");
  await page.locator('[data-setup="skip"]').click();

  await fileBtn.click();
  const chooserPromise = page.waitForEvent("filechooser");
  await menu.locator('[data-f="open"]').click();
  await expect(menu).toBeHidden();
  const chooser = await chooserPromise;
  await chooser.setFiles("plans/belli-park-6x9-plan.json");
  await expect(page.locator("#status")).toContainText("4 rooms");

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(fileBtn).toBeVisible();
  const box = await fileBtn.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  await fileBtn.click();
  await expect(menu).toBeVisible();
  await expect(menu.locator('[data-f="save"]')).toBeVisible();
  expect(errors, errors.join("\n")).toEqual([]);
});
