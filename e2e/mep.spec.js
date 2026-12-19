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

test("utility lenses, a room stamp, and live MEP gauges stay on schema 7", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page);
  await page.click('[data-view="plan"]');
  await page.waitForTimeout(80);

  await expect(page.locator('#plan-lenses [data-lens="electrical"]')).toBeVisible();
  await page.click('#plan-lenses [data-lens="electrical"]');
  await expect(page.locator("#plan-canvas")).toHaveAttribute("data-utility-lens", "electrical");
  await expect(page.locator("#status")).toContainText("electrical");

  await page.keyboard.press("3");
  await expect(page.locator("#plan-canvas")).toHaveAttribute("data-utility-lens", "network");
  await page.keyboard.press("1");
  await expect(page.locator("#plan-canvas")).toHaveAttribute("data-utility-lens", "all");

  const roomAt = await planPoint(page, 2.2, 1.6);
  await page.mouse.click(roomAt.x, roomAt.y);
  await expect(page.locator(".insp-kicker")).toHaveText("Room");
  await expect(page.locator("#inspector [data-gauge=msb]")).toBeVisible();
  await expect(page.locator("#inspector")).toContainText("Main switchboard");
  await expect(page.locator("#inspector")).toContainText("PoE+");

  await page.click('#inspector [data-stamp="living"]');
  await expect(page.locator("#status")).toContainText("stamped");
  await expect(page.locator("#inspector")).toContainText("Circuits");

  await page.click("#mep-btn");
  await expect(page.locator("#mep-form")).toBeVisible();
  await expect(page.locator("#mep-result #mep-gauges")).toContainText("HVAC airflow");
  await page.click('#mep-form [data-mep="route"]');
  await expect(page.locator("#status")).toContainText("Services routed");
  await expect(page.locator("#mep-result #mep-advisors")).toBeVisible();

  await page.click("#file-btn");
  const downloadPromise = page.waitForEvent("download");
  await page.locator('[data-f="save"]').click();
  const saved = JSON.parse(fs.readFileSync(await (await downloadPromise).path(), "utf8"));
  expect(saved.version).toBe(7);
  expect(saved.utilityLens).toBeUndefined();
  expect(saved.electrical.fittings.length).toBeGreaterThan(0);
  expect(saved.mep.nodes.length).toBeGreaterThan(0);
  expect(errors, errors.join("\n")).toEqual([]);
});
