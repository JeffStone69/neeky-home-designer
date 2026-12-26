import { expect, test } from "@playwright/test";
import fs from "node:fs";
import { clickFromMenu, waitForView3d } from "./ui.js";

const planPath = "plans/belli-park-6x9-plan.json";

function watch(page) {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

async function openPlan(page, path) {
  await page.goto(path, { waitUntil: "networkidle" });
  await page.locator("#plan-canvas").waitFor();
  await page.setInputFiles("#file-in", planPath);
  await expect(page.locator("#status")).toContainText("4 rooms");
  await expect(page.locator("#status")).toContainText("GFA");
  await expect(page.locator("#toast")).toBeHidden();
}

test("Belli Park loads in the source app without console errors", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page, "/");
  await page.click('[data-view="split"]');
  await page.click('[data-view="plan"]');
  await page.waitForTimeout(80);
  const canvas = await page.locator("#plan-canvas").boundingBox();
  const pane = await page.locator(".plan-pane").boundingBox();
  expect(canvas.width).toBeGreaterThan(1000);
  expect(Math.abs(canvas.width - pane.width)).toBeLessThan(2);
  const inline = await page.locator("#plan-canvas").evaluate((el) => el.style.width);
  expect(inline).toBe("");
  await page.click('[data-view="model"]');
  await page.waitForTimeout(400);
  await page.click("#export-btn");
  const downloadPromise = page.waitForEvent("download");
  await page.locator('[data-f="svg"][data-scale="50"]').click();
  const download = await downloadPromise;
  const file = await download.path();
  const svg = fs.readFileSync(file, "utf8");
  expect(svg).toContain("North deck");
  expect(svg).toContain("1:50");
  expect(svg).toContain(">N<");
  expect(errors, errors.join("\n")).toEqual([]);
});

function gltfJson(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const jsonLen = dv.getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(buf.subarray(20, 20 + jsonLen)));
}

