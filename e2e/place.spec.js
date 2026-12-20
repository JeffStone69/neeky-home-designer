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

async function savedPlan(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem("neeky-home-designer-v2")));
}

test("moving and rotating a house on hills keeps services with it and reseats stumps", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator('[data-terrain-preset="hills"]').click();
  await page.locator('[data-setup="next"]').click();
  await page.locator('[data-extra="services"]').click();
  await page.locator('[data-setup="next"]').click();
  await page.locator('[data-setup="commit"]').click();
  await expect(page.locator("#setup-wizard")).toBeHidden();
  await expect(page.locator("#status")).toContainText("rooms");

  await page.click('[data-view="plan"]');
  await page.waitForTimeout(80);
  await clickFromMenu(page, "#design-btn", "#place-btn");
  await expect(page.locator("#place-panel")).toBeVisible();
  await expect(page.locator("#place-readout")).toContainText("stumps");
  await expect(page.locator(".app")).toHaveAttribute("data-place-mode", "on");
  await page.waitForTimeout(350);

  const before = await savedPlan(page);
  expect(before.site.terrain.heights.length).toBeGreaterThan(4);
  const tank0 = before.plumbing.fixtures.find((f) => f.kind === "tank") || before.plumbing.fixtures[0];
  const wall0 = before.walls[0];
  const stump0 = before.stumps.map((s) => s.height);
  const relTank = Math.hypot(tank0.x - wall0.a[0], tank0.z - wall0.a[1]);

  const canvas = page.locator("#plan-canvas");
  const hx = Number(await canvas.getAttribute("data-house-x"));
  const hz = Number(await canvas.getAttribute("data-house-z"));
  const from = await planPoint(page, hx, hz);
  const to = await planPoint(page, hx + 4, hz - 3);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(350);

  const moved = await savedPlan(page);
  const tank1 = moved.plumbing.fixtures.find((f) => f.kind === "tank") || moved.plumbing.fixtures[0];
  const wall1 = moved.walls[0];
  expect(Math.hypot(tank1.x - tank0.x, tank1.z - tank0.z)).toBeGreaterThan(1);
  expect(Math.hypot(tank1.x - wall1.a[0], tank1.z - wall1.a[1])).toBeCloseTo(relTank, 1);
  expect(moved.stumps.map((s) => s.height).some((h, i) => Math.abs(h - stump0[i]) > 0.04)).toBeTruthy();
  expect(moved.site.terrain.heights.length).toBeGreaterThan(4);
  expect(moved.version).toBe(7);

  await page.locator('[data-place-rot="90"]').click();
  await page.waitForTimeout(350);
  const turned = await savedPlan(page);
  const tank2 = turned.plumbing.fixtures.find((f) => f.kind === "tank") || turned.plumbing.fixtures[0];
  const wall2 = turned.walls[0];
  expect(Math.hypot(tank2.x - wall2.a[0], tank2.z - wall2.a[1])).toBeCloseTo(relTank, 1);

  await page.click("#undo-btn");
  await page.waitForTimeout(350);
  const undone = await savedPlan(page);
  expect(undone.walls[0].a[0]).toBeCloseTo(moved.walls[0].a[0], 2);
  await page.click("#undo-btn");
  await page.waitForTimeout(350);
  const restored = await savedPlan(page);
  expect(restored.walls[0].a[0]).toBeCloseTo(before.walls[0].a[0], 1);
  expect(restored.stumps[0].height).toBeCloseTo(before.stumps[0].height, 2);

  await page.click('[data-view="model"]');
  await page.waitForTimeout(400);
  await expect(page.locator("#view-canvas")).toHaveAttribute("data-place-mode", "1");
  expect(errors, errors.join("\n")).toEqual([]);
});
