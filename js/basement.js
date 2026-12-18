// Under-yard basement for schema 7. Optional. A missing basement is no basement.
//
// The rectangle is axis-aligned. x and z are its minimum corner, in metres.
// North is +Z. extend none keeps that corner. A compass extend fits the
// rectangle to the outside of the walls and hangs the spare under the yard
// on that side. The ramp is the garage entry on one side. It climbs at 1:5
// from the basement floor until it meets the ground from js/site.js. On a
// flat site that ground is yard grade. Parking bays are 2.4 m by 5.4 m.
// The internal stair runs from the basement floor up to the ground floor.
//
// y = 0 is the ground-floor walking surface. The ceiling is the lower of
// 0.20 m under that floor and 0.30 m under the highest ground on the
// footprint, so the lid stays buried and stays under the floor. Clear height
// is measured down from that ceiling. Retaining walls rise from the floor
// to the ground at the perimeter. Areas are net. Wastage is not applied.

import { stepCorners } from "./elements.js";
import { dimensionBox } from "./geom.js";
import { formatNum } from "./power.js";
import { groundHeight, hasSlope, normalizeSite } from "./site.js";

export const BASEMENT_EXTENDS = ["none", "north", "south", "east", "west"];
export const BASEMENT_RAMPS = ["north", "south", "east", "west"];
export const BAY_W = 2.4;
export const BAY_D = 5.4;
export const BAY_INSET = 0.3;
export const DEFAULT_HEIGHT = 2.4;
export const SLAB_THICK = 0.15;
export const SOIL_COVER = 0.3;
export const SOFFIT = 0.2;
export const RAMP_SLOPE = 0.2;
export const GARAGE_DOOR_H = 2.1;
export const STAIR_WIDTH = 0.9;
export const STAIR_GOING = 0.25;
export const STAIR_RISE_MAX = 0.19;

const SIZE_MIN = 1;
const SIZE_MAX = 40;
const HEIGHT_MIN = 2;
const HEIGHT_MAX = 4;
const RAMP_W_MIN = 2.4;
const RAMP_W_MAX = 6;
const BAYS_MAX = 8;
const STAIR_W_MIN = 0.7;
const STAIR_W_MAX = 1.5;
const OFFSET_LIMIT = 500;

const OUTWARD = {
  north: [0, 1],
  south: [0, -1],
  east: [1, 0],
  west: [-1, 0],
};

function roundMm(n) {
  return Math.round(n * 1000) / 1000;
}

function roundRot(n) {
  return Math.round(n * 1e6) / 1e6;
}

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

export function defaultBasement() {
  return {
    w: 7.2,
    d: 8,
    x: 0,
    z: 0,
    height: DEFAULT_HEIGHT,
    extend: "south",
    ramp: "south",
    rampWidth: 3,
    bays: 1,
    stairX: 0.35,
    stairZ: 0.35,
    stairRot: 0,
    stairWidth: STAIR_WIDTH,
  };
}

export function normalizeBasement(raw) {
  const d = defaultBasement();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return d;
  const num = (v, fallback) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };
  const w = roundMm(clamp(num(raw.w, d.w), SIZE_MIN, SIZE_MAX));
  const depth = roundMm(clamp(num(raw.d, d.d), SIZE_MIN, SIZE_MAX));
  const height = roundMm(clamp(num(raw.height, d.height), HEIGHT_MIN, HEIGHT_MAX));
  const rampWidth = roundMm(clamp(num(raw.rampWidth, d.rampWidth), RAMP_W_MIN, RAMP_W_MAX));
  let bays = Math.round(num(raw.bays, d.bays));
  if (!Number.isFinite(bays)) bays = d.bays;
  bays = clamp(bays, 0, BAYS_MAX);
  const stairWidth = roundMm(clamp(num(raw.stairWidth, d.stairWidth), STAIR_W_MIN, STAIR_W_MAX));
  return {
    w,
    d: depth,
    x: roundMm(clamp(num(raw.x, d.x), -OFFSET_LIMIT, OFFSET_LIMIT)),
    z: roundMm(clamp(num(raw.z, d.z), -OFFSET_LIMIT, OFFSET_LIMIT)),
    height,
    extend: BASEMENT_EXTENDS.includes(raw.extend) ? raw.extend : d.extend,
    ramp: BASEMENT_RAMPS.includes(raw.ramp) ? raw.ramp : d.ramp,
    rampWidth,
    bays,
    stairX: roundMm(clamp(num(raw.stairX, d.stairX), 0, w)),
    stairZ: roundMm(clamp(num(raw.stairZ, d.stairZ), 0, depth)),
    stairRot: roundRot(num(raw.stairRot, d.stairRot)),
    stairWidth,
  };
}

