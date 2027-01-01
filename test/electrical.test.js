import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  ELECTRICAL_NOTE,
  FITTING_KINDS,
  LOADS,
  applianceRoutes,
  cableLength,
  cableSnapPoint,
  electricalOrderLines,
  fittingCounts,
  loadConnected,
  loadCounts,
  nearestCable,
} from "../js/electrical.js";
import { layoutSheet, planEntities, toDxf, toPdf, toSvg } from "../js/export-sheet.js";
import { materialsSheetLines } from "../js/materials.js";
import { POWER_NOTE } from "../js/power.js";
import { defaultRoof } from "../js/roof.js";
import { importPlanData, serializePlan } from "../js/schema.js";

function room() {
  return {
    walls: [
      { id: "s", a: [0, 0], b: [4, 0] },
      { id: "e", a: [4, 0], b: [4, 3] },
      { id: "n", a: [4, 3], b: [0, 3] },
      { id: "w", a: [0, 3], b: [0, 0] },
    ],
    openings: [],
  };
}

function wired() {
  return {
    ...room(),
    materials: { wastage: 0.1 },
    roof: defaultRoof(),
    fittings: [
      { id: "p1", kind: "point", x: 1, z: 0.2 },
      { id: "p2", kind: "point", x: 3, z: 0.2 },
      { id: "l1", kind: "light", x: 2, z: 1.5 },
      { id: "s1", kind: "switch", x: 0.4, z: 0.2 },
      { id: "b1", kind: "board", x: 0.4, z: 2.6 },
    ],
    cables: [
      { id: "c1", a: [0.4, 2.6], b: [0.4, 0.2] },
      { id: "c2", a: [0.4, 0.2], b: [3, 0.2] },
    ],
  };
}

test("fitting counts and cable length come from the drawn layer", () => {
  assert.deepEqual(FITTING_KINDS, ["point", "light", "switch", "board", "data", "smoke", "ev"]);
  const plan = wired();
  assert.deepEqual(fittingCounts(plan.fittings), { point: 2, light: 1, switch: 1, board: 1, data: 0, smoke: 0, ev: 0 });
  assert.equal(cableLength(plan.cables), 5);
  assert.equal(cableLength([{ a: [0, 0], b: [0, 0] }]), 0);
  assert.equal(cableLength([]), 0);
  assert.equal(fittingCounts([]).point, 0);
  const hit = nearestCable([1, 0.2], plan.cables, 0.3);
  assert.equal(hit.cable.id, "c2");
  assert.equal(nearestCable([2, 2], plan.cables, 0.3), null);
});

test("the materials list adds electrical quantities and the electrician note", () => {
  const lines = materialsSheetLines(wired());
  assert.equal(lines[0], "Materials");
  assert.ok(lines.some((line) => line.startsWith("Power points 2")));
  assert.ok(lines.some((line) => line.startsWith("Lights 1")));
  assert.ok(lines.some((line) => line.startsWith("Switches 1")));
  assert.ok(lines.some((line) => line.startsWith("Switchboard 1")));
  assert.ok(lines.some((line) => line.startsWith("Cable 5.00 m")));
  const text = lines.join(" ");
  assert.equal(text.includes(ELECTRICAL_NOTE), true);
  assert.equal(text.includes(POWER_NOTE), true);
  assert.match(ELECTRICAL_NOTE, /licensed electrician/);
  assert.match(ELECTRICAL_NOTE, /Planning estimate only/);
  const bare = materialsSheetLines(room());
  assert.equal(bare.some((line) => line.startsWith("Electrical") || line.startsWith("Power points")), false);
  assert.equal(bare.join(" ").includes(POWER_NOTE), true);
  assert.equal(electricalOrderLines(room()).length, 0);
});

