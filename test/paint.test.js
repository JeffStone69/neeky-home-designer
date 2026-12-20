import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { materialsBill, materialsBillCsv } from "../js/export-materials.js";
import { layoutSheet, toSvg } from "../js/export-sheet.js";
import { mergeCollinear, normalizePlan } from "../js/geom.js";
import { buildHouse } from "../js/house3d.js";
import { materialsSheetLines, takeoff } from "../js/materials.js";
import { paintTakeoff, wallFaceArea, wallFaceLabels } from "../js/paint.js";
import { importPlanData, serializePlan } from "../js/schema.js";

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
    roof: { fillWalls: false },
  };
}

test("painted area per colour is the wall face less openings, times coats", () => {
  const plan = room();
  plan.walls[0].paint = {
    left: { color: "#c45c26", coats: 2 },
    right: { color: "#2f5d50", coats: 3 },
  };
  plan.walls[1].paint = { left: { color: "#C45C26", coats: 2 } };
  const south = wallFaceArea(plan.walls[0], plan.openings);
  const east = wallFaceArea(plan.walls[1], plan.openings);
  assert.ok(Math.abs(south - (4 * 2.7 - 0.9 * 2.1)) < 1e-6);
  assert.ok(Math.abs(east - (3 * 2.7 - 1.2 * 1.2)) < 1e-6);

  const rows = paintTakeoff(plan);
  assert.equal(rows.length, 2);
  const clay = rows.find((row) => row.color === "#c45c26");
  const green = rows.find((row) => row.color === "#2f5d50");
  assert.ok(Math.abs(clay.area - (south + east)) < 1e-6);
  assert.equal(clay.coats, 2);
  assert.ok(Math.abs(clay.coatsArea - (south + east) * 2) < 1e-6);
  assert.ok(Math.abs(green.area - south) < 1e-6);
  assert.equal(green.coats, 3);
  assert.ok(Math.abs(green.coatsArea - south * 3) < 1e-6);

  const mixed = room();
  mixed.walls[0].paint = { left: { color: "#c45c26", coats: 1 }, right: { color: "#c45c26", coats: 3 } };
  const mixedRow = paintTakeoff(mixed)[0];
  assert.equal(mixedRow.coats, null);
  assert.ok(Math.abs(mixedRow.area - south * 2) < 1e-6);
  assert.ok(Math.abs(mixedRow.coatsArea - south * 4) < 1e-6);

  const order = takeoff(plan, { wastage: 0.5 });
  assert.equal(order.paint.length, 2);
  assert.ok(Math.abs(order.paint.find((row) => row.color === "#c45c26").area - clay.area) < 1e-6);
  const lines = materialsSheetLines(plan);
  assert.ok(lines.some((line) => line.startsWith("Paint #c45c26")));
  assert.ok(lines.some((line) => line.includes("2 coats")));
  const svg = toSvg(layoutSheet(plan, { scale: 50, date: "2026-12-19" }));
  assert.match(svg, /Paint #c45c26/);

  const bill = materialsBill(plan);
  const clayItem = bill.items.find((item) => item.section === "paint" && item.code === "c45c26");
  assert.equal(clayItem.unit, "m2");
  assert.equal(clayItem.wastage, false);
  assert.ok(Math.abs(clayItem.quantity - clay.area) < 1e-6);
  assert.ok(Math.abs(clayItem.net - clay.coatsArea) < 1e-6);
  assert.match(materialsBillCsv(plan), /paint,c45c26,Paint #c45c26/);
});

test("schema 7 files without paint still load, and painted walls round-trip", () => {
  const file = JSON.parse(readFileSync(new URL("../plans/belli-park-6x9-plan.json", import.meta.url), "utf8"));
  assert.equal(file.walls[0].paint, undefined);
  const imported = importPlanData(file);
  assert.equal(imported.walls.every((wall) => wall.paint == null), true);
  const saved = serializePlan({ ...imported, rooms: [] });
  assert.equal(saved.version, 7);
  assert.equal(saved.walls.every((wall) => wall.paint == null), true);

  saved.walls[0].paint = { left: { color: "#c45c26", coats: 2 }, right: { color: "#efece4" } };
  const back = importPlanData(saved);
  assert.equal(back.walls[0].paint.left.color, "#c45c26");
  assert.equal(back.walls[0].paint.left.coats, 2);
  assert.equal(back.walls[0].paint.right.color, "#efece4");
  assert.equal(back.walls[0].paint.right.coats, 2);
  const again = serializePlan({ ...back, rooms: [] });
  assert.equal(again.version, 7);
  assert.equal(again.walls[0].paint.left.color, "#c45c26");

  const older = importPlanData({
    app: "neeky-home-designer",
    version: 7,
    walls: [{ a: [0, 0], b: [4, 0] }],
  });
  assert.equal(older.walls[0].paint, undefined);

  assert.throws(
    () =>
      importPlanData({
        app: "neeky-home-designer",
        version: 7,
        walls: [{ a: [0, 0], b: [4, 0], paint: [] }],
      }),
    /paint must be an object/,
  );
  assert.throws(
    () =>
      importPlanData({
        app: "neeky-home-designer",
        version: 7,
        walls: [{ a: [0, 0], b: [4, 0], paint: { left: { color: "clay" } } }],
      }),
    /hex colour/,
  );
});

test("normalize keeps paint on a wall and flips faces when the run reverses", () => {
  const walls = [
    {
      id: "a",
      a: [2, 0],
      b: [0, 0],
      paint: { left: { color: "#c45c26", coats: 2 }, right: { color: "#2f5d50", coats: 1 } },
    },
    { id: "b", a: [2, 0], b: [4, 0] },
  ];
  const merged = mergeCollinear(walls);
  assert.equal(merged.length, 1);
  const plan = normalizePlan({ walls, openings: [], labels: [] });
  assert.equal(plan.walls.length, 1);
  const paint = plan.walls[0].paint;
  assert.ok(paint);
  const colors = [paint.left?.color, paint.right?.color].sort();
  assert.deepEqual(colors, ["#2f5d50", "#c45c26"]);
});

test("an exterior wall labels the room side inside and draws paint in 3D", () => {
  const plan = normalizePlan(room());
  const south = plan.walls.find((wall) => Math.abs(wall.a[1]) < 1e-6 && Math.abs(wall.b[1]) < 1e-6);
  const labels = wallFaceLabels(south, plan.walls);
  assert.equal([labels.left, labels.right].sort().join(","), "Inside,Outside");
  south.paint = { left: { color: "#c45c26", coats: 2 }, right: { color: "#2f5d50", coats: 2 } };
  const names = [];
  const colors = [];
  buildHouse(plan).traverse((obj) => {
    names.push(obj.name);
    if (obj.name === "paint") colors.push(`#${obj.material.color.getHexString()}`);
  });
  assert.equal(names.includes("paint"), true);
  assert.equal(colors.includes("#c45c26"), true);
  assert.equal(colors.includes("#2f5d50"), true);
});
