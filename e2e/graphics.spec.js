import { expect, test } from "@playwright/test";

function watch(page) {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

async function openPlan(page, path) {
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator("#plan-canvas").waitFor();
  await page.setInputFiles("#file-in", path);
  await expect(page.locator("#status")).toContainText("4 rooms");
  await expect(page.locator("#toast")).toBeHidden();
}

test("3D daylight view keeps ACES tone mapping and a smooth PBR frame", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page, "plans/belli-park-6x9-plan.json");
  await page.click('[data-view="model"]');
  const view = page.locator("#view-canvas");
  await expect(view).toHaveAttribute("data-tone-mapping", "ACESFilmic");
  await expect(view).toHaveAttribute("data-color-space", "srgb");
  await expect(view).toHaveAttribute("data-exposure", "1.05");
  await expect.poll(async () => Number(await view.getAttribute("data-draw-calls"))).toBeGreaterThan(10);
  const calls = Number(await view.getAttribute("data-draw-calls"));
  const triangles = Number(await view.getAttribute("data-triangles"));
  expect(calls).toBeLessThan(400);
  expect(triangles).toBeGreaterThan(1000);
  expect(triangles).toBeLessThan(20000);
  await page.click('[data-view="split"]');
  await page.click('[data-view="plan"]');
  await page.click('[data-view="model"]');
  await expect.poll(async () => Number(await view.getAttribute("data-draw-calls"))).toBeGreaterThan(10);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("services 3D view draws shaded MEP without console errors", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page, "plans/services-demo.json");
  await page.click('[data-view="model"]');
  const view = page.locator("#view-canvas");
  await expect(view).toHaveAttribute("data-tone-mapping", "ACESFilmic");
  await expect.poll(async () => Number(await view.getAttribute("data-triangles"))).toBeGreaterThan(2000);
  const triangles = Number(await view.getAttribute("data-triangles"));
  expect(triangles).toBeLessThan(40000);
  expect(errors, errors.join("\n")).toEqual([]);
});
