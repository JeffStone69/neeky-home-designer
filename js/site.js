// Site slope for schema 7. Optional. A missing site is a flat plan.
//
// North is +Z. Grade is degrees from 0 to 25. Fall is the downhill
// compass point. Clearance is the gap under the floor on the uphill
// side, in metres. Stump height is that clearance plus the downhill
// distance times tan(grade). The 3D ground and the floor grid use the
// same plane. A slab has no posts.

import { STUMP_HEIGHT } from "./constants.js";
import { gridAxis, stumpGrid } from "./elements.js";
import { bounds, uid } from "./geom.js";

export const SITE_FALLS = ["north", "south", "east", "west"];
export const SITE_FOUNDATIONS = ["stumps", "piers", "slab", "skids"];
export const SITE_GRADE_MAX = 25;
export const DEFAULT_CLEARANCE = STUMP_HEIGHT;

const FALL_VECTOR = {
  north: [0, 1],
  south: [0, -1],
  east: [1, 0],
  west: [-1, 0],
};

const UPHILL = {
  north: "south",
  south: "north",
  east: "west",
  west: "east",
};

function roundMm(n) {
  return Math.round(n * 1000) / 1000;
}

export function defaultSite() {
  return {
    grade: 0,
    fall: "south",
    clearance: DEFAULT_CLEARANCE,
    access: "south",
    foundation: "stumps",
  };
}

export function normalizeSite(raw) {
  const d = defaultSite();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return d;
  let grade = Number(raw.grade);
  if (!Number.isFinite(grade)) grade = d.grade;
  grade = Math.min(SITE_GRADE_MAX, Math.max(0, grade));
  grade = Math.round(grade * 10) / 10;
  let clearance = Number(raw.clearance);
  if (!Number.isFinite(clearance)) clearance = d.clearance;
  clearance = Math.min(3, Math.max(0, clearance));
  clearance = roundMm(clearance);
  return {
    grade,
    fall: SITE_FALLS.includes(raw.fall) ? raw.fall : d.fall,
    clearance,
    access: SITE_FALLS.includes(raw.access) ? raw.access : d.access,
    foundation: SITE_FOUNDATIONS.includes(raw.foundation) ? raw.foundation : d.foundation,
  };
}

export function cloneSite(raw) {
  if (raw == null) return null;
  return normalizeSite(raw);
}

export function uphillSide(fall) {
  return UPHILL[fall] || UPHILL.south;
}

export function hasSlope(site) {
  if (!site || typeof site !== "object") return false;
  const grade = Number(site.grade);
  return Number.isFinite(grade) && grade > 0;
}

export function stumpHeightAt(x, z, site, samples) {
  const s = normalizeSite(site);
  const slope = Math.tan((s.grade * Math.PI) / 180);
  if (!(slope > 0)) return roundMm(s.clearance);
  const [fx, fz] = FALL_VECTOR[s.fall] || FALL_VECTOR.south;
  const ux = -fx;
  const uz = -fz;
  const pts = samples?.length ? samples : [[x, z]];
  let extreme = -Infinity;
  for (const p of pts) extreme = Math.max(extreme, p[0] * ux + p[1] * uz);
  const drop = Math.max(0, extreme - (x * ux + z * uz)) * slope;
  return roundMm(s.clearance + drop);
}

export function stampStumpHeights(stumps, site) {
  const list = stumps || [];
  if (!site || !list.length) return list.map((s) => ({ ...s }));
  const samples = list.map((s) => [Number(s.x), Number(s.z)]);
  return list.map((s) => ({
    ...s,
    height: stumpHeightAt(Number(s.x), Number(s.z), site, samples),
  }));
}

export function groundSamples(plan) {
  const pts = [];
  for (const s of plan?.stumps || []) {
    const x = Number(s.x);
    const z = Number(s.z);
    if (Number.isFinite(x) && Number.isFinite(z)) pts.push([x, z]);
  }
  if (pts.length) return pts;
  const box = bounds(plan?.walls || []);
  if (!box) return [[0, 0]];
  return [
    [box.minX, box.minZ],
    [box.maxX, box.minZ],
    [box.maxX, box.maxZ],
    [box.minX, box.maxZ],
  ];
}

export function groundHeight(x, z, plan) {
  return -stumpHeightAt(x, z, plan?.site, groundSamples(plan));
}

export function slopeGridY(x, z, plan) {
  if (!hasSlope(plan?.site)) return 0.001;
  return groundHeight(x, z, plan) + 0.02;
}

function skidPosts(box, clearance) {
  const alongX = box.w >= box.h;
  const size = 0.2;
  const spacing = 2.4;
  const out = [];
  const push = (x, z) => out.push({ id: uid("stump"), x, z, size, height: clearance });
  if (alongX) {
    for (const z of [roundMm(box.minZ), roundMm(box.maxZ)]) {
      for (const x of gridAxis(box.minX, box.maxX, spacing)) push(x, z);
    }
  } else {
    for (const x of [roundMm(box.minX), roundMm(box.maxX)]) {
      for (const z of gridAxis(box.minZ, box.maxZ, spacing)) push(x, z);
    }
  }
  return out;
}

export function postsForFoundation(box, site) {
  const s = normalizeSite(site);
  if (!box || s.foundation === "slab") return [];
  if (s.foundation === "piers") return stumpGrid(box, { spacing: 3, size: 0.3, height: s.clearance });
  if (s.foundation === "skids") return skidPosts(box, s.clearance);
  return stumpGrid(box, { height: s.clearance });
}
