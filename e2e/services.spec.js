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

test("the services demonstration opens with cabling and plumbing", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator('[data-setup="skip"]').click();
  await page.click("#file-btn");
  await page.locator('[data-f="services"]').click();
  await expect(page.locator("#status")).toContainText("4 rooms");
  await expect(page.locator("#status")).toContainText("Services demonstration");

  await page.click('[data-view="plan"]');
  await clickFromMenu(page, "#design-btn", "#electrical-btn");
  const electrical = page.locator("#electrical-result");
  await expect(electrical).toContainText("Power cable");
  await expect(electrical).toContainText("Lighting cable");
  await expect(electrical).toContainText("Data cable");
  await expect(electrical).toContainText("Submain");
  await expect(electrical).toContainText("EV points 1");
  await expect(electrical).toContainText("licensed electrician");
  await expect(page.locator('#electrical-form input[name="showLayer"]')).toBeChecked();
  await page.locator('#electrical-form [data-cable="lighting"]').click();
  await expect(page.locator("#status")).toContainText("Cable");

  await clickFromMenu(page, "#design-btn", "#plumbing-btn");
  const plumbing = page.locator("#plumbing-result");
  await expect(plumbing).toContainText("Kitchen sinks 1");
  await expect(plumbing).toContainText("Cold supply");
  await expect(plumbing).toContainText("Hot supply");
  await expect(plumbing).toContainText("Waste");
  await expect(plumbing).toContainText("Stormwater");
  await expect(plumbing).toContainText("licensed plumber");
  await expect(page.locator('#plumbing-form input[name="showLayer"]')).toBeChecked();

  await clickFromMenu(page, "#design-btn", "#materials-btn");
  const materials = page.locator("#materials-result");
  await expect(materials).toContainText(/Power cable\s+[1-9]/);
  await expect(materials).toContainText(/Cold supply\s+[1-9]/);
  await expect(materials).toContainText("licensed electrician");
  await expect(materials).toContainText("licensed plumber");

  await page.click("#export-btn");
  const jsonPromise = page.waitForEvent("download");
  await page.locator('[data-f="materials-json"]').click();
  const bill = JSON.parse(fs.readFileSync(await (await jsonPromise).path(), "utf8"));
  expect(bill.schema).toBe(7);
  expect(bill.electricalNote).toMatch(/licensed electrician/);
  expect(bill.plumbingNote).toMatch(/licensed plumber/);
  const item = (section, code) => bill.items.find((row) => row.section === section && row.code === code);
  expect(item("electrical", "cable-power").wastage).toBe(false);
  expect(item("electrical", "cable-power").quantity).toBeGreaterThan(0);
  expect(item("electrical", "cable-lighting").quantity).toBeGreaterThan(0);
  expect(item("electrical", "cable-data").quantity).toBeGreaterThan(0);
  expect(item("electrical", "cable-submain").quantity).toBeGreaterThan(0);
  expect(item("electrical", "ev").quantity).toBe(1);
  expect(item("plumbing", "sink").quantity).toBe(1);
  expect(item("plumbing", "pipe-cold").wastage).toBe(false);
  expect(item("plumbing", "pipe-hot").quantity).toBeGreaterThan(0);
  expect(item("plumbing", "pipe-waste").quantity).toBeGreaterThan(0);
  expect(item("plumbing", "pipe-storm").quantity).toBeGreaterThan(0);

  await page.click("#export-btn");
  const csvPromise = page.waitForEvent("download");
  await page.locator('[data-f="materials-csv"]').click();
  const csv = fs.readFileSync(await (await csvPromise).path(), "utf8");
  expect(csv).toContain("cable-submain");
  expect(csv).toContain("pipe-storm");
  expect(csv).toContain("licensed plumber");

  await page.click("#export-btn");
  const svgPromise = page.waitForEvent("download");
  await page.locator('[data-f="svg"][data-scale="50"]').click();
  const svg = fs.readFileSync(await (await svgPromise).path(), "utf8");
  expect(svg).toContain("Power cable");
  expect(svg).toContain("Cold supply");
  expect(svg).toContain("licensed plumber");
  expect(svg).toContain("EV");

  await page.click("#export-btn");
  const dxfPromise = page.waitForEvent("download");
  await page.locator('[data-f="dxf"]').click();
  const dxf = fs.readFileSync(await (await dxfPromise).path(), "utf8");
  expect(dxf).toContain("CABLE-POWER");
  expect(dxf).toContain("PIPE-COLD");

  await page.click('[data-view="model"]');
  await page.waitForTimeout(400);
  await page.click("#file-btn");
  const savePromise = page.waitForEvent("download");
  await page.locator('[data-f="save"]').click();
  const saved = JSON.parse(fs.readFileSync(await (await savePromise).path(), "utf8"));
  expect(saved.version).toBe(7);
  expect(saved.plumbing.fixtures.length).toBeGreaterThan(0);
  expect(saved.electrical.cables.some((cable) => cable.type === "lighting")).toBe(true);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("an older schema 7 save without plumbing still opens", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator('[data-setup="skip"]').click();
  const older = {
    app: "neeky-home-designer",
    version: 7,
    title: "Older seven",
    unit: "m",
    dimMode: "centreline",
    walls: [
      { a: [0, 0], b: [4, 0] },
      { a: [4, 0], b: [4, 3] },
      { a: [4, 3], b: [0, 3] },
      { a: [0, 3], b: [0, 0] },
    ],
    openings: [],
    rooms: [{ name: "Room", labelAt: [2, 1.5] }],
    electrical: {
      fittings: [{ kind: "point", x: 1, z: 1 }],
      cables: [{ a: [1, 1], b: [3, 1] }],
    },
    sun: { date: "2026-06-21", time: "15:00", lat: -27.4698, lon: 153.0251, tz: 10 },
  };
  await page.setInputFiles("#file-in", {
    name: "older-schema-7.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(older)),
  });
  await expect(page.locator("#status")).toContainText("Older seven");
  await clickFromMenu(page, "#design-btn", "#electrical-btn");
  await expect(page.locator("#electrical-result")).toContainText("Power points 1");
  await expect(page.locator("#electrical-result")).toContainText(/Power cable\s+2\.00 m/);
  await clickFromMenu(page, "#design-btn", "#plumbing-btn");
  await expect(page.locator("#plumbing-result")).toContainText("Kitchen sinks 0");
  await page.click("#file-btn");
  const savePromise = page.waitForEvent("download");
  await page.locator('[data-f="save"]').click();
  const saved = JSON.parse(fs.readFileSync(await (await savePromise).path(), "utf8"));
  expect(saved.version).toBe(7);
  expect(saved.electrical.cables[0].type).toBeUndefined();
  expect(saved.plumbing.fixtures).toEqual([]);
  expect(saved.plumbing.pipes).toEqual([]);
  expect(errors, errors.join("\n")).toEqual([]);
});
