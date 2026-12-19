import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { WALL_HEIGHT } from "../js/constants.js";
import { houseGlb } from "../js/export-gltf.js";
import { materialsBill } from "../js/export-materials.js";
import { layoutSheet, toSvg } from "../js/export-sheet.js";
import { normalizePlan } from "../js/geom.js";
import { materialsSheetLines, takeoff } from "../js/materials.js";
import {
  DEFAULT_COATS,
  cloneWall,
  faceArea,
  faceSigns,
  normalizeColour,
  paintTakeoff,
  wallFacePaint,
} from "../js/paint.js";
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

function srgbToLinear(channel) {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function hexLinear(hex) {
  const n = hex.replace("#", "");
  return [0, 2, 4].map((i) => srgbToLinear(parseInt(n.slice(i, i + 2), 16) / 255));
}

function hasColour(materials, hex) {
  const want = hexLinear(hex);
  return (materials || []).some((mat) => {
    const got = mat.pbrMetallicRoughness?.baseColorFactor || [];
    return want.every((channel, i) => Math.abs((got[i] || 0) - channel) < 0.03);
  });
}

function paintedRoom() {
  const plan = room();
  plan.walls = plan.walls.map((wall) => {
    if (wall.id === "s") {
      return {
        ...wall,
        inside: { colour: "#c45c26", coats: 2 },
        outside: { colour: "#2f5d50", coats: 3 },
      };
    }
    if (wall.id === "n") {
      return { ...wall, inside: { colour: "#c45c26", coats: 2 } };
    }
    return wall;
  });
  return plan;
}

test("hex colours normalise and a missing coat count defaults to two", () => {
  assert.equal(normalizeColour("#C45C26"), "#c45c26");
  assert.equal(normalizeColour("#abc"), "#aabbcc");
  assert.equal(normalizeColour("cream"), null);
  assert.equal(normalizeColour(""), null);
  const face = wallFacePaint({ colour: "#C45C26" });
  assert.equal(face.colour, "#c45c26");
  assert.equal(face.coats, DEFAULT_COATS);
  assert.equal(wallFacePaint({ colour: "#c45c26", coats: 0 }), null);
  assert.equal(wallFacePaint(null), null);
});

test("each wall face keeps its own inside and outside paint", () => {
  const plan = paintedRoom();
  const south = plan.walls.find((wall) => wall.id === "s");
  const signs = faceSigns(south, plan.walls);
  assert.equal(signs.internal, false);
  assert.ok(signs.inside === 1 || signs.inside === -1);
  assert.equal(signs.outside, -signs.inside);

  const parted = room();
  parted.walls.push({
    id: "mid",
    a: [2, 0],
    b: [2, 3],
    inside: { colour: "#efece4", coats: 1 },
    outside: { colour: "#d7c3a3", coats: 2 },
  });
  const mid = faceSigns(parted.walls.at(-1), parted.walls);
  assert.equal(mid.internal, true);
  assert.equal(mid.inside, -mid.outside);
});

test("painted area is the wall face less openings, grouped by colour", () => {
  const plan = paintedRoom();
  const south = plan.walls.find((wall) => wall.id === "s");
  const north = plan.walls.find((wall) => wall.id === "n");
  near(faceArea(south, plan.openings), 4 * WALL_HEIGHT - 0.9 * 2.1);
  near(faceArea(north, plan.openings), 4 * WALL_HEIGHT);

  const qty = paintTakeoff(plan);
  const clay = qty.colours.find((row) => row.colour === "#c45c26");
  const green = qty.colours.find((row) => row.colour === "#2f5d50");
  near(clay.area, faceArea(south, plan.openings) + faceArea(north, plan.openings));
  near(green.area, faceArea(south, plan.openings));
  assert.equal(clay.coats, 2);
  assert.equal(green.coats, 3);
  near(qty.area, clay.area + green.area);

  const take = takeoff(plan);
  near(take.paint.area, qty.area);
  const lines = materialsSheetLines(plan);
  assert.ok(lines.includes("Paint"));
  assert.ok(lines.some((line) => line.includes("#c45c26") && line.includes("m2")));
  assert.ok(lines.some((line) => line.includes("#2f5d50") && line.includes("m2")));

  const bill = materialsBill(plan);
  const clayItem = bill.items.find((item) => item.section === "paint" && item.name.includes("#c45c26"));
  assert.equal(clayItem.unit, "m2");
  assert.equal(clayItem.wastage, false);
  near(clayItem.quantity, clay.area, 0.001);

  const svg = toSvg(layoutSheet(plan, { scale: 50, date: "2026-12-19" }));
  assert.match(svg, /Paint/);
  assert.match(svg, /#c45c26/);
});

test("schema 7 loads walls with no paint and round-trips painted faces", () => {
  const file = JSON.parse(readFileSync(new URL("../plans/belli-park-6x9-plan.json", import.meta.url), "utf8"));
  assert.equal(file.walls[0].inside, undefined);
  const imported = importPlanData(file);
  assert.equal(imported.walls.every((wall) => !wall.inside && !wall.outside), true);
  const saved = serializePlan({ ...imported, rooms: [] });
  assert.equal(saved.version, 7);
  assert.equal(saved.walls.every((wall) => wall.inside == null && wall.outside == null), true);

  saved.walls[0].inside = { colour: "#C45C26", coats: 2 };
  saved.walls[0].outside = { colour: "#2f5d50", coats: 3 };
  const back = importPlanData(saved);
  assert.equal(back.walls[0].inside.colour, "#c45c26");
  assert.equal(back.walls[0].inside.coats, 2);
  assert.equal(back.walls[0].outside.colour, "#2f5d50");
  assert.equal(back.walls[0].outside.coats, 3);
  const again = serializePlan({ ...back, rooms: [] });
  assert.equal(again.walls[0].inside.colour, "#c45c26");
  assert.equal(again.walls[0].outside.coats, 3);

  const bare = importPlanData({
    app: "neeky-home-designer",
    version: 7,
    walls: [{ a: [0, 0], b: [4, 0] }],
  });
  assert.equal(bare.walls[0].inside, undefined);

  assert.throws(
    () =>
      importPlanData({
        app: "neeky-home-designer",
        version: 7,
        walls: [{ a: [0, 0], b: [4, 0], inside: { colour: "cream", coats: 2 } }],
      }),
    /paint colour/,
  );
  assert.throws(
    () =>
      importPlanData({
        app: "neeky-home-designer",
        version: 7,
        walls: [{ a: [0, 0], b: [4, 0], outside: { colour: "#c45c26", coats: "two" } }],
      }),
    /coats/,
  );
  assert.throws(() => importPlanData({ app: "neeky-home-designer", version: 8, walls: [] }), /schema 8/);

  const state = createState();
  state.walls = [
    {
      id: "s",
      a: [0, 0],
      b: [4, 0],
      inside: { colour: "#c45c26", coats: 2 },
    },
  ];
  const snap = snapshot(state);
  state.walls[0].inside.colour = "#2f5d50";
  applySnapshot(state, snap);
  assert.equal(state.walls[0].inside.colour, "#c45c26");
  const cloned = cloneWall(state.walls[0]);
  cloned.inside.colour = "#ffffff";
  assert.equal(state.walls[0].inside.colour, "#c45c26");
});

test("planarize keeps paint on a split wall, and 3D uses the face colour", async () => {
  const plan = normalizePlan({
    walls: [
      {
        id: "s",
        a: [0, 0],
        b: [4, 0],
        inside: { colour: "#c45c26", coats: 2 },
        outside: { colour: "#2f5d50", coats: 2 },
      },
      { id: "e", a: [4, 0], b: [4, 3] },
      { id: "n", a: [4, 3], b: [0, 3] },
      { id: "w", a: [0, 3], b: [0, 0] },
      { id: "m", a: [2, 0], b: [2, 3] },
    ],
    openings: [],
    labels: [],
  });
  const south = plan.walls.filter((wall) => Math.abs(wall.a[1]) < 1e-9 && Math.abs(wall.b[1]) < 1e-9);
  assert.ok(south.length >= 2);
  assert.ok(south.every((wall) => wall.inside?.colour === "#c45c26"));
  assert.ok(south.every((wall) => wall.outside?.colour === "#2f5d50"));

  const painted = parseGlb(await houseGlb(plan));
  assert.equal(hasColour(painted.materials, "#c45c26"), true);
  assert.equal(hasColour(painted.materials, "#2f5d50"), true);
});
