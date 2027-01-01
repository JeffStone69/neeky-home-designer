import { expect, test } from "@playwright/test";

function watch(page) {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

async function skipWizard(page) {
  await page.goto("/", { waitUntil: "networkidle" });
  const wizard = page.locator("#setup-wizard");
  if (await wizard.isVisible()) await page.locator('[data-setup="skip"]').click();
  await expect(wizard).toBeHidden();
  await page.locator("#plan-canvas").waitFor();
}

async function canvasProbe(locator) {
  return locator.evaluate((el) => ({
    ready: el.dataset.extrudeReady,
    yaw: Number(el.dataset.yaw),
    polar: Number(el.dataset.polar),
    distance: Number(el.dataset.distance),
    targetX: Number(el.dataset.targetX),
    targetZ: Number(el.dataset.targetZ),
    sync: el.dataset.sync || "",
    draws: Number(el.dataset.drawCalls),
    labels: Number(el.dataset.labels),
    walls: Number(el.dataset.walls),
    terrain: el.dataset.terrain,
  }));
}

async function drag(page, locator, dx, dy, button = "left") {
  const box = await locator.boundingBox();
  const x = box.x + box.width * 0.55;
  const y = box.y + box.height * 0.5;
  await page.mouse.move(x, y);
  await page.mouse.down({ button });
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up({ button });
}

test("setup wizard step 3 shows an interactive 3D preview on terrain", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/", { waitUntil: "networkidle" });
  const wizard = page.locator("#setup-wizard");
  await expect(wizard).toBeVisible();
  await expect(wizard).toContainText("1 Build");
  await page.locator('[data-setup="next"]').click();
  await page.locator('[data-terrain-preset="hills"]').click();
  await page.locator('[data-setup="next"]').click();
  await expect(wizard).toContainText("3 Preview");
  const view = page.locator("#wizard-plan-3d");
  await expect(view).toBeVisible();
  await expect(page.locator('[data-preview-mode="3d"]')).toHaveClass(/active/);
  await expect.poll(async () => (await canvasProbe(view)).draws).toBeGreaterThan(4);
  const before = await canvasProbe(view);
  expect(before.walls).toBeGreaterThan(0);
  expect(before.labels).toBeGreaterThan(0);
  expect(before.terrain).toBe("1");

  await drag(page, view, 70, 28);
  await expect.poll(async () => Math.abs((await canvasProbe(view)).yaw - before.yaw)).toBeGreaterThan(0.04);

  const afterOrbit = await canvasProbe(view);
  await drag(page, view, 48, 0, "right");
  await expect
    .poll(async () => {
      const now = await canvasProbe(view);
      return Math.hypot(now.targetX - afterOrbit.targetX, now.targetZ - afterOrbit.targetZ);
    })
    .toBeGreaterThan(0.05);

  const afterPan = await canvasProbe(view);
  await view.hover();
  await page.mouse.wheel(0, -240);
  await expect.poll(async () => Math.abs((await canvasProbe(view)).distance - afterPan.distance)).toBeGreaterThan(0.05);

  const beforeNudge = await canvasProbe(view);
  await page.locator('[data-nudge="x+"]').click();
  await expect(page.locator("#wizard-plan-3d")).toBeVisible();
  await expect.poll(async () => (await canvasProbe(page.locator("#wizard-plan-3d"))).sync).not.toBe(beforeNudge.sync);

  await page.locator('[data-nudge="rot"]').click();
  await expect(page.locator("#wizard-plan-3d")).toBeVisible();
  await page.locator('[data-layout="template"]').click();
  await expect(page.locator("#wizard-plan-3d")).toBeVisible();
  await expect.poll(async () => (await canvasProbe(page.locator("#wizard-plan-3d"))).draws).toBeGreaterThan(4);

  await page.locator('[data-preview-mode="2d"]').click();
  await expect(page.locator("#wizard-plan-preview")).toBeVisible();
  await expect(page.locator("#wizard-plan-3d")).toBeHidden();
  await page.locator('[data-preview-mode="3d"]').click();
  await expect(page.locator("#wizard-plan-3d")).toBeVisible();
  await expect.poll(async () => (await canvasProbe(page.locator("#wizard-plan-3d"))).draws).toBeGreaterThan(4);

  await page.locator('[data-setup="back"]').click();
  await expect(wizard).toContainText("2 Site");
  await page.locator('[data-setup="next"]').click();
  await expect(page.locator("#wizard-plan-3d")).toBeVisible();
  await page.locator('[data-setup="skip"]').click();
  await expect(wizard).toBeHidden();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("the plan view can tilt into 3D and return to flat 2D editing", async ({ page }) => {
  const errors = watch(page);
  await skipWizard(page);
  await page.click('[data-view="plan"]');
  await expect(page.locator("#plan-tilt-btn")).toBeVisible();
  await page.click("#plan-tilt-btn");
  await expect(page.locator(".app")).toHaveAttribute("data-plan-extrude", "on");
  const view = page.locator("#plan-extrude-canvas");
  await expect(view).toBeVisible();
  await expect(page.locator("#plan-reset-2d")).toBeVisible();
  await expect.poll(async () => (await canvasProbe(view)).draws).toBeGreaterThan(4);
  const before = await canvasProbe(view);
  expect(before.walls).toBeGreaterThan(0);
  expect(before.labels).toBeGreaterThan(0);

  await drag(page, view, 80, 24);
  await expect.poll(async () => Math.abs((await canvasProbe(view)).yaw - before.yaw)).toBeGreaterThan(0.04);

  const afterOrbit = await canvasProbe(view);
  await drag(page, view, 40, 12, "right");
  await expect
    .poll(async () => {
      const now = await canvasProbe(view);
      return Math.hypot(now.targetX - afterOrbit.targetX, now.targetZ - afterOrbit.targetZ);
    })
    .toBeGreaterThan(0.04);

  const afterPan = await canvasProbe(view);
  await view.hover();
  await page.mouse.wheel(0, 220);
  await expect.poll(async () => Math.abs((await canvasProbe(view)).distance - afterPan.distance)).toBeGreaterThan(0.04);

  await page.click("#plan-reset-2d");
  await expect(page.locator(".app")).toHaveAttribute("data-plan-extrude", "off");
  await expect(view).toBeHidden();
  await expect(page.locator("#plan-canvas")).toBeVisible();

  await page.click('[data-tool="wall"]');
  const canvas = page.locator("#plan-canvas");
  const box = await canvas.boundingBox();
  await page.mouse.click(box.x + box.width * 0.35, box.y + box.height * 0.4);
  await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.4);
  await expect(page.locator("#status")).toContainText("Wall");

  await page.click("#plan-tilt-btn");
  await expect(view).toBeVisible();
  await page.keyboard.press("Escape");
  await page.click("#plan-tilt-btn");
  await expect(page.locator(".app")).toHaveAttribute("data-plan-extrude", "off");
  await page.click('[data-tool="select"]');
  expect(errors, errors.join("\n")).toEqual([]);
});
