import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { importPlanData, serializePlan } from "../js/schema.js";
import { groundHeight, hasRelief, hasSlope, stampStumpHeights, stepFlight } from "../js/site.js";
import { applyWizard } from "../js/templates.js";

const belli = JSON.parse(readFileSync(new URL("../plans/belli-park-6x9-plan.json", import.meta.url), "utf8"));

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
  const file = importPlanData(belli);
  assert.equal(file.site, null);
  assert.equal(stepFlight(file.steps[0], file).count, file.steps[0].count);
});

test("terrain sections round-trip on schema 7 and old sites stay unchanged", () => {
  const imported = importPlanData(belli);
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
