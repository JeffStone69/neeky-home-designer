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

async function openPlan(page, path) {
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator("#plan-canvas").waitFor();
  await page.setInputFiles("#file-in", path);
  await expect(page.locator("#status")).toContainText("4 rooms");
  await expect(page.locator("#toast")).toBeHidden();
}

async function probe(page) {
  const raw = await page.locator("#view-canvas").getAttribute("data-layer-probe");
  return JSON.parse(raw || "{}");
}

function overlaps(a, b) {
  return !(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y);
}

test("floating layer toolbar cycles solid, ghost, and hidden in 3D", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page, "plans/services-demo.json");
  await page.click('[data-view="model"]');
  const rail = page.locator("#layer-rail");
  const view = page.locator("#view-canvas");
  await expect(rail).toBeVisible();
  await expect(page.locator("#plan-rail")).toBeHidden();
  await expect(rail).toHaveAttribute("data-open", "true");
  await expect.poll(async () => Number(await view.getAttribute("data-draw-calls"))).toBeGreaterThan(10);

  let layers = await probe(page);
  expect(layers.exterior.mode).toBe("solid");
  expect(layers.exterior.opacity).toBe(1);
  expect(layers.exterior.transparent).toBe(false);
  expect(layers.exterior.castShadow).toBe(true);
  expect(layers.services.transparent).toBe(false);
  expect(layers.services.opacity).toBe(1);

  await page.click('#layer-rail [data-layer="exterior"]');
  await expect(page.locator('#layer-rail [data-layer="exterior"]')).toHaveAttribute("data-mode", "ghost");
  layers = await probe(page);
  expect(layers.exterior.mode).toBe("ghost");
  expect(layers.exterior.opacity).toBeGreaterThanOrEqual(0.18);
  expect(layers.exterior.opacity).toBeLessThanOrEqual(0.25);
  expect(layers.exterior.transparent).toBe(true);
  expect(layers.exterior.depthWrite).toBe(false);
  expect(layers.exterior.castShadow).toBe(false);
  expect(layers.exterior.renderOrder).toBe(1);
  expect(layers.services.opacity).toBe(1);
  expect(layers.services.transparent).toBe(false);
  expect(layers.services.depthWrite).toBe(true);

  await page.click('#layer-rail [data-layer="exterior"]');
  await expect(page.locator('#layer-rail [data-layer="exterior"]')).toHaveAttribute("data-mode", "hidden");
  layers = await probe(page);
  expect(layers.exterior.visible).toBe(false);
  expect(layers.exterior.castShadow).toBe(false);

  await page.click('#layer-rail [data-layer="interior"]');
  await expect(page.locator('#layer-rail [data-layer="interior"]')).toHaveAttribute("data-mode", "ghost");
  layers = await probe(page);
  expect(layers.interior.opacity).toBeGreaterThanOrEqual(0.35);
  expect(layers.interior.opacity).toBeLessThanOrEqual(0.4);

  await page.click('[data-layer-preset="cutaway"]');
  await expect(page.locator('[data-layer-preset="cutaway"]')).toHaveAttribute("aria-pressed", "true");
  layers = await probe(page);
  expect(layers.roof.visible).toBe(false);
  expect(layers.exterior.mode).toBe("ghost");
  expect(layers.services.visible).toBe(true);
  expect(layers.services.transparent).toBe(false);

  await page.click('[data-layer-preset="xray"]');
  layers = await probe(page);
  expect(layers.roof.mode).toBe("ghost");
  expect(layers.roof.opacity).toBeGreaterThanOrEqual(0.18);
  expect(layers.roof.opacity).toBeLessThanOrEqual(0.25);
  expect(layers.ground.mode).toBe("ghost");
  expect(layers.interior.mode).toBe("ghost");

  await page.click('[data-layer-preset="solid"]');
  layers = await probe(page);
  expect(layers.exterior.mode).toBe("solid");
  expect(layers.roof.visible).toBe(true);
  expect(layers.roof.opacity).toBe(1);
  await expect.poll(async () => Number(await view.getAttribute("data-draw-calls"))).toBeGreaterThan(10);

  await page.click("#layer-rail-toggle");
  await expect(rail).toHaveAttribute("data-open", "false");
  await expect(page.locator("#layer-rail-body")).toBeHidden();
  await page.click("#layer-rail-toggle");
  await expect(page.locator("#layer-rail-body")).toBeVisible();

  await page.click("#file-btn");
  const downloadPromise = page.waitForEvent("download");
  await page.locator('[data-f="save"]').click();
  const saved = JSON.parse(fs.readFileSync(await (await downloadPromise).path(), "utf8"));
  expect(saved.version).toBe(7);
  expect(saved.layers3d).toBeUndefined();
  expect(saved.layerRailOpen).toBeUndefined();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("layer toolbar stays clear of existing controls on desktop and a narrow viewport", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page, "plans/belli-park-6x9-plan.json");
  await page.click('[data-view="split"]');
  const layerRail = page.locator("#layer-rail");
  const planRail = page.locator("#plan-rail");
  await expect(layerRail).toBeVisible();
  await expect(planRail).toBeVisible();
  let layerBox = await layerRail.boundingBox();
  let planBox = await planRail.boundingBox();
  expect(overlaps(layerBox, planBox)).toBe(false);

  await page.click('[data-view="model"]');
  await page.click('[data-layer-preset="cutaway"]');
  const view = page.locator("#view-canvas");
  const box = await view.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const inspector = page.locator("#inspector");
  if (await inspector.isVisible()) {
    layerBox = await layerRail.boundingBox();
    const inspBox = await inspector.boundingBox();
    expect(overlaps(layerBox, inspBox)).toBe(false);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('[data-view="model"]');
  await expect(layerRail).toBeVisible();
  layerBox = await layerRail.boundingBox();
  const toolbar = await page.locator(".toolbar").boundingBox();
  expect(overlaps(layerBox, toolbar)).toBe(false);
  expect(layerBox.x).toBeGreaterThanOrEqual(0);
  expect(layerBox.y).toBeGreaterThanOrEqual(toolbar.y + toolbar.height - 1);
  await page.click("#layer-rail-toggle");
  await expect(layerRail).toHaveAttribute("data-open", "false");
  expect(errors, errors.join("\n")).toEqual([]);
});
