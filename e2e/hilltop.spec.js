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

async function openHilltop(page) {
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator('[data-setup="skip"]').click();
  await page.click("#file-btn");
  await page.locator('[data-f="hilltop"]').click();
  await expect(page.locator("#status")).toContainText("Hilltop Off-Grid Retreat");
  await expect(page.locator("#status")).toContainText("4 rooms");
}

test("the hilltop retreat loads, saves, and renders in 3D", async ({ page }) => {
  const errors = watch(page);
  await openHilltop(page);

  await clickFromMenu(page, "#design-btn", "#solar-btn");
  await expect(page.locator("#solar-result")).toContainText("38 panels");
  await expect(page.locator("#solar-result")).toContainText("16.72 kW");
  await expect(page.locator("#solar-result")).toContainText("36.00 kWh nominal");

  await clickFromMenu(page, "#design-btn", "#plumbing-btn");
  await expect(page.locator("#plumbing-result")).toContainText("Tanks 2");
  await expect(page.locator("#plumbing-result")).toContainText("Stormwater");

  await clickFromMenu(page, "#design-btn", "#electrical-btn");
  await expect(page.locator("#electrical-result")).toContainText("EV points 1");
  await expect(page.locator("#electrical-result")).toContainText("Data cable");

  await page.click('[data-view="plan"]');
  await expect(page.locator("#plan-rail")).toBeVisible();
  await page.click('[data-view="model"]');
  const view = page.locator("#view-canvas");
  await expect(view).toHaveAttribute("data-tone-mapping", "ACESFilmic");
  await expect(page.locator("#layer-rail")).toBeVisible();
  await expect.poll(async () => Number(await view.getAttribute("data-triangles"))).toBeGreaterThan(2000);

  await page.click('[data-layer-preset="cutaway"]');
  await expect(page.locator('[data-layer-preset="cutaway"]')).toHaveAttribute("aria-pressed", "true");
  const cut = JSON.parse((await view.getAttribute("data-layer-probe")) || "{}");
  expect(cut.roof.visible).toBe(false);
  expect(cut.services.visible).toBe(true);

  await page.click('[data-layer-preset="xray"]');
  const xray = JSON.parse((await view.getAttribute("data-layer-probe")) || "{}");
  expect(xray.roof.mode).toBe("ghost");
  expect(xray.services.opacity).toBe(1);

  await clickFromMenu(page, "#design-btn", "#sun-btn");
  await page.locator('#sun-form input[name="time"]').fill("10:00");
  await expect(page.locator("#sun-result")).toContainText("Altitude");

  await page.click("#file-btn");
  const savePromise = page.waitForEvent("download");
  await page.locator('[data-f="save"]').click();
  const saved = JSON.parse(fs.readFileSync(await (await savePromise).path(), "utf8"));
  expect(saved.version).toBe(7);
  expect(saved.title).toBe("Hilltop Off-Grid Retreat");
  expect(saved.site.sections.length).toBeGreaterThanOrEqual(6);
  expect(saved.basement.bays).toBe(2);
  expect(saved.power.includeEv).toBe(true);
  expect(saved.plumbing.fixtures.filter((item) => item.kind === "tank").length).toBe(2);
  expect(saved.mep.nodes.length).toBeGreaterThan(8);
  expect(saved.layers3d).toBeUndefined();

  await page.setInputFiles("#file-in", {
    name: "hilltop-roundtrip.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(saved)),
  });
  await expect(page.locator("#status")).toContainText("Hilltop Off-Grid Retreat");
  await expect(page.locator("#status")).toContainText("4 rooms");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("the setup wizard lists the hilltop retreat", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/", { waitUntil: "networkidle" });
  const wizard = page.locator("#setup-wizard");
  await expect(wizard).toBeVisible();
  await expect(wizard).toContainText("1 Build");
  await page.locator('[data-layout="template"]').click();
  await expect(wizard).toContainText("Hilltop");
  await page.locator('[data-template="hilltop"]').click();
  await page.locator('[data-setup="next"]').click();
  await expect(wizard).toContainText("2 Site");
  await page.locator('[data-setup="next"]').click();
  await expect(wizard).toContainText("3 Preview");
  await page.locator('[data-setup="commit"]').click();
  await expect(wizard).toBeHidden();
  await expect(page.locator("#status")).toContainText("Hilltop Off-Grid Retreat");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("neeky-home-designer-v2")));
  expect(saved.version).toBe(7);
  expect(saved.site.sections.length).toBeGreaterThanOrEqual(6);
  expect(saved.basement.ramp).toBe("west");
  expect(errors, errors.join("\n")).toEqual([]);
});
