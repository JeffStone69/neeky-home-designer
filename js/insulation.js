// Planning insulation in the wall stud cavities and the framed roof.
// Not a thermal design.
//
// Wall area is the centreline length times the 2.70 m wall height, minus
// every door and window. Internal walls count: each has its own cavity.
// Fill walls, when the roof frames them, add the plate-to-roof area once.
// Roof area is the framed plane over the outside-face wall box, without
// the eaves or the gable overhangs. A missing insulation object loads as
// glass wool at R2.5. Area is a planning figure. Wastage is applied to the
// order area, the same way cladding is ordered.

import { WALL_HEIGHT } from "./constants.js";
import { wallLen } from "./geom.js";
import { formatNum, wrapWords } from "./power.js";
import { roofModel } from "./roof.js";

export const DEFAULT_INSULATION_TYPE = "Glass wool";
export const DEFAULT_R_VALUE = 2.5;
export const INSULATION_NOTE =
  "Planning estimate only. Insulation type, R-value, and area must be confirmed before purchase or install.";
export const INSULATION_THICK = 0.08;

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

export function defaultInsulation() {
  return { type: DEFAULT_INSULATION_TYPE, rValue: DEFAULT_R_VALUE };
}

export function normalizeInsulation(raw) {
  const d = defaultInsulation();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return d;
  const type = typeof raw.type === "string" ? raw.type.trim() : "";
  return {
    type: type ? type.slice(0, 32) : d.type,
    rValue: clamp(finite(raw.rValue, d.rValue), 0, 10),
  };
}

export function cloneInsulation(raw) {
  return normalizeInsulation(raw);
}

function openingHole(opening, length) {
  const width = Math.min(Math.max(Number(opening.width) || 0, 0), length);
  const height = Math.min(Math.max(Number(opening.height) || 0, 0), WALL_HEIGHT);
  if (!(width > 0.01) || !(height > 0.01)) return 0;
  return width * height;
}

export function wallCavityArea(plan) {
  const walls = plan?.walls || [];
  const openings = plan?.openings || [];
  let area = 0;
  for (const wall of walls) {
    const length = wallLen(wall);
    if (!(length > 1e-6)) continue;
    let hole = 0;
    for (const opening of openings) {
      if (!opening || opening.wallId !== wall.id) continue;
      hole += openingHole(opening, length);
    }
    area += Math.max(0, length * WALL_HEIGHT - hole);
  }
  return roundMm(area);
}

export function fillCavityArea(plan) {
  const model = roofModel(plan?.walls, plan?.roof);
  return model?.fillWallArea || 0;
}

export function roofCavityArea(plan) {
  const model = roofModel(plan?.walls, plan?.roof);
  if (!model) return 0;
  const pitchRad = (model.pitch * Math.PI) / 180;
  const cos = Math.cos(pitchRad) || 1;
  const span = model.slopeAxis === "z" ? model.box.h : model.box.w;
  const cross = model.slopeAxis === "z" ? model.box.w : model.box.h;
  if (!(span > 1e-6) || !(cross > 1e-6)) return 0;
  return roundMm((span / cos) * cross);
}

export function insulationTakeoff(plan, wastage = 0) {
  const spec = normalizeInsulation(plan?.insulation);
  const wallArea = wallCavityArea(plan);
  const fillArea = fillCavityArea(plan);
  const roofArea = roofCavityArea(plan);
  const area = roundMm(wallArea + fillArea + roofArea);
  const waste = Number.isFinite(Number(wastage)) ? Math.min(1, Math.max(0, Number(wastage))) : 0;
  return {
    type: spec.type,
    rValue: spec.rValue,
    wallArea,
    fillArea,
    roofArea,
    area,
    orderArea: roundMm(area * (1 + waste)),
  };
}

function mergeSpans(spans) {
  const ordered = [...spans].sort((p, q) => p.a - q.a);
  const merged = [];
  for (const span of ordered) {
    const last = merged[merged.length - 1];
    if (!last || span.a > last.b + 1e-6) merged.push({ ...span });
    else last.b = Math.max(last.b, span.b);
  }
  return merged;
}

function openingSpans(wall, openings, length) {
  const spans = [];
  for (const opening of openings || []) {
    if (!opening || opening.wallId !== wall.id) continue;
    const width = Math.min(Math.max(Number(opening.width) || 0, 0), length);
    if (!(width > 0.01)) continue;
    const centre = length * (Number(opening.t) || 0);
    spans.push({
      a: Math.max(0, centre - width / 2),
      b: Math.min(length, centre + width / 2),
    });
  }
  return mergeSpans(spans);
}

function along(wall, dist, length) {
  const t = length > 0 ? dist / length : 0;
  return [wall.a[0] + (wall.b[0] - wall.a[0]) * t, wall.a[1] + (wall.b[1] - wall.a[1]) * t];
}

export function insulationRuns(plan) {
  const runs = [];
  for (const wall of plan?.walls || []) {
    const length = wallLen(wall);
    if (!(length > 1e-6)) continue;
    const gaps = openingSpans(wall, plan?.openings, length);
    let cursor = 0;
    for (const gap of gaps) {
      if (gap.a - cursor > 1e-4) {
        runs.push({ wallId: wall.id, a: along(wall, cursor, length), b: along(wall, gap.a, length) });
      }
      cursor = gap.b;
    }
    if (length - cursor > 1e-4) {
      runs.push({ wallId: wall.id, a: along(wall, cursor, length), b: along(wall, length, length) });
    }
  }
  return runs;
}