export function cloneBasement(raw) {
  if (raw == null) return null;
  return normalizeBasement(raw);
}

export function basementRect(basement) {
  const b = normalizeBasement(basement);
  return {
    x: b.x,
    z: b.z,
    w: b.w,
    d: b.d,
    minX: b.x,
    minZ: b.z,
    maxX: roundMm(b.x + b.w),
    maxZ: roundMm(b.z + b.d),
  };
}

function houseBox(walls) {
  return dimensionBox(walls || [], "outside");
}

export function fitBasement(basement, walls) {
  const b = normalizeBasement(basement);
  const box = houseBox(walls);
  if (!box || b.extend === "none" || !(box.w > 0.05) || !(box.h > 0.05)) return b;
  const extraW = b.w - box.w;
  const extraD = b.d - box.h;
  let x = b.x;
  let z = b.z;
  if (b.extend === "east") {
    x = box.minX;
    z = box.minZ - extraD / 2;
  } else if (b.extend === "west") {
    x = box.maxX - b.w;
    z = box.minZ - extraD / 2;
  } else if (b.extend === "north") {
    z = box.minZ;
    x = box.minX - extraW / 2;
  } else {
    z = box.maxZ - b.d;
    x = box.minX - extraW / 2;
  }
  return normalizeBasement({ ...b, x, z });
}

function baysThatFit(basement) {
  const b = normalizeBasement(basement);
  const along = b.ramp === "east" || b.ramp === "west" ? b.d : b.w;
  const deep = b.ramp === "east" || b.ramp === "west" ? b.w : b.d;
  const span = along - BAY_INSET * 2;
  const depth = deep - BAY_INSET * 2;
  if (depth < BAY_D - 1e-6 || span < BAY_W - 1e-6) return 0;
  return Math.min(BAYS_MAX, Math.floor((span + 1e-6) / BAY_W));
}

export function basementForPlan(walls, site) {
  const extend = hasSlope(site) ? normalizeSite(site).fall : "south";
  const box = houseBox(walls);
  let w = 7.2;
  let depth = 8;
  if (box && box.w > 0.5 && box.h > 0.5) {
    if (extend === "east" || extend === "west") {
      w = Math.max(box.w + 3, BAY_D + BAY_INSET * 2);
      depth = Math.max(box.h, BAY_W + BAY_INSET * 2);
    } else {
      w = Math.max(box.w, BAY_W * 2 + BAY_INSET * 2);
      depth = Math.max(box.h + 3, BAY_D + BAY_INSET * 2);
    }
  }
  const fitted = fitBasement(
    { ...defaultBasement(), w, d: depth, extend, ramp: extend, bays: 2 },
    walls || [],
  );
  const count = baysThatFit(fitted);
  const placed = normalizeBasement({ ...fitted, bays: count > 0 ? Math.min(2, count) : 1 });
  return normalizeBasement({ ...placed, ...placeStair(placed, { walls: walls || [], site: site || null }) });
}

