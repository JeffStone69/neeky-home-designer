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

test("the services plan shows AU compliance checks, clearance overlays, and schema 7 defaults", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator('[data-setup="skip"]').click();
  await page.click("#file-btn");
  await page.locator('[data-f="services"]').click();
  await expect(page.locator("#status")).toContainText("Services demonstration");

  await page.click('[data-view="plan"]');
  await clickFromMenu(page, "#design-btn", "#electrical-btn");
  const electrical = page.locator("#electrical-result");
  await expect(electrical).toContainText("Australian standards design aid");
  await expect(electrical).toContainText("AS/NZS 3000");
  await expect(electrical).toContainText("AS 3786 / QLD");
  await expect(electrical).toContainText("E-DATA");
  await expect(page.locator("#electrical-result .fit-warn").first()).toBeVisible();

  const canvas = page.locator("#plan-canvas");
  await expect(canvas).toBeVisible();
  const overlayInk = await canvas.evaluate((el) => {
    const ctx = el.getContext("2d");
    const { width, height } = el;
    const data = ctx.getImageData(0, 0, width, height).data;
    let tinted = 0;
    for (let i = 0; i < data.length; i += 16) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      if (b > r + 8 && b > g) tinted += 1;
    }
    return tinted;
  });
  expect(overlayInk).toBeGreaterThan(20);

  await page.locator('#electrical-form input[name="showLayer"]').uncheck();
  await page.locator('#electrical-form input[name="showLayer"]').check();

  const board = await planPoint(page, 0.85, 1.15);
  await page.mouse.click(board.x, board.y);
  await expect(page.locator(".insp-kicker")).toHaveText("Switchboard");
  await expect(page.locator('[data-field="mountH"]')).toHaveValue("1.40");

  await page.click("#furnish-btn");
  await page.locator('[data-furn-cat="smart"]').click();
  await page.locator('[data-furn="thermostat"]').click();
  const spot = await planPoint(page, 2.2, 1.4);
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator(".insp-kicker")).toHaveText("Thermostat");

  await page.click("#file-btn");
  const savePromise = page.waitForEvent("download");
  await page.locator('[data-f="save"]').click();
  const saved = JSON.parse(fs.readFileSync(await (await savePromise).path(), "utf8"));
  expect(saved.version).toBe(7);
  expect(saved.electrical.fittings.every((fitting) => fitting.mountH == null)).toBe(true);
  expect(saved.furniture.some((piece) => piece.type === "thermostat")).toBe(true);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("an older schema 7 fitting without mountH still opens and uses the AU default height", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator('[data-setup="skip"]').click();
  const older = {
    app: "neeky-home-designer",
    version: 7,
    title: "Older seven fittings",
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
    name: "older-schema-7-mount.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(older)),
  });
  await expect(page.locator("#status")).toContainText("Older seven fittings");
  await page.click('[data-view="plan"]');
  const gpo = await planPoint(page, 1, 1);
  await page.mouse.click(gpo.x, gpo.y);
  await expect(page.locator(".insp-kicker")).toHaveText("Power point");
  await expect(page.locator('[data-field="mountH"]')).toHaveValue("0.30");
  await clickFromMenu(page, "#design-btn", "#electrical-btn");
  await expect(page.locator("#electrical-result")).toContainText("Australian standards design aid");
  await page.click("#file-btn");
  const savePromise = page.waitForEvent("download");
  await page.locator('[data-f="save"]').click();
  const saved = JSON.parse(fs.readFileSync(await (await savePromise).path(), "utf8"));
  expect(saved.version).toBe(7);
  expect(saved.electrical.fittings[0].mountH).toBeUndefined();
  expect(errors, errors.join("\n")).toEqual([]);
});
