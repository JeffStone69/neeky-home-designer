import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { cableLength, cableLengths, cableType, fittingCounts } from "../js/electrical.js";
import { materialsBill, materialsBillCsv, materialsBillJson } from "../js/export-materials.js";
import { planEntities, toDxf, toPdf, toSvg, layoutSheet } from "../js/export-sheet.js";
import { normalizePlan } from "../js/geom.js";
import { buildHouse } from "../js/house3d.js";
import { materialsSheetLines } from "../js/materials.js";
import { PLUMBING_NOTE, fixtureCounts, pipeLength, pipeLengths } from "../js/plumbing.js";
import { importPlanData, serializePlan } from "../js/schema.js";
import { shellHtml } from "../js/panels.js";
import { applyWizard, servicesDemoPlan } from "../js/templates.js";
import { ELECTRICAL_NOTE } from "../js/electrical.js";

function room() {
  return {
    walls: [
      { id: "s", a: [0, 0], b: [4, 0] },
      { id: "e", a: [4, 0], b: [4, 3] },
      { id: "n", a: [4, 3], b: [0, 3] },
      { id: "w", a: [0, 3], b: [0, 0] },
    ],
    openings: [],
    rooms: [],
  };
}

function served() {
  return {
    ...room(),
    materials: { wastage: 0.5 },
    fittings: [
      { kind: "point", x: 1, z: 1 },
      { kind: "data", x: 2, z: 1 },
      { kind: "smoke", x: 2, z: 2 },
      { kind: "ev", x: 4, z: 1 },
    ],
    cables: [
      { a: [0, 0], b: [3, 0] },
      { type: "lighting", a: [0, 1], b: [0, 3] },
      { type: "data", a: [1, 1], b: [2, 1] },
      { type: "submain", a: [3, 0], b: [3, 2] },
    ],
    fixtures: [
      { kind: "sink", x: 1, z: 0.4 },
      { kind: "basin", x: 3, z: 2 },
      { kind: "shower", x: 3.4, z: 2 },
      { kind: "wc", x: 3.2, z: 1 },
      { kind: "laundry", x: 3.6, z: 2.4 },
      { kind: "hwu", x: 3.6, z: 0.6 },
      { kind: "tank", x: -1, z: 1 },
    ],
    pipes: [
      { a: [0, 0], b: [2, 0] },
      { type: "hot", a: [0, 0.4], b: [2, 0.4] },
      { type: "waste", a: [1, 0], b: [1, 2] },
      { type: "storm", a: [-1, 0], b: [-1, 3] },
    ],
  };
}

test("cable types group the length and an omitted type stays power", () => {
  const plan = served();
  assert.equal(cableType({}), "power");
  assert.equal(cableType({ type: "lighting" }), "lighting");
  assert.deepEqual(cableLengths(plan.cables), { power: 3, lighting: 2, data: 1, submain: 2 });
  assert.equal(cableLength(plan.cables), 8);
  assert.equal(fittingCounts(plan.fittings).data, 1);
  assert.equal(fittingCounts(plan.fittings).smoke, 1);
  assert.equal(fittingCounts(plan.fittings).ev, 1);
});