export function basementLevels(basement, plan) {
  const rect = basementRect(basement);
  const b = normalizeBasement(basement);
  const samples = [
    [rect.minX, rect.minZ],
    [rect.maxX, rect.minZ],
    [rect.maxX, rect.maxZ],
    [rect.minX, rect.maxZ],
  ];
  let high = -Infinity;
  for (const p of samples) high = Math.max(high, groundHeight(p[0], p[1], plan));
  if (!Number.isFinite(high)) high = -0.45;
  const ceilingY = Math.min(-SOFFIT, high - SOIL_COVER);
  const floorY = ceilingY - b.height;
  return {
    ceilingY: roundMm(ceilingY),
    floorY: roundMm(floorY),
    height: b.height,
    slab: SLAB_THICK,
  };
}

function rectOf(minX, minZ, maxX, maxZ) {
  return {
    minX,
    minZ,
    maxX,
    maxZ,
    x: minX,
    z: minZ,
    w: roundMm(maxX - minX),
    d: roundMm(maxZ - minZ),
  };
}

export function yardStrips(basement, walls) {
  const rect = basementRect(basement);
  const house = houseBox(walls);
  if (!house) return [rect];
  const ix0 = Math.max(rect.minX, house.minX);
  const iz0 = Math.max(rect.minZ, house.minZ);
  const ix1 = Math.min(rect.maxX, house.maxX);
  const iz1 = Math.min(rect.maxZ, house.maxZ);
  if (!(ix1 > ix0 + 1e-6 && iz1 > iz0 + 1e-6)) return [rect];
  const strips = [];
  const push = (minX, minZ, maxX, maxZ) => {
    if (maxX - minX > 1e-4 && maxZ - minZ > 1e-4) strips.push(rectOf(minX, minZ, maxX, maxZ));
  };
  push(rect.minX, rect.minZ, ix0, rect.maxZ);
  push(ix1, rect.minZ, rect.maxX, rect.maxZ);
  push(ix0, rect.minZ, ix1, iz0);
  push(ix0, iz1, ix1, rect.maxZ);
  return strips;
}

export function yardArea(basement, walls) {
  return roundMm(yardStrips(basement, walls).reduce((sum, strip) => sum + strip.w * strip.d, 0));
}

export function parkingBays(basement) {
  const b = normalizeBasement(basement);
  if (!(b.bays > 0)) return [];
  const alongRamp = b.ramp === "north" || b.ramp === "south";
  const span = (alongRamp ? b.w : b.d) - BAY_INSET * 2;
  const depth = (alongRamp ? b.d : b.w) - BAY_INSET * 2;
  if (depth < BAY_D - 1e-6 || span < BAY_W - 1e-6) return [];
  const fit = Math.min(b.bays, Math.floor((span + 1e-6) / BAY_W));
  if (!(fit > 0)) return [];
  const start = (span - fit * BAY_W) / 2;
  const out = [];
  for (let i = 0; i < fit; i++) {
    if (alongRamp) {
      const x = roundMm(b.x + BAY_INSET + start + i * BAY_W);
      const z = b.ramp === "south" ? roundMm(b.z + BAY_INSET) : roundMm(b.z + b.d - BAY_INSET - BAY_D);
      out.push({ x, z, w: BAY_W, d: BAY_D });
    } else {
      const z = roundMm(b.z + BAY_INSET + start + i * BAY_W);
      const x = b.ramp === "west" ? roundMm(b.x + BAY_INSET) : roundMm(b.x + b.w - BAY_INSET - BAY_D);
      out.push({ x, z, w: BAY_D, d: BAY_W });
    }
  }
  return out;
}

function sidePoint(rect, side) {
  const cx = rect.x + rect.w / 2;
  const cz = rect.z + rect.d / 2;
  if (side === "south") return { x: cx, z: rect.minZ };
  if (side === "north") return { x: cx, z: rect.maxZ };
  if (side === "east") return { x: rect.maxX, z: cz };
  return { x: rect.minX, z: cz };
}

