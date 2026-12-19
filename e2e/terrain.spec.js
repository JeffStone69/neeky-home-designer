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
