import assert from "node:assert/strict";
import test from "node:test";
import { createCommands } from "../js/commands.js";
import { floorArea, normalizeFloor, pointInFloor } from "../js/elements.js";
import { materialsBill } from "../js/export-materials.js";
import {
  COVERINGS,
  COVER_INFO,
  coveringTakeoff,
  defaultCover,
  normalizeCover,
  roomCover,
} from "../js/finish.js";
import { buildHouse } from "../js/house3d.js";
import { COVER_MAT } from "../js/look3d.js";
import { pickHit } from "../js/pick.js";
import { importPlanData, serializePlan } from "../js/schema.js";
import { applySnapshot, createState, snapshot } from "../js/store.js";
import { normalizePlan } from "../js/geom.js";

function walls() {
  return [
    { id: "s", a: [0, 0], b: [4, 0] },
    { id: "e", a: [4, 0], b: [4, 3] },
    { id: "n", a: [4, 3], b: [0, 3] },
    { id: "w", a: [0, 3], b: [0, 0] },
  ];
}

test("six canonical finishes keep legacy ids, aliases, and room defaults", () => {
  assert.deepEqual(COVERINGS, ["tiles", "timber", "carpet", "concrete", "slate", "subfloor"]);
  assert.equal(COVER_INFO.tiles.label, "Ceramic Tile");
  assert.equal(COVER_INFO.timber.colour, "#c59b6d");
  assert.equal(COVER_INFO.carpet.roughness, 0.92);
  assert.equal(COVER_INFO.concrete.pattern, "concrete");
  assert.equal(COVER_INFO.slate.accent, "#5d646b");
  assert.equal(COVER_INFO.subfloor.roughness, 0.75);
  assert.equal(normalizeCover("tiles"), "tiles");
  assert.equal(normalizeCover("ceramic-tile"), "tiles");
  assert.equal(normalizeCover("oak-timber"), "timber");
  assert.equal(normalizeCover("warm-carpet"), "carpet");
  assert.equal(normalizeCover("polished-concrete"), "concrete");
  assert.equal(normalizeCover("terrace-slate"), "slate");
  assert.equal(normalizeCover("vinyl"), null);
  assert.equal(defaultCover({ name: "Bath" }), "tiles");
  assert.equal(defaultCover({ name: "Bedroom 1" }), "carpet");
  assert.equal(defaultCover({ name: "Living" }), "timber");
  assert.equal(roomCover({ name: "Bath", cover: "timber" }), "timber");
  assert.equal(roomCover({ name: "Living", cover: "oak-timber" }), "timber");
  assert.equal(roomCover({ name: "Living" }), "timber");
});

test("floor slabs normalize, hit-test, and keep a default thickness", () => {
  const slab = normalizeFloor({ x: 2, z: 1, w: -1.5, d: -2, rot: 0 });
  assert.equal(slab.x, 0.5);
  assert.equal(slab.z, -1);
  assert.equal(slab.w, 1.5);
  assert.equal(slab.d, 2);
  assert.equal(slab.thickness, 0.12);
  assert.equal(slab.elevation, 0);
  assert.equal(slab.cover, "timber");
  assert.equal(floorArea(slab), 3);
  assert.equal(pointInFloor([1.2, 0], slab), true);
  assert.equal(pointInFloor([4, 4], slab), false);
});

test("covering takeoff adds room floors and drawn slabs by finish", () => {
  const plan = normalizePlan({
    walls: walls(),
    labels: [{ name: "Bath", at: [2, 1.5], cover: "tiles" }],
    floors: [{ id: "fl1", x: 5, z: 0, w: 2, d: 1.5, cover: "slate" }],
  });
  const qty = coveringTakeoff(plan);
  assert.ok(qty.tiles > 8);
  assert.equal(qty.timber, 0);
  assert.equal(qty.carpet, 0);
  assert.equal(qty.concrete, 0);
  assert.equal(qty.slate, 3);
  assert.equal(qty.subfloor, 0);
  assert.equal(qty.slabs.length, 1);
  assert.equal(qty.slabs[0].area, 3);
  assert.ok(qty.area > qty.tiles);
  const bill = materialsBill(plan);
  assert.equal(bill.items.find((item) => item.code === "slate").quantity, 3);
  assert.equal(bill.items.find((item) => item.code === "tiles").unit, "m2");
});

