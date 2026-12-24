import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { barrierTakeoff, wetArea, wrapArea } from "../js/barriers.js";
import { houseGlb } from "../js/export-gltf.js";
import { materialsBill } from "../js/export-materials.js";
import { coveringTakeoff, finishTakeoff, roomCover } from "../js/finish.js";
import { normalizePlan } from "../js/geom.js";
import { hvacCounts, hvacOrderLines } from "../js/hvac.js";
import { materialsSheetLines, takeoff } from "../js/materials.js";
import { electricalOrderLines } from "../js/electrical.js";
import { importPlanData, serializePlan } from "../js/schema.js";
import { braceTakeoff, lintelTakeoff, trimTakeoff } from "../js/trim.js";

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
    labels: [{ name: "Bath", at: [2, 1.5] }],
    rooms: [
      {
        id: "r",
        name: "Bath",
        points: [
          [0.1, 0.1],
          [3.9, 0.1],
          [3.9, 2.9],
          [0.1, 2.9],
        ],
        area: 3.8 * 2.8,
        centroid: [2, 1.5],
      },
    ],
    roof: { fillWalls: false },
    stumps: [
      { x: 0, z: 0 },
      { x: 2, z: 0 },
      { x: 4, z: 0 },
      { x: 0, z: 3 },
      { x: 2, z: 3 },
      { x: 4, z: 3 },
    ],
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

test("barriers count wrap, sarking, and wet-area membrane", () => {
  const plan = room();
  assert.ok(wrapArea(plan) > 30);
  assert.ok(wetArea(plan) > 10);
  const qty = barrierTakeoff({ ...plan, roof: { shape: "skillion", pitch: 15, high: "south", fillWalls: false } });
  assert.ok(qty.sarking > 0);
  near(qty.area, qty.wrap + qty.sarking + qty.wet, 0.002);
  const lines = materialsSheetLines(plan);
  assert.ok(lines.includes("Barriers"));
  assert.ok(lines.some((line) => line.startsWith("Wall wrap")));
  const bill = materialsBill(plan);
  assert.ok(bill.items.some((item) => item.code === "wrap" && item.unit === "m2"));
});

test("ceiling, floor coverings, and subfloor joists flow into materials", () => {
  const plan = room();
  assert.equal(roomCover(plan.rooms[0]), "tiles");
  const qty = finishTakeoff(plan, 0);
  assert.ok(qty.ceiling.area > 8);
  assert.ok(qty.ceiling.sheets > 0);
  assert.ok(qty.ceiling.battens > 0);
  assert.ok(qty.covering.tiles > 8);
  assert.equal(qty.covering.timber, 0);
  assert.ok(qty.subfloor.joists > 0);
  const carpet = coveringTakeoff({
    ...plan,
    rooms: [{ ...plan.rooms[0], name: "Bedroom 1", cover: "carpet" }],
  });
  assert.ok(carpet.carpet > 8);
  const slab = finishTakeoff({ ...plan, site: { foundation: "slab" } }, 0);
  assert.equal(slab.subfloor.joists, 0);
  const lines = materialsSheetLines(plan);
  assert.ok(lines.some((line) => line.startsWith("Ceiling ")));
  assert.ok(lines.some((line) => line.startsWith("Ceramic Tile ")));
  assert.ok(lines.some((line) => line.startsWith("Joists ")));
});

test("lintels, bracing, and trim are counted and the old lintel limit is gone", () => {
  const plan = room();
  const lintels = lintelTakeoff(plan);
  assert.equal(lintels.count, 2);
  near(lintels.metres, 0.9 + 0.2 + 1.2 + 0.2);
  assert.equal(braceTakeoff(plan).count, 4);
  const trim = trimTakeoff(plan);
  assert.ok(trim.skirting > 10);
  assert.ok(trim.architrave > 8);
  assert.ok(trim.cornice > 10);
  const lines = materialsSheetLines(plan);
  assert.ok(lines.some((line) => line.startsWith("Lintels ")));
  assert.ok(lines.some((line) => line.startsWith("Skirting ")));
  assert.equal(lines.some((line) => /No lintels/.test(line)), false);
  assert.match(takeoff(plan) && "Deck framing is not counted.", /Deck framing/);
});

test("HVAC pieces count in materials and the electrical schedule", () => {
  const plan = {
    ...room(),
    furniture: [
      { type: "split", x: 1, z: 1 },
      { type: "condenser", x: 5, z: 1 },
      { type: "exhaust", x: 2, z: 1 },
    ],
  };
  const counts = hvacCounts(plan.furniture);
  assert.equal(counts.split, 1);
  assert.equal(counts.exhaust, 1);
  assert.ok(hvacOrderLines(plan).some((line) => line.startsWith("Split-system indoor 1")));
  const electrical = electricalOrderLines(plan);
  assert.ok(electrical.includes("HVAC"));
  assert.ok(electrical.some((line) => line.startsWith("Exhaust fan 1")));
  const lines = materialsSheetLines(plan);
  assert.ok(lines.includes("HVAC"));
  const bill = materialsBill(plan);
  assert.equal(bill.items.find((item) => item.section === "hvac" && item.code === "split").quantity, 1);
});

test("schema 7 keeps an optional room covering and older rooms stay covered by name", () => {
  const file = JSON.parse(readFileSync(new URL("../plans/belli-park-6x9-plan.json", import.meta.url), "utf8"));
  const imported = importPlanData(file);
  const saved = serializePlan({ ...normalizePlan(imported), rooms: normalizePlan(imported).rooms });
  assert.equal(saved.version, 7);
  assert.equal(saved.rooms.every((room) => room.cover == null), true);
  saved.rooms[0].cover = "carpet";
  const back = importPlanData(saved);
  const plan = normalizePlan(back);
  assert.equal(plan.rooms.some((room) => room.cover === "carpet"), true);
  assert.throws(
    () =>
      importPlanData({
        app: "neeky-home-designer",
        version: 7,
        walls: [],
        rooms: [{ name: "Bath", labelAt: [1, 1], cover: "vinyl" }],
      }),
    /covering/,
  );
});

test("the barrier layer is drawn in 3D only when it is shown", async () => {
  const file = JSON.parse(readFileSync(new URL("../plans/belli-park-6x9-plan.json", import.meta.url), "utf8"));
  const plan = normalizePlan(importPlanData(file));
  const hidden = parseGlb(await houseGlb(plan));
  const shown = parseGlb(await houseGlb({ ...plan, showBarriers: true }));
  assert.equal((hidden.nodes || []).filter((node) => node.name === "barrier").length, 0);
  assert.ok((shown.nodes || []).filter((node) => node.name === "barrier").length > 0);
});
