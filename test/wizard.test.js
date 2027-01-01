import assert from "node:assert/strict";
import test from "node:test";
import { bounds, normalizePlan } from "../js/geom.js";
import { buildHouse } from "../js/house3d.js";
import { wizardHtml } from "../js/panels.js";
import { importPlanData, serializePlan } from "../js/schema.js";
import { groundHeight } from "../js/site.js";
import { makeTerrain, sampleTerrain, terrainPreset, terrainRange } from "../js/terrain.js";
import { applyWizard } from "../js/templates.js";
import { buildWizardPlan, defaultWizardDraft, siteFromGenerate } from "../js/wizard.js";

function draftFor({ preset = "hills", grade = 0, fall = "south", foundation = "stumps", clearance = 0.45, layout = "generate", template = "baseline", site } = {}) {
  const draft = defaultWizardDraft(null);
  draft.preset = preset;
  draft.grade = grade;
  draft.fall = fall;
  draft.foundation = foundation;
  draft.clearance = clearance;
  draft.layout = layout;
  draft.template = template;
  draft.deck = true;
  draft.site = site || siteFromGenerate({ preset, grade, fall, current: null });
  return draft;
}

function footprintHigh(plan) {
  const box = bounds(plan.walls || []);
  let high = -Infinity;
  const consider = (x, z) => {
    const h = groundHeight(x, z, plan);
    if (Number.isFinite(h)) high = Math.max(high, h);
  };
  if (box) {
    for (let x = box.minX; x <= box.maxX + 1e-9; x += 0.5) {
      for (let z = box.minZ; z <= box.maxZ + 1e-9; z += 0.5) consider(x, z);
    }
    consider(box.maxX, box.maxZ);
  }
  for (const deck of plan.decks || []) {
    consider(deck.x, deck.z);
    consider(deck.x + deck.w, deck.z);
    consider(deck.x + deck.w, deck.z + deck.d);
    consider(deck.x, deck.z + deck.d);
  }
  return high;
}

function stumpMeshes(plan) {
  const house = buildHouse(normalizePlan(plan));
  const posts = [];
  house.traverse((obj) => {
    if (obj.name === "stump") posts.push(obj);
  });
  return posts;
}

function assertRaisedPosts(plan, foundation, clearance) {
  assert.equal(plan.site.foundation, foundation);
  assert.equal(plan.site.clearance, clearance);
  assert.ok(plan.stumps.length > 0, `${foundation} should place posts`);
  const heights = plan.stumps.map((s) => s.height);
  assert.ok(Math.min(...heights) + 1e-6 >= clearance, `shortest ${foundation} post ${Math.min(...heights)} is under ${clearance}`);
  const high = footprintHigh(plan);
  assert.ok(high <= -clearance + 0.02, `ground high ${high} should sit at least ${clearance} m under the floor`);
  for (const stump of plan.stumps) {
    const ground = groundHeight(stump.x, stump.z, plan);
    assert.ok(Math.abs(stump.height + ground) < 0.03, `post at ${stump.x},${stump.z} height ${stump.height} should meet ground ${ground}`);
  }
  const posts = stumpMeshes(plan);
  assert.equal(posts.length, plan.stumps.length);
  assert.ok(posts.every((mesh) => mesh.position.y < -clearance / 2 + 0.02));
}

test("wizard commit on generated hills keeps stumps and under-floor clearance", () => {
  const plan = buildWizardPlan(draftFor({ preset: "hills", foundation: "stumps", clearance: 0.45 }));
  assert.ok(plan.site.terrain.heights.length > 4);
  assertRaisedPosts(plan, "stumps", 0.45);
  const saved = serializePlan({ ...normalizePlan(plan), rooms: [] });
  assert.equal(saved.version, 7);
  assert.equal(saved.site.foundation, "stumps");
  assert.equal(saved.site.clearance, 0.45);
  assert.ok(saved.stumps.length > 0);
  const back = importPlanData(saved);
  assert.equal(back.site.foundation, "stumps");
  assert.ok(Math.min(...back.stumps.map((s) => s.height)) >= 0.45 - 1e-6);
});

