import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { importPlanData, serializePlan } from "../js/schema.js";
import { bakeTerrain, groundHeight, hasRelief, hasSlope, stampStumpHeights, stepFlight } from "../js/site.js";
import {
  applyBrush,
  applyRamp,
  applySelection,
  floodSelect,
  makeTerrain,
  sampleTerrain,
  waterCells,
} from "../js/terrain.js";
import { applyWizard } from "../js/templates.js";

const baseline = JSON.parse(readFileSync(new URL("../plans/baseline-6x9-plan.json", import.meta.url), "utf8"));

function slopedPlan(sections) {
  return {
    site: {
      grade: 10,
      fall: "south",
      clearance: 0.45,
      access: "north",
      foundation: "stumps",
      ...(sections ? { sections } : {}),
    },
    stumps: [
      { x: 0, z: 0 },
      { x: 0, z: 6 },
    ],
    walls: [],
    steps: [],
  };
}

test("a missing sections list keeps the single-slope ground height", () => {
  const plan = slopedPlan();
  const tan = Math.tan((10 * Math.PI) / 180);
  assert.equal(hasSlope(plan.site), true);
  assert.equal(hasRelief(plan), true);
  assert.ok(Math.abs(groundHeight(0, 6, plan) + 0.45) < 1e-3);
  assert.ok(Math.abs(groundHeight(0, 0, plan) + (0.45 + 6 * tan)) < 1e-3);
});

test("a level pad sits at its elevation and leaves the surrounding slope", () => {
  const plan = slopedPlan([{ name: "Pad", x: -1, z: 2, w: 2, d: 2, elevation: 0.4, grade: 0, fall: "south" }]);
  const centre = groundHeight(0, 3, plan);
  const north = groundHeight(0, 6, plan);
  const south = groundHeight(0, 0, plan);
  const padNorth = groundHeight(0, 3.9, plan);
  const baseCentre = groundHeight(0, 3, slopedPlan());
  assert.ok(Math.abs(centre - padNorth) < 1e-3);
  assert.ok(Math.abs(centre - (baseCentre + 0.4)) < 1e-3);
  assert.ok(north > south);
  assert.ok(Math.abs(north - groundHeight(0, 6, slopedPlan())) < 1e-3);
  const posts = [
    { x: 0, z: 3, size: 0.15, height: 1 },
    { x: 0, z: 6, size: 0.15, height: 1 },
  ];
  const stamped = stampStumpHeights(posts, plan.site, plan);
  const plain = stampStumpHeights(posts, slopedPlan().site, slopedPlan());
  const onPad = stamped.find((s) => s.z === 3);
  const was = plain.find((s) => s.z === 3);
  assert.ok(onPad.height < was.height);
  assert.ok(Math.abs(onPad.height + centre) < 1e-3);
});

test("a later sloped section overrides an earlier pad", () => {
  const plan = slopedPlan([
    { name: "Pad", x: 0, z: 0, w: 4, d: 4, elevation: 0.5, grade: 0, fall: "south" },
    { name: "Bank", x: 1, z: 1, w: 2, d: 2, elevation: 0, grade: 12, fall: "east" },
  ]);
  const west = groundHeight(1.1, 2, plan);
  const east = groundHeight(2.9, 2, plan);
  assert.ok(west > east);
  assert.ok(Math.abs(groundHeight(0.2, 0.2, plan) - groundHeight(0.4, 0.4, plan)) < 1e-3);
});

test("steps follow a raised pad and a missing site still draws the saved flight", () => {
  const step = { x: 0, z: 0, rot: -Math.PI / 2, width: 1.2, count: 3, rise: 0.15, going: 0.28 };
  const raised = slopedPlan([{ name: "Pad", x: -2, z: -4, w: 4, d: 4, elevation: 0.8, grade: 0, fall: "south" }]);
  raised.steps = [step];
  const flight = stepFlight(step, raised);
  assert.ok(flight.count >= 3);
  const file = importPlanData(baseline);
  assert.equal(file.site, null);
  assert.equal(stepFlight(file.steps[0], file).count, file.steps[0].count);
});

test("terrain sections round-trip on schema 7 and old sites stay unchanged", () => {
  const imported = importPlanData(baseline);
  const savedOld = serializePlan({ ...imported, rooms: [] });
  assert.equal(savedOld.version, 7);
  assert.equal(Object.hasOwn(savedOld, "site"), false);

  const sloped = applyWizard({
    template: "baseline",
    grade: 12,
    fall: "east",
    clearance: 0.6,
    access: "west",
    foundation: "piers",
  });
  const savedSlope = serializePlan({ ...sloped, rooms: [] });
  assert.deepEqual(savedSlope.site, {
    grade: 12,
    fall: "east",
    clearance: 0.6,
    access: "west",
    foundation: "piers",
  });

  sloped.site = {
    ...sloped.site,
    sections: [{ name: "Pad", x: -2, z: -3, w: 4, d: 3, elevation: 0.35, grade: 0, fall: "south" }],
  };
  const saved = serializePlan({ ...sloped, rooms: [] });
  assert.equal(saved.version, 7);
  assert.equal(saved.site.sections.length, 1);
  assert.equal(saved.site.sections[0].elevation, 0.35);
  assert.equal(saved.site.sections[0].id, undefined);
  const back = importPlanData(saved);
  assert.equal(back.site.grade, 12);
  assert.equal(back.site.sections[0].name, "Pad");
  assert.equal(back.site.sections[0].elevation, 0.35);
  assert.ok(back.site.sections[0].id);
  assert.throws(
    () =>
      importPlanData({
        app: "neeky-home-designer",
        version: 7,
        walls: [],
        site: { sections: [{ x: 0, z: 0, w: 2, d: 2, elevation: 9 }] },
      }),
    /elevation/,
  );
});

