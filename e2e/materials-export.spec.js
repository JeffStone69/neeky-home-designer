import { expect, test } from "@playwright/test";
import fs from "node:fs";
import { clickFromMenu } from "./ui.js";

const planPath = "plans/belli-park-6x9-plan.json";
const CSV_COLUMNS = [
  "section",
  "code",
  "name",
  "quantity",
  "unit",
  "length_m",
  "stock_m",
  "sticks",
  "per",
  "net",
  "wastage",
];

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

async function downloadText(page, selector) {
  const downloadPromise = page.waitForEvent("download");
  await page.locator(selector).click();
  return fs.readFileSync(await (await downloadPromise).path(), "utf8");
}

function parseCsv(text) {
  const parsed = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else quoted = false;
      } else field += c;
      continue;
    }
    if (c === '"') {
      quoted = true;
      continue;
    }
    if (c === ",") {
      row.push(field);
      field = "";
      continue;
    }
    if (c === "\r" && text[i + 1] === "\n") {
      row.push(field);
      parsed.push(row);
      row = [];
      field = "";
      i += 1;
      continue;
    }
    field += c;
  }
  return parsed;
}

function stud(bill) {
  return bill.items.find((item) => item.section === "framing" && item.code === "stud");
}

test("Belli Park exports the materials bill as JSON and CSV", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page);
  await page.click('[data-view="plan"]');
  await clickFromMenu(page, "#design-btn", "#materials-btn");
  const panel = page.locator("#materials-form");
  await expect(panel.locator('[data-export="json"]')).toHaveText("Export JSON");
  await expect(panel.locator('[data-export="csv"]')).toHaveText("Export CSV");
  await expect(panel.locator("#materials-result")).toContainText("Stumps");

  const withWaste = JSON.parse(await downloadText(page, '#materials-form [data-export="json"]'));
  expect(withWaste.app).toBe("neeky-home-designer");
  expect(withWaste.kind).toBe("materials-bill");
  expect(withWaste.bill).toBe(1);
  expect(withWaste.schema).toBe(7);
  expect(withWaste.summary.wastage).toBe(0.1);
  expect(withWaste.summary.grossFloorAreaM2).toBeGreaterThan(0);
  expect(withWaste.summary.grossFloorAreaM2).toBe(
    withWaste.items.find((item) => item.code === "floor").quantity,
  );
  const ordered = stud(withWaste);
  expect(ordered.wastage).toBe(true);
  expect(ordered.quantity).toBeGreaterThan(ordered.net);
  const stumpLengths = withWaste.items.filter((item) => item.code === "stump-length");
  expect(stumpLengths.length).toBeGreaterThan(0);
  expect(stumpLengths.every((item) => item.wastage === false && item.lengthM === 0.45)).toBe(true);
  expect(JSON.stringify(withWaste)).not.toMatch(/price|labour|labor/i);
  expect(withWaste.items.some((item) => item.section === "cut" && item.code === "stud")).toBe(true);
  expect(withWaste.items.some((item) => item.section === "framing" && item.code === "noggin")).toBe(true);
  expect(withWaste.items.find((item) => item.code === "noggin").quantity).toBeGreaterThan(0);
  expect(withWaste.items.some((item) => item.section === "roof" && item.code === "rafter")).toBe(true);
  expect(withWaste.items.some((item) => item.code === "apron" || item.code === "ridge")).toBe(true);

  await page.locator('#materials-form input[name="wastagePct"]').fill("0");
  const noWaste = JSON.parse(await downloadText(page, '#materials-form [data-export="json"]'));
  const bare = stud(noWaste);
  expect(bare.quantity).toBeLessThan(ordered.quantity);
  expect(bare.quantity).toBe(bare.net);
  expect(noWaste.items.filter((item) => item.code === "stump-length")).toEqual(stumpLengths);
  expect(noWaste.summary.wastage).toBe(0);

  const csv = await downloadText(page, '#materials-form [data-export="csv"]');
  expect(csv.startsWith(`${CSV_COLUMNS.join(",")}\r\n`)).toBe(true);
  const table = parseCsv(csv);
  expect(table[0]).toEqual(CSV_COLUMNS);
  expect(table.every((row) => row.length === CSV_COLUMNS.length)).toBe(true);
  const studRow = table.find((row) => row[0] === "framing" && row[1] === "stud");
  expect(studRow[3]).toBe(String(bare.quantity));
  expect(studRow[10]).toBe("yes");
  const stumpRow = table.find((row) => row[0] === "foundation" && row[1] === "stump-length");
  expect(stumpRow[5]).toBe("0.45");
  expect(stumpRow[10]).toBe("no");
  expect(Number(stumpRow[3])).toBe(stumpLengths[0].quantity);
  const note = table.find((row) => row[0] === "note" && row[1] === "materials");
  expect(note[2]).toContain("Planning estimate only");
  const limit = table.find((row) => row[0] === "note" && row[1] === "limit");
  expect(limit[2]).toContain(",");
  expect(csv).toContain(`"${limit[2]}"`);

  await page.click("#export-btn");
  const menu = page.locator("#export-menu");
  await expect(menu.locator('[data-f="materials-json"]')).toHaveText("Export JSON");
  await expect(menu.locator('[data-f="materials-csv"]')).toHaveText("Export CSV");
  const fromMenu = JSON.parse(await downloadText(page, '[data-f="materials-json"]'));
  expect(fromMenu.schema).toBe(7);
  expect(stud(fromMenu).quantity).toBe(bare.quantity);
  expect(fromMenu.items.filter((item) => item.code === "stump-length")).toEqual(stumpLengths);
  await expect(menu).toBeHidden();
  expect(errors, errors.join("\n")).toEqual([]);
});
