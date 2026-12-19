import { expect, test } from "@playwright/test";
import { clickFromMenu } from "./ui.js";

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

test("the redesigned menubar groups actions and keeps drawing tools on the bar", async ({ page }) => {
  const errors = watch(page);
  await openStudio(page);

  const menubar = page.locator(".menubar");
  await expect(menubar).toHaveAttribute("role", "menubar");
  await expect(page.locator("#file-btn")).toBeVisible();
  await expect(page.locator("#export-btn")).toBeVisible();
  await expect(page.locator("#design-btn")).toBeVisible();
  await expect(page.locator("#view-btn")).toBeVisible();
  await expect(page.locator('[data-tool="wall"]')).toBeVisible();
  await expect(page.locator('[data-view="plan"]')).toBeVisible();
  await expect(page.locator("#furnish-btn")).toBeVisible();
  await expect(page.locator('[data-tool="stumps"]')).toBeVisible();
  await expect(page.locator("#undo-btn")).toBeVisible();
  await expect(page.locator("#solar-btn")).toBeHidden();
  await expect(page.locator("#framing-btn")).toBeHidden();

  await page.click("#design-btn");
  await expect(page.locator("#design-menu")).toBeVisible();
  await expect(page.locator("#design-btn")).toHaveAttribute("aria-expanded", "true");
  await page.locator("#solar-btn").click();
  await expect(page.locator("#design-menu")).toBeHidden();
  await expect(page.locator("#solar-form")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#popover")).toBeHidden();

  await clickFromMenu(page, "#view-btn", "#framing-btn");
  await expect(page.locator("#framing-btn")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#status")).toContainText("framing");

  await page.click("#export-btn");
  await expect(page.locator("#export-menu")).toBeVisible();
  await expect(page.locator('#export-menu [data-f="svg"][data-scale="50"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#export-menu")).toBeHidden();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("menubar menus open, move, and close from the keyboard", async ({ page }) => {
  const errors = watch(page);
  await openStudio(page);

  await page.locator("#file-btn").focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("#file-menu")).toBeVisible();
  await expect(page.locator('#file-menu [data-f="new"]')).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator('#file-menu [data-f="open"]')).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#file-menu")).toBeHidden();
  await expect(page.locator("#export-menu")).toBeVisible();
  await expect(page.locator("#export-btn")).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(page.locator("#export-menu")).toBeHidden();
  await expect(page.locator("#export-btn")).toBeFocused();
  await expect(page.locator("#export-btn")).toHaveAttribute("aria-expanded", "false");

  await page.locator("#file-btn").focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#export-btn")).toBeFocused();
  await page.keyboard.press("End");
  await expect(page.locator("#view-btn")).toBeFocused();
  await page.keyboard.press("Home");
  await expect(page.locator("#file-btn")).toBeFocused();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("the menubar stays usable in 3D and on a narrow viewport", async ({ page }) => {
  const errors = watch(page);
  await openStudio(page);
  await page.click('[data-view="model"]');
  await page.waitForTimeout(400);
  await expect(page.locator("#file-btn")).toBeVisible();
  await expect(page.locator("#view-btn")).toBeVisible();
  await page.click("#view-btn");
  await expect(page.locator("#view-menu")).toBeVisible();
  await page.locator('[data-view-menu="plan"]').click();
  await expect(page.locator("#view-menu")).toBeHidden();
  await expect(page.locator('button[data-view="plan"]')).toHaveClass(/active/);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("#file-btn")).toBeVisible();
  await expect(page.locator("#export-btn")).toBeVisible();
  await expect(page.locator("#design-btn")).toBeVisible();
  await expect(page.locator("#view-btn")).toBeVisible();
  const fileBox = await page.locator("#file-btn").boundingBox();
  expect(fileBox.height).toBeGreaterThanOrEqual(44);
  const wall = await page.locator('[data-tool="wall"]').boundingBox();
  expect(wall.height).toBeGreaterThanOrEqual(44);
  await expect(page.locator("#furnish-btn")).toBeVisible();
  const stumps = await page.locator('[data-tool="stumps"]').boundingBox();
  expect(stumps.x).toBeGreaterThanOrEqual(0);
  expect(stumps.x + stumps.width).toBeLessThanOrEqual(390);
  const furnish = await page.locator("#furnish-btn").boundingBox();
  expect(furnish.x + furnish.width).toBeLessThanOrEqual(390);
  await page.click("#file-btn");
  await expect(page.locator("#file-menu")).toBeVisible();
  const item = await page.locator('#file-menu [data-f="save"]').boundingBox();
  expect(item.height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press("Escape");
  await expect(page.locator("#file-menu")).toBeHidden();
  const canvas = await page.locator("#plan-canvas").boundingBox();
  const pane = await page.locator(".plan-pane").boundingBox();
  expect(Math.abs(canvas.width - pane.width)).toBeLessThan(2);
  expect(errors, errors.join("\n")).toEqual([]);
});
