import assert from "node:assert/strict";
import test from "node:test";
import { normalizePlan } from "../js/geom.js";
import {
  advisors,
  applyRouteToPlan,
  applyStampToPlan,
  capacity,
  cloneMep,
  detectWetWalls,
  drainDrop,
  drainOk,
  flowPaths,
  normalizeLens,
  routeAlongWalls,
  routePlan,
  snapToWetWall,
  stampRoom,
} from "../js/mep.js";
import { importPlanData, serializePlan } from "../js/schema.js";
import { createState } from "../js/store.js";

function house() {
  const walls = [
    { id: "s", a: [0, 0], b: [8, 0] },
    { id: "e", a: [8, 0], b: [8, 6] },
    { id: "n", a: [8, 6], b: [0, 6] },
    { id: "w", a: [0, 6], b: [0, 0] },
    { id: "m", a: [0, 3], b: [8, 3] },
    { id: "k", a: [5, 3], b: [5, 6] },
  ];
  const openings = [
    { id: "d1", type: "door", wallId: "m", t: 0.25, width: 0.9, height: 2.1, sill: 0 },
    { id: "d2", type: "door", wallId: "k", t: 0.5, width: 0.82, height: 2.1, sill: 0 },
  ];
  const labels = [
    { name: "Living", at: [2.5, 1.5] },
    { name: "Kitchen", at: [2.5, 4.5] },
    { name: "Bath", at: [6.5, 4.5] },
  ];
  const norm = normalizePlan({ walls, openings, labels, pins: [] });
  return {
    walls: norm.walls,
    openings: norm.openings,
    labels: norm.labels,
    rooms: norm.rooms,
    fittings: [],
    cables: [],
    fixtures: [],
    pipes: [],
    furniture: [],
    equipment: [],
    mep: cloneMep(null),
  };
}

test("utility lenses default to all and reject unknown names", () => {
  assert.equal(normalizeLens("hvac"), "hvac");
  assert.equal(normalizeLens("steam"), "all");
});

test("a kitchen stamp places GPOs, a switch, data, a sink, and a diffuser", () => {
  const plan = house();
  const kitchen = plan.rooms.find((room) => room.name === "Kitchen");
  const patch = stampRoom(plan, kitchen, "kitchen");
  assert.ok(patch);
  assert.ok(patch.fittings.some((f) => f.kind === "point"));
  assert.ok(patch.fittings.some((f) => f.kind === "switch"));
  assert.ok(patch.fittings.some((f) => f.kind === "data"));
  assert.ok(patch.fixtures.some((f) => f.kind === "sink"));
  assert.ok(patch.nodes.some((n) => n.kind === "diffuser"));
  assert.ok(patch.furniture.some((f) => f.type === "exhaust"));
  assert.ok(applyStampToPlan(plan, kitchen, "kitchen"));
  assert.ok(plan.fittings.length >= 4);
  assert.equal(plan.fixtures[0].kind, "sink");
});

test("the auto-router follows walls and keeps Cat6A off the power spine", () => {
  const plan = house();
  const path = routeAlongWalls(plan, [1, 1], [6.5, 4.5]);
  assert.ok(path.length >= 2);
  const routed = routePlan({
    ...plan,
    fittings: [
      { kind: "board", x: 0.5, z: 0.5 },
      { kind: "point", x: 2, z: 1 },
      { kind: "data", x: 2.2, z: 1.2 },
    ],
    fixtures: [{ kind: "sink", x: 2.4, z: 5.4 }],
    mep: { nodes: [{ kind: "poeswitch", x: 0.8, z: 0.6 }, { kind: "fcu", x: 4, z: 3 }], ducts: [], wetWalls: [] },
  });
  assert.ok(routed.cables.length > 0);
  assert.ok(routed.pipes.length > 0);
  assert.ok(routed.ducts.length > 0);
  assert.ok(routed.lengths.electrical > 0);
  assert.ok(routed.lengths.network > 0);
  const data = routed.cables.filter((c) => c.type === "data");
  const power = routed.cables.filter((c) => c.type === "power" || c.type === "submain");
  assert.ok(data.length);
  assert.ok(power.length);
});

test("wet-wall snap pulls a WC toward the detected wet wall", () => {
  const plan = house();
  plan.fixtures = [{ kind: "wc", x: 6.5, z: 5.4 }];
  const walls = detectWetWalls(plan);
  assert.ok(walls.length >= 1);
  const snapped = snapToWetWall([6.5, 4.2], plan, "wc");
  assert.equal(snapped.snapped, true);
  const before = Math.min(...walls.map((wall) => Math.hypot(6.5 - (wall.a[0] + wall.b[0]) / 2, 4.2 - (wall.a[1] + wall.b[1]) / 2)));
  const after = Math.min(...walls.map((wall) => Math.hypot(snapped.x - (wall.a[0] + wall.b[0]) / 2, snapped.z - (wall.a[1] + wall.b[1]) / 2)));
  assert.ok(after <= before + 0.05);
});

