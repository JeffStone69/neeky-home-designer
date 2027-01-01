import { expect, test } from "@playwright/test";
import fs from "node:fs";
import { clickFromMenu } from "./ui.js";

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

async function placePiece(page, type, x, z) {
  if (!(await page.locator("#furn-search").isVisible())) await page.click("#furnish-btn");
  await expect(page.locator("#furn-search")).toBeVisible();
  await page.locator("#furn-search").fill(type);
  await page.locator(`[data-furn="${type}"]`).click();
  const spot = await planPoint(page, x, z);
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.down();
  await page.mouse.up();
}

test("appliances and IoT devices wire to visible cable routes and save", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page);
  await page.click('[data-view="plan"]');

  await placePiece(page, "fridge", 3.4, 4.7);
  await expect(page.locator(".insp-kicker")).toHaveText("Fridge");
  await placePiece(page, "hub", 6.4, 4.6);
  await expect(page.locator(".insp-kicker")).toHaveText("Smart hub");

  await clickFromMenu(page, "#design-btn", "#electrical-btn");
  await expect(page.locator("#electrical-result")).toContainText("Appliances 1");
  await expect(page.locator("#electrical-result")).toContainText("IoT devices 1");
  await expect(page.locator("#electrical-result")).toContainText("Unwired loads 2");
  await page.locator('#electrical-form [data-wire="loads"]').click();
  await expect(page.locator("#status")).toContainText("Appliances wired");
  await expect(page.locator("#electrical-result")).toContainText("Unwired loads 0");
  await expect(page.locator("#electrical-result")).toContainText("Wired loads 2");

  await page.click("#file-btn");
  const downloadPromise = page.waitForEvent("download");
  await page.locator('[data-f="save"]').click();
  const saved = JSON.parse(fs.readFileSync(await (await downloadPromise).path(), "utf8"));
  expect(saved.version).toBe(7);
  expect(saved.furniture.some((piece) => piece.type === "fridge")).toBe(true);
  expect(saved.furniture.some((piece) => piece.type === "hub")).toBe(true);
  expect(saved.electrical.fittings.some((fitting) => fitting.kind === "board")).toBe(true);
  expect(saved.electrical.cables.length).toBeGreaterThan(0);
  expect(saved.electrical.cables.some((cable) => cable.type === "data")).toBe(true);
  expect(errors, errors.join("\n")).toEqual([]);
});
