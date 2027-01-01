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
  await expect(wizard).toContainText("1 Build");
  await expect(wizard).toContainText("Studio 45");
  await expect(wizard).toContainText("slope is optional");
  await expect(page.locator("#setup-btn")).toBeVisible();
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
  const wizard = page.locator("#setup-wizard");
  await page.locator('[data-layout="template"]').click();
  await page.locator('[data-template="baseline"]').click();
  await page.locator('[data-setup="next"]').click();
  await expect(wizard).toContainText("2 Site");
  await page.locator('[data-terrain-preset="slope"]').click();
  await page.locator('#setup-form input[name="grade"]').evaluate((el) => {
    el.value = "18";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(page.locator("#setup-grade")).toHaveText("18°");
  await page.locator('[data-fall="east"]').click();
  await page.locator('[data-setup="next"]').click();
  await page.locator('[data-setup="commit"]').click();
  await expect(page.locator("#setup-wizard")).toBeHidden();
  await expect(page.locator("#status")).toContainText("rooms");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("neeky-home-designer-v2")));
  expect(saved.version).toBe(7);
  expect(saved.site.grade).toBe(18);
  expect(saved.site.fall).toBe("east");
  expect(saved.site.access).toBe("west");
  expect(saved.site.clearance).toBe(0.45);
  expect(saved.steps.length).toBe(1);
  expect(saved.site.foundation).toBe("stumps");
  expect(saved.site.terrain.heights.length).toBeGreaterThan(4);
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

