// Weather and moisture barriers. Planning areas only, not a waterproofing
// design. Wall wrap sits on the outside face of the external walls, less
// openings, plus the fill-wall area when the roof frames it. Sarking is the
// framed roof plane over the wall box, without eaves. Wet-area membrane
// follows AS 3740 as a planning figure: the wet-room floor plus 1.80 m of
// wall upstand. A room is wet when its name mentions bath, laundry,
// ensuite, shower, WC, or toilet.

import { WALL_HEIGHT } from "./constants.js";
import { assignLabels, closedFaces, computeRooms, internalArea, pointInPoly, wallLen } from "./geom.js";
import { fillCavityArea, roofCavityArea } from "./insulation.js";
import { formatNum, wrapWords } from "./power.js";

export const WET_UPSTAND = 1.8;
export const BARRIER_NOTE =
  "Planning estimate only. Wrap, sarking, and wet-area membrane must be confirmed before purchase or install.";

const WET_NAME = /bath|laundry|ensuite|shower|\bwc\b|toilet/i;

function roundMm(n) {
  return Math.round(n * 1000) / 1000;
}

function roomsOf(plan) {
  if (plan?.rooms?.length) return plan.rooms;
  return assignLabels(computeRooms(plan?.walls || []), plan?.labels || []);
}

function openingHole(opening, length) {
  const width = Math.min(Math.max(Number(opening.width) || 0, 0), length);
  const height = Math.min(Math.max(Number(opening.height) || 0, 0), WALL_HEIGHT);
  if (!(width > 0.01) || !(height > 0.01)) return 0;
  return width * height;
}

function claddingFaces(wall, interiors) {
  const len = wallLen(wall);
  if (!(len > 1e-6)) return 0;
  const dx = (wall.b[0] - wall.a[0]) / len;
  const dz = (wall.b[1] - wall.a[1]) / len;
  const mx = (wall.a[0] + wall.b[0]) / 2;
  const mz = (wall.a[1] + wall.b[1]) / 2;
  let cladding = 0;
  for (const sign of [1, -1]) {
    const p = [mx + -dz * 0.05 * sign, mz + dx * 0.05 * sign];
    if (!interiors.some((face) => pointInPoly(p, face.points))) cladding += 1;
  }
  return cladding;
}

export function isWetRoom(room) {
  return WET_NAME.test(String(room?.name || ""));
}

export function wrapArea(plan) {
  const walls = plan?.walls || [];
  const openings = plan?.openings || [];
  const interiors = closedFaces(walls).filter((face) => face.area > 1e-4);
  let area = 0;
  for (const wall of walls) {
    const length = wallLen(wall);
    const faces = claddingFaces(wall, interiors);
    if (!(length > 1e-6) || !(faces > 0)) continue;
    let hole = 0;
    for (const opening of openings) {
      if (!opening || opening.wallId !== wall.id) continue;
      hole += openingHole(opening, length);
    }
    area += faces * Math.max(0, length * WALL_HEIGHT - hole);
  }
  area += fillCavityArea(plan);
  return roundMm(area);
}

export function wrapRuns(plan) {
  const walls = plan?.walls || [];
  const interiors = closedFaces(walls).filter((face) => face.area > 1e-4);
  return walls.filter((wall) => claddingFaces(wall, interiors) > 0 && wallLen(wall) > 1e-6);
}

export function wetRooms(plan) {
  return roomsOf(plan).filter(isWetRoom);
}

export function wetArea(plan) {
  let area = 0;
  for (const room of wetRooms(plan)) {
    const floor = internalArea(room);
    let peri = 0;
    const pts = room.points || [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      peri += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    area += floor + peri * WET_UPSTAND;
  }
  return roundMm(area);
}

export function barrierTakeoff(plan) {
  const wrap = wrapArea(plan);
  const sarking = roofCavityArea(plan);
  const wet = wetArea(plan);
  return {
    wrap,
    sarking,
    wet,
    area: roundMm(wrap + sarking + wet),
  };
}

export function barrierOrderLines(plan) {
  const qty = barrierTakeoff(plan);
  if (!(qty.area > 0) && !(plan?.walls || []).length) return [];
  if (!(plan?.walls || []).some((wall) => wallLen(wall) > 1e-6)) return [];
  return [
    "Barriers",
    `Wall wrap ${formatNum(qty.wrap)} m2`,
    `Roof sarking ${formatNum(qty.sarking)} m2`,
    `Wet-area membrane ${formatNum(qty.wet)} m2`,
    `Barriers ${formatNum(qty.area)} m2`,
    ...wrapWords(BARRIER_NOTE, 40),
  ];
}