test("Belli Park loads from the single-file build", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page, "/Neeky.html");
  await page.click('[data-view="plan"]');
  await page.waitForTimeout(80);
  const canvas = await page.locator("#plan-canvas").boundingBox();
  const pane = await page.locator(".plan-pane").boundingBox();
  expect(Math.abs(canvas.width - pane.width)).toBeLessThan(2);
  await page.click("#export-btn");
  const downloadPromise = page.waitForEvent("download");
  await page.locator('[data-f="glb"]').click();
  const glb = fs.readFileSync(await (await downloadPromise).path());
  expect(glb.subarray(0, 4).toString("ascii")).toBe("glTF");
  const names = (gltfJson(glb).nodes || []).map((node) => node.name);
  expect(names).toContain("wall");
  expect(names).toContain("floor");
  expect(names).toContain("roof");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Belli Park downloads a glTF model of the house", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page, "/");
  await page.click("#export-btn");
  await expect(page.locator('[data-f="glb"]')).toHaveText("Download .glb");
  const glbPromise = page.waitForEvent("download");
  await page.locator('[data-f="glb"]').click();
  const glbDownload = await glbPromise;
  expect(glbDownload.suggestedFilename()).toBe("neeky-house.glb");
  const glb = fs.readFileSync(await glbDownload.path());
  expect(glb.subarray(0, 4).toString("ascii")).toBe("glTF");
  const names = (gltfJson(glb).nodes || []).map((node) => node.name);
  expect(names).toContain("wall");
  expect(names).toContain("floor");
  expect(names).toContain("roof");
  expect(names).toContain("deck");
  await page.click("#file-btn");
  const jsonPromise = page.waitForEvent("download");
  await page.locator('[data-f="save"]').click();
  const saved = JSON.parse(fs.readFileSync(await (await jsonPromise).path(), "utf8"));
  expect(saved.version).toBe(7);
  expect(saved.sun.date).toBeTruthy();
  expect(saved.electrical.fittings).toEqual([]);
  expect(saved.electrical.cables).toEqual([]);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Belli Park can take a solar array and a battery", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page, "/");
  await page.click('[data-view="plan"]');
  await page.waitForTimeout(120);
  await clickFromMenu(page, "#design-btn", "#solar-btn");
  await expect(page.locator("#solar-form")).toBeVisible();
  await expect(page.locator("#solar-result")).toContainText("Planning estimate only");
  await expect(page.locator("#solar-result")).toContainText("CEC-accredited designer");
  await page.locator('[data-place="array"]').click();
  const box = await page.locator("#plan-canvas").boundingBox();
  await page.mouse.move(box.x + 150, box.y + box.height - 60);
  await page.mouse.down();
  await page.mouse.move(box.x + 430, box.y + box.height - 210, { steps: 12 });
  await page.mouse.up();
  await expect(page.locator(".insp-kicker")).toHaveText(/Solar array/);
  await clickFromMenu(page, "#design-btn", "#solar-btn");
  await page.locator('[data-place="battery"]').click();
  await page.mouse.click(box.x + box.width - 140, box.y + 120);
  await expect(page.locator(".insp-kicker")).toHaveText(/Battery/);
  await page.click("#export-btn");
  const downloadPromise = page.waitForEvent("download");
  await page.locator('[data-f="svg"][data-scale="50"]').click();
  const download = await downloadPromise;
  const svg = fs.readFileSync(await download.path(), "utf8");
  expect(svg).toContain("Planning estimate only");
  expect(svg).toContain("CEC-accredited designer");
  expect(svg).toContain("confirm before purchase or install.");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("solar panel sizes the lowest-sun month and an hourly peak", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page, "/");
  await page.click('[data-view="plan"]');
  await clickFromMenu(page, "#design-btn", "#solar-btn");
  const solar = page.locator("#solar-result");
  await expect(solar).toContainText("Annual average");
  await expect(solar).toContainText("4.8 peak sun hours");
  await expect(solar).toContainText("Required 1.30 kW");
  await page.locator('[data-sun="low"]').click();
  await expect(solar).toContainText("Lowest-sun month");
  await expect(solar).toContainText("3.0 peak sun hours");
  await expect(solar).toContainText("Required 2.08 kW");
  await page.locator('[data-act="preset-tiny"]').click();
  await expect(page.locator("#solar-apps")).toBeVisible();
  await expect(page.locator('#solar-app-list [data-k="start"]').last()).toHaveValue("18");
  await expect(solar).toContainText("18:00");
  await page.locator('[data-act="preset-belli"]').click();
  await expect(page.locator("#solar-typed")).toBeVisible();
  await expect(page.locator('#solar-form input[name="dailyKwh"]')).toHaveValue("20");
  await expect(page.locator('#solar-form input[name="lowSunHours"]')).toHaveValue("3.0");
  await expect(solar).toContainText("Lowest-sun month");
  await expect(solar).toContainText("not a purchase");
  await expect(solar).toContainText("9.999 kW");
  await expect(solar).toContainText("Planning estimate only");
  await expect(solar).toContainText("CEC-accredited designer");
  const before = await solar.innerText();
  await page.locator('#solar-form input[name="h18"]').fill("3.5");
  await expect(solar).toContainText("Peak 3.50 kW at 18:00");
  await expect(solar).toContainText("Inverter 3.50 kW");
  await expect(solar).toContainText("generator 5.50 kVA");
  expect(await solar.innerText()).not.toBe(before);
  await page.locator('#solar-form input[name="lowSunHours"]').fill("2");
  await expect(solar).toContainText("2.0 peak sun hours");
  await page.click("#export-btn");
  const downloadPromise = page.waitForEvent("download");
  await page.locator('[data-f="svg"][data-scale="50"]').click();
  const svg = fs.readFileSync(await (await downloadPromise).path(), "utf8");
  expect(svg).toContain("Lowest-sun month 2.0 h");
  expect(svg).toContain("18:00");
  expect(svg).toContain("Not an approved purchase.");
  expect(svg).toContain("Planning estimate only");
  expect(svg).not.toMatch(/\$\d|price/i);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Belli Park shows a materials list", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page, "/");
  await page.click('[data-view="plan"]');
  await clickFromMenu(page, "#design-btn", "#materials-btn");
  const result = page.locator("#materials-result");
  await expect(result).toBeVisible();
  await expect(result).toContainText("Planning estimate only");
  await expect(result).toContainText("CEC-accredited designer");
  await expect(result).toContainText("confirm before purchase or install.");
  const before = await result.innerText();
  const studs = Number(before.match(/Studs\s+(\d+)/)?.[1]);
  expect(studs).toBeGreaterThan(0);
  expect(before).toMatch(/Plates\s+[1-9]/);
  expect(before).toMatch(/Noggins\s+[1-9]/);
  expect(before).toMatch(/[1-9]\d* sheets/);
  await page.locator('#materials-form input[name="wastagePct"]').fill("0");
  const after = Number((await result.innerText()).match(/Studs\s+(\d+)/)?.[1]);
  expect(after).toBeGreaterThan(0);
  expect(after).toBeLessThan(studs);
  await page.click("#export-btn");
  const downloadPromise = page.waitForEvent("download");
  await page.locator('[data-f="svg"][data-scale="50"]').click();
  const svg = fs.readFileSync(await (await downloadPromise).path(), "utf8");
  expect(svg).toContain("Materials");
  expect(svg).toContain("Planning estimate only");
  expect(svg).toContain("Studs");
  expect(svg).toContain("Noggins");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Belli Park roof shape and pitch update the panel, the plan and the solar cap", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page, "/");
  await page.click('[data-view="plan"]');
  await clickFromMenu(page, "#design-btn", "#solar-btn");
  await page.locator('#solar-form input[name="availableArea"]').fill("500");
  await page.locator('#solar-form input[name="dailyKwh"]').fill("80");
  const solar = page.locator("#solar-result");
  await expect(solar).toContainText("Roof fits");
  await expect(solar).toContainText("caps the array");
  await expect(solar).toContainText("Planning estimate only");
  const fit = async () => Number((await solar.innerText()).match(/Roof fits\s+(\d+)/)[1]);
  const before = await fit();
  expect(before).toBeGreaterThan(0);

  await clickFromMenu(page, "#design-btn", "#roof-btn");
  const result = page.locator("#roof-result");
  await expect(result).toBeVisible();
  await expect(result).toContainText("Skillion");
  await expect(result).toContainText("Planning estimate only");
  await expect(result).toContainText("CEC-accredited designer");
  const roofBefore = await result.innerText();
  await page.locator('#roof-form [data-shape="gable"]').click();
  await page.locator('#roof-form input[name="pitch"]').fill("22");
  await expect(result).toContainText("Gable");
  await expect(result).toContainText("22");
  expect(await result.innerText()).not.toBe(roofBefore);

  await page.click("#export-btn");
  const downloadPromise = page.waitForEvent("download");
  await page.locator('[data-f="svg"][data-scale="50"]').click();
  const svg = fs.readFileSync(await (await downloadPromise).path(), "utf8");
  expect(svg).toContain("Gable 22 deg");
  expect(svg).toContain("Roof");
  expect(svg).toContain("Planning estimate only");

  await clickFromMenu(page, "#design-btn", "#solar-btn");
  await expect(solar).toContainText("Roof fits");
  await expect(solar).toContainText("caps the array");
  const after = await fit();
  expect(after).toBeGreaterThan(0);
  expect(after).not.toBe(before);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Belli Park can place electrical fittings and a cable run", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page, "/");
  await page.click('[data-view="plan"]');
  await page.waitForTimeout(120);
  await clickFromMenu(page, "#design-btn", "#electrical-btn");
  const result = page.locator("#electrical-result");
  await expect(result).toBeVisible();
  await expect(result).toContainText("Planning estimate only");
  await expect(result).toContainText("licensed electrician");
  const box = await page.locator("#plan-canvas").boundingBox();
  await page.locator('[data-place="point"]').click();
  await page.mouse.click(box.x + box.width * 0.46, box.y + box.height * 0.58);
  await expect(page.locator(".insp-kicker")).toHaveText(/Power point/);
  await clickFromMenu(page, "#design-btn", "#electrical-btn");
  await page.locator('[data-place="light"]').click();
  await page.mouse.click(box.x + box.width * 0.58, box.y + box.height * 0.42);
  await expect(page.locator(".insp-kicker")).toHaveText(/Light/);
  await clickFromMenu(page, "#design-btn", "#electrical-btn");
  await page.locator('[data-place="switch"]').click();
  await page.mouse.click(box.x + box.width * 0.36, box.y + box.height * 0.64);
  await expect(page.locator(".insp-kicker")).toHaveText(/Switch/);
  await clickFromMenu(page, "#design-btn", "#electrical-btn");
  await page.locator('[data-place="board"]').click();
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.36);
  await expect(page.locator(".insp-kicker")).toHaveText(/Switchboard/);
  await clickFromMenu(page, "#design-btn", "#electrical-btn");
  await page.locator('[data-place="cable"]').click();
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.36);
  await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.36);
  await clickFromMenu(page, "#design-btn", "#materials-btn");
  const materials = page.locator("#materials-result");
  await expect(materials).toContainText("Power points 1");
  await expect(materials).toContainText("Lights 1");
  await expect(materials).toContainText("Switches 1");
  await expect(materials).toContainText("Switchboard 1");
  await expect(materials).toContainText(/Cable\s+[1-9]/);
  await expect(materials).toContainText("licensed electrician");
  await expect(materials).toContainText("Planning estimate only");
  await expect(materials).toContainText("CEC-accredited designer");
  await page.click("#export-btn");
  const downloadPromise = page.waitForEvent("download");
  await page.locator('[data-f="svg"][data-scale="50"]').click();
  const svg = fs.readFileSync(await (await downloadPromise).path(), "utf8");
  expect(svg).toContain("Power points 1");
  expect(svg).toContain("Cable");
  expect(svg).toContain("licensed electrician");
  expect(svg).toContain("Planning estimate only");
  expect(svg).toContain("CEC-accredited designer");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Belli Park shows the sun and the shadow it casts", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page, "/");
  await page.click('[data-view="plan"]');
  await page.waitForTimeout(120);
  await clickFromMenu(page, "#design-btn", "#sun-btn");
  const result = page.locator("#sun-result");
  await expect(result).toBeVisible();
  await expect(result).toContainText("Altitude");
  await expect(result).toContainText("azimuth");
  await expect(result).toContainText("Planning estimate only");
  await expect(result).toContainText("CEC-accredited designer");
  await expect(page.locator('#sun-form input[name="lat"]')).toHaveValue("-26.4811");
  await expect(page.locator('#sun-form input[name="lon"]')).toHaveValue(/152\.871/);
  const before = await result.innerText();
  await page.locator('#sun-form input[name="time"]').fill("09:00");
  await expect.poll(async () => result.innerText()).not.toBe(before);
  await page.locator('#sun-form input[name="lat"]').fill("51.5");
  await page.locator('#sun-form input[name="lon"]').fill("0");
  await page.locator('#sun-form input[name="tz"]').fill("0");
  await page.locator('#sun-form input[name="date"]').fill("2026-06-21");
  await page.locator('#sun-form input[name="time"]').fill("12:00");
  await expect(result).toContainText("south");
  await page.locator('#sun-form input[name="lat"]').fill("-26.4811");
  await page.locator('#sun-form input[name="lon"]').fill("152.8710");
  await page.locator('#sun-form input[name="tz"]').fill("10");
  await page.locator('#sun-form input[name="date"]').fill("2026-06-21");
  await page.locator('#sun-form input[name="time"]').fill("15:00");
  await expect(result).toContainText("Altitude");
  await page.click('[data-view="model"]');
  await page.waitForTimeout(400);
  await page.click("#export-btn");
  const downloadPromise = page.waitForEvent("download");
  await page.locator('[data-f="svg"][data-scale="50"]').click();
  const svg = fs.readFileSync(await (await downloadPromise).path(), "utf8");
  expect(svg).toContain("Sun");
  expect(svg).toContain("Planning estimate only");
  expect(svg).toContain("CEC-accredited designer");
  expect(svg).toContain("#d4cbb8");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("phone toolbar and plan stay usable", async ({ page }) => {
  const errors = watch(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openPlan(page, "/");
  const tool = await page.locator('[data-tool="wall"]').boundingBox();
  expect(tool.height).toBeGreaterThanOrEqual(44);
  await page.click('[data-view="plan"]');
  await page.waitForTimeout(80);
  const canvas = await page.locator("#plan-canvas").boundingBox();
  const pane = await page.locator(".plan-pane").boundingBox();
  expect(Math.abs(canvas.width - pane.width)).toBeLessThan(2);
  expect(canvas.height).toBeGreaterThan(400);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("a room name from a file cannot run as HTML", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator("#plan-canvas").waitFor();
  await page.setInputFiles("#file-in", "test/fixtures/xss-name.json");
  await expect(page.locator("#status")).toContainText("1 rooms");
  await page.click('[data-view="plan"]');
  await page.waitForTimeout(120);
  const box = await page.locator("#plan-canvas").boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  expect(await page.evaluate(() => window.__xss || 0)).toBe(0);
  const html = await page.locator("#status").innerHTML();
  expect(await page.locator("#status img").count()).toBe(0);
  expect(html).not.toContain("<img");
  expect(html).toContain('&lt;img src=x onerror="window.__xss=1"&gt;');
  expect(errors, errors.join("\n")).toEqual([]);
});

test("an unreadable autosave is kept and reported", async ({ page }) => {
  const errors = watch(page);
  const raw = JSON.stringify({
    app: "neeky-home-designer",
    version: 9,
    title: "keep me",
    walls: [
      { a: [0, 0], b: [4, 0] },
      { a: [4, 0], b: [4, 3] },
      { a: [4, 3], b: [0, 3] },
      { a: [0, 3], b: [0, 0] },
    ],
  });
  await page.addInitScript((value) => {
    localStorage.setItem("neeky-home-designer-v2", value);
  }, raw);
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator("#plan-canvas").waitFor();
  await expect(page.locator("#toast")).toBeVisible();
  await expect(page.locator("#toast")).toContainText("schema 9");
  await expect(page.locator("#toast")).toContainText("neeky-home-designer-v2-unreadable");
  const stored = await page.evaluate(() => ({
    main: localStorage.getItem("neeky-home-designer-v2"),
    backup: localStorage.getItem("neeky-home-designer-v2-unreadable"),
  }));
  expect(stored.main).toBe(raw);
  expect(stored.backup).toBe(raw);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("the framing view toggles on the plan and in 3D without saving", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page, "/");
  await page.click('[data-view="plan"]');
  await page.waitForTimeout(80);
  const frame = page.locator("#framing-btn");
  await expect(frame).toHaveAttribute("aria-pressed", "false");
  await clickFromMenu(page, "#view-btn", "#framing-btn");
  await expect(frame).toHaveAttribute("aria-pressed", "true");
  await expect(frame).toHaveClass(/active/);
  await expect(page.locator("#status")).toContainText("framing");
  await page.waitForTimeout(400);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("neeky-home-designer-v2")));
  expect(saved.framing).toBeUndefined();
  expect(saved.version).toBe(7);
  expect(saved.sun).toBeTruthy();
  expect(saved.electrical).toBeTruthy();
  await page.click('[data-view="model"]');
  await page.waitForTimeout(400);
  await expect(frame).toHaveAttribute("aria-pressed", "true");
  await clickFromMenu(page, "#view-btn", "#framing-btn");
  await expect(frame).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#status")).not.toContainText("framing");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Belli Park fill walls are counted and can be turned off", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page, "/");
  await page.click('[data-view="plan"]');
  await clickFromMenu(page, "#design-btn", "#roof-btn");
  const result = page.locator("#roof-result");
  await expect(page.locator('#roof-form input[name="fillWalls"]')).toBeChecked();
  await expect(result).toContainText(/Fill walls\s+[1-9]/);
  await page.locator('#roof-form input[name="fillWalls"]').uncheck();
  await expect(result).toContainText(/Fill walls\s+0/);

  await page.click("#export-btn");
  const offPromise = page.waitForEvent("download");
  await page.locator('[data-f="glb"]').click();
  const offGlb = fs.readFileSync(await (await offPromise).path());
  const offRoofs = (gltfJson(offGlb).nodes || []).filter((node) => node.name === "roof").length;

  await clickFromMenu(page, "#design-btn", "#roof-btn");
  await page.locator('#roof-form input[name="fillWalls"]').check();
  await expect(page.locator("#roof-result")).toContainText(/Fill walls\s+[1-9]/);
  await clickFromMenu(page, "#design-btn", "#materials-btn");
  await expect(page.locator("#materials-result")).toContainText(/Fill walls\s+[1-9]/);
  await page.click("#export-btn");
  const onPromise = page.waitForEvent("download");
  await page.locator('[data-f="glb"]').click();
  const onGlb = fs.readFileSync(await (await onPromise).path());
  const onRoofs = (gltfJson(onGlb).nodes || []).filter((node) => node.name === "roof").length;
  expect(onRoofs).toBeGreaterThan(offRoofs);

  await page.click("#export-btn");
  const svgPromise = page.waitForEvent("download");
  await page.locator('[data-f="svg"][data-scale="50"]').click();
  const svg = fs.readFileSync(await (await svgPromise).path(), "utf8");
  expect(svg).toContain("Fill walls");
  expect(errors, errors.join("\n")).toEqual([]);
});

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

