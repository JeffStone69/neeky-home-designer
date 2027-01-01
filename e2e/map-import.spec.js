import { expect, test } from "@playwright/test";
import fs from "node:fs";
import { clickFromMenu } from "./ui.js";
import { mockMapRoutes } from "./map-fixtures.js";

const ARTIFACTS = "/opt/cursor/artifacts";

function watch(page) {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

async function savedPlan(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem("neeky-home-designer-v2")));
}

async function searchAndImport(page) {
  await expect(page.locator("#map-import")).toBeVisible();
  await page.locator("#map-location").fill("-27.4698, 153.0251");
  await page.locator('[data-map="search"]').click();
  await expect(page.locator("#map-canvas")).toHaveAttribute("data-ready", "1");
  await expect(page.locator("#map-place")).toContainText("-27.4698");
  await page.locator('[data-map="import"]').click();
  await expect(page.locator("#map-import")).toBeHidden();
}

test("startup and ordinary editing make no map network calls", async ({ page }) => {
  const errors = watch(page);
  const hits = [];
  page.on("request", (req) => {
    if (/spatial-gis\.information\.qld|spatial-img\.information\.qld|arcgisonline\.com|elevation-tiles-prod|nominatim\.openstreetmap|photon\.komoot|maps\.googleapis/.test(req.url())) {
      hits.push(req.url());
    }
  });
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator('[data-setup="skip"]').click();
  await expect(page.locator("#plan-canvas")).toBeVisible();
  await page.click('[data-view="plan"]');
  await page.waitForTimeout(200);
  expect(hits).toEqual([]);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("From map in the setup wizard imports terrain, overlay, lots, and roads", async ({ page }) => {
  const errors = watch(page);
  await mockMapRoutes(page);
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.locator("#setup-wizard")).toBeVisible();
  await page.locator('[data-setup="next"]').click();
  await expect(page.locator("#setup-wizard")).toContainText("2 Site");
  await page.locator('[data-source="map"]').click();
  await expect(page.locator('[data-setup="open-map"]')).toBeVisible();
  await page.locator('[data-setup="open-map"]').click();
  await searchAndImport(page);
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  await page.locator("#setup-wizard").screenshot({ path: `${ARTIFACTS}/map-wizard-imported.png` });
  await expect(page.locator("#wizard-map-status")).toContainText("-27.46980");
  await page.locator('[data-setup="next"]').click();
  await expect(page.locator("#setup-wizard")).toContainText("3 Preview");
  await page.locator('[data-setup="commit"]').click();
  await expect(page.locator("#setup-wizard")).toBeHidden();
  const saved = await savedPlan(page);
  expect(saved.version).toBe(7);
  expect(saved.site.terrain.heights.length).toBeGreaterThan(4);
  expect(Math.max(...saved.site.terrain.heights) - Math.min(...saved.site.terrain.heights)).toBeGreaterThan(0.2);
  expect(saved.site.geo.lat).toBeCloseTo(-27.4698, 4);
  expect(saved.site.overlay.image.startsWith("data:image/jpeg")).toBeTruthy();
  expect(saved.site.features.some((f) => f.kind === "boundary")).toBeTruthy();
  expect(saved.site.features.some((f) => f.kind === "road")).toBeTruthy();
  await page.click('[data-view="plan"]');
  await expect(page.locator("#plan-canvas")).toHaveAttribute("data-map-overlay", "1");
  await expect(page.locator("#plan-canvas")).toHaveAttribute("data-map-boundaries", "1");
  await expect(page.locator("#plan-canvas")).toHaveAttribute("data-map-roads", "1");
  await page.locator("#plan-canvas").screenshot({ path: `${ARTIFACTS}/map-imported-plan.png` });
  await page.click('[data-view="model"]');
  await page.waitForTimeout(1200);
  await expect(page.locator("#view-canvas")).toHaveAttribute("data-map-overlay", "1");
  await expect(page.locator("#view-canvas")).toHaveAttribute("data-map-boundaries", "1");
  await expect(page.locator("#view-canvas")).toHaveAttribute("data-map-roads", "1");
  await page.locator("#view-canvas").screenshot({ path: `${ARTIFACTS}/map-imported-3d.png` });
  await page.click('[data-view="top"]');
  await page.waitForTimeout(600);
  await page.locator("#view-canvas").screenshot({ path: `${ARTIFACTS}/map-imported-3d-top.png` });
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Design Terrain import from map undoes, redos, and stays anchored when the house moves", async ({ page }) => {
  const errors = watch(page);
  await mockMapRoutes(page);
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator('[data-setup="skip"]').click();
  await page.click('[data-view="plan"]');
  await clickFromMenu(page, "#design-btn", "#terrain-btn");
  await expect(page.locator("#terrain-panel")).toBeVisible();
  await page.locator("#terrain-map").click();
  await page.locator("#map-location").fill("https://www.google.com/maps/@-27.4698,153.0251,17z");
  await page.locator('[data-map="search"]').click();
  await expect(page.locator("#map-canvas")).toHaveAttribute("data-ready", "1");
  await page.locator("#map-import").screenshot({ path: `${ARTIFACTS}/map-import-picker.png` });
  await page.locator('[data-map="import"]').click();
  await expect(page.locator("#map-import")).toBeHidden();
  await expect(page.locator("#plan-canvas")).toHaveAttribute("data-terrain", "1");
  await expect.poll(async () => (await savedPlan(page))?.site?.geo?.source).toBe("qld-dem");
  let saved = await savedPlan(page);
  expect(saved.site.geo.source).toBe("qld-dem");
  const feature0 = saved.site.features[0].pts.map((p) => [...p]);
  const overlay = { x: saved.site.overlay.x, z: saved.site.overlay.z };
  await page.click("#undo-btn");
  saved = await savedPlan(page);
  expect(saved.site?.geo).toBeFalsy();
  await page.click("#redo-btn");
  saved = await savedPlan(page);
  expect(saved.site.geo.lat).toBeCloseTo(-27.4698, 4);
  await clickFromMenu(page, "#design-btn", "#place-btn");
  await expect(page.locator("#place-panel")).toBeVisible();
  const beforeX = Number(await page.locator("#plan-canvas").getAttribute("data-house-x"));
  await page.locator("#place-x").fill(String(beforeX + 2));
  await page.locator("#place-x").press("Tab");
  await page.waitForTimeout(350);
  saved = await savedPlan(page);
  expect(saved.site.features[0].pts).toEqual(feature0);
  expect(saved.site.overlay.x).toBe(overlay.x);
  expect(saved.site.overlay.z).toBe(overlay.z);
  await page.click('[data-view="plan"]');
  await page.locator("#plan-tilt-btn").click();
  await page.waitForTimeout(400);
  await expect(page.locator("#plan-extrude-canvas")).toHaveAttribute("data-map-boundaries", "1");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("a short Google Maps link asks for the full URL and leaves the plan unchanged", async ({ page }) => {
  const errors = watch(page);
  await mockMapRoutes(page);
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator('[data-setup="skip"]').click();
  const before = await page.evaluate(() => localStorage.getItem("neeky-home-designer-v2"));
  await clickFromMenu(page, "#design-btn", "#terrain-btn");
  await page.locator("#terrain-map").click();
  await page.locator("#map-location").fill("https://maps.app.goo.gl/abcd");
  await page.locator('[data-map="search"]').click();
  await expect(page.locator("#map-error")).toContainText("full URL or the coordinates");
  await page.locator('[data-map="cancel"]').click();
  expect(await page.evaluate(() => localStorage.getItem("neeky-home-designer-v2"))).toBe(before);
  expect(errors, errors.join("\n")).toEqual([]);
});
