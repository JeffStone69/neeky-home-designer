import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { WALL_HEIGHT } from "../js/constants.js";
import { bearerRuns, framingMembers } from "../js/framing.js";
import { normalizePlan } from "../js/geom.js";
import { takeoff } from "../js/materials.js";
import { defaultRoof, roofModel } from "../js/roof.js";
import { importPlanData, serializePlan } from "../js/schema.js";
import { applySnapshot, createState, snapshot } from "../js/store.js";

function room() {
  return {
    walls: [
      { id: "s", a: [0, 0], b: [4, 0] },
      { id: "e", a: [4, 0], b: [4, 3] },
      { id: "n", a: [4, 3], b: [0, 3] },
      { id: "w", a: [0, 3], b: [0, 0] },
    ],
    openings: [
      { id: "d", type: "door", wallId: "s", t: 0.5, width: 0.9, height: 2.1, sill: 0 },
      { id: "win", type: "window", wallId: "e", t: 0.5, width: 1.2, height: 1.2, sill: 0.9 },
    ],
    roof: defaultRoof(),
  };
}

function near(actual, expected, tol = 1e-6) {
  assert.ok(Math.abs(actual - expected) < tol, `${actual} is not within ${tol} of ${expected}`);
}

function stickLength(member) {
  const dx = member.b[0] - member.a[0];
  const dz = member.b[1] - member.a[1];
  const dy = (member.y1 || 0) - (member.y0 || 0);
  return Math.hypot(dx, dy, dz);
}

test("studs, jacks and plates match the materials takeoff", () => {
  const plan = room();
  const before = JSON.stringify(plan);
  const frame = framingMembers(plan);
  const order = takeoff(plan, { wastage: 0 });
  assert.equal(JSON.stringify(plan), before);
  assert.equal(frame.studs.length, order.studs);
  assert.equal(frame.studs.length, 32);
  assert.equal(frame.studs.filter((s) => s.jack).length, 4);
  assert.ok(frame.studs.every((s) => s.height === WALL_HEIGHT));

  const southJacks = frame.studs.filter((s) => s.wallId === "s" && s.jack);
  assert.equal(southJacks.length, 2);
  assert.ok(southJacks.some((s) => Math.abs(s.at - 1.55) < 1e-6));
  assert.ok(southJacks.some((s) => Math.abs(s.at - 2.45) < 1e-6));
  const inDoor = frame.studs.filter((s) => s.wallId === "s" && !s.jack && s.at > 1.55 && s.at < 2.45);
  assert.ok(inDoor.length >= 1);

  const plateLength = frame.plates.reduce((sum, plate) => sum + plate.length, 0);
  near(plateLength, order.plateMetres);
  near(plateLength, 27.1);
  const southBottom = frame.plates.filter((p) => p.wallId === "s" && p.role === "bottom");
  const southTop = frame.plates.filter((p) => p.wallId === "s" && p.role === "top");
  assert.equal(southTop.length, 1);
  near(southTop[0].length, 4);
  assert.equal(southBottom.length, 2);
  near(southBottom[0].length + southBottom[1].length, 3.1);
});

test("wastage orders extra timber and does not add members", () => {
  const plan = room();
  const net = framingMembers(plan);
  const wasted = takeoff(plan, { wastage: 0.1 });
  assert.equal(net.studs.length, wasted.studs);
  assert.equal(wasted.studsOrder, 36);
  assert.ok(wasted.studsOrder > net.studs.length);
  assert.equal(net.rafters.length, wasted.roof.rafters);
  assert.ok(wasted.roof.raftersOrder > net.rafters.length);
});

test("a jack that lands on a grid stud is still drawn beside it", () => {
  const plan = {
    walls: [{ id: "s", a: [0, 0], b: [2.4, 0] }],
    openings: [{ id: "d", type: "door", wallId: "s", t: 0.5, width: 1.2, height: 2.1, sill: 0 }],
  };
  const frame = framingMembers(plan);
  const order = takeoff(plan, { wastage: 0 });
  assert.equal(frame.studs.length, order.studs);
  assert.equal(frame.studs.filter((s) => s.jack).length, 2);
  const grid = [0, 0.6, 1.2, 1.8, 2.4];
  for (const jack of frame.studs.filter((s) => s.jack)) {
    const nearest = grid.reduce((best, station) => Math.min(best, Math.abs(station - jack.at)), 9);
    assert.ok(nearest > 0.02 && nearest < 0.06);
  }
});

