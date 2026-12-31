import { expect, test } from "@playwright/test";
import fs from "node:fs";

const planPath = "plans/baseline-6x9-plan.json";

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

test("a ground section can be raised, undone, and saved", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page);
  await page.click('[data-view="plan"]');
  await page.waitForTimeout(80);
  await page.click("#file-btn");
  await page.locator('[data-f="ground"]').click();
  const a = await planPoint(page, -1.5, -3.2);
  const b = await planPoint(page, 2.5, -1.2);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 10 });
  await page.mouse.up();
  await expect(page.locator(".insp-kicker")).toHaveText("Ground section");
  await expect(page.locator('[data-field="elevation"]')).toBeVisible();
  await page.locator('[data-field="elevation"]').fill("0.60");
  await page.locator('[data-field="elevation"]').press("Enter");
  await expect(page.locator('[data-field="elevation"]')).toHaveValue("0.60");
  await page.click("#undo-btn");
  await expect(page.locator('[data-field="elevation"]')).toHaveValue("0.00");
  await page.click("#redo-btn");
  await expect(page.locator('[data-field="elevation"]')).toHaveValue("0.60");
  await page.click("#file-btn");
  const downloadPromise = page.waitForEvent("download");
  await page.locator('[data-f="save"]').click();
  const saved = JSON.parse(fs.readFileSync(await (await downloadPromise).path(), "utf8"));
  expect(saved.version).toBe(7);
  expect(saved.site.sections).toHaveLength(1);
  expect(saved.site.sections[0].elevation).toBeCloseTo(0.6);
  await page.click('[data-view="model"]');
  await page.waitForTimeout(400);
  await expect(page.locator(".app")).toHaveAttribute("data-view", "model");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("middle-mouse drag looks around in 3D and from the plan", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page);
  await page.click('[data-view="model"]');
  await page.waitForTimeout(400);
  await expect(page.locator(".hint")).toContainText("Middle-drag look");
  const view = page.locator("#view-canvas");
  const box = await view.boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const yaw0 = Number(await view.getAttribute("data-yaw"));
  const pitch0 = Number(await view.getAttribute("data-pitch"));
  await page.mouse.move(cx, cy);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(cx + 90, cy - 40, { steps: 12 });
  await page.mouse.up({ button: "middle" });
  await page.waitForTimeout(200);
  const yaw1 = Number(await view.getAttribute("data-yaw"));
  const pitch1 = Number(await view.getAttribute("data-pitch"));
  expect(Math.abs(yaw1 - yaw0) + Math.abs(pitch1 - pitch0)).toBeGreaterThan(0.05);
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 40, cy + 10, { steps: 8 });
  await page.mouse.up();
  await page.click('[data-view="plan"]');
  await page.waitForTimeout(80);
  const plan = await page.locator("#plan-canvas").boundingBox();
  await page.mouse.move(plan.x + plan.width / 2, plan.y + plan.height / 2);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(plan.x + plan.width / 2 + 70, plan.y + plan.height / 2 - 30, { steps: 10 });
  await page.mouse.up({ button: "middle" });
  await page.waitForTimeout(300);
  await expect(page.locator(".app")).toHaveAttribute("data-view", "split");
  await page.click('[data-view="plan"]');
  await expect(page.locator(".app")).toHaveAttribute("data-view", "plan");
  expect(errors, errors.join("\n")).toEqual([]);
});

async function openTerrain(page) {
  await openPlan(page);
  await page.click('[data-view="plan"]');
  await page.waitForTimeout(80);
  await page.click("#design-btn");
  await page.locator("#terrain-btn").click();
  await expect(page.locator("#terrain-panel")).toBeVisible();
  await expect(page.locator(".app")).toHaveAttribute("data-terrain", "on");
}

async function savePlan(page) {
  await page.click("#file-btn");
  const downloadPromise = page.waitForEvent("download");
  await page.locator('[data-f="save"]').click();
  return JSON.parse(fs.readFileSync(await (await downloadPromise).path(), "utf8"));
}

