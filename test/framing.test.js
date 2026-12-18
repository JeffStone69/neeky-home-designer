import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { WALL_HEIGHT } from "../js/constants.js";
import { bearerRuns, framingMembers } from "../js/framing.js";
import { normalizePlan } from "../js/geom.js";
import { STUD_SPACING, takeoff } from "../js/materials.js";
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

function wallStuds(frame) {
  return frame.studs.filter((s) => s.y0 == null);
}

function wallPlates(frame) {
  return frame.plates.filter((p) => p.role === "top" || p.role === "bottom");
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
  const studs = wallStuds(frame);
  assert.equal(studs.length, order.studs);
  assert.equal(studs.length, 32);
  assert.equal(frame.studs.filter((s) => s.jack).length, 4);
  assert.ok(studs.every((s) => s.height === WALL_HEIGHT));
  assert.ok(studs.every((s) => s.y0 == null && s.y1 == null));

  const southJacks = frame.studs.filter((s) => s.wallId === "s" && s.jack);
  assert.equal(southJacks.length, 2);
  assert.ok(southJacks.some((s) => Math.abs(s.at - 1.55) < 1e-6));
  assert.ok(southJacks.some((s) => Math.abs(s.at - 2.45) < 1e-6));
  const inDoor = frame.studs.filter((s) => s.wallId === "s" && !s.jack && s.at > 1.55 && s.at < 2.45);
  assert.ok(inDoor.length >= 1);

  const plateLength = wallPlates(frame).reduce((sum, plate) => sum + plate.length, 0);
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
  assert.equal(wallStuds(net).length, wasted.studs);
  assert.equal(wasted.studsOrder, 36);
  assert.ok(wasted.studsOrder > wallStuds(net).length);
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
  assert.equal(wallStuds(frame).length, order.studs);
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
  const studs = wallStuds(frame);
  assert.equal(studs.length, order.studs);
  assert.ok(studs.length > 0);
  near(wallPlates(frame).reduce((sum, plate) => sum + plate.length, 0), order.plateMetres);
  assert.equal(frame.rafters.length, order.roof.rafters);
  assert.equal(frame.stumps.length, plan.stumps.length);
  assert.ok(frame.bearers.length > 0);
  assert.throws(() => importPlanData({ app: "neeky-home-designer", version: 8, walls: [] }), /schema 8/);
});

function shell(w = 4, d = 3) {
  return {
    walls: [
      { id: "s", a: [0, 0], b: [w, 0] },
      { id: "e", a: [w, 0], b: [w, d] },
      { id: "n", a: [w, d], b: [0, d] },
      { id: "w", a: [0, d], b: [0, 0] },
    ],
    openings: [],
  };
}

function upperStuds(frame) {
  return frame.studs.filter((s) => s.y0 != null);
}

function edgeLen(a, b) {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

function gridCount(length) {
  return Math.ceil(length / STUD_SPACING - 1e-9) + 1;
}

function onEdge(stud, a, b) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len2 = dx * dx + dz * dz;
  if (!(len2 > 1e-8)) return false;
  const t = ((stud.x - a[0]) * dx + (stud.z - a[1]) * dz) / len2;
  if (t < -0.02 || t > 1.02) return false;
  const px = a[0] + t * dx;
  const pz = a[1] + t * dz;
  if (Math.hypot(stud.x - px, stud.z - pz) > 0.02) return false;
  const rot = Math.atan2(dz, dx);
  const turn = Math.atan2(Math.sin(stud.rot - rot), Math.cos(stud.rot - rot));
  return Math.abs(turn) < 0.05 || Math.abs(Math.abs(turn) - Math.PI) < 0.05;
}

function studsNear(studs, x, z) {
  return studs.filter((s) => Math.hypot(s.x - x, s.z - z) <= 0.02);
}

function plateJoins(plate, p, q) {
  const hit = (x, z) => Math.hypot(plate.a[0] - x, plate.a[1] - z) < 0.02 || Math.hypot(plate.b[0] - x, plate.b[1] - z) < 0.02;
  return hit(p[0], p[1]) && hit(q[0], q[1]);
}

