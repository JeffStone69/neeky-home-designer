import { expect, test } from "@playwright/test";
import fs from "node:fs";
import { clickFromMenu } from "./ui.js";

function watch(page) {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

const oldPlan = {
  app: "neeky-home-designer",
  version: 7,
  title: "Flat",
  walls: [
    { a: [0, 0], b: [8, 0] },
    { a: [8, 0], b: [8, 6] },
    { a: [8, 6], b: [0, 6] },
    { a: [0, 6], b: [0, 0] },
  ],
  openings: [],
  rooms: [{ name: "Room", labelAt: [4, 3] }],
  stumps: [
    { x: 0, z: 0, size: 0.15, height: 0.45 },
    { x: 8, z: 6, size: 0.15, height: 0.45 },
  ],
};

function gltfJson(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const jsonLen = dv.getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(buf.subarray(20, 20 + jsonLen)));
}

test("an old save without a basement stays without one", async ({ page }) => {
  const errors = watch(page);
  await page.addInitScript((value) => {
    localStorage.setItem("neeky-home-designer-v2", value);
  }, JSON.stringify(oldPlan));
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator("#plan-canvas").waitFor();
  await expect(page.locator("#setup-wizard")).toBeHidden();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("neeky-home-designer-v2")));
  expect(stored.version).toBe(7);
  expect(stored.basement).toBeUndefined();
  expect(stored.stumps.map((s) => s.height)).toEqual([0.45, 0.45]);
  await page.click("#file-btn");
  const downloadPromise = page.waitForEvent("download");
  await page.locator('[data-f="save"]').click();
  const saved = JSON.parse(fs.readFileSync(await (await downloadPromise).path(), "utf8"));
  expect(saved.basement).toBeUndefined();
  expect(saved.version).toBe(7);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("basement overlay, ramp, stairs, and the materials bill", async ({ page }) => {
  const errors = watch(page);
  await page.addInitScript((value) => {
    localStorage.setItem("neeky-home-designer-v2", value);
  }, JSON.stringify(oldPlan));
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator("#plan-canvas").waitFor();
  await clickFromMenu(page, "#design-btn", "#basement-btn");
  const form = page.locator("#basement-form");
  await expect(form).toBeVisible();
  await form.locator('input[name="on"]').check();
  const result = page.locator("#basement-result");
  await expect(result).toContainText("Ramp");
  await expect(result).toContainText("2.40 × 5.40");
  await expect(result).toContainText("risers");
  await page.waitForTimeout(500);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("neeky-home-designer-v2")));
  expect(saved.version).toBe(7);
  expect(saved.basement.height).toBe(2.4);
  expect(saved.basement.extend).toBe("south");
  expect(saved.basement.ramp).toBe("south");
  expect(saved.basement.z).toBeLessThan(-0.1);
  expect(saved.basement.z + saved.basement.d).toBeCloseTo(6.1, 2);
  expect(saved.stumps.map((s) => s.height)).toEqual([0.45, 0.45]);

  await page.click('[data-view="plan"]');
  await page.click("#export-btn");
  const svgPromise = page.waitForEvent("download");
  await page.locator('[data-f="svg"][data-scale="100"]').click();
  const svg = fs.readFileSync(await (await svgPromise).path(), "utf8");
  expect(svg).toContain("Basement");
  expect(svg).toContain("Ramp");
  expect(svg).toContain("stroke-dasharray");

  await page.click("#export-btn");
  const dxfPromise = page.waitForEvent("download");
  await page.locator('[data-f="dxf"]').click();
  const dxf = fs.readFileSync(await (await dxfPromise).path(), "utf8");
  expect(dxf).toContain("BASEMENT");
  expect(dxf).toContain("RAMP");
  expect(dxf).toContain("BAY");
  expect(dxf).toContain("STAIR");

  await clickFromMenu(page, "#design-btn", "#materials-btn");
  const materials = page.locator("#materials-result");
  await expect(materials).toContainText("Basement floor");
  await expect(materials).toContainText("Basement walls");
  await expect(materials).toContainText("Parking bays");
  const jsonPromise = page.waitForEvent("download");
  await page.locator('[data-export="json"]').click();
  const bill = JSON.parse(fs.readFileSync(await (await jsonPromise).path(), "utf8"));
  const floor = bill.items.find((item) => item.section === "basement" && item.code === "floor");
  expect(floor.unit).toBe("m2");
  expect(floor.wastage).toBe(false);
  expect(floor.quantity).toBeGreaterThan(0);
  expect(bill.items.some((item) => item.section === "basement" && item.code === "wall")).toBe(true);
  expect(bill.items.some((item) => item.section === "basement" && item.code === "ramp")).toBe(true);
  const csvPromise = page.waitForEvent("download");
  await page.locator('[data-export="csv"]').click();
  const csv = fs.readFileSync(await (await csvPromise).path(), "utf8");
  expect(csv).toContain("basement,floor,Basement floor");
  expect(csv).toContain("basement,bay,Parking bay");

  await clickFromMenu(page, "#view-btn", "#basement-view-btn");
  await expect(page.locator("#basement-view-btn")).toHaveAttribute("aria-pressed", "false");
  await page.click('[data-view="model"]');
  await page.waitForTimeout(500);
  await page.click("#export-btn");
  const glbPromise = page.waitForEvent("download");
  await page.locator('[data-f="glb"]').click();
  const glb = fs.readFileSync(await (await glbPromise).path());
  const names = (gltfJson(glb).nodes || []).map((node) => node.name);
  expect(names).toContain("basement");
  expect(names).toContain("basement-ramp");
  expect(names).toContain("basement-door");
  expect(names).toContain("basement-stair");
  expect(errors, errors.join("\n")).toEqual([]);
});
