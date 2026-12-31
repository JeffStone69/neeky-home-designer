import assert from "node:assert/strict";
import test from "node:test";
import { WALL_HEIGHT } from "../js/constants.js";
import { layoutSheet, toDxf, toPdf, toSvg } from "../js/export-sheet.js";
import { sunResultHtml } from "../js/panels.js";
import { POWER_NOTE } from "../js/power.js";
import { defaultRoof } from "../js/roof.js";
import { importPlanData, serializePlan } from "../js/schema.js";
import { DEFAULT_SITE_LAT, DEFAULT_SITE_LON, DEFAULT_SITE_TZ, defaultSun, shadowPolygon, sunPosition } from "../js/sun.js";

function near(actual, expected, tol = 1e-6) {
  assert.ok(Math.abs(actual - expected) < tol, `${actual} is not within ${tol} of ${expected}`);
}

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

function extent(poly) {
  return {
    minX: Math.min(...poly.map((p) => p[0])),
    maxX: Math.max(...poly.map((p) => p[0])),
    minZ: Math.min(...poly.map((p) => p[1])),
    maxZ: Math.max(...poly.map((p) => p[1])),
  };
}

test("noon sun at the default site is low and north in June, and high in December", () => {
  assert.equal(DEFAULT_SITE_LAT, -27.4698);
  assert.equal(DEFAULT_SITE_LON, 153.0251);
  assert.equal(DEFAULT_SITE_TZ, 10);
  const noon = sunPosition({ ...defaultSun(), date: "2026-06-21", time: "12:00" });
  near(noon.altitude, 39.0309, 0.001);
  near(noon.azimuth, 356.9385, 0.001);

  const morning = sunPosition({ ...defaultSun(), date: "2026-06-21", time: "09:00" });
  near(morning.azimuth, 42.9153, 0.001);
  near(morning.altitude, 24.6863, 0.001);
  assert.ok(morning.altitude < noon.altitude, `morning altitude ${morning.altitude}`);

  const afternoon = sunPosition({ ...defaultSun(), date: "2026-06-21", time: "15:00" });
  near(afternoon.azimuth, 313.3026, 0.001);
  near(afternoon.altitude, 21.4442, 0.001);
  assert.ok(afternoon.altitude < noon.altitude, `afternoon altitude ${afternoon.altitude}`);

  const night = sunPosition({ ...defaultSun(), date: "2026-06-21", time: "00:00" });
  near(night.altitude, -85.3247, 0.001);

  const summer = sunPosition({ ...defaultSun(), date: "2026-12-21", time: "12:00" });
  near(summer.altitude, 84.8438, 0.001);
  near(summer.azimuth, 320.6934, 0.001);
});

test("a northern site sees the June noon sun in the south", () => {
  const london = sunPosition({ date: "2026-06-21", time: "12:00", lat: 51.5, lon: 0, tz: 0 });
  assert.ok(london.altitude > 58 && london.altitude < 66, `london altitude ${london.altitude}`);
  assert.ok(london.azimuth > 160 && london.azimuth < 200, `london azimuth ${london.azimuth}`);

  const equator = sunPosition({ date: "2000-01-01", time: "12:00", lat: 0, lon: 0, tz: 0 });
  assert.ok(equator.altitude > 64 && equator.altitude < 70, `equator altitude ${equator.altitude}`);
  assert.ok(equator.azimuth > 160 && equator.azimuth < 200, `equator azimuth ${equator.azimuth}`);
});

test("a north sun casts the shadow south, and an east sun casts it west", () => {
  const walls = room().walls;
  const roof = { ...defaultRoof(), pitch: 0 };
  const south = extent(shadowPolygon(walls, roof, { altitude: 45, azimuth: 0 }));
  near(south.minZ, -0.4 - WALL_HEIGHT, 0.02);
  near(south.maxZ, 3.1, 0.02);

  const west = extent(shadowPolygon(walls, roof, { altitude: 45, azimuth: 90 }));
  near(west.minX, -0.3 - WALL_HEIGHT, 0.02);
  near(west.maxX, 4.1, 0.02);

  assert.equal(shadowPolygon(walls, roof, { altitude: 0, azimuth: 0 }), null);
  assert.equal(shadowPolygon(walls, roof, { altitude: -10, azimuth: 90 }), null);
  assert.equal(shadowPolygon([], roof, { altitude: 45, azimuth: 0 }), null);
});

test("a higher ridge throws a longer shadow, and a low sun stays bounded", () => {
  const walls = room().walls;
  const flat = extent(shadowPolygon(walls, { ...defaultRoof(), shape: "gable", pitch: 0 }, { altitude: 30, azimuth: 0 }));
  const steep = extent(shadowPolygon(walls, { ...defaultRoof(), shape: "gable", pitch: 40 }, { altitude: 30, azimuth: 0 }));
  assert.ok(steep.minZ < flat.minZ - 0.2, `steep ${steep.minZ} flat ${flat.minZ}`);

  const low = shadowPolygon(walls, defaultRoof(), { altitude: 1, azimuth: 180 });
  assert.ok(low);
  for (const p of low) {
    assert.ok(Math.hypot(p[0], p[1]) < 100, `${p}`);
  }
});

