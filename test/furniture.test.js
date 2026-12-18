import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "../js/vendor/three.module.js";
import { FURN, addFurniture3d, moveFurniture, setFurnitureDim } from "../js/furniture.js";
import { normalizePlan } from "../js/geom.js";
import { importPlanData, serializePlan } from "../js/schema.js";
import { applySnapshot, createState, snapshot } from "../js/store.js";

function bedroom() {
  const walls = [
    { id: "s", a: [0, 0], b: [6, 0] },
    { id: "e", a: [6, 0], b: [6, 4] },
    { id: "n", a: [6, 4], b: [0, 4] },
    { id: "w", a: [0, 4], b: [0, 0] },
  ];
  const plan = normalizePlan({ walls, openings: [], labels: [{ name: "Bedroom", at: [3, 2] }] });
  return {
    walls: plan.walls,
    openings: [],
    rooms: plan.rooms,
    alt: false,
    snap: 0.25,
    furniture: [],
  };
}

function robe(over = {}) {
  return {
    id: "robe-1",
    type: "robe",
    x: 3,
    z: 2,
    rot: 0,
    w: 2.4,
    d: 0.8,
    h: 2.4,
    ...over,
  };
}

test("moving a resized wardrobe keeps width, depth, and height", () => {
  const state = bedroom();
  const item = robe();
  const moved = moveFurniture(item, [3.4, 2.2], state);
  assert.equal(moved.valid, true);
  assert.equal(moved.w, 2.4);
  assert.equal(moved.d, 0.8);
  assert.equal(moved.h, 2.4);
  assert.notEqual(moved.x, item.x);
});

test("wardrobe width, depth, and height survive save and reload", () => {
  const state = createState();
  state.furniture = [robe()];
  const saved = serializePlan(state);
  assert.equal(saved.furniture[0].w, 2.4);
  assert.equal(saved.furniture[0].d, 0.8);
  assert.equal(saved.furniture[0].h, 2.4);
  const loaded = importPlanData(saved);
  const f = loaded.furniture[0];
  assert.equal(f.w, 2.4);
  assert.equal(f.d, 0.8);
  assert.equal(f.h, 2.4);
  const again = serializePlan({ ...createState(), furniture: loaded.furniture });
  assert.equal(again.furniture[0].h, 2.4);
});

test("a missing wardrobe height reloads as the catalog height", () => {
  assert.equal(FURN.robe.h, 2.1);
  const loaded = importPlanData({
    app: "neeky-home-designer",
    version: 7,
    walls: [],
    furniture: [{ type: "robe", x: 1, z: 1, w: 1.8, d: 0.6 }],
  });
  assert.equal(loaded.furniture[0].h, FURN.robe.h);
});

test("dimension edits apply to every furniture type", () => {
  for (const type of Object.keys(FURN)) {
    const item = { type, w: 1, d: 1, h: 1, rot: 0 };
    assert.equal(setFurnitureDim(item, "w", 2.5), true);
    assert.equal(setFurnitureDim(item, "d", 0.9), true);
    assert.equal(setFurnitureDim(item, "h", 1.7), true);
    assert.equal(item.w, 2.5);
    assert.equal(item.d, 0.9);
    assert.equal(item.h, 1.7);
  }
  const plant = { type: "plant", w: 0.45, d: 0.45, h: 0.45 };
  setFurnitureDim(plant, "dia", 0.7);
  assert.equal(plant.w, 0.7);
  assert.equal(plant.d, 0.7);
  const tall = { type: "robe", w: 1.8, d: 0.6, h: 2.1 };
  setFurnitureDim(tall, "h", 9);
  assert.equal(tall.h, 2.7);
  setFurnitureDim(tall, "w", 0.01);
  assert.equal(tall.w, 0.25);
  assert.equal(setFurnitureDim(tall, "name", 1), false);
});

test("undo restores a wardrobe's previous dimensions", () => {
  const state = createState();
  state.furniture = [robe({ w: 1.8, d: 0.6, h: 2.1 })];
  const before = snapshot(state);
  state.furniture[0].w = 2.4;
  state.furniture[0].d = 0.8;
  state.furniture[0].h = 2.4;
  state.past.push(before);
  applySnapshot(state, state.past.pop());
  assert.equal(state.furniture[0].w, 1.8);
  assert.equal(state.furniture[0].d, 0.6);
  assert.equal(state.furniture[0].h, 2.1);
  const saved = serializePlan(state);
  const loaded = importPlanData(saved);
  assert.equal(loaded.furniture[0].w, 1.8);
  assert.equal(loaded.furniture[0].h, 2.1);
});

test("a resized wardrobe scales in 3D on width, depth, and height", () => {
  assert.equal(FURN.robe.h, 2.1);
  const parent = new THREE.Group();
  const group = addFurniture3d(THREE, parent, robe(), false);
  assert.ok(Math.abs(group.scale.x - 2.4 / FURN.robe.w) < 1e-6);
  assert.ok(Math.abs(group.scale.z - 0.8 / FURN.robe.d) < 1e-6);
  assert.ok(Math.abs(group.scale.y - 2.4 / FURN.robe.h) < 1e-6);
});
