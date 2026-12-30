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

async function canvasGeometry(page) {
  return page.locator("#plan-canvas").evaluate((el) => {
    const box = el.getBoundingClientRect();
    return {
      x: box.x,
      y: box.y,
      w: box.width,
      h: box.height,
      camX: Number(el.dataset.camX),
      camZ: Number(el.dataset.camZ),
      zoom: Number(el.dataset.zoom),
    };
  });
}

async function waitForPlanGeometry(page) {
  let previous = "";
  await expect
    .poll(async () => {
      const geo = await canvasGeometry(page);
      const key = `${geo.x},${geo.y},${geo.w},${geo.h},${geo.camX},${geo.camZ},${geo.zoom}`;
      const stable = key === previous && geo.w > 2 && geo.h > 2 && geo.zoom > 0;
      previous = key;
      return stable;
    })
    .toBe(true);
}

async function planPoint(page, x, z) {
  await waitForPlanGeometry(page);
  const geo = await canvasGeometry(page);
  return {
    x: geo.x + geo.w / 2 + (x - geo.camX) * geo.zoom,
    y: geo.y + geo.h / 2 - (z - geo.camZ) * geo.zoom,
  };
}

async function clickPlan(page, x, z) {
  const point = await planPoint(page, x, z);
  await page.mouse.click(point.x, point.y);
}

async function expectCover(page, cover) {
  await expect(page.locator("#inspector")).toBeVisible();
  await expect(page.locator('#inspector select[data-field="cover"]')).toHaveValue(cover);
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

  await clickPlan(page, 2.4, 1.5);
  await clickPlan(page, 11.4, 1.5);

  await page.click('.tool[data-tool="select"]');
  await expect(page.locator("#flooring-palette")).toBeHidden();
  await clickPlan(page, 11.4, 1.5);
  await expectCover(page, "slate");
  await clickPlan(page, 2.4, 1.5);
  await expectCover(page, "slate");

  await page.click('.tool[data-tool="flooring"]');
  await expect(page.locator("#flooring-palette")).toBeVisible();
  await page.click('#flooring-palette [data-cover="concrete"]');
  await clickPlan(page, 2.4, 1.5);
  await page.click('.tool[data-tool="select"]');
  await expect(page.locator("#flooring-palette")).toBeHidden();
  await clickPlan(page, 2.4, 1.5);
  await expectCover(page, "concrete");
  await clickPlan(page, 11.4, 1.5);
  await expectCover(page, "slate");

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
  await clickPlan(page, 2.4, 1.5);
  await expectCover(page, "concrete");
  await clickPlan(page, 11.4, 1.5);
  await expectCover(page, "slate");

  await clickFromMenu(page, "#design-btn", "#materials-btn");
  await expect(page.locator("#materials-result")).toContainText("Terrace Slate");
  expect(errors).toEqual([]);
});
