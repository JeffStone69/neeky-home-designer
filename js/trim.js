// Lintels, wall bracing, and interior trim. Planning quantities only.
// Each door or window gets one lintel, the opening width plus 100 mm
// bearing at each end. Each wall longer than 1.80 m gets one 900 mm brace.
// Skirting follows the lining faces and stops at a door. Architraves wrap
// both sides of every opening. Cornices follow each room perimeter.

import { WALL_HEIGHT } from "./constants.js";
import { assignLabels, closedFaces, computeRooms, pointInPoly, wallLen } from "./geom.js";
import { formatNum, wrapWords } from "./power.js";

export const LINTEL_BEARING = 0.1;
export const BRACE_LENGTH = 0.9;
export const BRACE_WALL = 1.8;
export const TRIM_NOTE =
  "Planning estimate only. Lintels, bracing, and trim must be confirmed before purchase or install.";

function roundMm(n) {
  return Math.round(n * 1000) / 1000;
}

function roomsOf(plan) {
  if (plan?.rooms?.length) return plan.rooms;
  return assignLabels(computeRooms(plan?.walls || []), plan?.labels || []);
}

function liningFaces(wall, interiors) {
  const len = wallLen(wall);
  if (!(len > 1e-6)) return 0;
  const dx = (wall.b[0] - wall.a[0]) / len;
  const dz = (wall.b[1] - wall.a[1]) / len;
  const mx = (wall.a[0] + wall.b[0]) / 2;
  const mz = (wall.a[1] + wall.b[1]) / 2;
  let lining = 0;
  for (const sign of [1, -1]) {
    const p = [mx + -dz * 0.05 * sign, mz + dx * 0.05 * sign];
    if (interiors.some((face) => pointInPoly(p, face.points))) lining += 1;
  }
  return lining;
}

function peri(points) {
  let n = 0;
  for (let i = 0; i < (points || []).length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    n += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return n;
}

export function lintelTakeoff(plan) {
  const walls = plan?.walls || [];
  const items = [];
  for (const opening of plan?.openings || []) {
    const wall = walls.find((w) => w.id === opening.wallId);
    if (!wall) continue;
    const width = Math.min(Math.max(Number(opening.width) || 0, 0), wallLen(wall));
    if (!(width > 0.01)) continue;
    items.push({
      type: opening.type === "window" ? "window" : "door",
      length: roundMm(width + LINTEL_BEARING * 2),
    });
  }
  const metres = roundMm(items.reduce((sum, item) => sum + item.length, 0));
  return { count: items.length, metres, items };
}

export function braceTakeoff(plan) {
  const walls = (plan?.walls || []).filter((wall) => wallLen(wall) + 1e-9 >= BRACE_WALL);
  return { count: walls.length, metres: roundMm(walls.length * BRACE_LENGTH) };
}

export function trimTakeoff(plan) {
  const walls = plan?.walls || [];
  const openings = plan?.openings || [];
  const interiors = closedFaces(walls).filter((face) => face.area > 1e-4);
  let skirting = 0;
  for (const wall of walls) {
    const length = wallLen(wall);
    const faces = liningFaces(wall, interiors);
    if (!(length > 1e-6) || !(faces > 0)) continue;
    let doors = 0;
    for (const opening of openings) {
      if (!opening || opening.wallId !== wall.id || opening.type === "window") continue;
      doors += Math.min(Math.max(Number(opening.width) || 0, 0), length);
    }
    skirting += faces * Math.max(0, length - doors);
  }
  let architrave = 0;
  for (const opening of openings) {
    const width = Math.max(Number(opening.width) || 0, 0);
    const height = Math.min(Math.max(Number(opening.height) || 0, 0), WALL_HEIGHT);
    if (!(width > 0.01) || !(height > 0.01)) continue;
    const run = opening.type === "window" ? 2 * (width + height) : 2 * height + width;
    architrave += 2 * run;
  }
  let cornice = 0;
  for (const room of roomsOf(plan)) cornice += peri(room.points);
  return {
    skirting: roundMm(skirting),
    architrave: roundMm(architrave),
    cornice: roundMm(cornice),
  };
}

export function frameTrimTakeoff(plan) {
  return {
    lintels: lintelTakeoff(plan),
    bracing: braceTakeoff(plan),
    trim: trimTakeoff(plan),
  };
}

export function trimOrderLines(plan) {
  if (!(plan?.walls || []).length) return [];
  const qty = frameTrimTakeoff(plan);
  return [
    "Lintels",
    `Lintels ${qty.lintels.count} · ${formatNum(qty.lintels.metres)} m`,
    `Bracing ${qty.bracing.count} · ${formatNum(qty.bracing.metres)} m`,
    `Skirting ${formatNum(qty.trim.skirting)} m`,
    `Architraves ${formatNum(qty.trim.architrave)} m`,
    `Cornices ${formatNum(qty.trim.cornice)} m`,
    ...wrapWords(TRIM_NOTE, 40),
  ];
}
