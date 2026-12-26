import { expect, test } from "@playwright/test";
import fs from "node:fs";
import { clickFromMenu, openFileMenu, waitForView3d } from "./ui.js";

function watch(page) {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

async function openStudio(page) {
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator('[data-setup="skip"]').click();
  await page.locator("#plan-canvas").waitFor();
}

async function openGenerate(page) {
  await clickFromMenu(page, "#design-btn", "#gen-btn");
  await expect(page.locator("#gen-form")).toBeVisible();
}

async function savedPlan(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem("neeky-home-designer-v2")));
}

const PRESETS = [
  { id: "studio", label: "Studio 45 m²", beds: "0", baths: "1", area: "45", kit: "open" },
  { id: "twoBed", label: "Two-bed 85 m²", beds: "2", baths: "1", area: "85", kit: "open" },
  { id: "family", label: "Family 160 m²", beds: "3", baths: "2", area: "160", kit: "open" },
];

test("preset chips fill the generate dialog and keep it open", async ({ page }) => {
  const errors = watch(page);
  await openStudio(page);
  const before = await savedPlan(page);
  const statusBefore = await page.locator("#status").innerText();
  await openGenerate(page);

  for (const preset of PRESETS) {
    await page.locator(`[data-preset="${preset.id}"]`).click();
    await expect(page.locator("#gen-form")).toBeVisible();
    await expect(page.locator("#popover")).toBeVisible();
    await expect(page.locator(`[data-preset="${preset.id}"]`)).toHaveClass(/active/);
    await expect(page.locator(`[data-preset="${preset.id}"]`)).toHaveAttribute("aria-pressed", "true");
    for (const other of PRESETS.filter((item) => item.id !== preset.id)) {
      await expect(page.locator(`[data-preset="${other.id}"]`)).not.toHaveClass(/active/);
      await expect(page.locator(`[data-preset="${other.id}"]`)).toHaveAttribute("aria-pressed", "false");
    }
    await expect(page.locator(`[data-beds="${preset.beds}"]`)).toHaveClass(/active/);
    await expect(page.locator(`[data-baths="${preset.baths}"]`)).toHaveClass(/active/);
    await expect(page.locator(`[data-area="${preset.area}"]`)).toHaveClass(/active/);
    await expect(page.locator(`[data-kit="${preset.kit}"]`)).toHaveClass(/active/);
    expect(await savedPlan(page)).toEqual(before);
    await expect(page.locator("#status")).toHaveText(statusBefore);
  }

  expect(errors, errors.join("\n")).toEqual([]);
});

