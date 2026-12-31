import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {
  BAY_D,
  BAY_W,
  RAMP_SLOPE,
  basementForPlan,
  basementModel,
  basementOrderLines,
  basementQuantities,
  fitBasement,
  parkingBays,
  rampModel,
  stairCorners,
  stairFlight,
  yardArea,
  yardStrips,
} from "../js/basement.js";
import { pointInPoly } from "../js/geom.js";
import { materialsBill, materialsBillCsv, materialsBillJson } from "../js/export-materials.js";
import { toDxf, toSvg, layoutSheet } from "../js/export-sheet.js";
import { materialsSheetLines, takeoff } from "../js/materials.js";
import { importPlanData, serializePlan } from "../js/schema.js";

const baseline = JSON.parse(fs.readFileSync(new URL("../plans/baseline-6x9-plan.json", import.meta.url), "utf8"));

function wallsOf(w, d) {
  return [
    { id: "s", a: [0, 0], b: [w, 0] },
    { id: "e", a: [w, 0], b: [w, d] },
    { id: "n", a: [w, d], b: [0, d] },
    { id: "w", a: [0, d], b: [0, 0] },
  ];
}

function boxPlan(extra = {}) {
  return { walls: wallsOf(4, 3), openings: [], ...extra };
}

test("a basement fitted south hangs past the outside face under the yard", () => {
  const placed = basementForPlan(wallsOf(4, 3), null);
  assert.equal(placed.extend, "south");
  assert.equal(placed.ramp, "south");
  assert.equal(placed.height, 2.4);
  const houseSouth = -0.1;
  const houseNorth = 3.1;
  assert.ok(placed.z < houseSouth - 1, `south edge ${placed.z} should clear the wall`);
  assert.ok(Math.abs(placed.z + placed.d - houseNorth) < 1e-6);
  assert.ok(placed.x < -0.1);
  assert.ok(placed.x + placed.w > 4.1);
  const yard = yardArea(placed, wallsOf(4, 3));
  assert.ok(yard > 10, `yard ${yard}`);
  const strips = yardStrips(placed, wallsOf(4, 3));
  assert.ok(strips.length >= 1);
  assert.ok(strips.some((strip) => strip.maxZ <= houseSouth + 1e-6));
});

test("the internal stair sits inside the house", () => {
  const walls = wallsOf(8, 6);
  const placed = basementForPlan(walls, null);
  const flight = stairFlight(placed, { basement: placed, walls });
  const house = [
    [-0.1, -0.1],
    [8.1, -0.1],
    [8.1, 6.1],
    [-0.1, 6.1],
  ];
  assert.ok(stairCorners(flight).every((p) => pointInPoly(p, house)));
  assert.equal(flight.rot, 0);
});

test("an east fall fits the basement and the garage out to the east", () => {
  const site = { grade: 8, fall: "east", clearance: 0.45, access: "west", foundation: "stumps" };
  const placed = basementForPlan(wallsOf(6, 4), site);
  assert.equal(placed.extend, "east");
  assert.equal(placed.ramp, "east");
  assert.ok(Math.abs(placed.x - -0.1) < 1e-6);
  assert.ok(placed.x + placed.w > 6.1 + 2);
});

test("offset placement with extend none keeps the typed corner", () => {
  const kept = fitBasement({ w: 5, d: 6, x: 2, z: -4, extend: "none", ramp: "west", height: 2.4 }, wallsOf(4, 3));
  assert.equal(kept.x, 2);
  assert.equal(kept.z, -4);
  assert.equal(kept.extend, "none");
  assert.equal(kept.ramp, "west");
});

test("flat yard grade cuts a 1:5 ramp down to the basement floor", () => {
  const basement = { w: 6, d: 8, x: 0, z: 0, height: 2.4, extend: "none", ramp: "south", rampWidth: 3, bays: 1 };
  const plan = { basement, walls: [], site: null };
  const ramp = rampModel(basement, plan);
  assert.equal(ramp.slope, RAMP_SLOPE);
  assert.equal(ramp.length, 13.5);
  assert.equal(ramp.doorH, 2.1);
  assert.equal(ramp.width, 3);
  assert.ok(ramp.polygon.every((p) => p[1] <= 0 + 1e-6));
  assert.ok(Math.min(...ramp.polygon.map((p) => p[1])) < -10);
  const levels = basementModel(plan).levels;
  assert.equal(levels.ceilingY, -0.75);
  assert.equal(levels.floorY, -3.15);
  assert.equal(ramp.drop, 2.7);
});