export function rampModel(basement, plan) {
  const b = normalizeBasement(basement);
  const rect = basementRect(b);
  const levels = basementLevels(b, plan);
  const side = b.ramp;
  const sideLen = side === "north" || side === "south" ? rect.w : rect.d;
  const width = roundMm(Math.min(b.rampWidth, Math.max(0.6, sideLen - 0.4)));
  const outward = OUTWARD[side];
  const door = sidePoint(rect, side);
  const g0 = groundHeight(door.x, door.z, plan);
  const g1 = groundHeight(door.x + outward[0], door.z + outward[1], plan);
  const gSlope = g1 - g0;
  const drop = g0 - levels.floorY;
  let length;
  if (drop <= 0.05) length = 1.2;
  else {
    const denom = RAMP_SLOPE - gSlope;
    length = denom > 0.02 ? drop / denom : drop / RAMP_SLOPE;
  }
  length = roundMm(Math.min(40, Math.max(0.6, length)));
  const along = side === "north" || side === "south" ? [1, 0] : [0, 1];
  const half = width / 2;
  const x0 = door.x - along[0] * half;
  const z0 = door.z - along[1] * half;
  const x1 = door.x + along[0] * half;
  const z1 = door.z + along[1] * half;
  const ox = outward[0] * length;
  const oz = outward[1] * length;
  const doorH = roundMm(Math.min(GARAGE_DOOR_H, Math.max(1.2, b.height - 0.2)));
  return {
    side,
    width,
    length,
    slope: RAMP_SLOPE,
    drop: roundMm(Math.max(0, drop)),
    doorH,
    floorY: levels.floorY,
    ceilingY: levels.ceilingY,
    door: [
      [roundMm(x0), roundMm(z0)],
      [roundMm(x1), roundMm(z1)],
    ],
    polygon: [
      [roundMm(x0), roundMm(z0)],
      [roundMm(x1), roundMm(z1)],
      [roundMm(x1 + ox), roundMm(z1 + oz)],
      [roundMm(x0 + ox), roundMm(z0 + oz)],
    ],
  };
}

function totalRise(basement, plan) {
  const b = normalizeBasement(basement);
  const levels = basementLevels(b, plan);
  return roundMm(Math.max(b.height, -levels.floorY));
}

export function stairFlight(basement, plan) {
  const b = normalizeBasement(basement);
  const total = totalRise(b, plan);
  const count = Math.max(2, Math.ceil(total / STAIR_RISE_MAX - 1e-9));
  const rise = total / count;
  const run = roundMm((count - 1) * STAIR_GOING);
  return {
    x: roundMm(b.x + b.stairX),
    z: roundMm(b.z + b.stairZ),
    rot: b.stairRot,
    width: b.stairWidth,
    rise,
    going: STAIR_GOING,
    count,
    run,
    total,
  };
}

export function placeStair(basement, plan) {
  const b = normalizeBasement(basement);
  const flight = stairFlight({ ...b, stairX: 0, stairZ: 0 }, plan);
  const house = houseBox(plan?.walls);
  const margin = 0.35;
  const width = b.stairWidth;
  const across = b.ramp === "east" || b.ramp === "west";
  const stairRot = across ? Math.PI / 2 : 0;
  let worldX = b.x + margin;
  let worldZ = b.z + margin;
  if (house) {
    if (stairRot === 0) {
      worldX = house.minX + 0.45;
      worldZ = b.ramp === "north" ? house.minZ + margin + width / 2 : house.maxZ - margin - width / 2;
    } else {
      worldZ = house.minZ + 0.45;
      worldX = b.ramp === "west" ? house.minX + margin + width / 2 : house.maxX - margin - width / 2;
    }
  } else if (b.ramp === "south") {
    worldZ = b.z + b.d - margin - width;
  } else if (b.ramp === "west") {
    worldX = b.x + b.w - margin - width;
  }
  if (house && stairRot === 0) {
    const minX = house.minX + 0.3;
    const maxX = house.maxX - 0.3 - flight.run;
    if (maxX >= minX) worldX = clamp(worldX, minX, maxX);
  }
  if (house && stairRot !== 0) {
    const minZ = house.minZ + 0.3;
    const maxZ = house.maxZ - 0.3 - flight.run;
    if (maxZ >= minZ) worldZ = clamp(worldZ, minZ, maxZ);
  }
  if (stairRot === 0 && worldX + flight.run > b.x + b.w - 0.05) {
    worldX = b.x + b.w - flight.run - 0.05;
  }
  if (stairRot !== 0 && worldZ + flight.run > b.z + b.d - 0.05) {
    worldZ = b.z + b.d - flight.run - 0.05;
  }
  return normalizeBasement({
    ...b,
    stairX: clamp(worldX - b.x, 0, b.w),
    stairZ: clamp(worldZ - b.z, 0, b.d),
    stairRot,
  });
}

