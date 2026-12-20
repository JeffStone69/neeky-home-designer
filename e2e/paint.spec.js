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

test("a wall face takes a paint colour that shows in Materials and stays on schema 7", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page);
  await page.click('[data-view="plan"]');
  await page.click('[data-tool="select"]');
  await page.waitForTimeout(80);
  const wallAt = await planPoint(page, 1.2, 6);
  await page.mouse.click(wallAt.x, wallAt.y);
  await expect(page.locator(".insp-kicker")).toHaveText("Wall");
  await page.locator('[data-field="paintLeft"]').fill("#c45c26");
  await page.locator('[data-field="paintLeft"]').press("Enter");
  await page.locator('[data-field="coatsLeft"]').fill("2");
  await page.locator('[data-field="coatsLeft"]').press("Enter");
  await page.locator('[data-field="paintRight"]').fill("#2f5d50");
  await page.locator('[data-field="paintRight"]').press("Enter");
  await page.locator('[data-field="coatsRight"]').fill("2");
  await page.locator('[data-field="coatsRight"]').press("Enter");

  await page.click("#materials-btn");
  await expect(page.locator("#materials-result")).toContainText("Paint #c45c26");
  await expect(page.locator("#materials-result")).toContainText("Paint #2f5d50");
  await expect(page.locator("#materials-result")).toContainText("2 coats");

  await page.click('[data-view="model"]');
  await page.waitForTimeout(400);

  await page.click("#file-btn");
  const downloadPromise = page.waitForEvent("download");
  await page.locator('[data-f="save"]').click();
  const saved = JSON.parse(fs.readFileSync(await (await downloadPromise).path(), "utf8"));
  expect(saved.version).toBe(7);
  expect(saved.walls.some((wall) => wall.paint?.left?.color === "#c45c26" || wall.paint?.right?.color === "#c45c26")).toBe(
    true,
  );
  expect(saved.walls.some((wall) => wall.paint?.left?.color === "#2f5d50" || wall.paint?.right?.color === "#2f5d50")).toBe(
    true,
  );

  await page.click("#file-btn");
  const svgPromise = page.waitForEvent("download");
  await page.locator('[data-f="svg"][data-scale="50"]').click();
  const svg = fs.readFileSync(await (await svgPromise).path(), "utf8");
  expect(svg).toContain("Paint #c45c26");
  expect(errors, errors.join("\n")).toEqual([]);
});
