import { expect, test } from "@playwright/test";
import { clickFromMenu } from "./ui.js";

function watch(page) {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

async function openPlan(page) {
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator("#plan-canvas").waitFor();
  await page.setInputFiles("#file-in", "plans/belli-park-6x9-plan.json");
  await expect(page.locator("#status")).toContainText("4 rooms");
  await expect(page.locator("#toast")).toBeHidden();
}

test("BunkerBuilder enables L-1, quantities, a feature, and 3D inspection", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page);
  await clickFromMenu(page, "#design-btn", "#bunker-btn");
  await expect(page.locator("#bunker-form")).toBeVisible();
  await expect(page.locator(".popover.bunker-open .pop-title")).toHaveText("BunkerBuilder · Structure & Quantities");
  await expect(page.locator("#bunker-result")).toContainText("Bulk cut");
  await expect(page.locator("#bunker-result")).toContainText("Planning estimate only");
  await expect(page.getByRole("button", { name: "L-1 Bunker" })).toBeVisible();
  await expect(page.locator("#plan-canvas")).toHaveAttribute("data-bunker-level", "L-1");
  await expect(page.locator("#bunker-tools")).toBeVisible();

  await page.locator('#bunker-form select[name="soilType"]').selectOption("sand");
  await expect(page.locator("#bunker-result")).toContainText("kPa");
  const before = await page.locator("#bunker-result").innerText();
  await page.locator('#bunker-form select[name="surchargePreset"]').selectOption("vehicle");
  await expect(page.locator("#bunker-result")).not.toHaveText(before);

  await page.keyboard.press("Escape");
  await page.click('[data-tool="bunker-sump"]');
  const canvas = page.locator("#plan-canvas");
  const box = await canvas.boundingBox();
  await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.55);

  await page.getByRole("button", { name: "L0 Ground" }).click();
  await expect(page.locator("#bunker-tools")).toBeHidden();
  await page.getByRole("button", { name: "L-1 Bunker" }).click();
  await expect(page.locator("#bunker-tools")).toBeVisible();

  await page.click('[data-view="model"]');
  await page.waitForTimeout(500);
  await page.locator("#inspector [data-insp-close]").click({ force: true }).catch(() => {});
  await page.click("#bunker-ghost-btn", { force: true });
  await expect(page.locator("#view-canvas")).toHaveAttribute("data-bunker-ghost", "1");
  await page.click("#bunker-lift-btn", { force: true });
  await expect(page.locator("#view-canvas")).toHaveAttribute("data-bunker-lift", "1");
  await page.click("#bunker-roof-btn", { force: true });
  await expect(page.locator("#view-canvas")).toHaveAttribute("data-bunker-open-roof", "1");
  await page.locator("#bunker-section").fill("3");
  await expect(page.locator("#view-canvas")).toHaveAttribute("data-bunker-section", "1");
  await expect(page.locator("#view-canvas")).toHaveAttribute("data-bunker", "1");

  await page.waitForTimeout(400);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("neeky-home-designer-v2")));
  expect(saved.version).toBe(7);
  expect(saved.bunker.walls.length).toBeGreaterThan(3);
  expect(saved.bunker.features.some((feature) => feature.type === "sump")).toBe(true);
  expect(errors).toEqual([]);
});
