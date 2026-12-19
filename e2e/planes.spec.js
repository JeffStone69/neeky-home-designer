import { expect, test } from "@playwright/test";
import fs from "node:fs";
import { clickFromMenu } from "./ui.js";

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

test("plan rail isolates subfloor, main, and roof, then collapses", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page);
  await page.click('[data-view="plan"]');
  await page.waitForTimeout(80);

  const rail = page.locator("#plan-rail");
  await expect(rail).toBeVisible();
  await expect(rail).toHaveAttribute("data-open", "true");
  await expect(page.locator('#plan-rail [data-plane="all"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#plan-canvas")).toHaveAttribute("data-plan-plane", "all");

  await clickFromMenu(page, "#design-btn", "#basement-btn");
  await page.locator('#basement-form input[name="on"]').check();
  await page.locator("[data-pop-close]").click();
  await expect(page.locator("#popover")).toBeHidden();

  await page.click('#plan-rail [data-plane="subfloor"]');
  await expect(page.locator("#plan-canvas")).toHaveAttribute("data-plan-plane", "subfloor");
  await expect(page.locator('#plan-rail [data-plane="subfloor"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#status")).toContainText("subfloor");

  const roomAt = await planPoint(page, 2.2, 1.6);
  await page.mouse.click(roomAt.x, roomAt.y);
  await expect(page.locator("#inspector")).toBeHidden();
  const stumpAt = await planPoint(page, 4.5, 0);
  await page.mouse.click(stumpAt.x, stumpAt.y);
  await expect(page.locator(".insp-kicker")).toHaveText("Stump");

  await page.click('#plan-rail [data-plane="main"]');
  await expect(page.locator("#plan-canvas")).toHaveAttribute("data-plan-plane", "main");
  await expect(page.locator("#status")).toContainText("main");
  await expect(page.locator("#inspector")).toBeHidden();
  const wallAt = await planPoint(page, 2.25, 0);
  await page.mouse.click(wallAt.x, wallAt.y);
  await expect(page.locator("#inspector")).toBeVisible();
  await expect(page.locator(".insp-kicker")).toHaveText(/Wall|Door|Window/);

  await page.click('#plan-rail [data-plane="roof"]');
  await expect(page.locator("#plan-canvas")).toHaveAttribute("data-plan-plane", "roof");
  await expect(page.locator("#status")).toContainText("roof");
  await expect(page.locator("#inspector")).toBeHidden();
  const roofClick = await planPoint(page, 2.25, 0);
  await page.mouse.click(roofClick.x, roofClick.y);
  await expect(page.locator("#inspector")).toBeHidden();

  await page.click('#plan-rail [data-plane="all"]');
  await expect(page.locator("#plan-canvas")).toHaveAttribute("data-plan-plane", "all");
  await expect(page.locator("#status")).not.toContainText(" · roof");

  await page.click("#plan-rail-toggle");
  await expect(rail).toHaveAttribute("data-open", "false");
  await expect(page.locator("#plan-rail-toggle")).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#plan-rail-body")).toBeHidden();
  await page.click("#plan-rail-toggle");
  await expect(rail).toHaveAttribute("data-open", "true");
  await expect(page.locator("#plan-rail-body")).toBeVisible();

  await page.click("#file-btn");
  const downloadPromise = page.waitForEvent("download");
  await page.locator('[data-f="save"]').click();
  const saved = JSON.parse(fs.readFileSync(await (await downloadPromise).path(), "utf8"));
  expect(saved.version).toBe(7);
  expect(saved.planPlane).toBeUndefined();
  expect(saved.planRailOpen).toBeUndefined();
  expect(saved.basement).toBeTruthy();
  expect(errors, errors.join("\n")).toEqual([]);
});