test("a downhill fall shortens the garage ramp", () => {
  const basement = {
    w: 6,
    d: 8,
    x: 0,
    z: 0,
    height: 2.4,
    extend: "south",
    ramp: "south",
    rampWidth: 3,
    bays: 1,
  };
  const walls = wallsOf(6, 8);
  const flat = rampModel(basement, { basement, walls, site: null });
  const sloped = rampModel(basement, {
    basement,
    walls,
    site: { grade: 10, fall: "south", clearance: 0.45, access: "north", foundation: "stumps" },
  });
  assert.ok(sloped.length < flat.length / 2, `sloped ${sloped.length} flat ${flat.length}`);
  assert.ok(sloped.length > 1);
  assert.equal(sloped.side, "south");
  assert.ok(Math.min(...sloped.polygon.map((p) => p[1])) < 0);
});

test("parking bays are 2.4 m by 5.4 m and stay inside the footprint", () => {
  const basement = { w: 6, d: 8, x: 0, z: 0, height: 2.4, ramp: "south", bays: 2 };
  const bays = parkingBays(basement);
  assert.equal(bays.length, 2);
  for (const bay of bays) {
    assert.equal(bay.w, BAY_W);
    assert.equal(bay.d, BAY_D);
    assert.ok(bay.x >= 0 && bay.x + bay.w <= 6);
    assert.ok(bay.z >= 0 && bay.z + bay.d <= 8);
  }
  assert.ok(Math.abs(bays[1].x - bays[0].x - BAY_W) < 1e-6);
  const turned = parkingBays({ ...basement, ramp: "east", bays: 1, w: 8, d: 6 });
  assert.equal(turned.length, 1);
  assert.equal(turned[0].w, BAY_D);
  assert.equal(turned[0].d, BAY_W);
  assert.equal(parkingBays({ ...basement, bays: 0 }).length, 0);
  assert.equal(parkingBays({ w: 2, d: 3, x: 0, z: 0, ramp: "south", bays: 2 }).length, 0);
});

test("internal stairs rise from the basement floor to the ground floor", () => {
  const basement = {
    w: 8,
    d: 8,
    x: 0,
    z: 0,
    height: 2.4,
    ramp: "south",
    stairX: 0.35,
    stairZ: 6,
    stairRot: 0,
    stairWidth: 0.9,
  };
  const flight = stairFlight(basement, { basement, walls: [] });
  assert.equal(flight.total, 3.15);
  assert.equal(flight.count, 17);
  assert.ok(flight.rise <= 0.19 + 1e-9);
  assert.ok(Math.abs(flight.count * flight.rise - flight.total) < 1e-9);
  assert.equal(flight.going, 0.25);
  assert.equal(flight.run, 4);
  assert.equal(flight.x, 0.35);
  assert.equal(flight.z, 6);
  const q = basementQuantities({ basement, walls: [] });
  assert.equal(q.stairM2, 3.6);
  assert.equal(q.floorM2, 64);
  assert.equal(q.slabM3, 9.6);
  assert.equal(q.bays, 1);
});

