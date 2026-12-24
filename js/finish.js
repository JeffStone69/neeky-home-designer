// Ceiling lining, room floor coverings, drawn floor slabs, and subfloor joists.
// Planning quantities only. Ceiling area is the internal room area.
// Battens sit at 600 mm centres. Floor covering defaults from the room
// name: tiles in a wet room, carpet in a bedroom, otherwise timber.
// Drawn slabs are added to the same finish totals and listed separately
// so a slab that sits over a room is counted with that room and on its own.
// Joists run across the wall box at 450 mm centres unless the foundation
// is a slab. Bearers stay the stump-row beams already on the plan.

import { STUD_SPACING } from "./constants.js";
import { floorArea, normalizeFloor } from "./elements.js";
import { assignLabels, computeRooms, dimensionBox, internalArea } from "./geom.js";
import { bearerRuns } from "./framing.js";
import { isWetRoom } from "./barriers.js";
import { formatNum, wrapWords } from "./power.js";

export const COVERINGS = ["tiles", "timber", "carpet", "concrete", "slate", "subfloor"];
export const COVER_INFO = {
  tiles: { label: "Ceramic Tile", colour: "#e6e2d8", accent: "#c8c2b6", roughness: 0.35, pattern: "tile" },
  timber: { label: "Oak Timber", colour: "#c59b6d", accent: "#a97d4f", roughness: 0.62, pattern: "planks" },
  carpet: { label: "Warm Carpet", colour: "#d6cec2", accent: "#c5bcb0", roughness: 0.92, pattern: "carpet" },
  concrete: { label: "Polished Concrete", colour: "#b7b9b5", accent: "#9ea29e", roughness: 0.45, pattern: "concrete" },
  slate: { label: "Terrace Slate", colour: "#777e84", accent: "#5d646b", roughness: 0.78, pattern: "slate" },
  subfloor: { label: "Timber Subfloor", colour: "#d3bc98", accent: "#b99e75", roughness: 0.75, pattern: "subfloor" },
};
export const COVER_ALIASES = {
  "ceramic-tile": "tiles",
  "oak-timber": "timber",
  "warm-carpet": "carpet",
  "polished-concrete": "concrete",
  "terrace-slate": "slate",
};
export const JOIST_SPACING = 0.45;
export const BATTEN_SPACING = STUD_SPACING;
export const FINISH_NOTE =
  "Planning estimate only. Ceiling, floor covering, and subfloor quantities must be confirmed before purchase or install. Drawn floor slabs are added to each finish and listed on their own.";

const SHEET_AREA = 1.2 * 2.4;

function roundMm(n) {
  return Math.round(n * 1000) / 1000;
}

function roomsOf(plan) {
  if (plan?.rooms?.length) return plan.rooms;
  return assignLabels(computeRooms(plan?.walls || []), plan?.labels || []);
}

export function defaultCover(room) {
  const name = String(room?.name || "");
  if (isWetRoom(room) || /bath|laundry/i.test(name)) return "tiles";
  if (/bed/i.test(name)) return "carpet";
  return "timber";
}

export function normalizeCover(value) {
  if (COVERINGS.includes(value)) return value;
  return COVER_ALIASES[value] || null;
}

export function roomCover(room) {
  return normalizeCover(room?.cover) || defaultCover(room);
}

export function cloneCover(value) {
  return normalizeCover(value);
}

export function coverLabel(value) {
  const id = normalizeCover(value);
  return id ? COVER_INFO[id].label : "Oak Timber";
}

function sheetCount(area, wastage) {
  if (!(area > 0)) return 0;
  return Math.ceil((area * (1 + wastage)) / SHEET_AREA - 1e-9);
}

export function ceilingTakeoff(plan, wastage = 0) {
  const rooms = roomsOf(plan);
  let area = 0;
  for (const room of rooms) area += internalArea(room);
  area = roundMm(area);
  const box = dimensionBox(plan?.walls || [], "inside");
  const span = box ? Math.min(box.w, box.h) : 0;
  const run = box ? Math.max(box.w, box.h) : 0;
  const battens = span > 0.1 && run > 0.1 ? Math.ceil(run / BATTEN_SPACING - 1e-9) + 1 : 0;
  const battenMetres = roundMm(battens * span);
  const waste = Number.isFinite(Number(wastage)) ? Math.min(1, Math.max(0, Number(wastage))) : 0;
  return {
    area,
    sheets: sheetCount(area, waste),
    battens,
    battenLength: roundMm(span),
    battenMetres,
  };
}

