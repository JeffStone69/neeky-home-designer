// Planning electrical layer. Not a circuit design.
//
// Fittings are points on the plan. Cable runs are straight segments in
// metres, chained and axis-aligned like a wall, and kept out of the wall
// graph. `type` is optional and defaults to power, so an older schema 7
// file still loads. Length is the sum of the segments, rounded to the
// millimetre, and grouped by type. Counts and length are not increased by
// the materials wastage.

import { dist, projectOnSeg } from "./geom.js";
import { hvacActive, hvacOrderLines } from "./hvac.js";
import { formatNum, wrapWords } from "./power.js";

export const FITTING_KINDS = ["point", "light", "switch", "board", "data", "smoke", "ev"];

export const FITTING = {
  point: { label: "Power point", mark: "PP" },
  light: { label: "Light", mark: "L" },
  switch: { label: "Switch", mark: "S" },
  board: { label: "Switchboard", mark: "SB" },
  data: { label: "Data point", mark: "D" },
  smoke: { label: "Smoke alarm", mark: "SM" },
  ev: { label: "EV point", mark: "EV" },
};

export const CABLE_TYPES = ["power", "lighting", "data", "submain"];

export const CABLE = {
  power: { label: "Power cable", color: "#c45c26", dash: [], width: 2.2, y: 0.42, size: 0.1 },
  lighting: { label: "Lighting cable", color: "#c9a227", dash: [8, 5], sheetDash: [2.4, 1.2], width: 1.8, y: 2.48, size: 0.08 },
  data: { label: "Data cable", color: "#2a6f97", dash: [2, 4], sheetDash: [0.7, 1.1], width: 1.8, y: 0.62, size: 0.08 },
  submain: { label: "Submain", color: "#6b3fa0", dash: [12, 3, 2, 3], sheetDash: [3.4, 0.8, 0.5, 0.8], width: 2.6, y: 1.2, size: 0.12 },
};

export const ELECTRICAL_NOTE =
  "Planning estimate only. Quantities must be confirmed by a licensed electrician.";

const FITTING_LINE = {
  point: "Power points",
  light: "Lights",
  switch: "Switches",
  board: "Switchboard",
  data: "Data points",
  smoke: "Smoke alarms",
  ev: "EV points",
};

export function defaultElectrical() {
  return { fittings: [], cables: [] };
}

export function cableType(cable) {
  return CABLE_TYPES.includes(cable?.type) ? cable.type : "power";
}

export function fittingCounts(fittings) {
  const counts = { point: 0, light: 0, switch: 0, board: 0, data: 0, smoke: 0, ev: 0 };
  for (const fitting of fittings || []) {
    if (counts[fitting?.kind] != null) counts[fitting.kind] += 1;
  }
  return counts;
}

export function cableLengths(cables) {
  const lengths = { power: 0, lighting: 0, data: 0, submain: 0 };
  for (const cable of cables || []) {
    if (!cable?.a || !cable?.b) continue;
    const len = dist(cable.a, cable.b);
    if (len > 1e-6) lengths[cableType(cable)] += len;
  }
  for (const type of CABLE_TYPES) lengths[type] = Math.round(lengths[type] * 1000) / 1000;
  return lengths;
}

export function cableLength(cables) {
  const lengths = cableLengths(cables);
  let total = 0;
  for (const type of CABLE_TYPES) total += lengths[type];
  return Math.round(total * 1000) / 1000;
}

export function electricalActive(fittings, cables) {
  const counts = fittingCounts(fittings);
  const n = FITTING_KINDS.reduce((sum, kind) => sum + counts[kind], 0);
  return n > 0 || cableLength(cables) > 0;
}

export function electricalOrderLines(plan) {
  const fittings = plan?.fittings || [];
  const cables = plan?.cables || [];
  const hvac = hvacActive(plan?.furniture);
  if (!electricalActive(fittings, cables) && !hvac) return [];
  const counts = fittingCounts(fittings);
  const lengths = cableLengths(cables);
  const lines = [];
  if (electricalActive(fittings, cables)) {
    lines.push(
      "Electrical",
      ...FITTING_KINDS.map((kind) => `${FITTING_LINE[kind]} ${counts[kind]}`),
      `Cable ${formatNum(cableLength(cables))} m`,
      ...CABLE_TYPES.map((type) => `${CABLE[type].label} ${formatNum(lengths[type])} m`),
      ...wrapWords(ELECTRICAL_NOTE, 40),
    );
  }
  lines.push(...hvacOrderLines(plan));
  return lines;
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
  const s = fitting.kind === "board" || fitting.kind === "ev" ? 0.22 : fitting.kind === "smoke" ? 0.18 : 0.16;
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
  return (list || []).map((c) => ({ ...c, a: [...c.a], b: [...c.b], type: cableType(c) }));
}