test("Generate plan uses the preset values after later option edits", async ({ page }) => {
  const errors = watch(page);
  await openStudio(page);
  await openGenerate(page);

  await page.locator('[data-preset="twoBed"]').click();
  await expect(page.locator("#gen-form")).toBeVisible();
  await expect(page.locator('[data-preset="twoBed"]')).toHaveAttribute("aria-pressed", "true");
  await page.locator('[data-baths="2"]').click();
  await expect(page.locator('[data-baths="2"]')).toHaveClass(/active/);
  await expect(page.locator('[data-beds="2"]')).toHaveClass(/active/);
  await page.locator('#gen-form button[type="submit"]').click();

  await expect(page.locator("#gen-form")).toHaveCount(0);
  await expect(page.locator("#popover")).toBeHidden();
  await expect(page.locator("#status")).toContainText("rooms");

  const saved = await savedPlan(page);
  expect(saved.version).toBe(7);
  const names = (saved.rooms || []).map((room) => room.name);
  expect(names).toContain("Bedroom 1");
  expect(names).toContain("Bedroom 2");
  expect(names).toContain("Ensuite");
  expect(names).not.toContain("Bedroom 3");
  await expect(page.locator("#status")).toContainText("rooms");
  await expect(page.locator("#plan-canvas")).toBeVisible();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("library generate uses the chosen options and seed, then generate again changes the plan", async ({ page }) => {
  const errors = watch(page);
  await openStudio(page);
  await openGenerate(page);

  await page.locator('[data-beds="2"]').click();
  await page.locator('[data-baths="1"]').click();
  await page.locator('[data-wet="shower"]').click();
  await page.locator('[data-laundry="separate"]').click();
  await page.locator('[data-kit="open"]').click();
  await page.locator("#gen-seed").fill("4242");
  await page.locator('#gen-form button[type="submit"]').click();

  await expect(page.locator("#gen-form")).toHaveCount(0);
  await expect(page.locator("#plan-canvas")).toBeVisible();
  await expect(page.locator("#status")).toContainText("rooms");
  await expect(page.locator("#status")).toContainText("seed 4242");

  const first = await savedPlan(page);
  expect(first.version).toBe(7);
  const firstNames = (first.rooms || []).map((room) => room.name);
  expect(firstNames).toContain("Bedroom 1");
  expect(firstNames).toContain("Bedroom 2");
  expect(firstNames).toContain("Shower");
  expect(firstNames).toContain("Laundry");
  expect(firstNames).not.toContain("Bedroom 3");
  expect(first.walls.length).toBeGreaterThan(4);

  await openGenerate(page);
  await page.locator('[data-beds="2"]').click();
  await page.locator('[data-baths="1"]').click();
  await page.locator("#gen-seed").fill("4242");
  await page.locator("#gen-again").click();
  await expect(page.locator("#gen-form")).toHaveCount(0);
  await expect(page.locator("#plan-canvas")).toBeVisible();
  const second = await savedPlan(page);
  expect(second.walls).not.toEqual(first.walls);
  await expect(page.locator("#status")).toContainText("seed ");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("three generated plans render in 2D and 3D top view and survive save and reload", async ({ page }) => {
  const errors = watch(page);
  await openStudio(page);
  const variants = [
    { beds: "1", baths: "1", wet: "shower", laundry: "combined", kit: "open", seed: "1101", rooms: ["Bedroom 1", "Shower"] },
    { beds: "2", baths: "2", wet: "bath", laundry: "separate", kit: "separate", seed: "2202", rooms: ["Bedroom 1", "Bedroom 2", "Bath", "Ensuite", "Laundry"] },
    { beds: "3", baths: "2", wet: "shower", laundry: "combined", kit: "open", seed: "3303", rooms: ["Bedroom 1", "Bedroom 2", "Bedroom 3", "Shower", "Ensuite"] },
  ];

  for (const variant of variants) {
    await openGenerate(page);
    await page.locator(`[data-beds="${variant.beds}"]`).click();
    await page.locator(`[data-baths="${variant.baths}"]`).click();
    await page.locator(`[data-wet="${variant.wet}"]`).click();
    await page.locator(`[data-laundry="${variant.laundry}"]`).click();
    await page.locator(`[data-kit="${variant.kit}"]`).click();
    await page.locator("#gen-seed").fill(variant.seed);
    await page.locator('#gen-form button[type="submit"]').click();
    await expect(page.locator("#gen-form")).toHaveCount(0);
    await expect(page.locator("#plan-canvas")).toBeVisible();
    await expect(page.locator("#status")).toContainText("rooms");
    await expect(page.locator("#status")).toContainText(`seed ${variant.seed}`);

    const generated = await savedPlan(page);
    expect(generated.version).toBe(7);
    const names = (generated.rooms || []).map((room) => room.name);
    for (const room of variant.rooms) expect(names).toContain(room);
    expect(generated.walls.length).toBeGreaterThan(4);

    await page.getByRole("button", { name: "Plan", exact: true }).click();
    await expect(page.locator("#plan-canvas")).toBeVisible();

    await page.click('[data-view="top"]');
    const view = await waitForView3d(page);
    await expect(view).toBeVisible();
    await expect.poll(async () => Number(await view.getAttribute("data-draw-calls"))).toBeGreaterThan(0);

    await openFileMenu(page);
    const downloadPromise = page.waitForEvent("download");
    await page.locator('#file-menu [data-f="save"]').click();
    const saved = JSON.parse(fs.readFileSync(await (await downloadPromise).path(), "utf8"));
    expect(saved.version).toBe(7);
    expect(saved.app).toBe("neeky-home-designer");

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("#setup-wizard")).toBeHidden();
    await page.locator("#plan-canvas").waitFor();
    const restored = await savedPlan(page);
    expect(restored.version).toBe(7);
    expect(await page.evaluate(() => localStorage.getItem("neeky-home-designer-v2") != null)).toBe(true);
    expect((restored.rooms || []).map((room) => room.name)).toEqual(names);
    await expect(page.locator("#status")).toContainText("rooms");
  }

  expect(errors, errors.join("\n")).toEqual([]);
});

test("Generate plan keeps the active terrain and water table", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator('[data-terrain-preset="coastal"]').click();
  await page.locator('[data-setup="next"]').click();
  await page.locator('[data-setup="next"]').click();
  await page.locator('[data-setup="commit"]').click();
  await expect(page.locator("#setup-wizard")).toBeHidden();
  const before = await savedPlan(page);
  expect(before.site.terrain.heights.length).toBeGreaterThan(4);
  expect(typeof before.site.water).toBe("number");
  await openGenerate(page);
  await page.locator('[data-preset="studio"]').click();
  await page.locator('#gen-form button[type="submit"]').click();
  await expect(page.locator("#gen-form")).toHaveCount(0);
  const saved = await savedPlan(page);
  expect(saved.site.terrain.heights.length).toBe(before.site.terrain.heights.length);
  expect(saved.site.water).toBe(before.site.water);
  expect(errors, errors.join("\n")).toEqual([]);
});