test("terrain raise in 2D undoes and saves on schema 7", async ({ page }) => {
  const errors = watch(page);
  await openTerrain(page);
  await expect(page.locator('[data-terrain-tool="raise"]')).toBeVisible();
  const p = await planPoint(page, 8.5, -2.5);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 18, p.y - 8, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator("#plan-canvas")).toHaveAttribute("data-terrain", "1");
  const raised = await savePlan(page);
  expect(raised.version).toBe(7);
  expect(raised.site.terrain.heights.length).toBeGreaterThan(4);
  await page.click("#undo-btn");
  const undone = await savePlan(page);
  expect(undone.site?.terrain).toBeFalsy();
  await page.click("#redo-btn");
  const redone = await savePlan(page);
  expect(redone.site.terrain.heights.length).toBeGreaterThan(4);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("terrain tools work in 3D, including ramp, wand, water, and reload", async ({ page }) => {
  const errors = watch(page);
  await openTerrain(page);
  await page.locator('[data-terrain-tool="lower"]').click();
  await page.locator('[data-terrain-step="0.5"]').click();
  const pit = await planPoint(page, 8.2, -2.2);
  await page.mouse.move(pit.x, pit.y);
  await page.mouse.down();
  await page.mouse.move(pit.x + 12, pit.y + 6, { steps: 6 });
  await page.mouse.up();

  await page.locator('[data-terrain-tool="ramp"]').click();
  const a = await planPoint(page, 7.2, -3.4);
  const b = await planPoint(page, 10.2, -1.2);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 10 });
  await page.mouse.up();

  await page.locator('[data-terrain-tool="wand"]').click();
  const wandAt = await planPoint(page, 8.2, -2.2);
  await page.mouse.click(wandAt.x, wandAt.y);
  await expect(page.locator("#plan-canvas")).not.toHaveAttribute("data-wand", "0");
  await page.locator('[data-wand-act="raise"]').click();

  await page.locator("#terrain-water").check();
  await page.locator("#terrain-water-h").fill("-0.70");
  await page.locator("#terrain-water-h").press("Tab");
  await expect(page.locator("#plan-canvas")).toHaveAttribute("data-water", "-0.7");

  await page.click('[data-view="model"]');
  await page.waitForTimeout(500);
  await expect(page.locator("#view-canvas")).toHaveAttribute("data-terrain-mode", "1");
  const view = page.locator("#view-canvas");
  const box = await view.boundingBox();
  await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.62);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.58, box.y + box.height * 0.64, { steps: 6 });
  await page.mouse.up();

  const saved = await savePlan(page);
  expect(saved.site.terrain).toBeTruthy();
  expect(saved.site.water).toBeCloseTo(-0.7);
  await page.setInputFiles("#file-in", {
    name: "terrain-roundtrip.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(saved)),
  });
  await expect(page.locator("#plan-canvas")).toHaveAttribute("data-terrain", "1");
  expect(errors, errors.join("\n")).toEqual([]);
});

function valleyPlan() {
  const baseline = JSON.parse(fs.readFileSync(planPath, "utf8"));
  const x = -16;
  const z = -16;
  const cell = 0.5;
  const cols = 80;
  const rows = 80;
  const heights = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const dx = x + i * cell - 4.5;
      heights.push(-1.6 * Math.exp(-(dx * dx) / 18) - 0.45);
    }
  }
  return {
    ...baseline,
    version: 7,
    site: {
      grade: 0,
      fall: "south",
      clearance: 0.45,
      access: "north",
      foundation: "stumps",
      terrain: { x, z, cell, cols, rows, heights },
    },
  };
}

test("3D hides the flat ground plane when terrain is enabled", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page);
  await page.click('[data-view="model"]');
  const view = page.locator("#view-canvas");
  await expect(view).toHaveAttribute("data-flat-ground", "1");

  await page.click('[data-view="plan"]');
  await page.setInputFiles("#file-in", {
    name: "valley.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(valleyPlan())),
  });
  await expect(page.locator("#plan-canvas")).toHaveAttribute("data-terrain", "1");
  await page.click('[data-view="model"]');
  await expect(view).toHaveAttribute("data-flat-ground", "0");
  await expect(view).toHaveAttribute("data-terrain-ground", "1");

  await page.click('#layer-rail [data-layer="ground"]');
  await page.click('#layer-rail [data-layer="ground"]');
  await page.click('#layer-rail [data-layer="ground"]');
  await expect(page.locator('#layer-rail [data-layer="ground"]')).toHaveAttribute("data-mode", "solid");
  await expect(view).toHaveAttribute("data-flat-ground", "0");
  await expect(view).toHaveAttribute("data-terrain-ground", "1");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("smooth and level stay available from the terrain panel", async ({ page }) => {
  const errors = watch(page);
  await openTerrain(page);
  const p = await planPoint(page, 8.4, -2.4);
  await page.mouse.click(p.x, p.y);
  await page.locator('[data-terrain-tool="smooth"]').click();
  await page.mouse.click(p.x, p.y);
  await page.locator('[data-terrain-tool="level"]').click();
  await page.locator("#terrain-target").fill("-0.20");
  await page.locator("#terrain-target").press("Tab");
  await page.mouse.click(p.x + 10, p.y);
  const saved = await savePlan(page);
  expect(saved.site.terrain.heights.length).toBeGreaterThan(4);
  await page.locator("#terrain-reset").click();
  const reset = await savePlan(page);
  expect(reset.site?.terrain).toBeFalsy();
  expect(errors, errors.join("\n")).toEqual([]);
});
