import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as THREE from "../js/vendor/three.module.js";
import { bounds, normalizePlan } from "../js/geom.js";
import { buildHouse } from "../js/house3d.js";
import { footingName, materialsSheetLines, takeoff } from "../js/materials.js";
import { wizardHtml } from "../js/panels.js";
import { importPlanData, serializePlan } from "../js/schema.js";
import { groundHeight, hasSlope, slopeGridY, stampStumpHeights, stepFlight } from "../js/site.js";
import { applyWizard, hasAccessDoor } from "../js/templates.js";

const baseline = JSON.parse(readFileSync(new URL("../plans/baseline-6x9-plan.json", import.meta.url), "utf8"));

function heights(plan) {
  return (plan.stumps || []).map((s) => s.height);
}

test("a south fall keeps the uphill clearance and lengthens the downhill posts", () => {
  const grade = 10;
  const clearance = 0.45;
  const stamped = stampStumpHeights(
    [
      { x: 0, z: 0, size: 0.15, height: 1 },
      { x: 0, z: 6, size: 0.15, height: 1 },
    ],
    { grade, fall: "south", clearance, access: "north", foundation: "stumps" },
  );
  const tan = Math.tan((grade * Math.PI) / 180);
  const byZ = Object.fromEntries(stamped.map((s) => [s.z, s.height]));
  assert.equal(byZ[6], clearance);
  assert.ok(Math.abs(byZ[0] - (clearance + 6 * tan)) < 1e-3);
  assert.ok(byZ[0] > byZ[6]);
});

test("an east fall lengthens the posts towards the east", () => {
  const grade = 18;
  const clearance = 0.6;
  const stamped = stampStumpHeights(
    [
      { x: 0, z: 1, size: 0.15, height: 0.45 },
      { x: 9, z: 1, size: 0.15, height: 0.45 },
    ],
    { grade, fall: "east", clearance, foundation: "piers" },
  );
  const tan = Math.tan((grade * Math.PI) / 180);
  const byX = Object.fromEntries(stamped.map((s) => [s.x, s.height]));
  assert.equal(byX[0], clearance);
  assert.ok(Math.abs(byX[9] - (clearance + 9 * tan)) < 1e-3);
});

test("the floor grid lies on the same plane as the stump bottoms", () => {
  const plan = applyWizard({
    template: "baseline",
    grade: 10,
    fall: "south",
    clearance: 0.45,
    foundation: "stumps",
  });
  const tan = Math.tan((10 * Math.PI) / 180);
  const north = slopeGridY(0, 6, plan);
  const south = slopeGridY(0, 0, plan);
  assert.ok(north > south);
  assert.ok(Math.abs(north - south - 6 * tan) < 1e-3);
  const tall = Math.max(...heights(plan));
  assert.ok(Math.abs(groundHeight(0, 0, plan) + tall) < 1e-3);
  const flat = applyWizard({ template: "baseline", grade: 0, foundation: "stumps" });
  assert.equal(hasSlope(flat.site), false);
  assert.equal(slopeGridY(0, 0, flat), 0.001);
  assert.equal(slopeGridY(1, 2, { walls: [], stumps: [{ x: 0, z: 0, height: 0.9 }] }), 0.001);
});

test("old saves without site stay on schema 7 and keep their stump heights", () => {
  assert.equal(baseline.site, undefined);
  const imported = importPlanData(baseline);
  assert.equal(imported.site, null);
  assert.ok(imported.stumps.length > 0);
  assert.ok(imported.stumps.every((s) => s.height === 0.45));
  const saved = serializePlan({ ...imported, rooms: [] });
  assert.equal(saved.version, 7);
  assert.equal(Object.hasOwn(saved, "site"), false);
  saved.stumps = [
    { x: 0, z: 0, size: 0.15, height: 0.45 },
    { x: 4, z: 0, size: 0.15, height: 1.2 },
  ];
  const back = importPlanData(saved);
  assert.equal(back.site, null);
  assert.deepEqual(back.stumps.map((s) => s.height).sort(), [0.45, 1.2]);
  const empty = importPlanData({ app: "neeky-home-designer", version: 7, walls: [] });
  assert.equal(empty.site, null);
  const defaults = importPlanData({ app: "neeky-home-designer", version: 7, walls: [], site: {} });
  assert.equal(defaults.site.grade, 0);
  assert.equal(defaults.site.clearance, 0.45);
  assert.equal(defaults.site.foundation, "stumps");
});

