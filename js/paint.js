// Optional paint on each wall face. Planning quantities only.
//
// A face is painted when it has a hex colour. Coats default to 2. Painted
// area is the 2.70 m face rectangle minus every door and window on that
// wall. Inside and outside follow the rooms: the side that looks into a
// closed room is inside. An internal wall has two room faces; Side A is
// the left of the wall after the ends are ordered, so a reverse does not
// swap the colours. Older plans omit the fields and stay unpainted.

import { WALL_HEIGHT } from "./constants.js";
import { closedFaces, pointInPoly, wallLen } from "./geom.js";
import { formatNum, wrapWords } from "./power.js";

export const DEFAULT_COATS = 2;
export const PAINT_FACES = ["inside", "outside"];
export const PAINT_NOTE =
  "Planning estimate only. Paint colour, coats, and area must be confirmed before purchase or apply.";

function finite(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

function roundMm(n) {
  return Math.round(n * 1000) / 1000;
}

export function normalizeColour(value) {
  if (typeof value !== "string") return null;
  const raw = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(raw)) return raw;
  if (/^#[0-9a-f]{3}$/.test(raw)) {
    return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`;
  }
  return null;
}

export function wallFacePaint(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const colour = normalizeColour(raw.colour);
  if (!colour) return null;
  const coats = Math.round(clamp(finite(raw.coats, DEFAULT_COATS), 0, 5));
  if (!(coats > 0)) return null;
  return { colour, coats };
}

export function cloneFacePaint(raw) {
  const face = wallFacePaint(raw);
  return face ? { colour: face.colour, coats: face.coats } : null;
}

export function cloneWall(wall) {
  const row = { ...wall, a: [...wall.a], b: [...wall.b] };
  const inside = cloneFacePaint(wall?.inside);
  const outside = cloneFacePaint(wall?.outside);
  if (inside) row.inside = inside;
  else delete row.inside;
  if (outside) row.outside = outside;
  else delete row.outside;
  return row;
}

export function readWallPaint(raw) {
  const row = {};
  const inside = cloneFacePaint(raw?.inside);
  const outside = cloneFacePaint(raw?.outside);
  if (inside) row.inside = inside;
  if (outside) row.outside = outside;
  return row;
}

export function writeWallPaint(wall) {
  return readWallPaint(wall);
}

export function setWallFace(wall, face, colour, coats) {
  if (!wall || !PAINT_FACES.includes(face)) return;
  const next = wallFacePaint({ colour, coats: coats ?? wall[face]?.coats ?? DEFAULT_COATS });
  if (next) wall[face] = next;
  else delete wall[face];
}

function interiorsOf(walls) {
  return closedFaces(walls || []).filter((face) => face.area > 1e-4);
}

function sideInside(wall, sign, interiors) {
  const len = wallLen(wall);
  if (!(len > 1e-6)) return false;
  const dx = (wall.b[0] - wall.a[0]) / len;
  const dz = (wall.b[1] - wall.a[1]) / len;
  const mx = (wall.a[0] + wall.b[0]) / 2;
  const mz = (wall.a[1] + wall.b[1]) / 2;
  const p = [mx + -dz * 0.05 * sign, mz + dx * 0.05 * sign];
  return interiors.some((face) => pointInPoly(p, face.points));
}

function canonicalPlus(wall) {
  const ax = wall.a[0];
  const az = wall.a[1];
  const bx = wall.b[0];
  const bz = wall.b[1];
  if (ax > bx + 1e-9 || (Math.abs(ax - bx) < 1e-9 && az > bz)) return -1;
  return 1;
}

export function faceSigns(wall, walls) {
  const interiors = interiorsOf(walls);
  const plusIn = sideInside(wall, 1, interiors);
  const minusIn = sideInside(wall, -1, interiors);
  if (plusIn !== minusIn) {
    return {
      inside: plusIn ? 1 : -1,
      outside: plusIn ? -1 : 1,
      internal: false,
    };
  }
  const plus = canonicalPlus(wall);
  return {
    inside: plus,
    outside: -plus,
    internal: plusIn && minusIn,
  };
}

export function faceLabels(wall, walls) {
  const signs = faceSigns(wall, walls);
  if (signs.internal) return { inside: "Side A", outside: "Side B" };
  return { inside: "Inside", outside: "Outside" };
}

function openingHole(opening, length) {
  const width = Math.min(Math.max(Number(opening.width) || 0, 0), length);
  const height = Math.min(Math.max(Number(opening.height) || 0, 0), WALL_HEIGHT);
  if (!(width > 0.01) || !(height > 0.01)) return 0;
  return width * height;
}

export function faceArea(wall, openings) {
  const length = wallLen(wall);
  if (!(length > 1e-6)) return 0;
  let hole = 0;
  for (const opening of openings || []) {
    if (!opening || opening.wallId !== wall.id) continue;
    hole += openingHole(opening, length);
  }
  return roundMm(Math.max(0, length * WALL_HEIGHT - hole));
}

export function paintTakeoff(plan) {
  const groups = new Map();
  for (const wall of plan?.walls || []) {
    const area = faceArea(wall, plan?.openings);
    if (!(area > 0)) continue;
    for (const face of PAINT_FACES) {
      const paint = wallFacePaint(wall[face]);
      if (!paint) continue;
      const row = groups.get(paint.colour) || { colour: paint.colour, area: 0, coats: paint.coats, mixed: false };
      row.area += area;
      if (row.coats !== paint.coats) row.mixed = true;
      groups.set(paint.colour, row);
    }
  }
  const colours = [...groups.values()]
    .map((row) => ({
      colour: row.colour,
      area: roundMm(row.area),
      coats: row.mixed ? null : row.coats,
    }))
    .sort((a, b) => a.colour.localeCompare(b.colour));
  const area = roundMm(colours.reduce((sum, row) => sum + row.area, 0));
  return { colours, area };
}

export function paintOrderLines(plan) {
  const qty = paintTakeoff(plan);
  if (!(qty.area > 0)) return [];
  const lines = ["Paint"];
  for (const row of qty.colours) {
    const coats = row.coats != null ? ` · ${row.coats} coat${row.coats === 1 ? "" : "s"}` : "";
    lines.push(`${row.colour} ${formatNum(row.area)} m2${coats}`);
  }
  lines.push(`Paint ${formatNum(qty.area)} m2`);
  lines.push(...wrapWords(PAINT_NOTE, 40));
  return lines;
}
