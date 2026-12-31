import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  AU_DISCLAIMER,
  BOARD_CLEAR_M,
  DATA_LV_SEP,
  FITTING_MOUNT_H,
  SMART_MOUNT_H,
  auChecks,
  auOverlays,
  defaultMountH,
  fittingMountH,
  wetZoneAt,
} from "../js/au-standards.js";
import { FURN } from "../js/furniture.js";
import { electricalResultHtml } from "../js/panels.js";
import { importPlanData, serializePlan } from "../js/schema.js";

function boxWalls() {
  return [
    { id: "s", a: [0, 0], b: [6, 0] },
    { id: "e", a: [6, 0], b: [6, 4] },
    { id: "n", a: [6, 4], b: [0, 4] },
    { id: "w", a: [0, 4], b: [0, 0] },
    { id: "mid", a: [3, 0], b: [3, 4] },
  ];
}

function twoRooms() {
  return {
    walls: boxWalls(),
    openings: [{ type: "door", wallId: "s", wallIndex: 0, t: 0.2, width: 0.9, height: 2.1 }],
    rooms: [
      { name: "Living", points: [[0, 0], [3, 0], [3, 4], [0, 4]], centroid: [1.5, 2] },
      { name: "Bedroom 1", points: [[3, 0], [6, 0], [6, 4], [3, 4]], centroid: [4.5, 2] },
    ],
    labels: [
      { name: "Living", at: [1.5, 2] },
      { name: "Bedroom 1", at: [4.5, 2] },
    ],
    fittings: [],
    cables: [],
    fixtures: [],
    pipes: [],
    furniture: [],
    equipment: [],
  };
}

function codes(plan, severity) {
  return auChecks(plan)
    .filter((item) => !severity || item.severity === severity)
    .map((item) => item.code);
}

test("convention heights are defaults and a missing mountH stays off the saved fitting", () => {
  assert.equal(defaultMountH("point"), 0.3);
  assert.equal(defaultMountH("switch"), 1.1);
  assert.equal(defaultMountH("board"), 1.4);
  assert.equal(FITTING_MOUNT_H.smoke, 2.7);
  assert.equal(fittingMountH({ kind: "point" }), 0.3);
  assert.equal(fittingMountH({ kind: "point", mountH: 0.45 }), 0.45);
  assert.equal(SMART_MOUNT_H.thermostat, 1.45);
  assert.equal(SMART_MOUNT_H.doorbell, 1.2);
  assert.equal(SMART_MOUNT_H.dimmer, 1.1);
  assert.equal(FURN.thermostat.elev, SMART_MOUNT_H.thermostat);
  assert.equal(FURN.doorbell.elev, SMART_MOUNT_H.doorbell);
  assert.equal(FURN.camin.elev, SMART_MOUNT_H.camin);
  assert.equal(FURN.evcharge.elev, SMART_MOUNT_H.evcharge);
  assert.match(AU_DISCLAIMER, /licensed electrician\/certifier/);
});

test("a GPO or switch height that differs from the trade default is not a compliance flag", () => {
  const plan = twoRooms();
  plan.fittings = [
    { kind: "point", x: 1, z: 0.3, mountH: 0.5 },
    { kind: "switch", x: 0.3, z: 1, mountH: 1.3 },
    { kind: "smoke", x: 1.5, z: 2 },
    { kind: "smoke", x: 4.5, z: 2 },
    { kind: "light", x: 1.5, z: 1.2 },
  ];
  const flagged = auChecks(plan).filter((item) => /height|AFFL|0\.50|1\.30/.test(item.text) && item.code !== "board-height");
  assert.equal(flagged.length, 0);
  assert.equal(codes(plan, "error").includes("wet-floor-h"), false);
});

test("switchboard clearance, height, wet zones, and sinks are mandatory errors", () => {
  const plan = twoRooms();
  plan.fittings = [{ kind: "board", x: 0.25, z: 2, mountH: 2.1 }];
  plan.furniture = [{ type: "sofa", x: 0.7, z: 2, w: 2.2, d: 0.9, rot: 0 }];
  assert.ok(codes(plan, "error").includes("board-height"));
  assert.ok(codes(plan, "error").includes("board-clear"));
  assert.equal(BOARD_CLEAR_M, 0.6);

  const wet = twoRooms();
  wet.rooms[0].name = "Bath";
  wet.fixtures = [{ kind: "shower", x: 1.2, z: 2 }];
  wet.fittings = [{ kind: "board", x: 1.3, z: 2.1 }];
  assert.ok(codes(wet, "error").includes("board-wet"));

  const sink = twoRooms();
  sink.fixtures = [{ kind: "sink", x: 1.5, z: 0.4 }];
  sink.fittings = [{ kind: "board", x: 1.5, z: 0.5 }];
  assert.ok(codes(sink, "error").includes("board-sink"));
});

