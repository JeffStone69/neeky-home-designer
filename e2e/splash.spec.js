import { expect, test } from "@playwright/test";

function watch(page) {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

async function openSplash(page, path = "/?splash=1") {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  const splash = page.locator("#neeky-splash");
  await expect(splash).toBeVisible();
  return splash;
}

async function skipIntro(page) {
  const skip = page.locator("#splash-skip");
  if (await skip.isVisible()) await skip.click();
  await expect(page.locator("#splash-panel")).toHaveAttribute("aria-hidden", "false");
}

test("the splash intro plays muted and can be skipped by click or keyboard", async ({ page }) => {
  const errors = watch(page);
  const splash = await openSplash(page);
  await expect(splash).toHaveAttribute("role", "dialog");
  await expect(splash).toHaveAttribute("aria-modal", "true");
  await expect(page.locator("#splash-video")).toHaveJSProperty("muted", true);
  await expect(page.locator("#splash-sound")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#splash-skip")).toBeVisible();
  await expect(page.locator("#splash-panel")).toHaveAttribute("aria-hidden", "true");
  await expect.poll(async () => page.locator("#splash-video").evaluate((el) => el.readyState)).toBeGreaterThan(1);

  await page.locator("#splash-sound").click();
  await expect(page.locator("#splash-sound")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#splash-video")).toHaveJSProperty("muted", false);
  await page.locator("#splash-sound").click();
  await expect(page.locator("#splash-video")).toHaveJSProperty("muted", true);

  await page.locator("#neeky-splash").click({ position: { x: 900, y: 400 } });
  await expect(page.locator("#splash-panel")).toHaveAttribute("aria-hidden", "false");
  await expect(page.locator('[data-splash="start-wizard"]')).toBeVisible();
  await expect(page.locator('[data-splash="import-plans"]')).toBeVisible();
  await expect(page.locator('[data-splash="import-recent"]')).toBeVisible();
  await expect(page.locator('[data-splash="continue"]')).toBeVisible();
  await expect(page.locator('[data-splash="reset"]')).toBeVisible();
  await expect(page.locator('[data-splash="settings"]')).toBeVisible();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Escape skips the intro and the menu is keyboard reachable", async ({ page }) => {
  const errors = watch(page);
  await openSplash(page);
  await page.keyboard.press("Escape");
  await expect(page.locator("#splash-panel")).toHaveAttribute("aria-hidden", "false");
  await expect(page.locator('[data-splash="start-wizard"]')).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator('[data-splash="import-plans"]')).toBeFocused();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Continue dismisses the splash into the workspace", async ({ page }) => {
  const errors = watch(page);
  await openSplash(page);
  await skipIntro(page);
  await page.locator('[data-splash="continue"]').click();
  await expect(page.locator("#neeky-splash")).toHaveCount(0);
  await expect(page.locator("#plan-canvas")).toBeVisible();
  await expect(page.locator("#setup-wizard")).toBeHidden();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Start Wizard opens the setup wizard from the splash menu", async ({ page }) => {
  const errors = watch(page);
  await openSplash(page);
  await skipIntro(page);
  await page.locator('[data-splash="start-wizard"]').click();
  await expect(page.locator("#neeky-splash")).toHaveCount(0);
  await expect(page.locator("#setup-wizard")).toBeVisible();
  await expect(page.locator("#setup-title")).toHaveText("Setup Wizard");
  await page.locator('[data-setup="skip"]').click();
  await expect(page.locator("#setup-wizard")).toBeHidden();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Import Plans loads an existing NHD JSON project from the splash", async ({ page }) => {
  const errors = watch(page);
  await openSplash(page);
  await skipIntro(page);
  const chooserPromise = page.waitForEvent("filechooser");
  await page.locator('[data-splash="import-plans"]').click();
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name: "ridge-plan.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        app: "neeky-home-designer",
        version: 7,
        title: "Imported ridge",
        walls: [
          { a: [0, 0], b: [5, 0] },
          { a: [5, 0], b: [5, 4] },
          { a: [5, 4], b: [0, 4] },
          { a: [0, 4], b: [0, 0] },
        ],
        openings: [],
        rooms: [{ name: "Studio", labelAt: [2.5, 2] }],
        site: {
          grade: 0,
          fall: "south",
          clearance: 0.45,
          access: "north",
          foundation: "stumps",
          water: -0.5,
          terrain: {
            x: -2,
            z: -2,
            cell: 1,
            cols: 2,
            rows: 2,
            heights: [0, 0.2, 0.4, 0.1, 0.3, 0.5, 0.2, 0.4, 0.6],
          },
        },
      }),
    ),
  });
  await expect(page.locator("#neeky-splash")).toHaveCount(0);
  await expect(page.locator("#setup-wizard")).toBeHidden();
  await expect(page.locator("#status")).toContainText("1 rooms");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("neeky-home-designer-v2")));
  expect(saved.title).toBe("Imported ridge");
  expect(saved.site.terrain.heights.length).toBe(9);
  expect(saved.site.water).toBe(-0.5);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Import Recent Project loads the saved browser plan", async ({ page }) => {
  const errors = watch(page);
  await page.addInitScript(() => {
    localStorage.setItem(
      "neeky-home-designer-v2",
      JSON.stringify({
        app: "neeky-home-designer",
        version: 7,
        title: "Recent",
        walls: [
          { a: [0, 0], b: [4, 0] },
          { a: [4, 0], b: [4, 3] },
          { a: [4, 3], b: [0, 3] },
          { a: [0, 3], b: [0, 0] },
        ],
        openings: [],
        rooms: [{ name: "Room", labelAt: [2, 1.5] }],
      }),
    );
  });
  await openSplash(page);
  await skipIntro(page);
  await page.locator('[data-splash="import-recent"]').click();
  await expect(page.locator("#neeky-splash")).toHaveCount(0);
  await expect(page.locator("#status")).toContainText("1 rooms");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Reset asks before restoring the Family starter plan", async ({ page }) => {
  const errors = watch(page);
  await page.addInitScript(() => {
    localStorage.setItem(
      "neeky-home-designer-v2",
      JSON.stringify({
        app: "neeky-home-designer",
        version: 7,
        title: "Keep",
        walls: [
          { a: [0, 0], b: [5, 0] },
          { a: [5, 0], b: [5, 4] },
          { a: [5, 4], b: [0, 4] },
          { a: [0, 4], b: [0, 0] },
        ],
        openings: [],
        rooms: [{ name: "Room", labelAt: [2.5, 2] }],
      }),
    );
  });
  await openSplash(page);
  await skipIntro(page);
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.locator('[data-splash="reset"]').click();
  await expect(page.locator("#neeky-splash")).toBeVisible();
  await expect(page.locator("#splash-status")).toContainText("Reset cancelled");
  page.once("dialog", (dialog) => dialog.accept());
  await page.locator('[data-splash="reset"]').click();
  await expect(page.locator("#neeky-splash")).toHaveCount(0);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("neeky-home-designer-v2")));
  expect(saved.version).toBe(7);
  expect(saved.walls.length).toBeGreaterThan(4);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Settings opens the Design menu", async ({ page }) => {
  const errors = watch(page);
  await openSplash(page);
  await skipIntro(page);
  await page.locator('[data-splash="settings"]').click();
  await expect(page.locator("#neeky-splash")).toHaveCount(0);
  await expect(page.locator("#design-menu")).toBeVisible();
  await expect(page.locator("#solar-btn")).toBeVisible();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Don't show intro on startup skips the splash on the next visit", async ({ page }) => {
  const errors = watch(page);
  await openSplash(page);
  await skipIntro(page);
  await page.locator("#splash-skip-startup").check();
  await page.locator('[data-splash="continue"]').click();
  await expect(page.locator("#neeky-splash")).toHaveCount(0);
  const pref = await page.evaluate(() => JSON.parse(localStorage.getItem("neeky-home-designer-intro")));
  expect(pref.skip).toBe(true);
  await page.goto("/?splash=pref", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#neeky-splash")).toHaveCount(0);
  await page.click("#file-btn");
  await page.locator('[data-f="intro"]').click();
  await expect(page.locator("#neeky-splash")).toBeVisible();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("the single-file build falls back to the dusk poster when the video is missing", async ({ page }) => {
  const errors = watch(page);
  await page.route("**/assets/neeky-splashscreen-intro-v3.*", (route) => route.abort());
  await openSplash(page, "/Neeky.html?splash=1");
  await expect(page.locator("#neeky-splash")).toHaveClass(/fallback/);
  await expect(page.locator("#splash-panel")).toHaveAttribute("aria-hidden", "false");
  await expect(page.locator(".splash-poster")).toBeVisible();
  const poster = await page.locator("#splash-video").getAttribute("poster");
  expect(poster.startsWith("data:image/jpeg")).toBeTruthy();
  await page.locator('[data-splash="continue"]').click();
  await expect(page.locator("#plan-canvas")).toBeVisible();
  expect(errors.filter((text) => !/Failed to load|net::ERR|MEDIA_ELEMENT/i.test(text)), errors.join("\n")).toEqual([]);
});
