import assert from "node:assert/strict";
import test from "node:test";
import { DOOR_H } from "../js/constants.js";
import { layoutSheet, toSvg } from "../js/export-sheet.js";
import { STOCK_LENGTHS, takeoff } from "../js/materials.js";
import { materialsResultHtml, roofResultHtml } from "../js/panels.js";
import { POWER_NOTE, formatNum } from "../js/power.js";
import { defaultRoof, roofModel } from "../js/roof.js";
import { importPlanData, serializePlan } from "../js/schema.js";
import { createState } from "../js/store.js";
import { STOCK_MAX, fitWarnings } from "../js/warnings.js";

function room() {
  return {
    walls: [
      { id: "s", a: [0, 0], b: [4, 0] },
      { id: "e", a: [4, 0], b: [4, 3] },
      { id: "n", a: [4, 3], b: [0, 3] },
      { id: "w", a: [0, 3], b: [0, 0] },
    ],
    openings: [],
    roof: defaultRoof(),
  };
}

function texts(plan) {
  return fitWarnings(plan).map((w) => w.text);
}

test("a room inside stock, door height and its own outline has no warnings", () => {
  assert.equal(STOCK_MAX, Math.max(...STOCK_LENGTHS));
  assert.equal(STOCK_MAX, 6);
  assert.deepEqual(fitWarnings(room()), []);
  assert.deepEqual(fitWarnings({ walls: [], openings: [] }), []);
});

test("a plate longer than stock is warned and the cut list still joins it", () => {
  const plan = {
    walls: [{ id: "long", a: [0, 0], b: [7.5, 0] }],
    openings: [],
  };
  const before = JSON.stringify(plan);
  const warnings = fitWarnings(plan);
  assert.equal(JSON.stringify(plan), before);
  const plate = warnings.find((w) => w.kind === "stock" && w.text.includes("plate"));
  assert.ok(plate);
  assert.match(plate.text, /2 plates of 7\.50 m are longer than 6\.00 m stock/);
  assert.match(plate.text, /cut list joins them/);
  const model = roofModel(plan.walls, plan.roof);
  assert.ok(model.battenLength > STOCK_MAX);
  const batten = warnings.find((w) => w.kind === "stock" && w.text.includes("batten"));
  assert.ok(batten);
  assert.match(batten.text, new RegExp(formatNum(model.battenLength)));
  const order = takeoff(plan, { wastage: 0 });
  assert.equal(order.cuts.find((c) => c.kind === "plate" && c.length === 6).count, 2);
  assert.equal(order.cuts.find((c) => c.kind === "plate" && c.length === 1.5).count, 2);

  const exact = fitWarnings({
    walls: [{ id: "s", a: [0, 0], b: [6, 0] }],
    openings: [],
  });
  assert.equal(exact.some((w) => /Plate 6\.00 m is longer|plates of 6\.00 m/.test(w.text)), false);
});

test("a rafter and a bearer longer than stock are warned", () => {
  const walls = [
    { id: "s", a: [0, 0], b: [4, 0] },
    { id: "e", a: [4, 0], b: [4, 10] },
    { id: "n", a: [4, 10], b: [0, 10] },
    { id: "w", a: [0, 10], b: [0, 0] },
  ];
  const model = roofModel(walls, defaultRoof());
  assert.ok(model.rafterLength > STOCK_MAX);
  const plan = {
    walls,
    openings: [],
    roof: defaultRoof(),
    stumps: [
      { x: 0, z: 0, size: 0.15, height: 0.45 },
      { x: 7.5, z: 0, size: 0.15, height: 0.45 },
    ],
  };
  const warnings = fitWarnings(plan);
  const rafter = warnings.find((w) => w.kind === "stock" && w.text.startsWith(`${model.rafterCount} rafters`));
  assert.ok(rafter);
  assert.match(rafter.text, new RegExp(formatNum(model.rafterLength)));
  assert.match(rafter.text, /cut list joins them/);
  const bearer = warnings.find((w) => /bearer/i.test(w.text));
  assert.ok(bearer);
  assert.match(bearer.text, /7\.50 m are longer than 6\.00 m stock|Bearer 7\.50 m is longer than 6\.00 m stock/);
  assert.equal(/cut list/.test(bearer.text), false);
});