function endHeight(plate, x, z) {
  const da = Math.hypot(plate.a[0] - x, plate.a[1] - z);
  const db = Math.hypot(plate.b[0] - x, plate.b[1] - z);
  assert.ok(Math.min(da, db) < 0.02, `plate misses ${x},${z}`);
  return da <= db ? plate.y0 : plate.y1;
}

function skillionEdges(model) {
  const { box } = model;
  if (model.slopeAxis === "z") {
    const zHigh = model.high === "south" ? box.minZ : box.maxZ;
    const zLow = model.high === "south" ? box.maxZ : box.minZ;
    return {
      high: [[box.minX, zHigh], [box.maxX, zHigh]],
      sides: [
        [[box.minX, zLow], [box.minX, zHigh]],
        [[box.maxX, zLow], [box.maxX, zHigh]],
      ],
    };
  }
  const xHigh = model.high === "west" ? box.minX : box.maxX;
  const xLow = model.high === "west" ? box.maxX : box.minX;
  return {
    high: [[xHigh, box.minZ], [xHigh, box.maxZ]],
    sides: [
      [[xLow, box.minZ], [xHigh, box.minZ]],
      [[xLow, box.maxZ], [xHigh, box.maxZ]],
    ],
  };
}

function gableEnds(model) {
  const { box } = model;
  if (model.slopeAxis === "z") {
    return [
      [[box.minX, box.minZ], [box.minX, box.maxZ]],
      [[box.maxX, box.minZ], [box.maxX, box.maxZ]],
    ];
  }
  return [
    [[box.minX, box.minZ], [box.maxX, box.minZ]],
    [[box.minX, box.maxZ], [box.maxX, box.maxZ]],
  ];
}

function assertSkillion(high) {
  const plan = shell();
  plan.roof = { ...defaultRoof(), shape: "skillion", high };
  const model = roofModel(plan.walls, plan.roof);
  const frame = framingMembers(plan);
  const edges = skillionEdges(model);
  const upper = upperStuds(frame);
  const [highA, highB] = edges.high;
  const highStuds = upper.filter((s) => onEdge(s, highA, highB));
  const highY = model.height(highA[0], highA[1]);
  assert.ok(highY > WALL_HEIGHT + 0.2, high);
  assert.equal(highStuds.length, gridCount(edgeLen(highA, highB)), high);
  assert.equal(studsNear(highStuds, highA[0], highA[1]).length, 1, high);
  assert.equal(studsNear(highStuds, highB[0], highB[1]).length, 1, high);
  for (const stud of highStuds) {
    near(stud.y0, WALL_HEIGHT);
    near(stud.y1, highY);
    near(stud.height, highY - WALL_HEIGHT);
  }

  const highPlates = frame.plates.filter((p) => p.role === "high");
  assert.equal(highPlates.length, 1, high);
  near(highPlates[0].y0, highY);
  near(highPlates[0].y1, highY);
  assert.ok(plateJoins(highPlates[0], highA, highB), high);

  const rakes = frame.plates.filter((p) => p.role === "rake");
  assert.equal(rakes.length, 2, high);
  let sideCount = 0;
  for (const [low, hi] of edges.sides) {
    const sideStuds = upper.filter((s) => onEdge(s, low, hi));
    sideCount += sideStuds.length;
    assert.equal(sideStuds.length, gridCount(edgeLen(low, hi)) - 1, `${high} side`);
    assert.equal(studsNear(sideStuds, low[0], low[1]).length, 0, `${high} low corner`);
    assert.equal(studsNear(sideStuds, hi[0], hi[1]).length, 1, `${high} high corner`);
    for (const stud of sideStuds) {
      near(stud.y0, WALL_HEIGHT);
      near(stud.y1, model.height(stud.x, stud.z));
      near(stud.height, stud.y1 - stud.y0);
      assert.ok(stud.y1 - stud.y0 > 0.02);
    }
    const rake = rakes.find((p) => plateJoins(p, low, hi));
    assert.ok(rake, high);
    near(endHeight(rake, low[0], low[1]), WALL_HEIGHT);
    near(endHeight(rake, hi[0], hi[1]), model.height(hi[0], hi[1]));
  }
  assert.equal(upper.length, highStuds.length + sideCount, high);
  assert.equal(wallStuds(frame).length, takeoff(plan, { wastage: 0 }).studs);
  assert.ok(wallPlates(frame).every((p) => p.y0 == null && p.y1 == null));
}