export function roofCavityQuads(plan) {
  const model = roofModel(plan?.walls, plan?.roof);
  if (!model) return [];
  const { box } = model;
  const yOf = (x, z) => model.height(x, z);
  if (model.shape === "gable" && model.slopeAxis === "z") {
    const midZ = (box.minZ + box.maxZ) / 2;
    return [
      [
        [box.minX, yOf(box.minX, box.minZ), box.minZ],
        [box.maxX, yOf(box.maxX, box.minZ), box.minZ],
        [box.maxX, yOf(box.maxX, midZ), midZ],
        [box.minX, yOf(box.minX, midZ), midZ],
      ],
      [
        [box.minX, yOf(box.minX, midZ), midZ],
        [box.maxX, yOf(box.maxX, midZ), midZ],
        [box.maxX, yOf(box.maxX, box.maxZ), box.maxZ],
        [box.minX, yOf(box.minX, box.maxZ), box.maxZ],
      ],
    ];
  }
  if (model.shape === "gable") {
    const midX = (box.minX + box.maxX) / 2;
    return [
      [
        [box.minX, yOf(box.minX, box.minZ), box.minZ],
        [midX, yOf(midX, box.minZ), box.minZ],
        [midX, yOf(midX, box.maxZ), box.maxZ],
        [box.minX, yOf(box.minX, box.maxZ), box.maxZ],
      ],
      [
        [midX, yOf(midX, box.minZ), box.minZ],
        [box.maxX, yOf(box.maxX, box.minZ), box.minZ],
        [box.maxX, yOf(box.maxX, box.maxZ), box.maxZ],
        [midX, yOf(midX, box.maxZ), box.maxZ],
      ],
    ];
  }
  return [
    [
      [box.minX, yOf(box.minX, box.minZ), box.minZ],
      [box.maxX, yOf(box.maxX, box.minZ), box.minZ],
      [box.maxX, yOf(box.maxX, box.maxZ), box.maxZ],
      [box.minX, yOf(box.minX, box.maxZ), box.maxZ],
    ],
  ];
}

export function fillCavityFaces(plan) {
  const model = roofModel(plan?.walls, plan?.roof);
  if (!model?.fillWalls || !(model.pitch > 0)) return [];
  const { box } = model;
  const base = WALL_HEIGHT;
  const yOf = (x, z) => model.height(x, z);
  const faces = [];
  if (model.shape === "skillion") {
    if (model.high === "south" || model.high === "north") {
      const zHigh = model.high === "south" ? box.minZ : box.maxZ;
      const zLow = model.high === "south" ? box.maxZ : box.minZ;
      faces.push([
        [box.minX, base, zHigh],
        [box.maxX, base, zHigh],
        [box.maxX, yOf(box.maxX, zHigh), zHigh],
        [box.minX, yOf(box.minX, zHigh), zHigh],
      ]);
      for (const x of [box.minX, box.maxX]) {
        faces.push([
          [x, base, zHigh],
          [x, yOf(x, zHigh), zHigh],
          [x, base, zLow],
        ]);
      }
    } else {
      const xHigh = model.high === "west" ? box.minX : box.maxX;
      const xLow = model.high === "west" ? box.maxX : box.minX;
      faces.push([
        [xHigh, base, box.minZ],
        [xHigh, base, box.maxZ],
        [xHigh, yOf(xHigh, box.maxZ), box.maxZ],
        [xHigh, yOf(xHigh, box.minZ), box.minZ],
      ]);
      for (const z of [box.minZ, box.maxZ]) {
        faces.push([
          [xHigh, base, z],
          [xHigh, yOf(xHigh, z), z],
          [xLow, base, z],
        ]);
      }
    }
  } else if (model.slopeAxis === "z") {
    const midZ = (box.minZ + box.maxZ) / 2;
    const ridge = yOf(box.minX, midZ);
    for (const x of [box.minX, box.maxX]) {
      faces.push([
        [x, base, box.minZ],
        [x, ridge, midZ],
        [x, base, box.maxZ],
      ]);
    }
  } else {
    const midX = (box.minX + box.maxX) / 2;
    const ridge = yOf(midX, box.minZ);
    for (const z of [box.minZ, box.maxZ]) {
      faces.push([
        [box.minX, base, z],
        [midX, ridge, z],
        [box.maxX, base, z],
      ]);
    }
  }
  return faces;
}

export function insulationOrderLines(plan, wastage) {
  const qty = insulationTakeoff(plan, wastage);
  if (!(qty.area > 0)) return [];
  const r = formatNum(qty.rValue, qty.rValue % 1 ? 1 : 0);
  return [
    "Insulation",
    `${qty.type} R${r}`,
    `Walls ${formatNum(qty.wallArea)} m2`,
    `Fill walls ${formatNum(qty.fillArea)} m2`,
    `Roof ${formatNum(qty.roofArea)} m2`,
    `Insulation ${formatNum(qty.area)} m2`,
    ...wrapWords(INSULATION_NOTE, 40),
  ];
}
