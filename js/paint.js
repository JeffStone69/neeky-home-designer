// Wall-face paint. Optional on schema 7. A missing paint object is an
// unpainted wall. Left and right are the faces when walking from a to b.
// Area is the centreline length times the 2.70 m wall height, minus every
// door and window on that wall. Coats multiply that area. Paint is a
// planning figure and is not increased by materials wastage.

import { WALL_HEIGHT } from "./constants.js";
import { closedFaces, pointInPoly, wallLen } from "./geom.js";
import { formatNum } from "./power.js";

export const DEFAULT_COATS = 2;
export const MAX_COATS = 5;
export const PAINT_SIDES = ["left", "right"];

const HEX = /^#([0-9a-f]{6})$/;

function roundMm(n) {
  return Math.round(n * 1000) / 1000;
}

export function normalizeColor(value) {
  if (typeof value !== "string") return null;
  let text = value.trim().toLowerCase();
  if (!text) return null;
  if (text[0] !== "#") text = `#${text}`;
  if (/^#[0-9a-f]{3}$/.test(text)) {
    text = `#${text[1]}${text[1]}${text[2]}${text[2]}${text[3]}${text[3]}`;
  }
  return HEX.test(text) ? text : null;
}

export function normalizeCoats(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return DEFAULT_COATS;
  return Math.min(MAX_COATS, Math.max(1, n));
}

function cleanFace(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const color = normalizeColor(raw.color);
  if (!color) return null;
  return { color, coats: raw.coats == null ? DEFAULT_COATS : normalizeCoats(raw.coats) };
}

export function clonePaint(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const left = cleanFace(raw.left);
  const right = cleanFace(raw.right);
  if (!left && !right) return null;
  const out = {};
  if (left) out.left = left;
  if (right) out.right = right;
  return out;
}

export function cloneWall(wall) {
  const out = { ...wall, a: [...wall.a], b: [...wall.b] };
  const paint = clonePaint(wall.paint);
  if (paint) out.paint = paint;
  else delete out.paint;
  return out;
}

export function serializePaint(raw) {
  return clonePaint(raw);
}

function openingHole(opening, length) {
  const width = Math.min(Math.max(Number(opening.width) || 0, 0), length);
  const height = Math.min(Math.max(Number(opening.height) || 0, 0), WALL_HEIGHT);
  if (!(width > 0.01) || !(height > 0.01)) return 0;
  return width * height;
}

export function wallFaceArea(wall, openings) {
  const length = wallLen(wall);
  if (!(length > 1e-6)) return 0;
  let hole = 0;
  for (const opening of openings || []) {
    if (!opening || opening.wallId !== wall.id) continue;
    hole += openingHole(opening, length);
  }
  return roundMm(Math.max(0, length * WALL_HEIGHT - hole));
}

function interiorsOf(walls) {
  return closedFaces(walls || []).filter((face) => face.area > 1e-4);
}

function sideInside(wall, sign, interiors) {
  const length = wallLen(wall);
  if (!(length > 1e-6)) return false;
  const dx = (wall.b[0] - wall.a[0]) / length;
  const dz = (wall.b[1] - wall.a[1]) / length;
  const mx = (wall.a[0] + wall.b[0]) / 2;
  const mz = (wall.a[1] + wall.b[1]) / 2;
  const p = [mx + -dz * 0.05 * sign, mz + dx * 0.05 * sign];
  return interiors.some((face) => pointInPoly(p, face.points));
}

export function wallFaceRoles(wall, walls) {
  const interiors = walls?.length ? interiorsOf(walls) : [];
  return {
    left: sideInside(wall, 1, interiors) ? "inside" : "outside",
    right: sideInside(wall, -1, interiors) ? "inside" : "outside",
  };
}

export function wallFaceLabels(wall, walls) {
  const roles = wallFaceRoles(wall, walls);
  if (roles.left !== roles.right) {
    return {
      left: roles.left === "inside" ? "Inside" : "Outside",
      right: roles.right === "inside" ? "Inside" : "Outside",
    };
  }
  return { left: "Left face", right: "Right face" };
}

export function setWallFaceColor(wall, side, color) {
  if (!PAINT_SIDES.includes(side) || !wall) return;
  const paint = clonePaint(wall.paint) || {};
  const next = normalizeColor(color);
  if (!next) delete paint[side];
  else paint[side] = { color: next, coats: paint[side]?.coats ?? DEFAULT_COATS };
  if (!paint.left && !paint.right) delete wall.paint;
  else wall.paint = paint;
}

export function setWallFaceCoats(wall, side, coats) {
  if (!PAINT_SIDES.includes(side) || !wall?.paint?.[side]) return;
  const paint = clonePaint(wall.paint);
  if (!paint?.[side]) return;
  paint[side] = { color: paint[side].color, coats: normalizeCoats(coats) };
  wall.paint = paint;
}

export function paintTakeoff(plan) {
  const walls = plan?.walls || [];
  const openings = plan?.openings || [];
  const groups = new Map();
  for (const wall of walls) {
    const paint = clonePaint(wall.paint);
    if (!paint) continue;
    const area = wallFaceArea(wall, openings);
    if (!(area > 0)) continue;
    for (const side of PAINT_SIDES) {
      const face = paint[side];
      if (!face) continue;
      const cur = groups.get(face.color) || {
        color: face.color,
        area: 0,
        coatsArea: 0,
        coats: face.coats,
        mixed: false,
      };
      cur.area += area;
      cur.coatsArea += area * face.coats;
      if (cur.coats !== face.coats) cur.mixed = true;
      groups.set(face.color, cur);
    }
  }
  return [...groups.values()]
    .map((row) => ({
      color: row.color,
      area: roundMm(row.area),
      coatsArea: roundMm(row.coatsArea),
      coats: row.mixed ? null : row.coats,
    }))
    .sort((a, b) => a.color.localeCompare(b.color));
}

export function paintOrderLines(plan) {
  const rows = paintTakeoff(plan);
  if (!rows.length) return [];
  return [
    "Paint",
    ...rows.map((row) => {
      const coats = row.coats == null ? `${formatNum(row.coatsArea)} m2 coats` : `${row.coats} coats`;
      return `Paint ${row.color} ${formatNum(row.area)} m2 · ${coats}`;
    }),
  ];
}

export function paintFaceColor(wall, side) {
  return clonePaint(wall?.paint)?.[side]?.color || null;
}