test("the SVG and PDF sheet carry the electrical quantities and the drawn runs", () => {
  const plan = wired();
  const model = layoutSheet(plan, { scale: 50, date: "2026-12-16" });
  const svg = toSvg(model);
  assert.match(svg, /Power points 2/);
  assert.match(svg, /Cable 5.00 m/);
  assert.match(svg, /licensed electrician/);
  assert.match(svg, /Planning estimate only/);
  assert.match(svg, /CEC-accredited designer/);
  const pdf = toPdf(model);
  assert.match(pdf, /Power points 2/);
  assert.match(pdf, /Cable 5.00 m/);
  assert.match(pdf, /licensed electrician/);
  assert.match(pdf, /Planning estimate only/);
  const entities = planEntities(plan);
  assert.equal(entities.filter((e) => e.kind === "line" && e.layer === "CABLE-POWER").length, 2);
  assert.ok(entities.some((e) => e.kind === "text" && e.layer === "ELECTRICAL" && e.text === "PP"));
  assert.ok(entities.some((e) => e.kind === "text" && e.text === "SB"));
  assert.match(toDxf(plan), /CABLE-POWER/);
  assert.match(svg, /PP/);
});

test("schema 5 and older files gain an empty electrical layer and still round-trip", () => {
  const v5 = {
    app: "neeky-home-designer",
    version: 5,
    title: "Kept",
    walls: room().walls,
    openings: [],
    materials: { wastage: 0.12 },
    roof: { shape: "gable", pitch: 22, eave: 0.4, gable: 0.15, high: "east", rainfall: 900 },
  };
  const imported = importPlanData(v5);
  assert.deepEqual(imported.fittings, []);
  assert.deepEqual(imported.cables, []);
  assert.equal(imported.roof.shape, "gable");
  assert.equal(imported.roof.pitch, 22);
  assert.equal(imported.materials.wastage, 0.12);
  assert.equal(imported.title, "Kept");
  const saved = serializePlan({ ...imported, rooms: [] });
  assert.equal(saved.version, 7);
  assert.deepEqual(saved.electrical, { fittings: [], cables: [] });
  assert.equal(saved.roof.shape, "gable");

  const file = JSON.parse(readFileSync(new URL("../plans/baseline-6x9-plan.json", import.meta.url), "utf8"));
  assert.equal(file.version, 2);
  const baseline = importPlanData(file);
  assert.equal(baseline.fittings.length, 0);
  assert.equal(baseline.cables.length, 0);
  assert.equal(baseline.decks.length, 1);
  assert.equal(baseline.decks[0].name, "North deck");
  assert.equal(baseline.roof.shape, "skillion");
  const v1 = JSON.parse(readFileSync(new URL("./fixtures/baseline-v1.json", import.meta.url), "utf8"));
  const fromV1 = importPlanData(v1);
  assert.equal(v1.version, undefined);
  assert.equal(fromV1.fittings.length, 0);
  assert.equal(fromV1.cables.length, 0);
  assert.equal(fromV1.walls.length > 0, true);

  const placed = {
    ...imported,
    rooms: [],
    fittings: [
      { id: "p", kind: "point", x: 1.25, z: 0.5 },
      { id: "l", kind: "light", x: 2, z: 2 },
    ],
    cables: [{ id: "c", a: [1.25, 0.5], b: [2, 2] }],
  };
  const round = serializePlan(placed);
  assert.equal(round.version, 7);
  assert.equal(round.electrical.fittings[0].id, undefined);
  assert.equal(round.electrical.fittings[0].kind, "point");
  assert.equal(round.electrical.fittings[0].x, 1.25);
  assert.equal(round.electrical.cables[0].a[0], 1.25);
  assert.equal(round.electrical.cables[0].b[1], 2);
  const back = importPlanData(round);
  assert.equal(back.fittings.length, 2);
  assert.equal(back.fittings[1].kind, "light");
  assert.equal(back.fittings[1].z, 2);
  assert.ok(back.fittings[0].id);
  assert.equal(back.cables.length, 1);
  assert.equal(back.cables[0].b[0], 2);
  assert.equal(back.walls.length, 4);
  assert.equal(back.title, "Kept");
});

