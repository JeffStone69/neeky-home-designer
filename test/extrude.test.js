import assert from "node:assert/strict";
import test from "node:test";
import {
  cameraPoseChanged,
  createResourceBag,
  defaultWizardPreview,
  extrudeFitPose,
  extrudeHint,
  extrudeOrbitLimits,
  normalizePlanExtrude,
  normalizeWizardPreview,
  planExtrudeOn,
  planSyncKey,
  roomLabelAnchors,
  shouldRebuildExtrude,
  wizardPreviewHint,
  wizardPreviewMount,
} from "../js/extrude.js";
import { defaultWizardDraft } from "../js/wizard.js";
import { serializePlan } from "../js/schema.js";
import { createState } from "../js/store.js";

function rectPlan() {
  return {
    walls: [
      { a: [0, 0], b: [4, 0] },
      { a: [4, 0], b: [4, 3] },
      { a: [4, 3], b: [0, 3] },
      { a: [0, 3], b: [0, 0] },
    ],
    openings: [{ wallId: "s", t: 0.5, type: "door", width: 0.9 }],
    rooms: [{ name: "Studio", centroid: [2, 1.5] }],
    labels: [{ name: "Studio", at: [2, 1.5] }],
    decks: [{ x: 0, z: 3, w: 4, d: 2 }],
    stumps: [{ x: 0, z: 0, height: 0.45 }],
    site: {
      grade: 8,
      fall: "south",
      foundation: "stumps",
      terrain: { x: -2, z: -2, cell: 1, cols: 2, rows: 2, heights: [0, 0.1, 0.2, 0.1, 0.3, 0.2, 0.4, 0.3, 0.5] },
      water: -0.4,
    },
  };
}

test("plan extrude and wizard preview modes stay view-only defaults", () => {
  assert.equal(normalizePlanExtrude(true), "tilt");
  assert.equal(normalizePlanExtrude("tilt"), "tilt");
  assert.equal(normalizePlanExtrude("flat"), "flat");
  assert.equal(planExtrudeOn("on"), true);
  assert.equal(planExtrudeOn(false), false);
  assert.equal(defaultWizardPreview(), "3d");
  assert.equal(normalizeWizardPreview("2d"), "2d");
  assert.equal(normalizeWizardPreview("nope"), "3d");
  assert.equal(wizardPreviewMount(3, "3d"), true);
  assert.equal(wizardPreviewMount(3, "2d"), false);
  assert.equal(wizardPreviewMount(2, "3d"), false);
  assert.equal(defaultWizardDraft().previewMode, "3d");
});

test("extrude camera poses tilt above the plan and reset to top-down", () => {
  const plan = rectPlan();
  const tilt = extrudeFitPose(plan, { tilt: true });
  const top = extrudeFitPose(plan, { tilt: false });
  assert.ok(tilt.position[1] > tilt.target[1]);
  assert.ok(Math.abs(tilt.position[0] - tilt.target[0]) > 1);
  assert.ok(top.position[1] > tilt.position[1]);
  assert.ok(Math.abs(top.position[0] - top.target[0]) < 0.05);
  const limits = extrudeOrbitLimits();
  assert.equal(limits.enableRotate, true);
  assert.equal(limits.enablePan, true);
  assert.equal(limits.enableZoom, true);
  assert.ok(limits.maxPolarAngle < Math.PI / 2);
  assert.match(extrudeHint(), /rotate/);
  assert.match(extrudeHint(), /pan/);
  assert.match(extrudeHint(), /zoom/);
  assert.match(wizardPreviewHint("3d"), /rotate/);
  assert.match(wizardPreviewHint("2d"), /Flat preview/);
});

test("plan sync key changes when walls, labels, terrain, or water change", () => {
  const plan = rectPlan();
  const key = planSyncKey(plan);
  assert.equal(shouldRebuildExtrude(key, plan), false);
  const moved = { ...plan, walls: plan.walls.map((w, i) => (i ? w : { a: [0.5, 0], b: w.b })) };
  assert.equal(shouldRebuildExtrude(key, moved), true);
  const renamed = { ...plan, rooms: [{ name: "Hall", centroid: [2, 1.5] }] };
  assert.equal(shouldRebuildExtrude(key, renamed), true);
  const wet = { ...plan, site: { ...plan.site, water: -0.2 } };
  assert.equal(shouldRebuildExtrude(key, wet), true);
  const raised = {
    ...plan,
    site: { ...plan.site, terrain: { ...plan.site.terrain, heights: plan.site.terrain.heights.map((h) => h + 0.2) } },
  };
  assert.equal(shouldRebuildExtrude(key, raised), true);
  assert.deepEqual(roomLabelAnchors(plan), [{ name: "Studio", x: 2, z: 1.5 }]);
  assert.deepEqual(roomLabelAnchors({ labels: [{ name: "Deck", at: [1, 4] }] }), [{ name: "Deck", x: 1, z: 4 }]);
});

test("camera pose compare and resource bag dispose once", () => {
  const a = { distance: 12, polar: 0.8, yaw: 0.2, targetX: 1, targetZ: 2 };
  assert.equal(cameraPoseChanged(a, { ...a }), false);
  assert.equal(cameraPoseChanged(a, { ...a, yaw: 0.4 }), true);
  const bag = createResourceBag();
  let n = 0;
  bag.add({
    dispose() {
      n += 1;
    },
  });
  bag.add({
    dispose() {
      n += 1;
    },
  });
  assert.equal(bag.size, 2);
  bag.dispose();
  bag.dispose();
  assert.equal(n, 2);
  assert.equal(bag.size, 0);
  assert.equal(bag.closed, true);
});

test("extrude view flags are not written into a schema 7 save", () => {
  const state = createState();
  state.walls = rectPlan().walls;
  state.planExtrude = true;
  const saved = serializePlan(state);
  assert.equal(saved.version, 7);
  assert.equal(saved.planExtrude, undefined);
  assert.equal(saved.previewMode, undefined);
});