test("plumbing fixtures and pipes are counted without wastage", () => {
  const plan = served();
  assert.deepEqual(fixtureCounts(plan.fixtures), {
    sink: 1,
    basin: 1,
    shower: 1,
    wc: 1,
    laundry: 1,
    hwu: 1,
    tank: 1,
  });
  assert.deepEqual(pipeLengths(plan.pipes), { cold: 2, hot: 2, waste: 2, storm: 3 });
  assert.equal(pipeLength(plan.pipes), 9);
  const lines = materialsSheetLines(plan);
  assert.ok(lines.some((line) => line.startsWith("Power cable 3.00 m")));
  assert.ok(lines.some((line) => line.startsWith("Lighting cable 2.00 m")));
  assert.ok(lines.some((line) => line.startsWith("Data cable 1.00 m")));
  assert.ok(lines.some((line) => line.startsWith("Submain 2.00 m")));
  assert.ok(lines.some((line) => line.startsWith("Data points 1")));
  assert.ok(lines.some((line) => line.startsWith("Smoke alarms 1")));
  assert.ok(lines.some((line) => line.startsWith("EV points 1")));
  assert.ok(lines.some((line) => line.startsWith("Kitchen sinks 1")));
  assert.ok(lines.some((line) => line.startsWith("Cold supply 2.00 m")));
  assert.ok(lines.some((line) => line.startsWith("Hot supply 2.00 m")));
  assert.ok(lines.some((line) => line.startsWith("Waste 2.00 m")));
  assert.ok(lines.some((line) => line.startsWith("Stormwater 3.00 m")));
  assert.equal(lines.join(" ").includes(ELECTRICAL_NOTE), true);
  assert.equal(lines.join(" ").includes(PLUMBING_NOTE), true);

  const bare = materialsBill(room());
  const rich = materialsBill(plan);
  for (const code of ["cable", "cable-power", "cable-lighting", "point", "data", "smoke", "ev"]) {
    assert.equal(rich.items.find((item) => item.section === "electrical" && item.code === code).wastage, false);
  }
  assert.equal(rich.items.find((item) => item.code === "cable").quantity, 8);
  assert.equal(rich.items.find((item) => item.code === "cable-power").quantity, 3);
  assert.equal(rich.items.find((item) => item.code === "cable-submain").quantity, 2);
  assert.equal(rich.items.find((item) => item.section === "plumbing" && item.code === "pipe").quantity, 9);
  assert.equal(rich.items.find((item) => item.code === "pipe-storm").quantity, 3);
  assert.equal(rich.items.find((item) => item.code === "sink").quantity, 1);
  assert.equal(rich.items.find((item) => item.code === "pipe-cold").wastage, false);
  assert.equal(bare.items.find((item) => item.code === "pipe").quantity, 0);
  assert.equal(rich.plumbingNote, PLUMBING_NOTE);
  assert.equal(JSON.stringify(plan), JSON.stringify(served()));
  const csv = materialsBillCsv(plan);
  assert.match(csv, /licensed plumber/);
  assert.match(csv, /cable-lighting,Lighting cable,2,m/);
  assert.match(csv, /pipe-hot,Hot supply,2,m/);
  assert.equal(JSON.parse(materialsBillJson(plan)).plumbingNote, PLUMBING_NOTE);

  const model = layoutSheet(plan, { scale: 50, date: "2026-12-18" });
  const svg = toSvg(model);
  assert.match(svg, /Power cable 3.00 m/);
  assert.match(svg, /Cold supply 2.00 m/);
  assert.match(svg, /licensed plumber/);
  assert.match(svg, /#FBBF24/);
  assert.match(svg, /#06B6D4/);
  assert.match(toPdf(model), /Kitchen sinks 1/);
  assert.match(toPdf(model), /licensed plumber/);
  const entities = planEntities(plan);
  assert.equal(entities.filter((e) => e.layer === "CABLE-LIGHTING").length, 1);
  assert.equal(entities.filter((e) => e.layer === "PIPE-STORM").length, 1);
  assert.ok(entities.some((e) => e.layer === "ELECTRICAL" && e.text === "EV"));
  assert.ok(entities.some((e) => e.layer === "PLUMBING" && e.text === "TK"));
  const dxf = toDxf(plan);
  assert.match(dxf, /CABLE-SUBMAIN/);
  assert.match(dxf, /PIPE-WASTE/);
  assert.match(dxf, /PLUMBING/);
});

test("schema 7 files without plumbing or cable type still load", () => {
  const older = {
    app: "neeky-home-designer",
    version: 7,
    title: "Older",
    walls: room().walls,
    sun: { date: "2026-06-21", time: "15:00", lat: -27.4698, lon: 153.0251, tz: 10 },
    electrical: {
      fittings: [{ kind: "point", x: 1, z: 1 }],
      cables: [{ a: [0, 0], b: [2, 0] }],
    },
  };
  const imported = importPlanData(older);
  assert.equal(imported.cables[0].type, "power");
  assert.deepEqual(imported.fixtures, []);
  assert.deepEqual(imported.pipes, []);
  assert.equal(imported.title, "Older");
  const saved = serializePlan({ ...imported, rooms: [] });
  assert.equal(saved.version, 7);
  assert.equal(saved.electrical.cables[0].type, undefined);
  assert.equal(saved.electrical.cables[0].b[0], 2);
  assert.deepEqual(saved.plumbing, { fixtures: [], pipes: [] });
  const back = importPlanData(saved);
  assert.equal(back.cables[0].type, "power");
  assert.equal(back.pipes.length, 0);

  const typed = serializePlan({
    ...imported,
    rooms: [],
    cables: [{ ...imported.cables[0], type: "data" }],
    fixtures: [{ id: "fx", kind: "sink", x: 1, z: 0.4 }],
    pipes: [{ id: "p", type: "waste", a: [0, 0], b: [1, 0] }],
  });
  assert.equal(typed.version, 7);
  assert.equal(typed.electrical.cables[0].type, "data");
  assert.equal(typed.plumbing.fixtures[0].kind, "sink");
  assert.equal(typed.plumbing.fixtures[0].id, undefined);
  assert.equal(typed.plumbing.pipes[0].type, "waste");
  const again = importPlanData(typed);
  assert.equal(again.cables[0].type, "data");
  assert.equal(again.fixtures[0].kind, "sink");
  assert.equal(again.pipes[0].type, "waste");

  assert.throws(
    () => importPlanData({ ...older, electrical: { fittings: [], cables: [{ type: "solar", a: [0, 0], b: [1, 0] }] } }),
    /power, lighting, data, or submain/,
  );
  assert.throws(() => importPlanData({ ...older, plumbing: [] }), /Plumbing/);
  assert.throws(
    () => importPlanData({ ...older, plumbing: { fixtures: [{ kind: "bath", x: 1, z: 1 }], pipes: [] } }),
    /sink, basin, shower/,
  );
});

test("the services demonstration is a schema 7 house with both layers routed", () => {
  const file = JSON.parse(readFileSync(new URL("../plans/services-demo.json", import.meta.url), "utf8"));
  assert.equal(file.version, 7);
  const plan = normalizePlan(servicesDemoPlan());
  assert.equal(plan.title, "Services demonstration");
  assert.equal(plan.rooms.length, 4);
  assert.ok(plan.openings.length >= 8);
  assert.ok(plan.walls.length >= 8);
  assert.equal(fittingCounts(plan.fittings).point >= 4, true);
  assert.equal(fittingCounts(plan.fittings).light, 4);
  assert.equal(fittingCounts(plan.fittings).board, 1);
  assert.equal(fittingCounts(plan.fittings).data, 1);
  assert.equal(fittingCounts(plan.fittings).smoke, 2);
  assert.equal(fittingCounts(plan.fittings).ev, 1);
  const cables = cableLengths(plan.cables);
  for (const type of ["power", "lighting", "data", "submain"]) assert.ok(cables[type] > 0, type);
  const pipes = pipeLengths(plan.pipes);
  for (const type of ["cold", "hot", "waste", "storm"]) assert.ok(pipes[type] > 0, type);
  assert.equal(fixtureCounts(plan.fixtures).sink, 1);
  assert.equal(fixtureCounts(plan.fixtures).tank, 1);
  assert.equal(fixtureCounts(plan.fixtures).hwu, 1);
  const saved = serializePlan(plan);
  assert.equal(saved.version, 7);
  assert.equal(saved.electrical.cables.some((cable) => cable.type === "lighting"), true);
  assert.equal(saved.electrical.cables.some((cable) => cable.type === "power"), false);
  assert.ok(saved.plumbing.pipes.length > 0);
  const names = [];
  buildHouse(plan).traverse((obj) => names.push(obj.name));
  assert.equal(names.includes("cable"), false);
  assert.equal(names.includes("pipe"), false);
  const shown = [];
  buildHouse({ ...plan, showElectrical: true, showPlumbing: true }).traverse((obj) => shown.push(obj.name));
  assert.equal(shown.includes("cable"), true);
  assert.equal(shown.includes("fitting"), true);
  assert.equal(shown.includes("pipe"), true);
  assert.equal(shown.includes("fixture"), true);
  const turned = applyWizard({ template: "services", grade: 0, fall: "east", clearance: 0.45, foundation: "slab" });
  assert.equal(cableLength(turned.cables), cableLength(plan.cables));
  assert.equal(pipeLength(turned.pipes), pipeLength(plan.pipes));
  assert.equal(turned.fixtures.length, plan.fixtures.length);
  assert.match(shellHtml(), /data-f="services"/);
  assert.match(shellHtml(), /id="plumbing-btn"/);
  assert.match(shellHtml(), /id="plan-rail"/);
  assert.match(shellHtml(), /data-plane="roof"/);
});
