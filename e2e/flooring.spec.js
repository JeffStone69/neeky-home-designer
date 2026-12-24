import { expect, test } from "@playwright/test";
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

test("floor slabs, the flooring painter, and schema 7 persistence", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page);
  await page.click('[data-view="plan"]');

  await expect(page.locator('.tool[data-tool="floor"]')).toBeVisible();
  await expect(page.locator('.tool[data-tool="flooring"]')).toBeVisible();
  await page.click("#design-btn");
  await expect(page.locator("#floor-menu-btn")).toBeVisible();
  await expect(page.locator("#flooring-menu-btn")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.click('.tool[data-tool="floor"]');
  const a = await planPoint(page, 10.2, 0.6);
  const b = await planPoint(page, 12.6, 2.4);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();

  await page.click('.tool[data-tool="flooring"]');
  await expect(page.locator("#flooring-palette")).toBeVisible();
  await expect(page.locator('#flooring-palette [data-cover="slate"]')).toBeVisible();
  await page.click('#flooring-palette [data-cover="slate"]');

  const room = await planPoint(page, 2.4, 1.5);
  await page.mouse.click(room.x, room.y);
  const slab = await planPoint(page, 11.4, 1.5);
  await page.mouse.click(slab.x, slab.y);

  await page.click('.tool[data-tool="select"]');
  await page.mouse.click(slab.x, slab.y);
  await expect(page.locator('#inspector select[data-field="cover"]')).toHaveValue("slate");
  await page.mouse.click(room.x, room.y);
  await expect(page.locator('#inspector select[data-field="cover"]')).toHaveValue("slate");

  await page.click('.tool[data-tool="flooring"]');
  await page.click('#flooring-palette [data-cover="concrete"]');
  await page.mouse.click(room.x, room.y);
  await page.click('.tool[data-tool="select"]');
  await page.mouse.click(room.x, room.y);
  await expect(page.locator('#inspector select[data-field="cover"]')).toHaveValue("concrete");
  await page.mouse.click(slab.x, slab.y);
  await expect(page.locator('#inspector select[data-field="cover"]')).toHaveValue("slate");

  await page.click('[data-view="model"]');
  await page.waitForTimeout(400);
  await page.click('[data-view="plan"]');

  await page.waitForTimeout(400);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("neeky-home-designer-v2")));
  expect(saved.version).toBe(7);
  expect(saved.floors?.length).toBe(1);
  expect(saved.floors[0].cover).toBe("slate");
  expect(saved.rooms.some((roomRow) => roomRow.cover === "concrete")).toBe(true);

  await page.reload({ waitUntil: "networkidle" });
  await page.locator("#plan-canvas").waitFor();
  const again = await page.evaluate(() => JSON.parse(localStorage.getItem("neeky-home-designer-v2")));
  expect(again.floors[0].cover).toBe("slate");
  expect(again.rooms.some((roomRow) => roomRow.cover === "concrete")).toBe(true);
  await page.click('[data-view="plan"]');
  await page.click('.tool[data-tool="select"]');
  const roomAgain = await planPoint(page, 2.4, 1.5);
  await page.mouse.click(roomAgain.x, roomAgain.y);
  await expect(page.locator('#inspector select[data-field="cover"]')).toHaveValue("concrete");
  const slabAgain = await planPoint(page, 11.4, 1.5);
  await page.mouse.click(slabAgain.x, slabAgain.y);
  await expect(page.locator('#inspector select[data-field="cover"]')).toHaveValue("slate");

  await clickFromMenu(page, "#design-btn", "#materials-btn");
  await expect(page.locator("#materials-result")).toContainText("Terrace Slate");
  expect(errors).toEqual([]);
});