test("plan view zooms in past the old cap", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page, "/");
  await page.click('[data-view="plan"]');
  await page.waitForTimeout(80);
  const canvas = page.locator("#plan-canvas");
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < 32; i++) await page.mouse.wheel(0, -120);
  const zoom = Number(await canvas.getAttribute("data-zoom"));
  expect(zoom).toBeGreaterThanOrEqual(400);
  expect(zoom).toBeLessThanOrEqual(600);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("3d top view zooms inside a room and orbits down to inspect height", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page, "/");
  await page.click('[data-view="top"]');
  const view = await waitForView3d(page);
  await expect(page.locator(".hint")).toHaveText("Drag rotate · Middle-drag look · Right/Shift-drag pan · Scroll zoom");
  const box = await view.boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  for (let i = 0; i < 40; i++) {
    const dist = Number(await view.getAttribute("data-distance"));
    if (dist > 0.5 && dist < 1) break;
    await page.mouse.wheel(0, -800);
  }
  await expect.poll(async () => Number(await view.getAttribute("data-distance"))).toBeGreaterThan(0.5);
  await expect.poll(async () => Number(await view.getAttribute("data-distance"))).toBeLessThan(1);
  await page.mouse.move(cx, box.y + box.height - 36);
  await page.mouse.down();
  await page.mouse.move(cx, box.y + 28, { steps: 16 });
  await page.mouse.up();
  await expect.poll(async () => Number(await view.getAttribute("data-polar"))).toBeGreaterThan(Math.PI / 2 - 0.04);
  await expect(page.locator("#inspector")).toBeHidden();
  const y0 = Number(await view.getAttribute("data-target-y"));
  const x0 = Number(await view.getAttribute("data-target-x"));
  await page.keyboard.down("Shift");
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 70, cy - 90, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.up("Shift");
  await expect
    .poll(async () => {
      const y1 = Number(await view.getAttribute("data-target-y"));
      const x1 = Number(await view.getAttribute("data-target-x"));
      return Math.hypot(x1 - x0, y1 - y0);
    })
    .toBeGreaterThan(0.05);
  await expect(page.locator("#inspector")).toBeHidden();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("a wardrobe's width, depth, and height save, undo, and survive a move", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page, "/");
  await page.click('[data-view="plan"]');
  await page.waitForTimeout(80);
  const robeAt = await planPoint(page, 5.45, 1.5);
  await page.mouse.click(robeAt.x, robeAt.y);
  await expect(page.locator(".insp-kicker")).toHaveText("Robe");
  await page.locator('[data-field="w"]').fill("2.40");
  await page.locator('[data-field="w"]').press("Enter");
  await page.locator('[data-field="d"]').fill("0.80");
  await page.locator('[data-field="d"]').press("Enter");
  await page.locator('[data-field="h"]').fill("2.40");
  await page.locator('[data-field="h"]').press("Enter");
  await expect(page.locator('[data-field="w"]')).toHaveValue("2.40");
  await expect(page.locator('[data-field="h"]')).toHaveValue("2.40");
  await page.click("#undo-btn");
  await expect(page.locator('[data-field="h"]')).toHaveValue("2.10");
  await page.click("#redo-btn");
  await expect(page.locator('[data-field="h"]')).toHaveValue("2.40");
  const moved = await planPoint(page, 5.45, 1.5);
  await page.mouse.move(moved.x, moved.y);
  await page.mouse.down();
  await page.mouse.move(moved.x + 48, moved.y, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator('[data-field="w"]')).toHaveValue("2.40");
  await expect(page.locator('[data-field="d"]')).toHaveValue("0.80");
  await expect(page.locator('[data-field="h"]')).toHaveValue("2.40");
  await page.locator("[data-insp-close]").click();
  await expect(page.locator("#inspector")).toBeHidden();
  const again = await planPoint(page, 5.45, 1.5);
  await page.mouse.click(again.x + 48, again.y);
  await expect(page.locator(".insp-kicker")).toHaveText("Robe");
  await expect(page.locator('[data-field="w"]')).toHaveValue("2.40");
  const box = await page.locator("#inspector").boundingBox();
  const canvas = await page.locator("#plan-canvas").boundingBox();
  const centerX = canvas.x + canvas.width / 2;
  const centerY = canvas.y + canvas.height / 2;
  const coversCenter = box.x < centerX && box.x + box.width > centerX && box.y < centerY && box.y + box.height > centerY;
  expect(coversCenter).toBe(false);
  await page.click("#file-btn");
  const downloadPromise = page.waitForEvent("download");
  await page.locator('[data-f="save"]').click();
  const saved = JSON.parse(fs.readFileSync(await (await downloadPromise).path(), "utf8"));
  const robe = saved.furniture.find((f) => f.type === "robe");
  expect(robe.w).toBeCloseTo(2.4);
  expect(robe.d).toBeCloseTo(0.8);
  expect(robe.h).toBeCloseTo(2.4);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("popovers close, replace each other, and can be dragged off the drawing", async ({ page }) => {
  const errors = watch(page);
  await openPlan(page, "/");
  await page.click('[data-view="plan"]');
  await clickFromMenu(page, "#design-btn", "#solar-btn");
  await expect(page.locator("#solar-form")).toBeVisible();
  await clickFromMenu(page, "#design-btn", "#roof-btn");
  await expect(page.locator("#solar-form")).toHaveCount(0);
  await expect(page.locator("#roof-form")).toBeVisible();
  const pop = page.locator("#popover");
  const before = await pop.boundingBox();
  const handle = await pop.locator(".pop-grab").boundingBox();
  await page.mouse.move(handle.x + 12, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + 12 - 700, handle.y + handle.height / 2 + 80, { steps: 10 });
  await page.mouse.up();
  const after = await pop.boundingBox();
  expect(after.x).toBeLessThan(before.x - 60);
  const canvas = await page.locator("#plan-canvas").boundingBox();
  const midX = canvas.x + canvas.width / 2;
  const midY = canvas.y + canvas.height / 2;
  const coversCenter = after.x < midX && after.x + after.width > midX && after.y < midY && after.y + after.height > midY;
  expect(coversCenter).toBe(false);
  await page.locator("[data-pop-close]").click();
  await expect(pop).toBeHidden();
  await clickFromMenu(page, "#design-btn", "#materials-btn");
  await expect(page.locator("#materials-form")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(pop).toBeHidden();
  await clickFromMenu(page, "#design-btn", "#sun-btn");
  await expect(page.locator("#popover")).toBeVisible();
  await page.mouse.click(canvas.x + 24, canvas.y + 24);
  await expect(pop).toBeHidden();
  expect(errors, errors.join("\n")).toEqual([]);
});
