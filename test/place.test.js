import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { applyPlacement, assemblyPivot, seatFoundation, translateAssembly } from "../js/place.js";
import { importPlanData, serializePlan } from "../js/schema.js";
import { floorYOf, groundHeight } from "../js/site.js";
import { applySnapshot, checkpoint, createState, snapshot } from "../js/store.js";
import { sampleTerrain, terrainPreset } from "../js/terrain.js";
import { applyWizard } from "../js/templates.js";

const services = JSON.parse(readFileSync(new URL("../plans/services-demo.json", import.meta.url), "utf8"));

function dist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function rel(plan) {
  const wall = plan.walls[0];
  const tank = (plan.fixtures || []).find((f) => f.kind === "tank") || plan.fixtures?.[0];
  const deck = plan.decks?.[0];
  const fitting = plan.fittings?.[0];
  return {
    wallLen: dist(wall.a, wall.b),
    tankFromWall: tank ? dist([tank.x, tank.z], wall.a) : null,
    deckFromWall: deck ? dist([deck.x + deck.w / 2, deck.z + deck.d / 2], wall.a) : null,
    fittingFromWall: fitting ? dist([fitting.x, fitting.z], wall.a) : null,
    tank,
  };
}

function hillyPlan() {
  const plan = applyWizard({
    template: "services",
    grade: 0,
    fall: "south",
    clearance: 0.45,
    foundation: "stumps",
  });
  const hills = terrainPreset("hills");
  plan.site = {
    ...plan.site,
    grade: 0,
    terrain: hills.terrain,
    clearance: 0.45,
    foundation: "stumps",
  };
  seatFoundation(plan);
  return plan;
}

test("moving and rotating the house keeps walls, decks, and services together", () => {
  const plan = importPlanData(structuredClone(services));
  plan.site = { grade: 0, fall: "south", clearance: 0.45, access: "south", foundation: "stumps" };
  const before = rel(plan);
  const tank0 = { x: before.tank.x, z: before.tank.z };
  translateAssembly(plan, 3.5, -2);
  const moved = rel(plan);
  assert.ok(Math.abs(moved.wallLen - before.wallLen) < 1e-6);
  assert.ok(Math.abs(moved.tankFromWall - before.tankFromWall) < 1e-3);
  assert.equal(moved.tank.x, tank0.x + 3.5);
  assert.equal(moved.tank.z, tank0.z - 2);

  applyPlacement(plan, { angle: Math.PI / 2 });
  const turned = rel(plan);
  assert.ok(Math.abs(turned.wallLen - before.wallLen) < 1e-3);
  assert.ok(Math.abs(turned.tankFromWall - before.tankFromWall) < 1e-2);
  if (before.deckFromWall != null) assert.ok(Math.abs(turned.deckFromWall - before.deckFromWall) < 1e-2);
  if (before.fittingFromWall != null) assert.ok(Math.abs(turned.fittingFromWall - before.fittingFromWall) < 1e-2);

  const saved = serializePlan({ ...plan, rooms: plan.labels.map((l) => ({ name: l.name, centroid: l.at, cover: l.cover })) });
  assert.equal(saved.version, 7);
  const back = importPlanData(saved);
  const tank = back.fixtures.find((f) => f.kind === "tank");
  assert.ok(tank);
  assert.ok(Math.abs(tank.x - plan.fixtures.find((f) => f.kind === "tank").x) < 1e-6);
});

test("stumps resize from groundHeight after the house moves across hills", () => {
  const plan = hillyPlan();
  const sample0 = sampleTerrain(plan.site.terrain, 1, 1);
  const before = plan.stumps.map((s) => s.height);
  applyPlacement(plan, { dx: 6, dz: 4 });
  assert.ok(Math.abs(sampleTerrain(plan.site.terrain, 1, 1) - sample0) < 1e-6);
  const after = plan.stumps.map((s) => s.height);
  assert.equal(after.length, before.length);
  assert.ok(after.some((h, i) => Math.abs(h - before[i]) > 0.05), "stump heights should follow the new ground");
  for (const s of plan.stumps) {
    const expectH = Math.max(0.05, floorYOf(plan) - groundHeight(s.x, s.z, plan));
    assert.ok(Math.abs(s.height - expectH) < 1e-3);
  }
  const high = Math.max(...plan.stumps.map((s) => groundHeight(s.x, s.z, plan)));
  assert.ok(floorYOf(plan) + 1e-6 >= high + plan.site.clearance - 0.02);
  assert.ok(Math.min(...plan.stumps.map((s) => floorYOf(plan) - groundHeight(s.x, s.z, plan))) + 1e-6 >= plan.site.clearance - 0.02);
});

test("undo and redo restore placement and stump heights", () => {
  const plan = hillyPlan();
  const state = createState();
  Object.assign(state, {
    walls: plan.walls,
    openings: plan.openings,
    labels: plan.labels,
    furniture: plan.furniture || [],
    decks: plan.decks || [],
    steps: plan.steps || [],
    stumps: plan.stumps || [],
    equipment: plan.equipment || [],
    fittings: plan.fittings || [],
    cables: plan.cables || [],
    fixtures: plan.fixtures || [],
    pipes: plan.pipes || [],
    mep: plan.mep,
    roof: plan.roof,
    site: plan.site,
    basement: plan.basement || null,
  });
  const pivot0 = assemblyPivot(state);
  const heights0 = state.stumps.map((s) => s.height);
  const tank0 = { ...state.fixtures.find((f) => f.kind === "tank") };
  checkpoint(state);
  applyPlacement(state, { dx: 5, dz: -3, angle: Math.PI / 12 });
  assert.ok(Math.hypot(assemblyPivot(state)[0] - pivot0[0], assemblyPivot(state)[1] - pivot0[1]) > 1);
  const prev = state.past.pop();
  state.future.push(snapshot(state));
  applySnapshot(state, prev);
  assert.ok(Math.abs(assemblyPivot(state)[0] - pivot0[0]) < 1e-6);
  assert.ok(Math.abs(assemblyPivot(state)[1] - pivot0[1]) < 1e-6);
  assert.deepEqual(
    state.stumps.map((s) => s.height),
    heights0,
  );
  const tank1 = state.fixtures.find((f) => f.kind === "tank");
  assert.equal(tank1.x, tank0.x);
  assert.equal(tank1.z, tank0.z);
  const nxt = state.future.pop();
  state.past.push(snapshot(state));
  applySnapshot(state, nxt);
  assert.ok(Math.hypot(assemblyPivot(state)[0] - pivot0[0], assemblyPivot(state)[1] - pivot0[1]) > 1);
});
