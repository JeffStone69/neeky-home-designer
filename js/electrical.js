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
  power: { label: "Power cable", color: "#FBBF24", dash: [], width: 2.2, y: 0.42, size: 0.1 },
  lighting: { label: "Lighting cable", color: "#FBBF24", dash: [8, 5], sheetDash: [2.4, 1.2], width: 1.8, y: 2.48, size: 0.08 },
  data: { label: "Data cable", color: "#3B82F6", dash: [2, 4], sheetDash: [0.7, 1.1], width: 1.8, y: 0.62, size: 0.08 },
  submain: { label: "Submain", color: "#F59E0B", dash: [12, 3, 2, 3], sheetDash: [3.4, 0.8, 0.5, 0.8], width: 2.6, y: 1.2, size: 0.12 },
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

// Furniture and IoT pieces the cable layer feeds. Catalog ids only; the
// saved plan still stores the furniture list and the cable segments.
export const LOADS = {
  fridge: { cable: "power", group: "appliance", mark: "FR" },
  oven: { cable: "power", group: "appliance", mark: "OV" },
  cooktop: { cable: "power", group: "appliance", mark: "CT" },
  rangehood: { cable: "power", group: "appliance", mark: "RH" },
  dishwasher: { cable: "power", group: "appliance", mark: "DW" },
  microwave: { cable: "power", group: "appliance", mark: "MW" },
  washer: { cable: "power", group: "appliance", mark: "WM" },
  dryer: { cable: "power", group: "appliance", mark: "DR" },
  hwu: { cable: "power", group: "appliance", mark: "HW" },
  fireplace: { cable: "power", group: "appliance", mark: "FP" },
  bbq: { cable: "power", group: "appliance", mark: "BQ" },
  condenser: { cable: "power", group: "appliance", mark: "CU" },
  ducted: { cable: "power", group: "appliance", mark: "DU" },
  split: { cable: "power", group: "appliance", mark: "AC" },
  exhaust: { cable: "power", group: "appliance", mark: "EF" },
  monitor: { cable: "power", group: "appliance", mark: "MN" },
  printer: { cable: "power", group: "appliance", mark: "PR" },
  lamp: { cable: "lighting", group: "appliance", mark: "LP" },
  dimmer: { cable: "lighting", group: "iot", mark: "DM" },
  hub: { cable: "data", group: "iot", mark: "HB" },
  router: { cable: "data", group: "iot", mark: "RT" },
  speaker: { cable: "power", group: "iot", mark: "SP" },
  thermostat: { cable: "power", group: "iot", mark: "TH" },
  smarttv: { cable: "power", group: "iot", mark: "TV" },
  doorbell: { cable: "power", group: "iot", mark: "DB" },
  camin: { cable: "data", group: "iot", mark: "CI" },
  camout: { cable: "data", group: "iot", mark: "CO" },
  lock: { cable: "power", group: "iot", mark: "LK" },
  blinds: { cable: "power", group: "iot", mark: "BL" },
  vacuum: { cable: "power", group: "iot", mark: "RV" },
  detector: { cable: "lighting", group: "iot", mark: "SD" },
  plug: { cable: "power", group: "iot", mark: "PG" },
  evcharge: { cable: "submain", group: "iot", mark: "EV" },
  solarinv: { cable: "submain", group: "iot", mark: "SI" },
  homebatt: { cable: "submain", group: "iot", mark: "BT" },
};

export function loadSpec(type) {
  return LOADS[type] || null;
}

export function loadPoint(piece) {
  return [Number(piece.x), Number(piece.z)];
}

export function wiredPieces(furniture) {
  return (furniture || []).filter((piece) => piece && !piece.hidden && LOADS[piece.type]);
}

function loadReach(piece, tol) {
  const w = Number(piece?.w);
  const d = Number(piece?.d);
  const half = Math.hypot(Number.isFinite(w) ? w : 0.4, Number.isFinite(d) ? d : 0.4) / 2;
  return Math.max(tol, half + 0.12);
}

function dataHead(plan) {
  const pieces = plan?.furniture || [];
  return pieces.find((piece) => !piece.hidden && piece.type === "hub") || pieces.find((piece) => !piece.hidden && piece.type === "router") || null;
}

export function loadConnected(piece, cables, tol = 0.45) {
  const spec = loadSpec(piece?.type);
  if (!spec || piece.hidden) return false;
  const reach = loadReach(piece, tol);
  const p = loadPoint(piece);
  for (const cable of cables || []) {
    if (cableType(cable) !== spec.cable) continue;
    if (!cable?.a || !cable?.b) continue;
    if (dist(cable.a, p) <= reach || dist(cable.b, p) <= reach) return true;
  }
  return false;
}

export function loadCounts(plan) {
  const pieces = wiredPieces(plan?.furniture);
  let appliances = 0;
  let iot = 0;
  let connected = 0;
  for (const piece of pieces) {
    if (LOADS[piece.type].group === "iot") iot += 1;
    else appliances += 1;
    if (loadConnected(piece, plan?.cables)) connected += 1;
  }
  return { appliances, iot, connected, open: pieces.length - connected };
}

export function cableSnapPoint(point, plan, tol = 0.4) {
  let best = null;
  for (const fitting of plan?.fittings || []) {
    const d = dist(point, [Number(fitting.x), Number(fitting.z)]);
    if (d <= tol && (!best || d < best.dist)) best = { point: [Number(fitting.x), Number(fitting.z)], dist: d };
  }
  for (const piece of wiredPieces(plan?.furniture)) {
    const p = loadPoint(piece);
    const d = dist(point, p);
    if (d <= Math.max(tol, 0.28) && (!best || d < best.dist)) best = { point: p, dist: d };
  }
  return best ? best.point : null;
}

function orthoPath(a, b) {
  const segs = [];
  if (Math.abs(a[0] - b[0]) > 1e-6) segs.push({ a: [a[0], a[1]], b: [b[0], a[1]] });
  if (Math.abs(a[1] - b[1]) > 1e-6) segs.push({ a: [b[0], a[1]], b: [b[0], b[1]] });
  return segs;
}

export function applianceRoutes(plan) {
  const board = (plan?.fittings || []).find((fitting) => fitting.kind === "board");
  const powerFrom = board ? [Number(board.x), Number(board.z)] : null;
  const head = dataHead(plan);
  const dataFrom = head ? loadPoint(head) : powerFrom;
  const cables = [];
  const seen = [...(plan?.cables || [])];
  for (const piece of wiredPieces(plan?.furniture)) {
    if (loadConnected(piece, seen)) continue;
    const spec = LOADS[piece.type];
    const isHead = head && piece.type === head.type && piece.x === head.x && piece.z === head.z;
    const from = spec.cable === "data" && !isHead ? dataFrom : powerFrom;
    if (!from) continue;
    const to = loadPoint(piece);
    if (dist(from, to) < 1e-6) continue;
    for (const seg of orthoPath(from, to)) {
      const cable = { type: spec.cable, a: seg.a, b: seg.b };
      cables.push(cable);
      seen.push(cable);
    }
  }
  return cables;
}
