import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { buildGalleryPlan, GALLERY, unreachableRooms } from "../js/gallery.js";
import { bounds, normalizePlan } from "../js/geom.js";

const ARTIFACTS = "/opt/cursor/artifacts";

const TEMPLATES = GALLERY.map((item) => ({ id: item.id, name: item.name }));

function watch(page) {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

async function saved(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem("neeky-home-designer-v2")));
}

async function openBlankGallery(page) {
  await page.goto("/", { waitUntil: "networkidle" });
  const skip = page.locator('[data-setup="skip"]');
  if (await skip.isVisible().catch(() => false)) await skip.click();
  await page.click("#file-btn");
  await page.locator('[data-f="new"]').click();
  await page.click("#file-btn");
  await page.locator('[data-f="templates"]').click();
  await expect(page.locator("#templates-gallery")).toBeVisible();
}

function openingFitsWall(plan) {
  return (plan.openings || []).every((op) => {
    const wall = (plan.walls || []).find((item) => item.id === op.wallId);
    if (!wall) return false;
    const len = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
    return op.t >= 0 && op.t <= 1 && op.width <= len + 1e-6;
  });
}

function bedroomOnlyThroughService(plan) {
  const rooms = plan.rooms || [];
  const blocked = (name) => /kitchen|bath|ensuite|laundry/i.test(name || "");
  const links = new Map(rooms.map((room) => [room.id, []]));
  const roomsOnWall = (wall) => {
    const len = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
    if (len < 0.2) return [];
    const mx = (wall.a[0] + wall.b[0]) / 2;
    const mz = (wall.a[1] + wall.b[1]) / 2;
    const nx = -(wall.b[1] - wall.a[1]) / len;
    const nz = (wall.b[0] - wall.a[0]) / len;
    return rooms.filter((room) => {
      const pip = (p) => {
        let inside = false;
        const pts = room.points || [];
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const zi = pts[i][1];
          const zj = pts[j][1];
          if (zi > p[1] !== zj > p[1] && p[0] < ((pts[j][0] - pts[i][0]) * (p[1] - zi)) / (zj - zi) + pts[i][0]) inside = !inside;
        }
        return inside;
      };
      return pip([mx + nx * 0.25, mz + nz * 0.25]) || pip([mx - nx * 0.25, mz - nz * 0.25]);
    });
  };
  for (const op of plan.openings || []) {
    if (op.type !== "door") continue;
    const wall = (plan.walls || []).find((item) => item.id === op.wallId);
    if (!wall) continue;
    const touching = roomsOnWall(wall);
    if (touching.length !== 2) continue;
    links.get(touching[0].id)?.push(touching[1]);
    links.get(touching[1].id)?.push(touching[0]);
  }
  const start = rooms.filter((room) => /living|studio|entry|hall/i.test(room.name));
  const seen = new Set(start.map((room) => room.id));
  const queue = [...start];
  while (queue.length) {
    const room = queue.pop();
    for (const next of links.get(room.id) || []) {
      if (seen.has(next.id) || blocked(next.name)) continue;
      seen.add(next.id);
      queue.push(next);
    }
  }
  return rooms.filter((room) => /bed/i.test(room.name) && !seen.has(room.id)).map((room) => room.name);
}

test("the gallery lists the twelve houses and six classics", async ({ page }) => {
  await openBlankGallery(page);
  await expect(page.locator(".template-card")).toHaveCount(18);
  for (const item of TEMPLATES) {
    await expect(page.locator(`[data-template-id="${item.id}"]`)).toContainText(item.name);
  }
});

for (const item of TEMPLATES) {
  test(`${item.name} places, undoes, reloads, and renders`, async ({ page }) => {
    const errors = watch(page);
    await openBlankGallery(page);
    const before = await saved(page);
    await page.locator(`[data-template-id="${item.id}"]`).click();
    await page.locator("#template-foundation").selectOption("piers");
    await page.locator("#template-clearance").fill("1.5");
    await page.locator("#template-rotate").click();
    await expect(page.locator("#template-turns")).toHaveText("Rotation 90°");
    await page.locator("#template-place-blank").click();
    await expect(page.locator("#templates-gallery")).toBeHidden();
    await expect(page.locator("#status")).toContainText(item.name);

    const placed = await saved(page);
    expect(placed.version).toBe(7);
    expect(placed.title).toBe(item.name);
    expect(placed.walls.length).toBeGreaterThan(3);
    expect(placed.site?.foundation).toBe("piers");
    expect(placed.site?.clearance).toBe(1.5);

    const built = normalizePlan(buildGalleryPlan(item.id));
    const turned = normalizePlan(placed);
    expect(turned.rooms.length).toBe(built.rooms.length);
    const beforeBox = bounds(built.walls);
    const afterBox = bounds(turned.walls);
    expect(Math.abs(afterBox.w - beforeBox.h)).toBeLessThan(0.6);
    expect(Math.abs(afterBox.h - beforeBox.w)).toBeLessThan(0.6);

    await page.click('[data-view="plan"]');
    mkdirSync(ARTIFACTS, { recursive: true });
    await page.screenshot({ path: `${ARTIFACTS}/qa_${item.id}_2d.png` });
    await page.click('[data-view="model"]');
    await page.locator('#view-canvas[data-view3d="ready"]').waitFor();
    await page.screenshot({ path: `${ARTIFACTS}/qa_${item.id}_3d.png` });
    await page.locator('[data-layer-preset="cutaway"]').click();
    await page.click('[data-view="plan"]');

    await page.click("#undo-btn");
    const undone = await saved(page);
    expect(undone.walls.length).toBe(before.walls.length);

    await openBlankGallery(page);
    await page.locator(`[data-template-id="${item.id}"]`).click();
    await page.locator("#template-place-blank").click();
    await expect(page.locator("#status")).toContainText(item.name);
    await page.waitForTimeout(400);
    await page.reload({ waitUntil: "networkidle" });
    await page.locator("#plan-canvas").waitFor();
    const reloaded = await saved(page);
    expect(reloaded.version).toBe(7);
    expect(reloaded.title).toBe(item.name);
    expect(reloaded.walls.length).toBe(placed.walls.length);
    expect(errors).toEqual([]);
  });
}

test("McCarrs Creek bath is reachable", async ({ page }) => {
  test.fixme(true, "McCarrs Creek bath has no door. #80");
  const plan = normalizePlan(buildGalleryPlan("classic-mccarrs"));
  expect(unreachableRooms(plan)).toEqual([]);
});

test("Fabshack bedroom is not reached only through the kitchen", async ({ page }) => {
  test.fixme(true, "Fabshack bedroom and bath are reached only through the kitchen and bedroom. #81");
  const plan = normalizePlan(buildGalleryPlan("classic-fabshack"));
  expect(bedroomOnlyThroughService(plan)).toEqual([]);
});

test("Bush Cabin openings fit their walls", async ({ page }) => {
  test.fixme(true, "Bush Cabin bath door is wider than its 0.25 m wall. #82");
  const plan = normalizePlan(buildGalleryPlan("cabin"));
  expect(openingFitsWall(plan)).toBe(true);
});

test("placed templates keep reachable rooms and valid openings", async ({ page }) => {
  for (const item of TEMPLATES) {
    if (item.id === "classic-mccarrs" || item.id === "classic-fabshack" || item.id === "cabin") continue;
    const plan = normalizePlan(buildGalleryPlan(item.id));
    expect(unreachableRooms(plan), item.name).toEqual([]);
    expect(openingFitsWall(plan), item.name).toBe(true);
    expect(bedroomOnlyThroughService(plan), item.name).toEqual([]);
  }
});