test("quantities are net and join the materials list and the bill", () => {
  const basement = { w: 6, d: 8, x: 0, z: 0, height: 2.4, extend: "none", ramp: "south", rampWidth: 3, bays: 2 };
  const plan = { ...boxPlan(), basement, materials: { wastage: 0.1 }, roof: { fillWalls: false } };
  const q = basementQuantities(plan);
  assert.equal(q.floorM2, 48);
  assert.equal(q.slabM3, 7.2);
  assert.equal(q.wallM2, 69.3);
  assert.equal(q.doorM2, 6.3);
  assert.equal(q.rampM2, 41.302);
  assert.ok(q.yardM2 > 0);
  const lines = materialsSheetLines(plan);
  assert.ok(lines.includes("Basement floor 48.00 m2"));
  assert.ok(lines.includes("Basement slab 7.20 m3"));
  assert.ok(lines.includes("Basement walls 69.30 m2"));
  assert.ok(lines.includes("Parking bays 2"));
  assert.ok(lines.includes("Basement areas are net."));
  assert.equal(takeoff(plan).basement.floorM2, 48);
  assert.equal(materialsSheetLines(boxPlan()).some((line) => line.startsWith("Basement")), false);

  const bill = materialsBill(plan);
  const floor = bill.items.find((item) => item.section === "basement" && item.code === "floor");
  assert.equal(floor.quantity, 48);
  assert.equal(floor.unit, "m2");
  assert.equal(floor.wastage, false);
  const wall = bill.items.find((item) => item.code === "wall" && item.section === "basement");
  assert.equal(wall.quantity, 69.3);
  assert.equal(wall.unit, "m2");
  const csv = materialsBillCsv(plan);
  assert.ok(csv.includes("basement,floor,Basement floor,48,m2"));
  assert.ok(csv.includes("basement,wall,Basement wall,69.3,m2"));
  const json = JSON.parse(materialsBillJson(plan));
  assert.equal(json.items.some((item) => item.section === "basement"), true);
  assert.equal(materialsBill(boxPlan()).items.some((item) => item.section === "basement"), false);
  assert.deepEqual(
    basementOrderLines(q).slice(0, 3),
    ["Basement floor 48.00 m2", "Basement slab 7.20 m3", "Basement walls 69.30 m2"],
  );
});

test("sheets draw the basement, the ramp, the bays, and the stair", () => {
  const basement = basementForPlan(wallsOf(6, 4), null);
  const plan = { walls: wallsOf(6, 4), openings: [], basement, title: "Under yard" };
  const dxf = toDxf(plan);
  assert.ok(dxf.includes("BASEMENT"));
  assert.ok(dxf.includes("RAMP"));
  assert.ok(dxf.includes("BAY"));
  assert.ok(dxf.includes("STAIR"));
  const svg = toSvg(layoutSheet(plan, { scale: 50 }));
  assert.ok(svg.includes("Basement"));
  assert.ok(svg.includes("Ramp"));
  assert.ok(svg.includes("stroke-dasharray"));
});

test("schema 7 round-trips a basement and old saves stay without one", () => {
  const raw = {
    app: "neeky-home-designer",
    version: 7,
    walls: [],
    basement: {
      w: 7.2,
      d: 9,
      x: 1,
      z: -3,
      height: 2.4,
      extend: "south",
      ramp: "south",
      rampWidth: 3,
      bays: 2,
      stairX: 0.4,
      stairZ: 7.5,
      stairRot: 0,
      stairWidth: 0.9,
    },
  };
  const imported = importPlanData(raw);
  assert.equal(imported.basement.w, 7.2);
  assert.equal(imported.basement.z, -3);
  assert.equal(imported.basement.bays, 2);
  assert.equal(imported.basement.stairZ, 7.5);
  const saved = serializePlan({ ...imported, walls: imported.walls, openings: imported.openings });
  assert.equal(saved.version, 7);
  assert.deepEqual(saved.basement, raw.basement);

  const legacy = importPlanData(baseline);
  assert.equal(legacy.basement, null);
  const legacySaved = serializePlan(legacy);
  assert.equal(Object.hasOwn(legacySaved, "basement"), false);
  assert.equal(legacySaved.version, 7);

  const empty = importPlanData({ app: "neeky-home-designer", version: 7, walls: [] });
  assert.equal(empty.basement, null);
  const defaults = importPlanData({ app: "neeky-home-designer", version: 7, walls: [], basement: {} });
  assert.equal(defaults.basement.height, 2.4);
  assert.equal(defaults.basement.extend, "south");
  assert.equal(defaults.basement.rampWidth, 3);
});

test("a basement that is out of range is rejected", () => {
  const bad = (basement) =>
    importPlanData({ app: "neeky-home-designer", version: 7, walls: [], basement });
  assert.throws(() => bad({ height: 5 }), /height/);
  assert.throws(() => bad({ w: 0.2 }), /width/);
  assert.throws(() => bad({ extend: "up" }), /extend/);
  assert.throws(() => bad({ ramp: "down" }), /ramp/);
  assert.throws(() => bad({ bays: 1.5 }), /bays/);
  assert.throws(() => bad({ rampWidth: 1 }), /ramp/);
  assert.throws(() => bad([]), /object/);
});
