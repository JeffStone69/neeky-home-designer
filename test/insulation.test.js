import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { WALL_HEIGHT } from "../js/constants.js";
import { houseGlb } from "../js/export-gltf.js";
import { materialsBill } from "../js/export-materials.js";
import { layoutSheet, toDxf, toSvg } from "../js/export-sheet.js";
import { normalizePlan } from "../js/geom.js";
import {
  fillCavityArea,
  insulationRuns,
  insulationTakeoff,
  roofCavityArea,
  wallCavityArea,
} from "../js/insulation.js";
import { materialsSheetLines, takeoff } from "../js/materials.js";
import { defaultRoof } from "../js/roof.js";
import { importPlanData, serializePlan } from "../js/schema.js";
import { applySnapshot, createState, snapshot } from "../js/store.js";

if (typeof globalThis.FileReader !== "function") {
  globalThis.FileReader = class {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then(
        (buf) => {
          this.result = buf;
          this.onloadend?.();
        },
        (err) => {
          this.error = err;
          this.onloadend?.();
        },
      );
    }
  };
}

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

function near(actual, expected, tol = 1e-6) {
  assert.ok(Math.abs(actual - expected) < tol, `${actual} is not within ${tol} of ${expected}`);
}

function parseGlb(buf) {
  const u8 = new Uint8Array(buf);
  const jsonLen = new DataView(buf).getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(u8.subarray(20, 20 + jsonLen)));
}

test("wall insulation fills the cavity and cuts out doors and windows", () => {
  const plan = room();
  const wall = 14 * WALL_HEIGHT - 0.9 * 2.1 - 1.2 * 1.2;
  near(wallCavityArea(plan), wall);
  near(fillCavityArea(plan), 0);
  const roof = roofCavityArea({ ...plan, roof: defaultRoof() });
  const span = 3.2;
  const cross = 4.2;
  const expectedRoof = Math.round(((span / Math.cos((15 * Math.PI) / 180)) * cross) * 1000) / 1000;
  near(roof, expectedRoof);

  const qty = insulationTakeoff(plan, 0);
  near(qty.wallArea, wall);
  near(qty.fillArea, 0);
  near(qty.area, wall + qty.roofArea);
  assert.equal(qty.type, "Glass wool");
  assert.equal(qty.rValue, 2.5);

  const filled = insulationTakeoff({ ...plan, roof: defaultRoof() }, 0);
  assert.ok(filled.fillArea > 0);
  near(filled.fillArea, fillCavityArea({ ...plan, roof: defaultRoof() }));
  near(filled.area, filled.wallArea + filled.fillArea + filled.roofArea);

  const parted = room();
  parted.walls.push({ id: "mid", a: [2, 0], b: [2, 3] });
  near(wallCavityArea(parted), wall + 3 * WALL_HEIGHT);

  const runs = insulationRuns(plan);
  const south = runs.filter((run) => run.wallId === "s");
  assert.equal(south.length, 2);
  near(Math.hypot(south[0].b[0] - south[0].a[0], south[0].b[1] - south[0].a[1]), 1.55);
  near(Math.hypot(south[1].b[0] - south[1].a[0], south[1].b[1] - south[1].a[1]), 1.55);
  assert.ok(runs.every((run) => run.wallId !== "s" || Math.abs(run.a[0] - 2) > 0.4));
});

test("insulation type and R-value are editable and flow into materials", () => {
  const plan = {
    ...room(),
    insulation: { type: "Polyester", rValue: 4.1 },
    materials: { wastage: 0.1 },
  };
  const qty = takeoff(plan).insulation;
  assert.equal(qty.type, "Polyester");
  assert.equal(qty.rValue, 4.1);
  near(qty.orderArea, Math.round(qty.area * 1.1 * 1000) / 1000);

  const lines = materialsSheetLines(plan);
  assert.ok(lines.includes("Insulation"));
  assert.ok(lines.some((line) => line.includes("Polyester R4.1")));
  assert.ok(lines.some((line) => line.startsWith("Insulation ") && line.includes("m2")));

  const bill = materialsBill(plan);
  const total = bill.items.find((item) => item.section === "insulation" && item.code === "insulation");
  assert.equal(total.name, "Polyester R4.1");
  assert.equal(total.unit, "m2");
  assert.equal(total.wastage, true);
  near(total.net, qty.area, 0.001);
  near(total.quantity, qty.orderArea, 0.001);
  assert.ok(bill.items.some((item) => item.code === "wall" && item.section === "insulation"));
  assert.ok(bill.items.some((item) => item.code === "roof" && item.section === "insulation"));

  const svg = toSvg(layoutSheet(plan, { scale: 50, date: "2026-12-19" }));
  assert.match(svg, /Insulation/);
  assert.match(svg, /Polyester/);
  const dxf = toDxf({ ...plan, rooms: [] });
  assert.match(dxf, /INSULATION/);
});

test("schema 7 loads a missing insulation object and round-trips an edited one", () => {
  const file = JSON.parse(readFileSync(new URL("../plans/belli-park-6x9-plan.json", import.meta.url), "utf8"));
  assert.equal(file.insulation, undefined);
  const imported = importPlanData(file);
  assert.equal(imported.insulation.type, "Glass wool");
  assert.equal(imported.insulation.rValue, 2.5);
  const saved = serializePlan({ ...imported, rooms: [] });
  assert.equal(saved.version, 7);
  assert.equal(saved.insulation.type, "Glass wool");
  saved.insulation = { type: "Wool", rValue: 3.5 };
  const back = importPlanData(saved);
  assert.equal(back.insulation.type, "Wool");
  assert.equal(back.insulation.rValue, 3.5);

  const bare = importPlanData({ app: "neeky-home-designer", version: 7, walls: [] });
  assert.equal(bare.insulation.type, "Glass wool");
  assert.equal(bare.insulation.rValue, 2.5);

  assert.throws(
    () => importPlanData({ app: "neeky-home-designer", version: 7, walls: [], insulation: [] }),
    /Insulation settings must be an object/,
  );
  assert.throws(
    () => importPlanData({ app: "neeky-home-designer", version: 7, walls: [], insulation: { rValue: "hot" } }),
    /R-value/,
  );
  assert.throws(
    () => importPlanData({ app: "neeky-home-designer", version: 8, walls: [] }),
    /schema 8/,
  );

  const state = createState();
  state.insulation = { type: "Wool", rValue: 3.5 };
  const snap = snapshot(state);
  state.insulation = { type: "Glass wool", rValue: 2.5 };
  applySnapshot(state, snap);
  assert.equal(state.insulation.type, "Wool");
  assert.equal(state.insulation.rValue, 3.5);
  const stored = serializePlan(state);
  assert.equal(stored.showInsulation, undefined);
});

test("the insulation layer is drawn in 3D only when it is shown", async () => {
  const file = JSON.parse(readFileSync(new URL("../plans/belli-park-6x9-plan.json", import.meta.url), "utf8"));
  const plan = normalizePlan(importPlanData(file));
  const hidden = parseGlb(await houseGlb(plan));
  const shown = parseGlb(await houseGlb({ ...plan, showInsulation: true }));
  const hiddenCount = (hidden.nodes || []).filter((node) => node.name === "insulation").length;
  const shownCount = (shown.nodes || []).filter((node) => node.name === "insulation").length;
  assert.equal(hiddenCount, 0);
  assert.ok(shownCount > 0);
});