export function stairCorners(stair) {
  return stepCorners({
    x: stair.x,
    z: stair.z,
    rot: stair.rot,
    count: 1,
    going: stair.run || STAIR_GOING,
    width: stair.width,
  });
}

export function rectCorners(rect) {
  return [
    [rect.minX, rect.minZ],
    [rect.maxX, rect.minZ],
    [rect.maxX, rect.maxZ],
    [rect.minX, rect.maxZ],
  ];
}

export function basementModel(plan) {
  const raw = plan?.basement;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const spec = normalizeBasement(raw);
  const rect = basementRect(spec);
  const levels = basementLevels(spec, plan);
  const ramp = rampModel(spec, plan);
  const stair = stairFlight(spec, plan);
  const bays = parkingBays(spec);
  const yard = yardStrips(spec, plan?.walls || []);
  return { spec, rect, levels, ramp, stair, bays, yard };
}

export function basementPoints(plan) {
  const model = basementModel(plan);
  if (!model) return [];
  return [...rectCorners(model.rect), ...model.ramp.polygon, ...stairCorners(model.stair)];
}

export function basementCuts(plan) {
  const model = basementModel(plan);
  if (!model) return [];
  return [rectCorners(model.rect), model.ramp.polygon];
}

function meanWallHeight(rect, floorY, plan) {
  const pts = rectCorners(rect);
  let sum = 0;
  for (const p of pts) sum += Math.max(0, groundHeight(p[0], p[1], plan) - floorY);
  return sum / pts.length;
}

export function basementQuantities(plan) {
  const model = basementModel(plan);
  if (!model) return null;
  const floorM2 = model.rect.w * model.rect.d;
  const peri = 2 * (model.rect.w + model.rect.d);
  const doorM2 = model.ramp.width * model.ramp.doorH;
  const wallH = meanWallHeight(model.rect, model.levels.floorY, plan);
  const wallM2 = Math.max(0, peri * wallH - doorM2);
  const rampM2 = model.ramp.width * model.ramp.length * Math.hypot(1, model.ramp.slope);
  const yardM2 = model.yard.reduce((sum, strip) => sum + strip.w * strip.d, 0);
  const stairM2 = model.stair.width * model.stair.run;
  const q = (n) => roundMm(n);
  return {
    floorM2: q(floorM2),
    slabM3: q(floorM2 * SLAB_THICK),
    wallM2: q(wallM2),
    rampM2: q(rampM2),
    yardM2: q(yardM2),
    stairM2: q(stairM2),
    doorM2: q(doorM2),
    bays: model.bays.length,
    height: model.spec.height,
  };
}

export function basementOrderLines(q) {
  if (!q) return [];
  return [
    `Basement floor ${formatNum(q.floorM2)} m2`,
    `Basement slab ${formatNum(q.slabM3)} m3`,
    `Basement walls ${formatNum(q.wallM2)} m2`,
    `Basement ramp ${formatNum(q.rampM2)} m2`,
    `Yard extension ${formatNum(q.yardM2)} m2`,
    `Stair opening ${formatNum(q.stairM2)} m2`,
    `Parking bays ${q.bays}`,
    "Basement areas are net.",
  ];
}