test("a low eave under the door is headroom, and an eave below the floor is the roof", () => {
  const low = fitWarnings({ ...room(), roof: { ...defaultRoof(), pitch: 45, eave: 1.2 } });
  const head = low.filter((w) => w.kind === "headroom");
  assert.equal(head.length, 1);
  assert.match(head[0].text, /1\.50 m/);
  assert.match(head[0].text, new RegExp(formatNum(DOOR_H)));
  assert.equal(low.some((w) => w.kind === "roof"), false);

  const dropped = fitWarnings({ ...room(), roof: { ...defaultRoof(), pitch: 60, eave: 2 } });
  const roof = dropped.filter((w) => w.kind === "roof");
  assert.equal(roof.length, 1);
  assert.match(roof[0].text, /below the floor/);
  assert.equal(dropped.some((w) => w.kind === "headroom"), false);
});

test("a roof over a bounding box the walls do not fill is warned", () => {
  const ell = {
    walls: [
      { id: "a", a: [0, 0], b: [4, 0] },
      { id: "b", a: [4, 0], b: [4, 2] },
      { id: "c", a: [4, 2], b: [2, 2] },
      { id: "d", a: [2, 2], b: [2, 4] },
      { id: "e", a: [2, 4], b: [0, 4] },
      { id: "f", a: [0, 4], b: [0, 0] },
    ],
    openings: [],
    roof: defaultRoof(),
  };
  const roof = fitWarnings(ell).filter((w) => w.kind === "roof");
  assert.equal(roof.length, 1);
  assert.match(roof[0].text, /does not follow the walls/);
});

test("the materials and roof panels show the warning and keep the planning note", () => {
  const plan = {
    walls: [{ id: "long", a: [0, 0], b: [7.5, 0] }],
    openings: [],
    roof: defaultRoof(),
  };
  const warnings = fitWarnings(plan);
  const materials = materialsResultHtml(takeoff(plan), warnings);
  assert.match(materials, /class="fit-warn"/);
  assert.match(materials, /7\.50 m/);
  assert.match(materials, /Planning estimate only/);
  const roof = roofResultHtml(roofModel(plan.walls, plan.roof), null, warnings);
  assert.match(roof, /class="fit-warn"/);
  assert.match(roof, /Planning estimate only/);
  assert.match(roofResultHtml(null, null, []), /Draw walls to size a roof/);
  assert.equal(roofResultHtml(null, null, []).includes("fit-warn"), false);
});

test("warnings stay off the saved plan and on the materials sheet", () => {
  const state = createState();
  state.walls = [{ id: "long", a: [0, 0], b: [7.5, 0] }];
  state.openings = [];
  state.sun = { date: "2026-06-21", time: "15:00", lat: -27.4698, lon: 153.0251, tz: 10 };
  state.fittings = [{ id: "fit1", kind: "point", x: 1, z: 0 }];
  const saved = serializePlan(state);
  assert.equal(saved.version, 7);
  assert.equal(saved.warnings, undefined);
  assert.equal(saved.sun.date, "2026-06-21");
  assert.equal(saved.electrical.fittings.length, 1);
  assert.throws(
    () => importPlanData({ app: "neeky-home-designer", version: 8, walls: [] }),
    /schema 8/,
  );

  const sheetPlan = { ...room(), walls: room().walls.map((w) => ({ ...w })) };
  sheetPlan.walls[1] = { id: "e", a: [4, 0], b: [4, 10] };
  sheetPlan.walls[2] = { id: "n", a: [4, 10], b: [0, 10] };
  const svg = toSvg(layoutSheet(sheetPlan, { scale: 50, date: "2026-11-10" }));
  assert.match(svg, /longer than 6\.00/);
  assert.match(svg, /m stock/);
  assert.match(svg, /Planning estimate only/);
  assert.equal(svg.includes(POWER_NOTE.slice(0, 24)), true);
});