test("wet-area zones flag sockets and low switches, and a 0.30 m wet-floor GPO passes the height rule", () => {
  const plan = twoRooms();
  plan.rooms[0].name = "Bath";
  plan.fixtures = [
    { kind: "shower", x: 1.2, z: 3.2 },
    { kind: "basin", x: 2.4, z: 0.4 },
  ];
  plan.fittings = [
    { kind: "point", x: 1.2, z: 3.2, mountH: 0.3 },
    { kind: "switch", x: 1.5, z: 3.2, mountH: 0.2 },
    { kind: "point", x: 2.4, z: 0.55, mountH: 1.0 },
    { kind: "point", x: 0.4, z: 1.2, mountH: 0.3 },
  ];
  assert.equal(wetZoneAt(plan, 1.2, 3.2).zone, 0);
  assert.ok(wetZoneAt(plan, 1.5, 3.2).zone <= 1);
  assert.equal(wetZoneAt(plan, 2.4, 0.55).kind, "sink");
  const err = codes(plan, "error");
  assert.ok(err.includes("wet-zone01"));
  assert.ok(err.includes("wet-zone2-gpo"));
  const low = twoRooms();
  low.rooms[0].name = "Laundry";
  low.fittings = [{ kind: "point", x: 1, z: 1, mountH: 0.2 }];
  assert.ok(codes(low, "error").includes("wet-floor-h"));
  const ok = twoRooms();
  ok.rooms[0].name = "Laundry";
  ok.fittings = [{ kind: "point", x: 1, z: 1, mountH: 0.3 }];
  assert.equal(codes(ok, "error").includes("wet-floor-h"), false);
});

test("smoke alarms need bedroom coverage and the ceiling clearances", () => {
  const missing = twoRooms();
  missing.fittings = [
    { kind: "point", x: 1, z: 0.4 },
    { kind: "smoke", x: 1.5, z: 2 },
    { kind: "light", x: 1.5, z: 1.1 },
  ];
  assert.ok(codes(missing, "error").includes("smoke-bedroom"));

  const corner = twoRooms();
  corner.fittings = [
    { kind: "smoke", x: 0.1, z: 0.1 },
    { kind: "smoke", x: 4.5, z: 2 },
    { kind: "light", x: 4.5, z: 2.1 },
  ];
  assert.ok(codes(corner, "error").includes("smoke-corner"));
  assert.ok(codes(corner, "error").includes("smoke-light"));

  const ok = twoRooms();
  ok.fittings = [
    { kind: "smoke", x: 1.5, z: 2 },
    { kind: "smoke", x: 4.5, z: 2 },
    { kind: "light", x: 1.5, z: 1.1 },
    { kind: "light", x: 4.5, z: 1.1 },
  ];
  assert.equal(codes(ok, "error").some((code) => code.startsWith("smoke-")), false);
});

test("data and LV separation is an error, plumbing beside data is a warning, and NBN GPO distance is a warning", () => {
  const plan = twoRooms();
  plan.fittings = [
    { kind: "data", x: 1.5, z: 2 },
    { kind: "smoke", x: 1.5, z: 1.2 },
    { kind: "smoke", x: 4.5, z: 2 },
  ];
  plan.cables = [
    { type: "data", a: [0.4, 1], b: [2.4, 1] },
    { type: "power", a: [0.4, 1.02], b: [2.4, 1.02] },
  ];
  plan.pipes = [{ type: "cold", a: [0.4, 1.03], b: [2.4, 1.03] }];
  assert.equal(DATA_LV_SEP, 0.05);
  assert.ok(codes(plan, "error").includes("data-lv"));
  assert.ok(codes(plan, "warning").includes("data-plumb"));
  assert.ok(codes(plan, "warning").includes("nbn-gpo"));

  const far = twoRooms();
  far.fittings = [
    { kind: "data", x: 1.5, z: 2 },
    { kind: "point", x: 1.8, z: 2 },
    { kind: "smoke", x: 1.5, z: 1.2 },
    { kind: "smoke", x: 4.5, z: 2 },
  ];
  far.cables = [
    { type: "data", a: [0.4, 1], b: [2.4, 1] },
    { type: "power", a: [0.4, 1.2], b: [2.4, 1.2] },
  ];
  assert.equal(codes(far, "error").includes("data-lv"), false);
  assert.equal(codes(far, "warning").includes("nbn-gpo"), false);

  const hot = twoRooms();
  hot.fittings = [
    { kind: "smoke", x: 1.5, z: 2 },
    { kind: "smoke", x: 4.5, z: 2 },
  ];
  hot.cables = [{ type: "data", a: [0.4, 2], b: [2.4, 2] }];
  hot.pipes = [{ type: "hot", a: [0.4, 2.1], b: [2.4, 2.1] }];
  assert.ok(codes(hot, "error").includes("data-hot"));
});