test("rafters follow the roof model, including a gable and a joined long rafter", () => {
  const plan = room();
  const skill = roofModel(plan.walls, plan.roof);
  const framed = framingMembers(plan);
  assert.equal(framed.rafters.length, skill.rafterCount);
  assert.equal(framed.rafters.length, 9);
  for (const rafter of framed.rafters) {
    near(stickLength(rafter), skill.rafterLength, 0.002);
    assert.equal(rafter.a[0], rafter.b[0]);
  }

  const gablePlan = { ...plan, roof: { ...defaultRoof(), shape: "gable" } };
  const gable = roofModel(gablePlan.walls, gablePlan.roof);
  const gableFrame = framingMembers(gablePlan);
  assert.equal(gableFrame.rafters.length, gable.rafterCount);
  assert.equal(gableFrame.rafters.length, 18);
  for (const rafter of gableFrame.rafters) near(stickLength(rafter), gable.rafterLength, 0.002);

  const east = roofModel(plan.walls, { ...defaultRoof(), high: "east" });
  const eastFrame = framingMembers({ ...plan, roof: { ...defaultRoof(), high: "east" } });
  assert.equal(eastFrame.rafters.length, east.rafterCount);
  assert.ok(eastFrame.rafters.every((r) => r.a[1] === r.b[1]));

  const longWalls = [
    { id: "s", a: [0, 0], b: [4, 0] },
    { id: "e", a: [4, 0], b: [4, 10] },
    { id: "n", a: [4, 10], b: [0, 10] },
    { id: "w", a: [0, 10], b: [0, 0] },
  ];
  const long = roofModel(longWalls, defaultRoof());
  const longOrder = takeoff({ walls: longWalls, openings: [], roof: defaultRoof() }, { wastage: 0 });
  const longFrame = framingMembers({ walls: longWalls, openings: [], roof: defaultRoof() });
  assert.ok(long.rafterLength > 6);
  assert.ok(longOrder.cuts.some((c) => c.kind === "rafter" && c.length === 6));
  assert.equal(longFrame.rafters.length, long.rafterCount);
  for (const rafter of longFrame.rafters) near(stickLength(rafter), long.rafterLength, 0.002);
});

test("bearers follow stump rows and stumps are the posts already on the plan", () => {
  const stumps = [
    { x: 0, z: 0, size: 0.15, height: 0.45 },
    { x: 1.5, z: 0, size: 0.15, height: 0.45 },
    { x: 3, z: 0, size: 0.15, height: 0.45 },
    { x: 0, z: 1.5, size: 0.15, height: 0.45 },
    { x: 0.05, z: 3, size: 0.15, height: 0.45 },
    { x: 0.1, z: 3, size: 0.15, height: 0.45 },
  ];
  const runs = bearerRuns(stumps);
  assert.equal(runs.length, 1);
  near(runs[0].a[0], 0);
  near(runs[0].b[0], 3);
  near(runs[0].a[1], 0);
  const plan = { ...room(), stumps };
  const before = stumps[0].x;
  const frame = framingMembers(plan);
  frame.stumps[0].x = 9;
  assert.equal(plan.stumps[0].x, before);
  assert.equal(frame.stumps.length, stumps.length);
  assert.equal(frame.bearers.length, 1);
  assert.equal(framingMembers({ walls: [], stumps: [] }).bearers.length, 0);
  assert.equal(framingMembers({ walls: [] }).studs.length, 0);
});

test("the framing toggle is not stored on the plan", () => {
  const state = createState();
  state.framing = true;
  state.walls = room().walls;
  state.openings = room().openings;
  state.roof = defaultRoof();
  const snap = snapshot(state);
  assert.equal(snap.framing, undefined);
  const saved = serializePlan(state);
  assert.equal(saved.framing, undefined);
  assert.equal(saved.version, 7);
  assert.ok(saved.sun);
  assert.ok(saved.electrical);
  state.framing = false;
  applySnapshot(state, snap);
  assert.equal(state.framing, false);
});

test("a saved schema 7 plan frames from its own takeoff", () => {
  const file = JSON.parse(readFileSync(new URL("../plans/belli-park-6x9-plan.json", import.meta.url), "utf8"));
  const imported = importPlanData(file);
  const saved = serializePlan(imported);
  assert.equal(saved.version, 7);
  assert.ok(saved.sun);
  assert.ok(imported.sun);
  const plan = normalizePlan(imported);
  const frame = framingMembers(plan);
  const order = takeoff(plan);
  assert.equal(frame.studs.length, order.studs);
  assert.ok(frame.studs.length > 0);
  near(frame.plates.reduce((sum, plate) => sum + plate.length, 0), order.plateMetres);
  assert.equal(frame.rafters.length, order.roof.rafters);
  assert.equal(frame.stumps.length, plan.stumps.length);
  assert.ok(frame.bearers.length > 0);
  assert.throws(() => importPlanData({ app: "neeky-home-designer", version: 8, walls: [] }), /schema 8/);
});
