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

function gltfJson(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const jsonLen = dv.getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(buf.subarray(20, 20 + jsonLen)));
}

function srgbToLinear(channel) {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function hasColour(materials, hex) {
  const n = hex.replace("#", "");
  const want = [0, 2, 4].map((i) => srgbToLinear(parseInt(n.slice(i, i + 2), 16) / 255));
  return (materials || []).some((mat) => {
    const got = mat.pbrMetallicRoughness?.baseColorFactor || [];
    return want.every((channel, i) => Math.abs((got[i] || 0) - channel) < 0.03);
  });
}

test("wall faces take a paint colour and Materials lists the area", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page);
  await page.click('[data-view="plan"]');
  await page.waitForTimeout(80);
  await page.click('[data-tool="select"]');
  const south = await planPoint(page, 0.4, 0);
  await page.mouse.click(south.x, south.y);
  await expect(page.locator(".insp-kicker")).toHaveText("Wall");
  await page.locator('[data-field="inColour"]').fill("#c45c26");
  await page.locator('[data-field="inColour"]').press("Enter");
  await page.locator('[data-field="inCoats"]').fill("2");
  await page.locator('[data-field="inCoats"]').press("Enter");
  await page.locator('[data-field="outColour"]').fill("#2f5d50");
  await page.locator('[data-field="outColour"]').press("Enter");
  await page.locator('[data-field="outCoats"]').fill("3");
  await page.locator('[data-field="outCoats"]').press("Enter");
  await expect(page.locator('[data-field="inColour"]')).toHaveValue("#c45c26");
  await expect(page.locator('[data-field="outCoats"]')).toHaveValue("3");
  await page.locator("[data-insp-close]").click();

  await page.click('[data-view="model"]');
  await page.waitForTimeout(400);
  await page.click("#export-btn");
  const glbPromise = page.waitForEvent("download");
  await page.locator('[data-f="glb"]').click();
  const glb = fs.readFileSync(await (await glbPromise).path());
  const materials = gltfJson(glb).materials || [];
  expect(hasColour(materials, "#c45c26")).toBe(true);
  expect(hasColour(materials, "#2f5d50")).toBe(true);

  await clickFromMenu(page, "#design-btn", "#materials-btn");
  const result = page.locator("#materials-result");
  await expect(result).toContainText("Paint");
  await expect(result).toContainText("#c45c26");
  await expect(result).toContainText("#2f5d50");
  await expect(result).toContainText(/Paint\s+[1-9]/);
  await page.waitForTimeout(400);

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("neeky-home-designer-v2")));
  expect(saved.version).toBe(7);
  const painted = saved.walls.find((wall) => wall.inside?.colour === "#c45c26" || wall.outside?.colour === "#2f5d50");
  expect(painted).toBeTruthy();
  expect(painted.inside.colour === "#c45c26" || painted.outside.colour === "#c45c26").toBe(true);
  expect(errors, errors.join("\n")).toEqual([]);
});