function flatGrid() {
  return makeTerrain({ x: 0, z: 0, cell: 1, cols: 4, rows: 4 }, () => -0.45);
}

test("raise, lower, level, and smooth change the height grid", () => {
  let grid = flatGrid();
  grid = applyBrush(grid, "raise", 2, 2, { radius: 1.2, step: 0.5 });
  assert.ok(sampleTerrain(grid, 2, 2) > -0.45);
  const raised = sampleTerrain(grid, 2, 2);
  grid = applyBrush(grid, "lower", 2, 2, { radius: 1.2, step: 0.25 });
  assert.ok(sampleTerrain(grid, 2, 2) < raised);
  grid = applyBrush(grid, "raise", 2, 2, { radius: 0.6, step: 1 });
  grid = applyBrush(grid, "level", 2, 2, { radius: 1.1, target: -0.2 });
  assert.ok(Math.abs(sampleTerrain(grid, 2, 2) + 0.2) < 0.05);
  grid.heights[0] = -2;
  const before = grid.heights[0];
  grid = applyBrush(grid, "smooth", 0, 0, { radius: 1.2 });
  assert.ok(grid.heights[0] > before);
});

test("a ramp interpolates between the start and end heights", () => {
  let grid = flatGrid();
  grid = applyRamp(grid, [0, 2], [4, 2], { width: 2, h0: -1.2, h1: 0.4 });
  const a = sampleTerrain(grid, 0.2, 2);
  const mid = sampleTerrain(grid, 2, 2);
  const b = sampleTerrain(grid, 3.8, 2);
  assert.ok(a < mid);
  assert.ok(mid < b);
  assert.ok(Math.abs(mid - (-0.4)) < 0.25);
});

test("the magic wand flood-fills contiguous cells at the same height", () => {
  let grid = flatGrid();
  grid = applyBrush(grid, "raise", 1, 1, { radius: 0.6, step: 0.8 });
  const picked = floodSelect(grid, 1, 1, 0.05);
  const other = floodSelect(grid, 4, 4, 0.05);
  assert.ok(picked.length >= 1);
  assert.ok(other.length > picked.length);
  assert.equal(picked.some((i) => other.includes(i)), false);
  const raised = applySelection(grid, picked, "raise", { step: 0.25 });
  assert.ok(sampleTerrain(raised, 1, 1) > sampleTerrain(grid, 1, 1));
});

test("water cells mark ground below the water table", () => {
  let grid = flatGrid();
  grid = applyBrush(grid, "lower", 2, 2, { radius: 1.2, step: 1 });
  const wet = waterCells(grid, -0.7);
  const dry = waterCells(grid, -2);
  assert.ok(wet.length > 0);
  assert.equal(dry.length, 0);
});

test("sculpted terrain round-trips on schema 7 and drives groundHeight, stumps, and steps", () => {
  const imported = importPlanData(baseline);
  const savedOld = serializePlan({ ...imported, rooms: [] });
  assert.equal(Object.hasOwn(savedOld.site || {}, "terrain"), false);

  const plan = slopedPlan();
  plan.walls = [
    { a: [0, 0], b: [6, 0] },
    { a: [6, 0], b: [6, 6] },
    { a: [6, 6], b: [0, 6] },
    { a: [0, 6], b: [0, 0] },
  ];
  plan.site.terrain = bakeTerrain(plan);
  const before = groundHeight(3, 3, plan);
  plan.site.terrain = applyBrush(plan.site.terrain, "lower", 3, 3, { radius: 1.5, step: 0.8 });
  plan.site.water = -0.7;
  const after = groundHeight(3, 3, plan);
  assert.ok(after < before - 0.2);
  assert.equal(hasRelief(plan), true);

  const stamped = stampStumpHeights([{ x: 3, z: 3, size: 0.15, height: 0.45 }], plan.site, plan);
  assert.ok(Math.abs(stamped[0].height + after) < 1e-3);

  const step = { x: 3, z: 3, rot: 0, width: 1.2, count: 3, rise: 0.15, going: 0.28 };
  plan.steps = [step];
  assert.ok(stepFlight(step, plan).count >= 3);

  const saved = serializePlan({
    ...importPlanData(baseline),
    rooms: [],
    site: plan.site,
  });
  assert.equal(saved.version, 7);
  assert.ok(saved.site.terrain.heights.length > 4);
  assert.equal(saved.site.water, -0.7);
  const back = importPlanData(saved);
  assert.ok(Math.abs(groundHeight(3, 3, back) - after) < 0.05);
  assert.equal(back.site.water, -0.7);

  const cleared = serializePlan({ ...importPlanData(baseline), rooms: [] });
  assert.equal(cleared.site, undefined);
});
