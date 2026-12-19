import { expect, test } from "@playwright/test";
import fs from "node:fs";

const planPath = "plans/belli-park-6x9-plan.json";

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
  await page.setInputFiles("#file-in", planPath);
  await expect(page.locator("#status")).toContainText("4 rooms");
  await expect(page.locator("#toast")).toBeHidden();
}

async function planPoint(page, x, z) {
  const canvas = page.locator("#plan-canvas");
  const cam = await canvas.evaluate((el) => ({
    x: Number(el.dataset.camX),
    z: Number(el.dataset.camZ),
    zoom: Number(el.dataset.zoom),
    w: el.clientWidth,
    h: el.clientHeight,
  }));
  const box = await canvas.boundingBox();
  return {
    x: box.x + cam.w / 2 + (x - cam.x) * cam.zoom,
    y: box.y + cam.h / 2 - (z - cam.z) * cam.zoom,
  };
}

test("the furnish catalog browses by category, places a smart device, and resizes it", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page);
  await page.click('[data-view="plan"]');
  await page.click("#furnish-btn");
  await expect(page.locator("#palette")).toBeVisible();
  await expect(page.locator("#furn-search")).toBeVisible();
  await expect(page.locator('[data-furn="sofa"]')).toBeVisible();
  await expect(page.locator('[data-furn="robe"]')).toBeVisible();
  await expect(page.locator('[data-furn="tank"]')).toBeVisible();

  await page.locator('[data-furn-cat="smart"]').click();
  await expect(page.locator('[data-furn-cat="smart"]')).toHaveClass(/active/);
  await expect(page.locator('[data-furn="hub"]')).toBeVisible();
  await expect(page.locator('[data-furn="homebatt"]')).toBeVisible();
  await expect(page.locator('[data-furn="sofa"]')).toBeHidden();

  await page.locator('[data-furn-cat="kitchen"]').click();
  await expect(page.locator('[data-furn="fridge"]')).toBeVisible();
  await expect(page.locator('[data-furn="hub"]')).toBeHidden();

  await page.locator("#furn-search").fill("doorbell");
  await expect(page.locator('[data-furn="doorbell"]')).toBeVisible();
  await expect(page.locator('[data-furn="fridge"]')).toBeHidden();
  await page.locator("#furn-search").fill("");
  await page.locator('[data-furn-cat="smart"]').click();
  await page.locator('[data-furn="hub"]').click();
  await expect(page.locator('[data-furn="hub"]')).toHaveClass(/active/);

  const spot = await planPoint(page, 6.4, 4.6);
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator(".insp-kicker")).toHaveText("Smart hub");
  await page.locator('[data-field="w"]').fill("0.16");
  await page.locator('[data-field="w"]').press("Enter");
  await page.locator('[data-field="d"]').fill("0.14");
  await page.locator('[data-field="d"]').press("Enter");
  await page.locator('[data-field="h"]').fill("0.06");
  await page.locator('[data-field="h"]').press("Enter");
  await expect(page.locator('[data-field="w"]')).toHaveValue("0.16");
  await expect(page.locator('[data-field="h"]')).toHaveValue("0.06");

  await page.locator('[data-furn-cat="living"]').click();
  await page.locator('[data-furn="sectional"]').click();
  const living = await planPoint(page, 3.4, 4.7);
  await page.mouse.move(living.x, living.y);
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator(".insp-kicker")).toHaveText("Sectional");

  await page.click('[data-view="model"]');
  await page.waitForTimeout(400);
  await page.click('[data-view="split"]');
  await page.waitForTimeout(200);

  await page.click("#file-btn");
  const downloadPromise = page.waitForEvent("download");
  await page.locator('[data-f="save"]').click();
  const saved = JSON.parse(fs.readFileSync(await (await downloadPromise).path(), "utf8"));
  expect(saved.version).toBe(7);
  const hub = saved.furniture.find((f) => f.type === "hub");
  expect(hub).toBeTruthy();
  expect(hub.w).toBeCloseTo(0.16);
  expect(hub.d).toBeCloseTo(0.14);
  expect(hub.h).toBeCloseTo(0.06);
  expect(saved.furniture.some((f) => f.type === "sectional")).toBe(true);
  expect(saved.furniture.some((f) => f.type === "sofa")).toBe(true);
  expect(saved.furniture.some((f) => f.type === "robe")).toBe(true);
  expect(errors, errors.join("\n")).toEqual([]);
});