test("morning and afternoon shadows fall on opposite sides of the house", () => {
  const walls = room().walls;
  const morning = extent(shadowPolygon(walls, defaultRoof(), sunPosition({ ...defaultSun(), time: "09:00" })));
  const afternoon = extent(shadowPolygon(walls, defaultRoof(), sunPosition({ ...defaultSun(), time: "15:00" })));
  assert.ok(morning.minX < -0.3, `morning west ${morning.minX}`);
  assert.ok(afternoon.maxX > 4.3, `afternoon east ${afternoon.maxX}`);
  assert.ok(morning.minZ < -0.4, `morning south ${morning.minZ}`);
  assert.ok(afternoon.minZ < -0.4, `afternoon south ${afternoon.minZ}`);
});

test("schema 6 keeps electrical data and gains the default site sun", () => {
  const v6 = {
    app: "neeky-home-designer",
    version: 6,
    title: "Kept",
    walls: room().walls,
    electrical: {
      fittings: [{ kind: "point", x: 1.25, z: 0.5 }],
      cables: [{ a: [1.25, 0.5], b: [3, 2] }],
    },
  };
  const imported = importPlanData(v6);
  assert.equal(imported.fittings.length, 1);
  assert.equal(imported.fittings[0].kind, "point");
  assert.equal(imported.fittings[0].x, 1.25);
  assert.equal(imported.cables.length, 1);
  assert.equal(imported.cables[0].b[0], 3);
  assert.equal(imported.sun.lat, DEFAULT_SITE_LAT);
  assert.equal(imported.sun.lon, DEFAULT_SITE_LON);
  assert.equal(imported.sun.tz, DEFAULT_SITE_TZ);
  assert.equal(imported.sun.date, "2026-06-21");
  assert.equal(imported.sun.time, "15:00");
  assert.equal(imported.title, "Kept");

  const saved = serializePlan({ ...imported, rooms: [] });
  assert.equal(saved.version, 7);
  assert.equal(saved.electrical.fittings[0].kind, "point");
  assert.equal(saved.electrical.cables[0].b[1], 2);
  assert.equal(saved.sun.lat, DEFAULT_SITE_LAT);
  saved.sun = { date: "2026-12-21", time: "09:30", lat: -33.8688, lon: 151.2093, tz: 11 };
  const back = importPlanData(saved);
  assert.equal(back.sun.date, "2026-12-21");
  assert.equal(back.sun.time, "09:30");
  near(back.sun.lat, -33.8688, 1e-4);
  near(back.sun.lon, 151.2093, 1e-4);
  assert.equal(back.sun.tz, 11);
  assert.equal(back.fittings[0].kind, "point");
  assert.equal(back.cables[0].a[0], 1.25);

  const clamped = importPlanData({
    ...saved,
    sun: { date: "2026-06-21", time: "15:00:00", lat: 120, lon: -400, tz: 40 },
  });
  assert.equal(clamped.sun.time, "15:00");
  assert.equal(clamped.sun.lat, 90);
  assert.equal(clamped.sun.lon, -180);
  assert.equal(clamped.sun.tz, 14);

  assert.throws(() => importPlanData({ ...saved, version: 8 }), /schema 8/);
  assert.throws(() => importPlanData({ ...saved, sun: [] }), /Sun/);
  assert.throws(() => importPlanData({ ...saved, sun: { date: "June", time: "15:00", lat: 0, lon: 0, tz: 0 } }), /date/i);
  assert.throws(() => importPlanData({ ...saved, sun: { date: "2026-06-21", time: "3pm", lat: 0, lon: 0, tz: 0 } }), /time/i);
});

test("the sheet draws the shadow and keeps the planning note", () => {
  const state = {
    ...room(),
    roof: defaultRoof(),
    sun: defaultSun(),
  };
  const svg = toSvg(layoutSheet(state, { scale: 50, date: "2026-06-21" }));
  assert.match(svg, /#d4cbb8/);
  assert.match(svg, /Sun/);
  assert.match(svg, /Planning estimate only/);
  assert.match(svg, /CEC-accredited designer/);
  const pdf = toPdf(layoutSheet(state, { scale: 50, date: "2026-06-21" }));
  assert.match(pdf, /Sun/);
  assert.match(pdf, /Planning estimate only/);
  assert.match(toDxf(state), /SHADOW/);
  const html = sunResultHtml(state.sun, state.walls);
  assert.match(html, /Altitude/);
  assert.match(html, /azimuth/);
  assert.equal(html.includes(POWER_NOTE), true);
});
