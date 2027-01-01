import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "../js/vendor/three.module.js";
import {
  FURN,
  FURN_CATS,
  addFurniture3d,
  furnMatches,
  moveFurniture,
  placeFurniture,
  setFurnitureDim,
} from "../js/furniture.js";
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

const LEGACY = {
  plant: { w: 0.45, d: 0.45, h: 0.45, label: "Plant" },
  sofa: { w: 2.2, d: 0.9, h: 0.74, label: "Sofa" },
  bed: { w: 2.0, d: 1.6, h: 0.8, label: "Bed" },
  table: { w: 1.4, d: 0.8, h: 0.75, label: "Table" },
  bench: { w: 2.4, d: 0.6, h: 0.92, label: "Bench" },
  robe: { w: 1.8, d: 0.6, h: 2.1, label: "Robe" },
  wc: { w: 0.4, d: 0.7, h: 0.71, label: "WC" },
  tank: { w: 1.8, d: 0.6, h: 0.52, label: "Blue-tongue" },
};

const REQUIRED = {
  living: ["sofa", "sectional", "armchair", "recliner", "coffee", "side", "tvstand", "bookshelf", "lamp", "rug", "fireplace"],
  kitchen: ["table", "chair", "island", "stool", "fridge", "oven", "dishwasher", "sink", "microwave", "pantry", "bench", "cooktop", "rangehood"],
  bedroom: ["king", "queen", "single", "bunk", "bed", "nightstand", "robe", "dresser", "vanitydesk"],
  bathroom: ["shower", "tub", "wc", "basin", "towel", "linen"],
  laundry: ["washer", "dryer", "laundry", "shelf", "hwu"],
  office: ["desk", "standdesk", "officechair", "filing", "monitor", "printer"],
  entry: ["console", "shoes", "coat", "ottoman"],
  outdoor: ["patio", "lounge", "bbq", "poollounge", "plant", "tank"],
  garage: ["workbench", "tools", "bike", "bay", "rack"],
  smart: [
    "hub",
    "router",
    "speaker",
    "thermostat",
    "smarttv",
    "doorbell",
    "camin",
    "camout",
    "lock",
    "dimmer",
    "blinds",
    "vacuum",
    "detector",
    "plug",
    "evcharge",
    "solarinv",
    "homebatt",
  ],
  hvac: ["split", "condenser", "ducted", "exhaust"],
};

test("the catalog keeps every original type and covers each house category", () => {
  for (const [id, spec] of Object.entries(LEGACY)) {
    assert.equal(FURN[id].w, spec.w);
    assert.equal(FURN[id].d, spec.d);
    assert.equal(FURN[id].h, spec.h);
    assert.equal(FURN[id].label, spec.label);
  }
  assert.deepEqual(
    FURN_CATS.map((c) => c.id),
    Object.keys(REQUIRED),
  );
  for (const [cat, ids] of Object.entries(REQUIRED)) {
    for (const id of ids) {
      assert.equal(FURN[id].category, cat, id);
      assert.ok(FURN[id].label);
      assert.ok(FURN[id].w > 0 && FURN[id].d > 0 && FURN[id].h > 0);
    }
  }
  for (const [id, spec] of Object.entries(FURN)) {
    assert.ok(FURN_CATS.some((c) => c.id === spec.category), id);
    assert.ok(spec.form, id);
  }
  assert.equal(furnMatches("hub", "hub", "living"), true);
  assert.equal(furnMatches("sofa", "", "smart"), false);
  assert.equal(furnMatches("doorbell", "door", "all"), true);
  assert.equal(furnMatches("thermostat", "", "smart"), true);
});

test("new pieces and smart devices keep width, depth, and height through schema 7", () => {
  const pieces = ["sectional", "fridge", "king", "tub", "washer", "desk", "bbq", "hub", "homebatt"].map((type, i) => ({
    id: `n${i}`,
    type,
    x: 1 + i * 0.2,
    z: 1.5,
    rot: 0,
    w: FURN[type].w,
    d: FURN[type].d,
    h: FURN[type].h,
  }));
  pieces[7].w = 0.16;
  pieces[7].d = 0.14;
  pieces[7].h = 0.06;
  const saved = serializePlan({ ...createState(), furniture: pieces });
  assert.equal(saved.version, 7);
  const loaded = importPlanData(saved);
  assert.equal(loaded.furniture.length, pieces.length);
  for (let i = 0; i < pieces.length; i++) {
    assert.equal(loaded.furniture[i].type, pieces[i].type);
    assert.equal(loaded.furniture[i].w, pieces[i].w);
    assert.equal(loaded.furniture[i].d, pieces[i].d);
    assert.equal(loaded.furniture[i].h, pieces[i].h);
  }
  const legacy = importPlanData({
    app: "neeky-home-designer",
    version: 7,
    walls: [],
    furniture: [{ type: "sofa", x: 1, z: 1, w: 2.2, d: 0.9 }],
  });
  assert.equal(legacy.furniture[0].type, "sofa");
  assert.equal(legacy.furniture[0].h, FURN.sofa.h);
});

test("smart-device dimensions can go below the furniture minimum", () => {
  const hub = { type: "hub", w: 0.12, d: 0.12, h: 0.04, rot: 0 };
  assert.equal(setFurnitureDim(hub, "w", 0.08), true);
  assert.equal(setFurnitureDim(hub, "d", 0.07), true);
  assert.equal(setFurnitureDim(hub, "h", 0.03), true);
  assert.equal(hub.w, 0.08);
  assert.equal(hub.d, 0.07);
  assert.equal(hub.h, 0.03);
  setFurnitureDim(hub, "w", 0.01);
  assert.equal(hub.w, FURN.hub.min);
});

test("every catalog type places, draws in 3D, and keeps a resized height", () => {
  const state = bedroom();
  const parent = new THREE.Group();
  for (const type of Object.keys(FURN)) {
    if (type === "tank") continue;
    const placed = placeFurniture(type, [3, 2], state, 0);
    assert.equal(placed.valid, true, type);
    assert.equal(placed.w, FURN[type].w);
    assert.equal(placed.h, FURN[type].h);
    const item = { id: type, type, x: 3, z: 2, rot: 0, w: FURN[type].w * 1.1, d: FURN[type].d, h: Math.min(2.4, FURN[type].h * 1.1) };
    const group = addFurniture3d(THREE, parent, item, false);
    assert.ok(group.children.length > 0, type);
    assert.ok(Math.abs(group.scale.x - item.w / FURN[type].w) < 1e-6, type);
    assert.ok(Math.abs(group.scale.y - item.h / FURN[type].h) < 1e-6, type);
    assert.equal(group.position.y, FURN[type].elev || 0);
  }
});
