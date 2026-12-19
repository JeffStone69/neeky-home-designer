import assert from "node:assert/strict";
import test from "node:test";
import { pickHit } from "../js/pick.js";
import {
  PLANES,
  availablePlanes,
  framingPartOnPlane,
  normalizePlane,
  onPlane,
  selectionOnPlane,
  toolPlane,
} from "../js/planes.js";
import { serializePlan } from "../js/schema.js";
import { createState } from "../js/store.js";

function rectState(plane) {
  const state = createState();
  state.planPlane = plane;
  state.walls = [
    { id: "s", a: [0, 0], b: [4, 0] },
    { id: "e", a: [4, 0], b: [4, 3] },
    { id: "n", a: [4, 3], b: [0, 3] },
    { id: "w", a: [0, 3], b: [0, 0] },
  ];
  state.rooms = [{ id: "r1", name: "Room", points: [[0.1, 0.1], [3.9, 0.1], [3.9, 2.9], [0.1, 2.9]], centroid: [2, 1.5] }];
  state.stumps = [{ id: "st1", x: 0, z: 0, size: 0.15, height: 0.45 }];
  state.furniture = [{ id: "f1", type: "sofa", x: 2, z: 1.5, rot: 0, w: 1.6, d: 0.8, h: 0.8 }];
  state.camera2d = { x: 2, z: 1.5, zoom: 40 };
  return state;
}

const view = { width: 800, height: 600, coarse: false };
const screen = { x: 400, y: 300 };

test("normalizePlane keeps the four plan planes and defaults to all", () => {
  assert.deepEqual(PLANES, ["all", "subfloor", "main", "roof"]);
  assert.equal(normalizePlane("roof"), "roof");
  assert.equal(normalizePlane("attic"), "all");
  assert.equal(normalizePlane(null), "all");
});

test("availablePlanes lists all, subfloor, main, and roof", () => {
  const ids = availablePlanes(createState()).map((p) => p.id);
  assert.deepEqual(ids, ["all", "subfloor", "main", "roof"]);
});

test("onPlane isolates subfloor, main, and roof kinds", () => {
  assert.equal(onPlane("all", "wall"), true);
  assert.equal(onPlane("all", "stump"), true);
  assert.equal(onPlane("all", "roof"), true);
  assert.equal(onPlane("subfloor", "stump"), true);
  assert.equal(onPlane("subfloor", "basement"), true);
  assert.equal(onPlane("subfloor", "ground"), true);
  assert.equal(onPlane("main", "ground"), false);
  assert.equal(onPlane("subfloor", "wall"), false);
  assert.equal(onPlane("subfloor", "furniture"), false);
  assert.equal(onPlane("main", "wall"), true);
  assert.equal(onPlane("main", "furniture"), true);
  assert.equal(onPlane("main", "fitting"), true);
  assert.equal(onPlane("main", "fixture"), true);
  assert.equal(onPlane("main", "steps"), true);
  assert.equal(onPlane("main", "stump"), false);
  assert.equal(onPlane("main", "roof"), false);
  assert.equal(onPlane("roof", "roof"), true);
  assert.equal(onPlane("roof", "wall"), false);
  assert.equal(onPlane("roof", "stump"), false);
  assert.equal(onPlane("roof", "shadow"), false);
  assert.equal(onPlane("all", "shadow"), true);
  assert.equal(onPlane("main", "grid"), true);
  assert.equal(onPlane("roof", "dims"), true);
});

test("framing parts follow the isolated plane", () => {
  assert.equal(framingPartOnPlane("all", "bearers"), true);
  assert.equal(framingPartOnPlane("all", "rafters"), true);
  assert.equal(framingPartOnPlane("subfloor", "bearers"), true);
  assert.equal(framingPartOnPlane("subfloor", "studs"), false);
  assert.equal(framingPartOnPlane("main", "studs"), true);
  assert.equal(framingPartOnPlane("main", "plates"), true);
  assert.equal(framingPartOnPlane("main", "rafters"), false);
  assert.equal(framingPartOnPlane("roof", "rafters"), true);
  assert.equal(framingPartOnPlane("roof", "bearers"), false);
});

test("toolPlane sends stump placement to subfloor and drawing tools to main", () => {
  assert.equal(toolPlane("stumps"), "subfloor");
  assert.equal(toolPlane("ground"), "subfloor");
  assert.equal(toolPlane("wall"), "main");
  assert.equal(toolPlane("furnish"), "main");
  assert.equal(toolPlane("select"), null);
  assert.equal(toolPlane("delete"), null);
});

test("pickHit ignores hidden planes", () => {
  const all = rectState("all");
  assert.equal(pickHit(all, [2, 0], screen, view)?.kind, "wall");
  assert.equal(pickHit(all, [0, 0], screen, view)?.kind, "stump");

  const roof = rectState("roof");
  assert.equal(pickHit(roof, [2, 0], screen, view), null);
  assert.equal(pickHit(roof, [0, 0], screen, view), null);
  assert.equal(pickHit(roof, [2, 1.5], screen, view), null);

  const sub = rectState("subfloor");
  assert.equal(pickHit(sub, [0, 0], screen, view)?.kind, "stump");
  assert.equal(pickHit(sub, [2, 0], screen, view), null);
  assert.equal(pickHit(sub, [2, 1.5], screen, view), null);

  const main = rectState("main");
  assert.equal(pickHit(main, [2, 0], screen, view)?.kind, "wall");
  assert.equal(pickHit(main, [0, 0], screen, view)?.kind, "wall");
  assert.equal(pickHit(main, [2, 1.5], screen, view)?.kind, "furniture");

  const pad = { id: "g1", name: "Pad", x: 5, z: 4, w: 2, d: 2, elevation: 0.4, grade: 0, fall: "south" };
  const subPad = rectState("subfloor");
  subPad.site = { sections: [pad] };
  assert.equal(pickHit(subPad, [6, 5], screen, view)?.kind, "ground");
  const mainPad = rectState("main");
  mainPad.site = { sections: [pad] };
  assert.equal(pickHit(mainPad, [6, 5], screen, view), null);
});

test("selectionOnPlane drops a hit that the isolated plane hides", () => {
  assert.equal(selectionOnPlane("roof", { kind: "wall", id: "s" }), false);
  assert.equal(selectionOnPlane("main", { kind: "wall", id: "s" }), true);
  assert.equal(selectionOnPlane("subfloor", { kind: "stump", id: "st1" }), true);
  assert.equal(selectionOnPlane("all", { kind: "handle", wallId: "s" }), true);
  assert.equal(selectionOnPlane("roof", { kind: "handle", wallId: "s" }), false);
  assert.equal(selectionOnPlane("main", null), true);
});

test("serializePlan stays on schema 7 and omits the view plane", () => {
  const state = rectState("roof");
  const saved = serializePlan(state);
  assert.equal(saved.version, 7);
  assert.equal(saved.planPlane, undefined);
  assert.equal(saved.planRailOpen, undefined);
});