test("the 3-step wizard generates terrain, keeps questionnaire choices, and commits with terrain", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/", { waitUntil: "networkidle" });
  const wizard = page.locator("#setup-wizard");
  await expect(wizard).toBeVisible();
  await expect(wizard).toContainText("1 Build");
  const before = await page.evaluate(() => localStorage.getItem("neeky-home-designer-v2"));
  await page.locator('[data-size-preset="twoBed"]').click();
  await expect(page.locator('[data-size-preset="twoBed"]')).toHaveClass(/active/);
  await expect(page.locator('[data-beds="2"]')).toHaveClass(/active/);
  await expect(page.locator('[data-area="85"]')).toHaveClass(/active/);
  await expect(wizard).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("neeky-home-designer-v2"))).toBe(before);
  await page.locator('[data-baths="2"]').click();
  await page.locator('[data-setup="next"]').click();
  await expect(wizard).toContainText("2 Site");
  await page.locator('[data-terrain-preset="hills"]').click();
  await expect(page.locator("#wizard-terrain-preview")).toBeVisible();
  await page.locator('[data-setup="back"]').click();
  await expect(wizard).toContainText("1 Build");
  await expect(page.locator('[data-beds="2"]')).toHaveClass(/active/);
  await expect(page.locator('[data-baths="2"]')).toHaveClass(/active/);
  await page.locator('[data-setup="next"]').click();
  await expect(page.locator('[data-terrain-preset="hills"]')).toHaveClass(/active/);
  await page.locator('[data-setup="next"]').click();
  await expect(wizard).toContainText("3 Preview");
  await expect(page.locator("#wizard-plan-3d")).toBeVisible();
  await page.locator('[data-setup="commit"]').click();
  await expect(wizard).toBeHidden();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("neeky-home-designer-v2")));
  expect(saved.version).toBe(7);
  expect(saved.site.terrain.heights.length).toBeGreaterThan(4);
  const names = (saved.rooms || []).map((room) => room.name);
  expect(names).toContain("Bedroom 1");
  expect(names).toContain("Bedroom 2");
  expect(names).toContain("Ensuite");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("the setup wizard with stumps raises the house over generated terrain in 3D", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/", { waitUntil: "networkidle" });
  const wizard = page.locator("#setup-wizard");
  await expect(wizard).toBeVisible();
  await expect(wizard).toContainText("1 Build");
  await page.locator('[data-foundation="stumps"]').click();
  await page.locator('#setup-form input[name="clearance"]').fill("0.45");
  await page.locator('[data-setup="next"]').click();
  await expect(wizard).toContainText("2 Site");
  await page.locator('[data-terrain-preset="hills"]').click();
  await page.locator('[data-setup="next"]').click();
  await expect(wizard).toContainText("3 Preview");
  await expect(wizard).toContainText("Stumps");
  await expect(wizard).toContainText("clearance 0.45 m");
  await page.locator('[data-setup="commit"]').click();
  await expect(wizard).toBeHidden();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("neeky-home-designer-v2")));
  expect(saved.version).toBe(7);
  expect(saved.site.foundation).toBe("stumps");
  expect(saved.site.clearance).toBe(0.45);
  expect(saved.site.terrain.heights.length).toBeGreaterThan(4);
  expect(saved.stumps.length).toBeGreaterThan(4);
  const heights = saved.stumps.map((s) => s.height);
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(0.45);
  const box = saved.walls.reduce(
    (acc, wall) => ({
      minX: Math.min(acc.minX, wall.a[0], wall.b[0]),
      maxX: Math.max(acc.maxX, wall.a[0], wall.b[0]),
      minZ: Math.min(acc.minZ, wall.a[1], wall.b[1]),
      maxZ: Math.max(acc.maxZ, wall.a[1], wall.b[1]),
    }),
    { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity },
  );
  const terrain = saved.site.terrain;
  const sample = (x, z) => {
    const fx = (x - terrain.x) / terrain.cell;
    const fz = (z - terrain.z) / terrain.cell;
    const i0 = Math.max(0, Math.min(terrain.cols - 1, Math.floor(fx)));
    const j0 = Math.max(0, Math.min(terrain.rows - 1, Math.floor(fz)));
    const tx = Math.max(0, Math.min(1, fx - i0));
    const tz = Math.max(0, Math.min(1, fz - j0));
    const idx = (i, j) => j * (terrain.cols + 1) + i;
    const h00 = terrain.heights[idx(i0, j0)];
    const h10 = terrain.heights[idx(i0 + 1, j0)];
    const h01 = terrain.heights[idx(i0, j0 + 1)];
    const h11 = terrain.heights[idx(i0 + 1, j0 + 1)];
    const a = h00 + (h10 - h00) * tx;
    const b = h01 + (h11 - h01) * tx;
    return a + (b - a) * tz;
  };
  let high = -Infinity;
  for (let x = box.minX; x <= box.maxX; x += 0.5) {
    for (let z = box.minZ; z <= box.maxZ; z += 0.5) high = Math.max(high, sample(x, z));
  }
  expect(high).toBeLessThanOrEqual(-0.43);

  await page.click('[data-view="model"]');
  const view = page.locator("#view-canvas");
  await expect(view).toBeVisible();
  await expect.poll(async () => Number(await view.getAttribute("data-stump-count"))).toBe(saved.stumps.length);
  await expect.poll(async () => Number(await view.getAttribute("data-stump-min"))).toBeGreaterThanOrEqual(0.45);
  await expect.poll(async () => Number(await view.getAttribute("data-draw-calls"))).toBeGreaterThan(10);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("the site step can import a synthetic OBJ terrain file", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator('[data-setup="next"]').click();
  await expect(page.locator("#setup-wizard")).toContainText("2 Site");
  await page.locator('[data-source="import"]').click();
  const chooserPromise = page.waitForEvent("filechooser");
  await page.locator('[data-setup="pick-terrain"]').click();
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name: "lot.obj",
    mimeType: "text/plain",
    buffer: Buffer.from(`v 0 0 0
v 8 0 0
v 8 2 8
v 0 1 8
f 1 2 3
f 1 3 4
`),
  });
  await expect(page.locator("#wizard-import-name")).toContainText("lot.obj");
  await expect(page.locator("#wizard-terrain-preview")).toBeVisible();
  await page.locator('[data-setup="next"]').click();
  await page.locator('[data-setup="commit"]').click();
  await expect(page.locator("#setup-wizard")).toBeHidden();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("neeky-home-designer-v2")));
  expect(saved.site.terrain.heights.length).toBeGreaterThan(4);
  expect(saved.site.terrain.cols).toBeLessThanOrEqual(80);
  expect(errors, errors.join("\n")).toEqual([]);
});