test("schema 7 stores optional floors and accepts Groundplan cover aliases", () => {
  const imported = importPlanData({
    app: "neeky-home-designer",
    version: 7,
    walls: walls(),
    rooms: [{ name: "Living", labelAt: [2, 1.5], cover: "oak-timber" }],
    floors: [{ name: "Porch", x: 5, z: 0, w: 2, d: 1.5, cover: "terrace-slate", thickness: 0.15, elevation: 0.02 }],
  });
  const plan = normalizePlan(imported);
  assert.equal(plan.labels[0].cover, "timber");
  assert.equal(plan.floors.length, 1);
  assert.equal(plan.floors[0].cover, "slate");
  assert.equal(plan.floors[0].thickness, 0.15);
  const saved = serializePlan({ ...plan, rooms: plan.rooms });
  assert.equal(saved.version, 7);
  assert.equal(saved.rooms[0].cover, "timber");
  assert.equal(saved.floors[0].cover, "slate");
  assert.equal(saved.floors[0].name, "Porch");
  const again = normalizePlan(importPlanData(saved));
  assert.equal(again.floors[0].cover, "slate");
  const legacy = importPlanData({
    app: "neeky-home-designer",
    version: 7,
    walls: walls(),
    rooms: [{ name: "Bath", labelAt: [2, 1.5], cover: "tiles" }],
  });
  assert.equal(legacy.floors.length, 0);
  assert.equal(legacy.labels[0].cover, "tiles");
});

test("drawing, painting, and undoing a floor slab stays on the snapshot", () => {
  const state = createState();
  const past = [];
  const api = {
    checkpoint() {
      past.push(snapshot(state));
    },
    commit() {},
    render() {},
    refreshRooms() {},
  };
  const commands = createCommands(state, api);
  api.checkpoint();
  assert.equal(commands.placeFloor({ x: 1, z: 1, w: 2, d: 1.5, cover: "concrete" }), true);
  assert.equal(state.floors.length, 1);
  assert.equal(state.floors[0].cover, "concrete");
  assert.equal(state.floors[0].thickness, 0.12);
  const id = state.floors[0].id;
  api.checkpoint();
  commands.paintCover("floor", id, "subfloor");
  assert.equal(state.floors[0].cover, "subfloor");
  applySnapshot(state, past.at(-1));
  assert.equal(state.floors[0].cover, "concrete");
  const hit = pickHit(
    { ...state, rooms: [], selection: null, camera2d: { x: 2, z: 1.5, zoom: 40 } },
    [2, 1.6],
    { x: 400, y: 300 },
    { width: 800, height: 600 },
  );
  assert.equal(hit.kind, "floor");
  assert.equal(hit.id, id);
});

test("3D room floors and drawn slabs use the six finish materials", () => {
  for (const id of COVERINGS) {
    assert.equal(COVER_MAT[id].isMeshStandardMaterial, true);
    assert.equal(COVER_MAT[id].roughness, COVER_INFO[id].roughness);
  }
  const plan = normalizePlan({
    walls: walls(),
    labels: [{ name: "Living", at: [2, 1.5], cover: "carpet" }],
    floors: [{ id: "fl1", name: "Entry", x: 5, z: 0, w: 2, d: 1.2, thickness: 0.12, cover: "concrete" }],
  });
  const house = buildHouse(plan);
  const meshes = [];
  house.traverse((obj) => {
    if (obj.isMesh) meshes.push(obj);
  });
  const roomFloor = meshes.find((mesh) => mesh.name === "floor" && mesh.userData.roomId);
  const slab = meshes.find((mesh) => mesh.name === "floor-slab");
  assert.ok(roomFloor);
  assert.equal(roomFloor.material, COVER_MAT.carpet);
  assert.ok(slab);
  assert.equal(slab.userData.floorId, "fl1");
  assert.equal(slab.material, COVER_MAT.concrete);
  assert.equal(slab.geometry.parameters.height, 0.12);
});
