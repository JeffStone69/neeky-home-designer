// Planning electrical layer. Not a circuit design.
//
// Fittings are points: power points, lights, switches, and the switchboard.
// Cable runs are straight segments in metres. A run is a chain of segments,
// snapped and axis-aligned like a wall, and it is not part of the wall graph.
// Length is the sum of those segments, rounded to the millimetre. Counts and
// length are not increased by the materials wastage.

import { dist, projectOnSeg } from "./geom.js";
import { formatNum, wrapWords } from "./power.js";

export const FITTING_KINDS = ["point", "light", "switch", "board"];

export const FITTING = {
  point: { label: "Power point", mark: "PP" },
  light: { label: "Light", mark: "L" },
  switch: { label: "Switch", mark: "S" },
  board: { label: "Switchboard", mark: "SB" },
};

export const ELECTRICAL_NOTE =
  "Planning estimate only. Quantities must be confirmed by a licensed electrician.";

export function defaultElectrical() {
  return { fittings: [], cables: [] };
}

export function fittingCounts(fittings) {
  const counts = { point: 0, light: 0, switch: 0, board: 0 };
  for (const fitting of fittings || []) {
    if (counts[fitting?.kind] != null) counts[fitting.kind] += 1;
  }
  return counts;
}

export function cableLength(cables) {
  let total = 0;
  for (const cable of cables || []) {
    if (!cable?.a || !cable?.b) continue;
    const len = dist(cable.a, cable.b);
    if (len > 1e-6) total += len;
  }
  return Math.round(total * 1000) / 1000;
}

export function electricalActive(fittings, cables) {
  const counts = fittingCounts(fittings);
  const n = counts.point + counts.light + counts.switch + counts.board;
  return n > 0 || cableLength(cables) > 0;
}

export function electricalOrderLines(plan) {
  const fittings = plan?.fittings || [];
  const cables = plan?.cables || [];
  if (!electricalActive(fittings, cables)) return [];
  const counts = fittingCounts(fittings);
  return [
    "Electrical",
    `Power points ${counts.point}`,
    `Lights ${counts.light}`,
    `Switches ${counts.switch}`,
    `Switchboard ${counts.board}`,
    `Cable ${formatNum(cableLength(cables))} m`,
    ...wrapWords(ELECTRICAL_NOTE, 40),
  ];
}

export function nearestCable(point, cables, tol) {
  let best = null;
  for (const cable of cables || []) {
    if (!cable?.a || !cable?.b) continue;
    const hit = projectOnSeg(point, cable.a, cable.b);
    if (hit.dist <= tol && (!best || hit.dist < best.dist)) best = { cable, dist: hit.dist };
  }
  return best;
}

export function fittingOutline(fitting) {
  const x = Number(fitting.x);
  const z = Number(fitting.z);
  const s = fitting.kind === "board" ? 0.22 : 0.16;
  return [
    [x - s, z - s],
    [x + s, z - s],
    [x + s, z + s],
    [x - s, z + s],
  ];
}

export function fittingMark(kind) {
  return FITTING[kind]?.mark || "PP";
}

export function cloneFittings(list) {
  return (list || []).map((f) => ({ ...f }));
}

export function cloneCables(list) {
  return (list || []).map((c) => ({ ...c, a: [...c.a], b: [...c.b] }));
}