test("a home battery in a habitable room or beside an exit is an error", () => {
  const plan = twoRooms();
  plan.furniture = [{ type: "homebatt", x: 1.5, z: 2, w: 0.7, d: 0.18 }];
  plan.fittings = [
    { kind: "smoke", x: 1.5, z: 1.2 },
    { kind: "smoke", x: 4.5, z: 2 },
  ];
  assert.ok(codes(plan, "error").includes("batt-room"));

  const garage = twoRooms();
  garage.rooms[0].name = "Garage";
  garage.equipment = [{ kind: "battery", x: 0.9, z: 0.05, w: 0.6, d: 0.4 }];
  garage.openings = [{ type: "door", wallId: "s", t: 0.2, width: 0.9, height: 2.1 }];
  garage.fittings = [
    { kind: "smoke", x: 1.5, z: 2 },
    { kind: "smoke", x: 4.5, z: 2 },
  ];
  garage.fixtures = [{ kind: "hwu", x: 1.3, z: 0.3 }];
  const err = codes(garage, "error");
  assert.ok(err.includes("batt-exit") || err.includes("batt-appliance"));
  assert.ok(auOverlays(garage).some((item) => item.kind === "battery"));
  assert.ok(auOverlays({ fittings: [{ kind: "board", x: 0.3, z: 2 }], walls: boxWalls() }).some((item) => item.kind === "board"));
});

test("schema 7 keeps an optional mountH and still opens a fitting with only kind, x, and z", () => {
  const older = {
    app: "neeky-home-designer",
    version: 7,
    title: "Older seven",
    walls: boxWalls().map(({ a, b }) => ({ a, b })),
    openings: [],
    rooms: [{ name: "Living", labelAt: [1.5, 2] }],
    electrical: { fittings: [{ kind: "point", x: 1, z: 1 }], cables: [] },
    sun: { date: "2026-06-21", time: "15:00", lat: -27.4698, lon: 153.0251, tz: 10 },
  };
  const imported = importPlanData(older);
  assert.equal(imported.fittings[0].mountH, undefined);
  assert.equal(fittingMountH(imported.fittings[0]), 0.3);
  const saved = serializePlan({ ...imported, rooms: imported.labels ? [] : [] });
  const round = serializePlan({
    walls: imported.walls,
    openings: imported.openings,
    rooms: [],
    furniture: [],
    fittings: imported.fittings,
    cables: imported.cables,
    fixtures: [],
    pipes: [],
    equipment: [],
  });
  assert.equal(round.version, 7);
  assert.equal(round.electrical.fittings[0].mountH, undefined);
  assert.equal(saved.version, 7);

  const withH = importPlanData({
    ...older,
    electrical: { fittings: [{ kind: "switch", x: 1, z: 1, mountH: 1.15 }], cables: [] },
  });
  assert.equal(withH.fittings[0].mountH, 1.15);
  const kept = serializePlan({
    walls: withH.walls,
    openings: [],
    rooms: [],
    furniture: [],
    fittings: withH.fittings,
    cables: [],
    fixtures: [],
    pipes: [],
    equipment: [],
  });
  assert.equal(kept.electrical.fittings[0].mountH, 1.15);
  assert.throws(
    () =>
      importPlanData({
        ...older,
        electrical: { fittings: [{ kind: "point", x: 1, z: 1, mountH: "high" }], cables: [] },
      }),
    /mounting height/,
  );

  const baseline = JSON.parse(readFileSync(new URL("../plans/baseline-6x9-plan.json", import.meta.url), "utf8"));
  const fromBaseline = importPlanData(baseline);
  assert.equal(fromBaseline.fittings.length, 0);
});

test("the electrical panel lists derived checks and the design-aid disclaimer", () => {
  const plan = twoRooms();
  plan.fittings = [{ kind: "board", x: 0.25, z: 2, mountH: 2.2 }];
  const html = electricalResultHtml(plan);
  assert.match(html, /AS\/NZS 3000 cl\. 2\.3\.3\.4/);
  assert.match(html, /Australian standards design aid/);
  assert.match(html, /E-POWR/);
  assert.match(html, /licensed electrician/);
  const empty = electricalResultHtml({ fittings: [], cables: [] });
  assert.match(empty, /Australian standards design aid/);
  assert.equal(empty.includes("fit-warn"), false);
});