test("a site that is out of range is rejected and a valid site round-trips", () => {
  assert.throws(
    () => importPlanData({ app: "neeky-home-designer", version: 7, walls: [], site: { grade: 25.1 } }),
    /grade/,
  );
  assert.throws(
    () => importPlanData({ app: "neeky-home-designer", version: 7, walls: [], site: { foundation: "raft" } }),
    /foundation/,
  );
  assert.throws(
    () => importPlanData({ app: "neeky-home-designer", version: 7, walls: [], site: { clearance: 4 } }),
    /clearance/,
  );
  const plan = applyWizard({
    template: "fabshack",
    grade: 12,
    fall: "east",
    clearance: 0.6,
    access: "west",
    foundation: "piers",
  });
  const saved = serializePlan({ ...plan, rooms: [] });
  assert.equal(saved.version, 7);
  assert.deepEqual(saved.site, {
    grade: 12,
    fall: "east",
    clearance: 0.6,
    access: "west",
    foundation: "piers",
  });
  const back = importPlanData(saved);
  assert.equal(back.site.grade, 12);
  assert.equal(back.site.access, "west");
  assert.ok(Math.max(...heights(back)) - Math.min(...heights(back)) > 0.5);
});

test("starter templates match the four footprints", () => {
  const base = applyWizard({ template: "baseline", grade: 0, clearance: 0.6, foundation: "stumps" });
  const box = bounds(base.walls);
  assert.equal(box.w, 9);
  assert.equal(box.h, 6);
  assert.equal(base.title, "Baseline");
  assert.equal(base.stumps.length, importPlanData(baseline).stumps.length);
  assert.ok(base.stumps.every((s) => s.height === 0.6));

  const mc = normalizePlan(applyWizard({ template: "mccarrs", grade: 0, foundation: "stumps" }));
  const mcBox = bounds(mc.walls);
  assert.equal(mcBox.w, 10);
  assert.equal(mcBox.h, 6);
  assert.equal(mcBox.w * mcBox.h, 60);
  assert.equal(mc.roof.shape, "skillion");
  assert.equal(mc.roof.high, "south");
  const deck = mc.decks[0];
  assert.equal(deck.name, "Cantilever deck");
  assert.ok(deck.z + deck.d > mcBox.minZ);
  assert.ok(deck.z < Math.min(...mc.stumps.map((s) => s.z)) - 0.3);

  const cast = applyWizard({ template: "castello", grade: 8, fall: "east", foundation: "stumps" });
  const castBox = bounds(cast.walls);
  assert.equal(castBox.w * castBox.h, 60);
  assert.equal(cast.roof.high, "west");
  assert.equal(cast.steps.length, 1);
  assert.ok(normalizePlan(cast).rooms.some((r) => r.name === "Lower living"));
  assert.ok(normalizePlan(cast).rooms.some((r) => r.name === "Upper bedroom"));

  const fab = applyWizard({ template: "fabshack", grade: 0, foundation: "stumps" });
  const fabBox = bounds(fab.walls);
  assert.equal(fabBox.w, 9.6);
  assert.ok(Math.abs(fabBox.w * fabBox.h - 50) < 0.02);
  assert.equal(normalizePlan(fab).rooms.length, 5);
});

