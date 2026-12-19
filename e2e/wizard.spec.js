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
    { a: [0, 0], b: [4, 0] },
    { a: [4, 0], b: [4, 3] },
    { a: [4, 3], b: [0, 3] },
    { a: [0, 3], b: [0, 0] },
  ],
  openings: [],
  rooms: [{ name: "Room", labelAt: [2, 1.5] }],
  stumps: [
    { x: 0, z: 0, size: 0.15, height: 0.45 },
    { x: 4, z: 0, size: 0.15, height: 1.2 },
  ],
};

test("first launch shows the setup wizard and skip keeps the family plan", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/", { waitUntil: "networkidle" });
  const wizard = page.locator("#setup-wizard");
  await expect(wizard).toBeVisible();
  await expect(wizard).toContainText("Setup Wizard");
  await expect(wizard).toContainText("McCarrs Creek");
  await expect(wizard).toContainText("Castello");
  await expect(wizard).toContainText("Fabshack");
  await expect(wizard).toContainText("Belli Park");
  await page.locator('[data-setup="skip"]').click();
  await expect(wizard).toBeHidden();
  await expect(page.locator("#status")).toContainText("GFA");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("neeky-home-designer-v2")));
  expect(saved.version).toBe(7);
  expect(saved.site).toBeUndefined();
  expect(saved.walls.length).toBeGreaterThan(0);
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.locator("#setup-wizard")).toBeHidden();
  await expect(page.locator("#status")).toContainText("rooms");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("the setup wizard can be opened again from the plan file menu", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator('[data-setup="skip"]').click();
  await expect(page.locator("#setup-wizard")).toBeHidden();
  await page.click("#file-btn");
  await page.locator('[data-f="wizard"]').click();
  await expect(page.locator("#setup-wizard")).toBeVisible();
  await expect(page.locator("#setup-title")).toHaveText("Setup Wizard");
  await page.locator('[data-setup="skip"]').click();
  await expect(page.locator("#setup-wizard")).toBeHidden();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("starting the wizard saves a sloped site and lists the stump heights", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator('#setup-form input[name="grade"]').evaluate((el) => {
    el.value = "18";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(page.locator("#setup-grade")).toHaveText("18°");
  await page.locator('[data-fall="east"]').click();
  await page.locator('[data-template="baseline"]').click();
  await page.locator('[data-setup="start"]').click();
  await expect(page.locator("#setup-wizard")).toBeHidden();
  await expect(page.locator("#status")).toContainText("rooms");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("neeky-home-designer-v2")));
  expect(saved.version).toBe(7);
  expect(saved.site.grade).toBe(18);
  expect(saved.site.fall).toBe("east");
  expect(saved.site.access).toBe("west");
  expect(saved.site.clearance).toBe(0.45);
  expect(saved.steps.length).toBe(1);
  expect(saved.steps[0].count).toBeLessThanOrEqual(3);
  expect(saved.site.foundation).toBe("stumps");
  const stumpHeights = saved.stumps.map((s) => s.height);
  expect(Math.max(...stumpHeights)).toBeGreaterThan(Math.min(...stumpHeights) + 0.5);

  await page.click('[data-view="plan"]');
  await clickFromMenu(page, "#design-btn", "#materials-btn");
  const result = page.locator("#materials-result");
  await expect(result).toBeVisible();
  await expect(result).toContainText("Stumps");
  const text = await result.innerText();
  const listed = [...text.matchAll(/(\d+\.\d+) m stumps/g)].map((m) => Number(m[1]));
  expect(listed.length).toBeGreaterThan(1);
  expect(Math.max(...listed)).toBeGreaterThan(Math.min(...listed) + 0.5);

  await page.click('[data-view="model"]');
  await page.waitForTimeout(500);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("an old save without site loads and does not open the wizard", async ({ page }) => {
  const errors = watch(page);
  await page.addInitScript((value) => {
    localStorage.setItem("neeky-home-designer-v2", value);
  }, JSON.stringify(oldPlan));
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator("#plan-canvas").waitFor();
  await expect(page.locator("#setup-wizard")).toBeHidden();
  await expect(page.locator("#status")).toContainText("1 rooms");
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("neeky-home-designer-v2")));
  expect(stored.version).toBe(7);
  expect(stored.site).toBeUndefined();
  expect(stored.stumps.map((s) => s.height).sort()).toEqual([0.45, 1.2]);
  await page.click("#file-btn");
  const downloadPromise = page.waitForEvent("download");
  await page.locator('[data-f="save"]').click();
  const saved = JSON.parse(fs.readFileSync(await (await downloadPromise).path(), "utf8"));
  expect(saved.version).toBe(7);
  expect(saved.site).toBeUndefined();
  expect(saved.stumps.map((s) => s.height).sort()).toEqual([0.45, 1.2]);
  expect(errors, errors.join("\n")).toEqual([]);
});
