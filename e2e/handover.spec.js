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

test("barriers, finishes, trim, and HVAC show on the plan, in 3D, and in Materials", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page);
  await page.click('[data-view="plan"]');
  await page.waitForTimeout(80);

  const wrap = page.locator("#barrier-btn");
  await expect(wrap).toHaveAttribute("aria-pressed", "false");
  await clickFromMenu(page, "#view-btn", "#barrier-btn");
  await expect(wrap).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#status")).toContainText("barriers");
  await page.click('[data-view="model"]');
  await page.waitForTimeout(400);

  await page.click('[data-view="plan"]');
  const bath = await planPoint(page, 4, 1.5);
  await page.click('[data-tool="select"]');
  await page.mouse.click(bath.x, bath.y);
  if (await page.locator('[data-field="cover"]').count()) {
    await page.locator('[data-field="cover"]').selectOption("tiles");
  }

  await page.click("#furnish-btn");
  await page.locator('[data-furn-cat="hvac"]').click();
  await page.locator('[data-furn="exhaust"]').click();
  const fanAt = await planPoint(page, 4, 1.5);
  await page.mouse.click(fanAt.x, fanAt.y);
  await page.locator('[data-furn="split"]').click();
  const splitAt = await planPoint(page, 6.5, 1.5);
  await page.mouse.click(splitAt.x, splitAt.y);

  await clickFromMenu(page, "#design-btn", "#materials-btn");
  const materials = page.locator("#materials-result");
  await expect(materials).toContainText("Wall wrap");
  await expect(materials).toContainText("Roof sarking");
  await expect(materials).toContainText("Wet-area membrane");
  await expect(materials).toContainText("Ceiling");
  await expect(materials).toContainText("Ceramic Tile");
  await expect(materials).toContainText("Joists");
  await expect(materials).toContainText("Lintels");
  await expect(materials).toContainText("Skirting");
  await expect(materials).toContainText("HVAC");
  await expect(materials).toContainText("Exhaust fan");

  await clickFromMenu(page, "#design-btn", "#electrical-btn");
  const electrical = page.locator("#electrical-result");
  await expect(electrical).toContainText("HVAC");
  await expect(electrical).toContainText("Split-system indoor");

  await expect
    .poll(async () => {
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("neeky-home-designer-v2")));
      return (saved.furniture || []).some((piece) => piece.type === "exhaust" || piece.type === "split");
    })
    .toBe(true);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("neeky-home-designer-v2")));
  expect(saved.version).toBe(7);
  expect(saved.showBarriers).toBeUndefined();
  expect(errors, errors.join("\n")).toEqual([]);
});