test("foundation choice changes the posts, and a slab keeps a sloping ground", () => {
  const posts = applyWizard({ template: "baseline", foundation: "stumps", grade: 0 });
  const piers = applyWizard({ template: "baseline", foundation: "piers", grade: 0 });
  const skids = applyWizard({ template: "mccarrs", foundation: "skids", grade: 0 });
  const slab = applyWizard({ template: "mccarrs", foundation: "slab", grade: 12, fall: "north", clearance: 0.45 });
  assert.ok(piers.stumps.length < posts.stumps.length);
  assert.ok(piers.stumps.every((s) => s.size === 0.3));
  assert.ok(skids.stumps.length < posts.stumps.length);
  assert.ok(skids.stumps.every((s) => s.size === 0.2));
  assert.equal(new Set(skids.stumps.map((s) => s.z)).size, 2);
  assert.equal(slab.stumps.length, 0);
  assert.ok(groundHeight(0, 0, slab) > groundHeight(0, 6, slab));
  const entry = applyWizard({ template: "fabshack", access: "west", grade: 0, foundation: "stumps" });
  assert.equal(entry.site.access, "north");
  assert.equal(hasAccessDoor(entry, "north"), true);
});

test("materials list the differing stump heights and ignore wastage", () => {
  const plan = normalizePlan(
    applyWizard({ template: "baseline", grade: 18, fall: "east", clearance: 0.45, foundation: "stumps" }),
  );
  const none = takeoff(plan, { wastage: 0 });
  const half = takeoff(plan, { wastage: 0.5 });
  assert.equal(footingName(none.footings.foundation), "Stumps");
  assert.ok(none.footings.lines.length > 1);
  assert.equal(none.footings.lines[0].height, 0.45);
  assert.ok(none.footings.lines.at(-1).height > none.footings.lines[0].height + 0.5);
  assert.deepEqual(none.footings, half.footings);
  const lines = materialsSheetLines(plan);
  assert.ok(lines.some((line) => line.startsWith("Stumps ")));
  assert.ok(lines.some((line) => line.includes("0.45 m stumps")));
  const slab = normalizePlan(applyWizard({ template: "fabshack", foundation: "slab", grade: 0 }));
  assert.ok(materialsSheetLines(slab).includes("Slab"));
  const piers = normalizePlan(
    applyWizard({ template: "fabshack", foundation: "piers", grade: 10, fall: "west" }),
  );
  assert.ok(materialsSheetLines(piers).some((line) => line.startsWith("Piers ")));
});

function nose(step, flight) {
  const ang = Number(step.rot) || 0;
  const dist = flight.going * flight.count;
  return [step.x + Math.cos(ang) * dist, step.z + Math.sin(ang) * dist];
}

function lowestStepBottom(plan) {
  const house = buildHouse(plan);
  const group = house.children.find((child) => child.name === "steps");
  house.updateMatrixWorld(true);
  let bottom = Infinity;
  for (const mesh of group.children) {
    const p = new THREE.Vector3();
    mesh.getWorldPosition(p);
    bottom = Math.min(bottom, p.y - mesh.geometry.parameters.height / 2);
  }
  return { n: group.children.length, bottom };
}

test("deck steps keep the saved flight on a flat site and on a legacy save", () => {
  const file = normalizePlan(importPlanData(baseline));
  const stored = file.steps[0];
  const legacy = stepFlight(stored, file);
  assert.equal(file.site, null);
  assert.equal(legacy.count, stored.count);
  assert.equal(legacy.rise, stored.rise);
  assert.equal(legacy.going, stored.going);
  assert.equal(lowestStepBottom(file).n, stored.count);

  const flat = normalizePlan(applyWizard({ template: "baseline", grade: 0, foundation: "stumps" }));
  const flatFlight = stepFlight(flat.steps[0], flat);
  assert.equal(flatFlight.count, flat.steps[0].count);
  assert.equal(lowestStepBottom(flat).n, flat.steps[0].count);
  const saved = serializePlan({ ...flat, rooms: [] });
  assert.equal(saved.steps[0].count, flat.steps[0].count);
});