test("appliances and IoT devices are wiring loads that cables can reach", () => {
  assert.equal(LOADS.fridge.cable, "power");
  assert.equal(LOADS.fridge.group, "appliance");
  assert.equal(LOADS.hub.cable, "data");
  assert.equal(LOADS.hub.group, "iot");
  assert.equal(LOADS.cooktop.cable, "power");
  assert.equal(LOADS.rangehood.cable, "power");
  assert.equal(LOADS.evcharge.cable, "submain");
  assert.equal(LOADS.lamp.cable, "lighting");
  assert.equal(LOADS.sofa, undefined);

  const fridge = { type: "fridge", x: 3, z: 0.4, w: 0.7, d: 0.7, h: 1.8 };
  const hub = { type: "hub", x: 1.2, z: 2.4, w: 0.12, d: 0.12, h: 0.04 };
  const plan = {
    ...room(),
    fittings: [{ kind: "board", x: 0.4, z: 2.6 }],
    furniture: [fridge, hub, { type: "sofa", x: 2, z: 1.5, w: 2.2, d: 0.9 }],
    cables: [],
  };
  assert.equal(loadConnected(fridge, plan.cables), false);
  assert.deepEqual(loadCounts(plan), { appliances: 1, iot: 1, connected: 0, open: 2 });

  const routes = applianceRoutes(plan);
  assert.ok(routes.some((cable) => cable.type === "power"));
  assert.ok(routes.some((cable) => cable.type === "data"));
  assert.equal(
    routes.some((cable) => distEnd(cable, [3, 0.4]) || distEnd(cable, [1.2, 2.4])),
    true,
  );
  const wired = { ...plan, cables: routes };
  assert.equal(loadConnected(fridge, wired.cables), true);
  assert.equal(loadConnected(hub, wired.cables), true);
  assert.equal(loadCounts(wired).open, 0);
  assert.equal(applianceRoutes(wired).length, 0);

  const snap = cableSnapPoint([3.05, 0.42], wired, 0.4);
  assert.ok(snap);
  assert.equal(snap[0], 3);
  assert.equal(snap[1], 0.4);
  assert.equal(cableSnapPoint([2, 1.5], wired, 0.2), null);
});

function distEnd(cable, point) {
  return (
    Math.hypot(cable.a[0] - point[0], cable.a[1] - point[1]) < 1e-6 ||
    Math.hypot(cable.b[0] - point[0], cable.b[1] - point[1]) < 1e-6
  );
}

test("wired appliances and IoT devices round-trip on schema 7", () => {
  const imported = importPlanData({
    app: "neeky-home-designer",
    version: 5,
    walls: room().walls,
    openings: [],
    furniture: [
      { type: "fridge", x: 3, z: 0.45, rot: 0, w: 0.7, d: 0.7, h: 1.8 },
      { type: "hub", x: 1.1, z: 2.2, rot: 0, w: 0.12, d: 0.12, h: 0.04 },
      { type: "cooktop", x: 2.2, z: 0.4, rot: 0, w: 0.6, d: 0.52, h: 0.05 },
    ],
  });
  assert.equal(imported.fittings.length, 0);
  imported.fittings = [{ kind: "board", x: 0.4, z: 2.6 }];
  imported.cables = applianceRoutes(imported);
  const saved = serializePlan({ ...imported, rooms: [] });
  assert.equal(saved.version, 7);
  assert.ok(saved.electrical.cables.length > 0);
  assert.equal(saved.furniture.some((piece) => piece.type === "fridge"), true);
  assert.equal(saved.furniture.some((piece) => piece.type === "hub"), true);
  assert.equal(saved.furniture.some((piece) => piece.type === "cooktop"), true);
  const back = importPlanData(saved);
  assert.equal(loadCounts(back).open, 0);
  assert.equal(back.furniture.filter((piece) => piece.type === "fridge" || piece.type === "hub").length, 2);
});

test("a newer schema and a bad electrical layer are rejected", () => {
  const base = {
    app: "neeky-home-designer",
    version: 6,
    walls: room().walls,
    electrical: { fittings: [], cables: [] },
  };
  assert.throws(() => importPlanData({ ...base, version: 8 }), /schema 8/);
  assert.throws(() => importPlanData({ ...base, electrical: [] }), /Electrical/);
  assert.throws(
    () =>
      importPlanData({
        ...base,
        electrical: { fittings: [{ kind: "socket", x: 1, z: 1 }], cables: [] },
      }),
    /data point, smoke alarm, or EV point/,
  );
  assert.throws(
    () =>
      importPlanData({
        ...base,
        electrical: { fittings: [], cables: [{ a: [0, "north"], b: [1, 1] }] },
      }),
    /finite number/,
  );
});
