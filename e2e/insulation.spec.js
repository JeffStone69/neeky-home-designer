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

test("the insulation layer toggles and Materials lists the area", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page);
  await page.click('[data-view="plan"]');
  const insul = page.locator("#insulation-btn");
  await expect(insul).toHaveAttribute("aria-pressed", "false");
  await clickFromMenu(page, "#view-btn", "#insulation-btn");
  await expect(insul).toHaveAttribute("aria-pressed", "true");
  await expect(insul).toHaveClass(/active/);
  await expect(page.locator("#status")).toContainText("insulation");
  await page.click('[data-view="model"]');
  await page.waitForTimeout(400);
  await expect(insul).toHaveAttribute("aria-pressed", "true");

  await clickFromMenu(page, "#design-btn", "#materials-btn");
  const result = page.locator("#materials-result");
  await expect(result).toContainText("Insulation Glass wool R2.5");
  await expect(result).toContainText(/Insulation\s+[1-9]/);
  await expect(result).toContainText(/Walls\s+[1-9]/);
  await expect(result).toContainText(/Roof\s+[1-9]/);
  await page.locator('#materials-form input[name="insulType"]').fill("Polyester");
  await page.locator('#materials-form input[name="rValue"]').fill("4.1");
  await expect(result).toContainText("Insulation Polyester R4.1");
  await page.waitForTimeout(400);

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("neeky-home-designer-v2")));
  expect(saved.version).toBe(7);
  expect(saved.insulation.type).toBe("Polyester");
  expect(saved.insulation.rValue).toBe(4.1);
  expect(saved.showInsulation).toBeUndefined();

  await clickFromMenu(page, "#view-btn", "#insulation-btn");
  await expect(insul).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#status")).not.toContainText("insulation");
  expect(errors, errors.join("\n")).toEqual([]);
});