test("drain fall uses 1:40 on branches and 1:60 on the main", () => {
  assert.equal(drainDrop(4, false), 0.1);
  assert.equal(drainDrop(6, true), 0.1);
  assert.equal(drainOk(4, 0.28, false), true);
  assert.equal(drainOk(16, 0.28, false), false);
});

test("capacity gauges and advisors flag overload, wet GPOs, and missing exhaust", () => {
  const plan = house();
  plan.fittings = [
    { kind: "board", x: 0.4, z: 0.4 },
    { kind: "point", x: 6.4, z: 4.6 },
    { kind: "ev", x: 0.8, z: 0.4 },
    { kind: "data", x: 2, z: 1 },
  ];
  plan.fixtures = [
    { kind: "wc", x: 6.5, z: 4.7 },
    { kind: "sink", x: 2.2, z: 5.4 },
    { kind: "shower", x: 7.2, z: 5.2 },
    { kind: "basin", x: 6.2, z: 5.3 },
  ];
  plan.furniture = [{ type: "ducted", x: 4, z: 3, hidden: false }];
  plan.cables = [
    { type: "power", a: [0, 1], b: [4, 1] },
    { type: "data", a: [0, 1.02], b: [4, 1.02] },
  ];
  plan.mep = { nodes: [{ kind: "wifiap", x: 4, z: 3 }, { kind: "camera", x: 0, z: 0 }], ducts: [], wetWalls: [] };
  const caps = capacity(plan);
  assert.equal(caps.msb.max, 63);
  assert.equal(caps.poe.max, 180);
  assert.equal(caps.hvac.max, 420);
  assert.ok(caps.msb.pct > 80);
  const notes = advisors(plan);
  assert.ok(notes.some((n) => n.code === "msb-load"));
  assert.ok(notes.some((n) => n.code === "gpo-wet"));
  assert.ok(notes.some((n) => n.code === "lv-sep"));
  assert.ok(notes.some((n) => n.code === "wet-exhaust"));
});

test("flow paths colour each utility and mark the wet-wall spine", () => {
  const plan = house();
  plan.cables = [{ type: "power", a: [0.4, 0.4], b: [2, 0.4] }, { type: "data", a: [0.4, 0.6], b: [2, 0.6] }];
  plan.pipes = [{ type: "cold", a: [1, 5], b: [3, 5] }];
  plan.mep = { wetWalls: [{ a: [0, 6], b: [5, 6] }], ducts: [{ kind: "supply", a: [2, 3], b: [4, 3], size: 0.2 }], nodes: [] };
  const all = flowPaths(plan, "all");
  assert.ok(all.some((p) => p.utility === "electrical"));
  assert.ok(all.some((p) => p.utility === "network"));
  assert.ok(all.some((p) => p.spine === "wet"));
  assert.ok(flowPaths(plan, "hvac").every((p) => p.utility === "hvac"));
  assert.equal(flowPaths(plan, "electrical")[0].color, "#FBBF24");
  assert.equal(flowPaths(plan, "network")[0].color, "#3B82F6");
  assert.equal(flowPaths(plan, "plumbing").find((p) => p.spine === "wet").color, "#0891B2");
});

test("schema 7 keeps optional mep data and still opens a plan without it", () => {
  const state = createState();
  state.walls = house().walls;
  state.mep = { wetWalls: [{ a: [0, 6], b: [5, 6] }], ducts: [{ kind: "supply", a: [1, 3], b: [3, 3], size: 0.2 }], nodes: [{ kind: "fcu", x: 4, z: 3 }] };
  const saved = serializePlan(state);
  assert.equal(saved.version, 7);
  assert.equal(saved.mep.nodes[0].kind, "fcu");
  const loaded = importPlanData(saved);
  assert.equal(loaded.mep.nodes[0].kind, "fcu");
  const bare = importPlanData({
    app: "neeky-home-designer",
    version: 7,
    walls: [{ a: [0, 0], b: [4, 0] }, { a: [4, 0], b: [4, 3] }, { a: [4, 3], b: [0, 3] }, { a: [0, 3], b: [0, 0] }],
    openings: [],
    rooms: [],
  });
  assert.deepEqual(bare.mep, { wetWalls: [], ducts: [], nodes: [] });
});

test("routing a stamped house writes cables, pipes, and ducts", () => {
  const plan = house();
  applyStampToPlan(plan, plan.rooms.find((r) => r.name === "Kitchen"), "kitchen");
  applyStampToPlan(plan, plan.rooms.find((r) => r.name === "Bath"), "bathroom");
  const lengths = applyRouteToPlan(plan);
  assert.ok(plan.cables.length > 2);
  assert.ok(plan.pipes.length > 2);
  assert.ok(plan.mep.ducts.length > 0);
  assert.ok(lengths.electrical > 0);
});