test("the front faces downhill and the uphill entry keeps a short flight", () => {
  const plan = normalizePlan(
    applyWizard({
      template: "baseline",
      grade: 22,
      fall: "east",
      clearance: 0.45,
      foundation: "stumps",
    }),
  );
  assert.equal(plan.site.access, "west");
  const box = bounds(plan.walls);
  const deck = plan.decks[0];
  assert.ok(deck.x + deck.w / 2 > (box.minX + box.maxX) / 2);
  assert.ok(deck.x + deck.w > box.maxX + 0.2);
  const step = plan.steps[0];
  assert.ok(step.count <= 3);
  assert.ok(step.x <= box.minX + 0.3);
  assert.ok(Math.cos(step.rot) < -0.9);
  const flight = stepFlight(step, plan);
  assert.equal(flight.count, step.count);
  assert.equal(flight.rise, step.rise);
  const [x, z] = nose(step, flight);
  const ground = groundHeight(x, z, plan);
  const bottom = -flight.rise * flight.count;
  assert.ok(bottom <= ground + 0.02);
  assert.ok(ground - bottom < flight.rise + 0.02);
  const drawn = lowestStepBottom(plan);
  assert.equal(drawn.n, flight.count);
  assert.ok(Math.abs(drawn.bottom - bottom) < 0.02);
  const east = Math.max(...plan.stumps.map((s) => s.height));
  const west = Math.min(...plan.stumps.map((s) => s.height));
  assert.ok(east > west + 0.5);
  assert.equal(takeoff(plan).footings.lines.length > 1, true);

  const walk = applyWizard({
    template: "mccarrs",
    grade: 12,
    fall: "north",
    clearance: 0,
    foundation: "stumps",
  });
  assert.equal(walk.steps.length, 0);
  assert.equal(hasAccessDoor(walk, "south"), true);
  const walkBox = bounds(walk.walls);
  assert.ok(walk.decks[0].z + walk.decks[0].d > walkBox.maxZ + 0.2);

  const downhill = {
    x: 0,
    z: 0,
    rot: -Math.PI / 2,
    width: 1.2,
    count: 3,
    rise: 0.05,
    going: 0.4,
  };
  const steep = {
    site: { grade: 25, fall: "south", clearance: 0.45, access: "south", foundation: "stumps" },
    stumps: [
      { x: 0, z: 0 },
      { x: 0, z: -30 },
    ],
    walls: [],
    steps: [downhill],
  };
  const capped = stepFlight(downhill, steep);
  assert.equal(capped.count, 48);
  assert.equal(capped.rise, 0.05);
});

test("the setup wizard offers skip and the four starters", () => {
  const html = wizardHtml(null);
  assert.match(html, /Setup Wizard/);
  assert.match(html, /Skip/);
  assert.match(html, /data-setup="next"/);
  assert.match(html, /1 Build/);
  assert.match(html, /Studio 45 m²/);
  const siteStep = wizardHtml({ step: 2, source: "generate", preset: "flat", grade: 0, fall: "south" });
  assert.match(siteStep, /Flat lot/);
  assert.match(siteStep, /Rolling hills/);
  assert.match(siteStep, /Import/);
  assert.match(siteStep, /A slope/);
  const design = wizardHtml({
    step: 1,
    source: "generate",
    preset: "slope",
    grade: 14,
    fall: "west",
    clearance: 0.8,
    access: "east",
    foundation: "slab",
    bedrooms: 3,
    bathrooms: 2,
    targetArea: 160,
    openKitchen: true,
    stories: 1,
    layout: "template",
    template: "baseline",
    deck: true,
  });
  assert.match(design, /Studio 45 m²/);
  assert.match(design, /6 m × 9 m/);
  assert.match(design, /Hilltop/);
  assert.match(design, /McCarrs Creek/);
  assert.match(design, /Castello/);
  assert.match(design, /Fabshack/);
  assert.match(design, /value="0.80"/);
  assert.match(design, /data-fall="west"[^>]*active|active[^>]*data-fall="west"/);
  assert.match(design, /data-foundation="slab"[^>]*active|active[^>]*data-foundation="slab"/);
  assert.match(design, /data-setup="next"/);
  assert.match(siteStep, /data-setup="back"/);
});