test("wizard foundations stay consistent on procedural, sloped, and imported terrain", () => {
  const imported = makeTerrain({ x: -20, z: -20, cell: 0.5, cols: 80, rows: 80 }, (x, z) => 0.4 * Math.sin(x * 0.2) + 0.3 * Math.cos(z * 0.18));
  const cases = [
    { preset: "hills", layout: "generate", foundation: "stumps" },
    { preset: "hills", layout: "generate", foundation: "piers" },
    { preset: "valley", layout: "generate", foundation: "skids" },
    { preset: "slope", grade: 12, layout: "generate", foundation: "stumps" },
    { preset: "ridge", layout: "template", template: "mccarrs", foundation: "piers" },
    { preset: "hills", layout: "template", template: "baseline", foundation: "stumps" },
    { preset: "coastal", grade: 8, layout: "template", template: "fabshack", foundation: "skids" },
    {
      preset: "import",
      layout: "generate",
      foundation: "stumps",
      site: {
        grade: 0,
        fall: "south",
        clearance: 0.6,
        access: "north",
        foundation: "stumps",
        terrain: imported,
      },
      clearance: 0.6,
    },
  ];
  for (const item of cases) {
    const plan = buildWizardPlan(draftFor(item));
    assertRaisedPosts(plan, item.foundation, item.clearance ?? 0.45);
  }
});

test("a wizard slab sits on the terrain high point and places no posts", () => {
  for (const item of [
    { preset: "hills", layout: "generate", foundation: "slab" },
    { preset: "slope", grade: 10, layout: "template", template: "castello", foundation: "slab" },
  ]) {
    const plan = buildWizardPlan(draftFor(item));
    assert.equal(plan.site.foundation, "slab");
    assert.equal(plan.stumps.length, 0);
    assert.equal(stumpMeshes(plan).length, 0);
    const high = footprintHigh(plan);
    assert.ok(high <= 0.02, `slab ground high ${high} should meet the floor`);
    assert.ok(high >= -0.05, `slab ground high ${high} should not leave a hanging gap`);
  }
});

test("a flat wizard lot still raises the house on 0.45 m stumps", () => {
  const plan = buildWizardPlan(draftFor({ preset: "flat", foundation: "stumps", clearance: 0.45 }));
  assert.equal(plan.site.terrain, undefined);
  assertRaisedPosts(plan, "stumps", 0.45);
  assert.ok(plan.stumps.every((s) => s.height === 0.45));
  assert.ok(Math.abs(groundHeight(0, 0, plan) + 0.45) < 1e-3);
});

test("applyWizard seats template posts on supplied terrain", () => {
  const preset = terrainPreset("hills");
  const plan = applyWizard({
    template: "baseline",
    grade: 0,
    fall: "east",
    clearance: 0.5,
    foundation: "stumps",
    site: {
      grade: 0,
      fall: "east",
      clearance: 0.5,
      access: "west",
      foundation: "stumps",
      terrain: preset.terrain,
    },
  });
  assertRaisedPosts(plan, "stumps", 0.5);
  const again = applyWizard({
    template: "baseline",
    grade: 0,
    fall: "east",
    clearance: 0.5,
    foundation: "stumps",
    site: plan.site,
  });
  const before = terrainRange(plan.site.terrain);
  const after = terrainRange(again.site.terrain);
  assert.ok(Math.abs(before.min - after.min) < 0.03);
  assert.ok(Math.abs(before.max - after.max) < 0.03);
});

test("reopening the wizard keeps a slope already on the plan", () => {
  const draft = defaultWizardDraft({ grade: 12, fall: "east", clearance: 0.6, access: "west", foundation: "piers" });
  assert.equal(draft.step, 1);
  assert.equal(draft.preset, "slope");
  assert.equal(draft.grade, 12);
  assert.equal(draft.fall, "east");
  assert.equal(draft.site.grade, 12);
  assert.equal(draft.foundation, "piers");
});

test("wizard preview lists the chosen foundation and clearance", () => {
  const draft = draftFor({ preset: "hills", foundation: "stumps", clearance: 0.45 });
  draft.step = 3;
  const plan = buildWizardPlan(draft);
  const html = wizardHtml(draft, plan);
  assert.match(html, /Stumps/);
  assert.match(html, /0\.45/);
  assert.match(html, /clearance/i);
});

test("coastal wizard water follows the seated terrain", () => {
  const draft = draftFor({ preset: "coastal", grade: 8, foundation: "stumps" });
  const before = draft.site.water;
  const plan = buildWizardPlan(draft);
  assert.equal(typeof plan.site.water, "number");
  assert.ok(plan.site.water < before);
  const mid = sampleTerrain(plan.site.terrain, 0, 0);
  assert.ok(Number.isFinite(mid));
});