test("a skillion grows upper studs and plates up to the roof on every high side", () => {
  for (const high of ["south", "north", "east", "west"]) assertSkillion(high);
});

test("a gable grows end studs, raked plates, and a ridge beam", () => {
  for (const [w, d, axis] of [
    [4, 3, "z"],
    [3, 6, "x"],
  ]) {
    const plan = shell(w, d);
    plan.roof = { ...defaultRoof(), shape: "gable" };
    const model = roofModel(plan.walls, plan.roof);
    assert.equal(model.slopeAxis, axis);
    const frame = framingMembers(plan);
    const upper = upperStuds(frame);
    let counted = 0;
    for (const [a, b] of gableEnds(model)) {
      const studs = upper.filter((s) => onEdge(s, a, b));
      counted += studs.length;
      assert.equal(studs.length, gridCount(edgeLen(a, b)) - 2, axis);
      assert.equal(studsNear(studs, a[0], a[1]).length, 0, axis);
      assert.equal(studsNear(studs, b[0], b[1]).length, 0, axis);
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const ridgeY = model.height(mid[0], mid[1]);
      for (const stud of studs) {
        near(stud.y0, WALL_HEIGHT);
        near(stud.y1, model.height(stud.x, stud.z));
        near(stud.height, stud.y1 - stud.y0);
        assert.ok(stud.y1 < ridgeY + 1e-6);
        assert.ok(stud.y1 - WALL_HEIGHT > 0.02);
      }
      const rakes = frame.plates.filter((p) => p.role === "rake" && (plateJoins(p, a, mid) || plateJoins(p, b, mid)));
      assert.equal(rakes.length, 2, axis);
      for (const rake of rakes) {
        const eave = plateJoins(rake, a, mid) ? a : b;
        near(endHeight(rake, eave[0], eave[1]), WALL_HEIGHT);
        near(endHeight(rake, mid[0], mid[1]), ridgeY);
      }
    }
    assert.equal(upper.length, counted, axis);
    const beams = frame.plates.filter((p) => p.role === "ridge");
    assert.equal(beams.length, 1, axis);
    const y = model.height(model.ridge[0][0], model.ridge[0][1]);
    near(beams[0].y0, y);
    near(beams[0].y1, model.height(model.ridge[1][0], model.ridge[1][1]));
    assert.ok(plateJoins(beams[0], model.ridge[0], model.ridge[1]), axis);
    assert.equal(wallStuds(frame).length, takeoff(plan, { wastage: 0 }).studs);
  }
});

test("upper fill framing is omitted when the walls are not filled", () => {
  const roofs = [
    { ...defaultRoof(), fillWalls: false },
    { ...defaultRoof(), shape: "gable", fillWalls: false },
    { ...defaultRoof(), high: "west", fillWalls: false },
    { ...defaultRoof(), pitch: 0 },
  ];
  for (const roof of roofs) {
    const plan = shell();
    plan.roof = roof;
    const frame = framingMembers(plan);
    const label = `${roof.shape || "skillion"} ${roof.high || ""} fill=${roof.fillWalls} pitch=${roof.pitch}`;
    assert.equal(upperStuds(frame).length, 0, label);
    assert.equal(
      frame.plates.some((p) => p.y0 != null || p.role === "high" || p.role === "rake" || p.role === "ridge"),
      false,
      label,
    );
    assert.ok(frame.rafters.length > 0, label);
    assert.equal(wallStuds(frame).length, takeoff(plan, { wastage: 0 }).studs, label);
  }
});