export function coveringTakeoff(plan) {
  const groups = { tiles: 0, timber: 0, carpet: 0, concrete: 0, slate: 0, subfloor: 0 };
  const rooms = [];
  const slabs = [];
  for (const room of roomsOf(plan)) {
    const cover = roomCover(room);
    const area = roundMm(internalArea(room));
    groups[cover] += area;
    rooms.push({ name: room.name, cover, area });
  }
  for (const raw of plan?.floors || []) {
    const floor = normalizeFloor(raw);
    const cover = normalizeCover(floor.cover) || "timber";
    const area = roundMm(floorArea(floor));
    groups[cover] += area;
    slabs.push({ name: floor.name || "Floor", cover, area });
  }
  for (const key of COVERINGS) groups[key] = roundMm(groups[key]);
  const area = roundMm(COVERINGS.reduce((sum, key) => sum + groups[key], 0));
  return { ...groups, rooms, slabs, area };
}

export function joistRuns(plan) {
  if (plan?.site?.foundation === "slab") return [];
  const box = dimensionBox(plan?.walls || [], "centreline");
  if (!box || !(box.w > 0.2) || !(box.h > 0.2)) return [];
  const alongX = box.w >= box.h;
  const span = alongX ? box.h : box.w;
  const run = alongX ? box.w : box.h;
  const count = Math.ceil(run / JOIST_SPACING - 1e-9) + 1;
  const runs = [];
  for (let i = 0; i < count; i++) {
    const d = i === count - 1 ? run : Math.min(run, i * JOIST_SPACING);
    if (alongX) {
      const x = box.minX + d;
      runs.push({ a: [x, box.minZ], b: [x, box.maxZ], length: roundMm(span) });
    } else {
      const z = box.minZ + d;
      runs.push({ a: [box.minX, z], b: [box.maxX, z], length: roundMm(span) });
    }
  }
  return runs;
}

export function subfloorTakeoff(plan) {
  if (plan?.site?.foundation === "slab") {
    return { foundation: "slab", bearers: 0, bearerMetres: 0, joists: 0, joistMetres: 0 };
  }
  const bearers = bearerRuns(plan?.stumps);
  const bearerMetres = roundMm(
    bearers.reduce((sum, run) => sum + Math.hypot(run.b[0] - run.a[0], run.b[1] - run.a[1]), 0),
  );
  const joists = joistRuns(plan);
  const joistMetres = roundMm(joists.reduce((sum, run) => sum + run.length, 0));
  return {
    foundation: plan?.site?.foundation || "stumps",
    bearers: bearers.length,
    bearerMetres,
    joists: joists.length,
    joistMetres,
  };
}

export function finishTakeoff(plan, wastage = 0) {
  return {
    ceiling: ceilingTakeoff(plan, wastage),
    covering: coveringTakeoff(plan),
    subfloor: subfloorTakeoff(plan),
  };
}

export function finishOrderLines(plan, wastage = 0) {
  if (!(plan?.walls || []).length) return [];
  const qty = finishTakeoff(plan, wastage);
  const lines = [
    "Ceiling",
    `Ceiling ${formatNum(qty.ceiling.area)} m2 · ${qty.ceiling.sheets} sheets`,
    `Ceiling battens ${qty.ceiling.battens} · ${formatNum(qty.ceiling.battenMetres)} m`,
    "Floor covering",
    ...COVERINGS.map((id) => `${COVER_INFO[id].label} ${formatNum(qty.covering[id])} m2`),
  ];
  if (qty.covering.slabs?.length) {
    lines.push(`Drawn floor slabs ${qty.covering.slabs.length}`);
  }
  if (qty.subfloor.foundation === "slab") {
    lines.push("Subfloor slab");
  } else {
    lines.push(
      `Bearers ${qty.subfloor.bearers} · ${formatNum(qty.subfloor.bearerMetres)} m`,
      `Joists ${qty.subfloor.joists} · ${formatNum(qty.subfloor.joistMetres)} m`,
    );
  }
  lines.push(...wrapWords(FINISH_NOTE, 40));
  return lines;
}
