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
import {
  cloneTerrain,
  hasTerrain,
  makeTerrain,
  normalizeTerrain,
  normalizeWater,
  offsetTerrain,
  sampleTerrain,
  terrainExtent,
} from "./terrain.js";

export const SITE_FALLS = ["north", "south", "east", "west"];
export const SITE_FOUNDATIONS = ["stumps", "piers", "slab", "skids"];
export const SITE_GRADE_MAX = 25;
export const DEFAULT_CLEARANCE = STUMP_HEIGHT;
export const SECTION_ELEV_MAX = 8;
export const SECTION_LIMIT = 24;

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

export function normalizeSection(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  let x = Number(raw.x);
  let z = Number(raw.z);
  let w = Number(raw.w);
  let d = Number(raw.d);
  if (![x, z, w, d].every(Number.isFinite)) return null;
  if (w < 0) {
    x += w;
    w = -w;
  }
  if (d < 0) {
    z += d;
    d = -d;
  }
  if (w < 0.4 || d < 0.4) return null;
  let elevation = Number(raw.elevation);
  if (!Number.isFinite(elevation)) elevation = 0;
  elevation = Math.min(SECTION_ELEV_MAX, Math.max(-SECTION_ELEV_MAX, elevation));
  elevation = roundMm(elevation);
  let grade = Number(raw.grade);
  if (!Number.isFinite(grade)) grade = 0;
  grade = Math.min(SITE_GRADE_MAX, Math.max(0, grade));
  grade = Math.round(grade * 10) / 10;
  const section = {
    name: typeof raw.name === "string" && raw.name.trim() ? raw.name.trim().slice(0, 32) : "Pad",
    x: roundMm(x),
    z: roundMm(z),
    w: roundMm(w),
    d: roundMm(d),
    elevation,
    grade,
    fall: SITE_FALLS.includes(raw.fall) ? raw.fall : "south",
  };
  if (raw.id) section.id = String(raw.id);
  return section;
}

export function normalizeSections(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    const section = normalizeSection(item);
    if (section) out.push(section);
    if (out.length >= SECTION_LIMIT) break;
  }
  return out;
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
  const site = {
    grade,
    fall: SITE_FALLS.includes(raw.fall) ? raw.fall : d.fall,
    clearance,
    access: SITE_FALLS.includes(raw.access) ? raw.access : d.access,
    foundation: SITE_FOUNDATIONS.includes(raw.foundation) ? raw.foundation : d.foundation,
  };
  let floorY = Number(raw.floorY);
  if (Number.isFinite(floorY)) {
    floorY = Math.min(12, Math.max(-8, roundMm(floorY)));
    if (floorY !== 0) site.floorY = floorY;
  }
  if (raw.autoSeat === false) site.autoSeat = false;
  const sections = normalizeSections(raw.sections);
  if (sections.length) site.sections = sections;
  const terrain = normalizeTerrain(raw.terrain);
  if (terrain) site.terrain = terrain;
  const water = normalizeWater(raw.water);
  if (water != null) site.water = water;
  const geo = normalizeGeo(raw.geo);
  if (geo) site.geo = geo;
  const features = normalizeFeatures(raw.features);
  if (features.length) site.features = features;
  const overlay = normalizeOverlay(raw.overlay);
  if (overlay) site.overlay = overlay;
  return site;
}

export const SITE_FEATURE_KINDS = ["boundary", "road"];
export const SITE_FEATURE_LIMIT = 240;
export const OVERLAY_IMAGE_MAX = 900000;

export function normalizeGeo(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const lat = Number(raw.lat);
  const lon = Number(raw.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  const geo = {
    lat: Math.round(lat * 1e7) / 1e7,
    lon: Math.round(lon * 1e7) / 1e7,
    source: typeof raw.source === "string" && raw.source.trim() ? raw.source.trim().slice(0, 48) : "map",
    attribution: typeof raw.attribution === "string" ? raw.attribution.trim().slice(0, 240) : "",
    importedAt: typeof raw.importedAt === "string" && raw.importedAt.trim() ? raw.importedAt.trim().slice(0, 40) : "",
  };
  return geo;
}

export function normalizeFeature(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (!SITE_FEATURE_KINDS.includes(raw.kind)) return null;
  if (!Array.isArray(raw.pts) || raw.pts.length < 2) return null;
  const pts = [];
  for (const p of raw.pts) {
    if (!Array.isArray(p) || p.length < 2) continue;
    const x = Number(p[0]);
    const z = Number(p[1]);
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    pts.push([roundMm(x), roundMm(z)]);
    if (pts.length >= 400) break;
  }
  if (pts.length < 2) return null;
  const feature = { kind: raw.kind, pts };
  if (raw.closed === true || raw.kind === "boundary") feature.closed = true;
  if (raw.closed === false) feature.closed = false;
  const width = Number(raw.width);
  if (Number.isFinite(width) && width > 0) feature.width = roundMm(Math.min(40, width));
  if (typeof raw.name === "string" && raw.name.trim()) feature.name = raw.name.trim().slice(0, 48);
  return feature;
}

export function normalizeFeatures(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    const feature = normalizeFeature(item);
    if (feature) out.push(feature);
    if (out.length >= SITE_FEATURE_LIMIT) break;
  }
  return out;
}

export function normalizeOverlay(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const image = typeof raw.image === "string" ? raw.image : "";
  if (!/^data:image\/(jpeg|jpg|png);base64,/i.test(image) || image.length > OVERLAY_IMAGE_MAX) return null;
  let x = Number(raw.x);
  let z = Number(raw.z);
  let w = Number(raw.w);
  let d = Number(raw.d);
  if (![x, z, w, d].every(Number.isFinite) || w < 1 || d < 1) return null;
  let opacity = Number(raw.opacity);
  if (!Number.isFinite(opacity)) opacity = 0.72;
  opacity = Math.min(1, Math.max(0, Math.round(opacity * 100) / 100));
  return { image, x: roundMm(x), z: roundMm(z), w: roundMm(w), d: roundMm(d), opacity };
}

export function cloneFeatures(raw) {
  return normalizeFeatures(raw).map((feature) => ({ ...feature, pts: feature.pts.map((p) => [...p]) }));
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

export function hasSections(site) {
  return Array.isArray(site?.sections) && site.sections.length > 0;
}

export function hasRelief(plan) {
  return hasSlope(plan?.site) || hasSections(plan?.site) || hasTerrain(plan?.site);
}

export function pointInSection(p, section) {
  if (!section) return false;
  const x = Number(p?.[0]);
  const z = Number(p?.[1]);
  return (
    Number.isFinite(x) &&
    Number.isFinite(z) &&
    x >= section.x - 1e-6 &&
    x <= section.x + section.w + 1e-6 &&
    z >= section.z - 1e-6 &&
    z <= section.z + section.d + 1e-6
  );
}

export function sectionAt(x, z, site) {
  const list = site?.sections || [];
  for (let i = list.length - 1; i >= 0; i--) {
    if (pointInSection([x, z], list[i])) return list[i];
  }
  return null;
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

export function floorYOf(plan) {
  const n = Number(plan?.site?.floorY);
  return Number.isFinite(n) ? n : 0;
}

export function stampStumpHeights(stumps, site, plan) {
  const list = stumps || [];
  if (!site || !list.length) return list.map((s) => ({ ...s }));
  const floorY = floorYOf({ site });
  if (hasSections(site) || hasTerrain(site)) {
    const host = { ...(plan || {}), site, stumps: list, walls: plan?.walls || [] };
    return list.map((s) => ({
      ...s,
      height: roundMm(Math.max(0.05, floorY - groundHeight(Number(s.x), Number(s.z), host))),
    }));
  }
  const samples = list.map((s) => [Number(s.x), Number(s.z)]);
  return list.map((s) => ({
    ...s,
    height: roundMm(stumpHeightAt(Number(s.x), Number(s.z), site, samples) + floorY),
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

export function baseGroundHeight(x, z, plan) {
  return -stumpHeightAt(x, z, plan?.site, groundSamples(plan));
}

export function bakeTerrain(plan) {
  const host = plan || {};
  const site = host.site ? { ...host.site, terrain: undefined } : host.site;
  return makeTerrain(terrainExtent(host), (x, z) => groundHeight(x, z, { ...host, site }));
}

export function ensureTerrain(plan) {
  if (hasTerrain(plan?.site)) return cloneTerrain(plan.site.terrain);
  return bakeTerrain(plan);
}

export function groundHeight(x, z, plan) {
  if (hasTerrain(plan?.site)) {
    const sampled = sampleTerrain(plan.site.terrain, x, z);
    if (sampled != null) return sampled;
  }
  const section = sectionAt(x, z, plan?.site);
  if (!section) return baseGroundHeight(x, z, plan);
  const cx = section.x + section.w / 2;
  const cz = section.z + section.d / 2;
  const y0 = baseGroundHeight(cx, cz, plan) + section.elevation;
  if (!(section.grade > 0)) return roundMm(y0);
  const slope = Math.tan((section.grade * Math.PI) / 180);
  const [fx, fz] = FALL_VECTOR[section.fall] || FALL_VECTOR.south;
  const drop = ((x - cx) * fx + (z - cz) * fz) * slope;
  return roundMm(y0 - drop);
}

export function slopeGridY(x, z, plan) {
  if (!hasRelief(plan)) return 0.001;
  return groundHeight(x, z, plan) + 0.02;
}

const STEP_RISE = 0.15;
const STEP_GOING = 0.28;
const STEP_COUNT = 3;
const MAX_TREADS = 48;

// Treads drawn in 3D. The saved step is unchanged. A flat site, or a plan
// with no site, keeps the saved count. On a slope the same rise and going
// continue until the last tread meets the ground on the run centreline.
// The flight is not shortened when it already passes grade.
export function stepFlight(step, plan) {
  const rise = Number(step?.rise) > 0 ? Number(step.rise) : STEP_RISE;
  const going = Number(step?.going) > 0 ? Number(step.going) : STEP_GOING;
  const raw = Number(step?.count);
  const count = raw > 0 ? raw : STEP_COUNT;
  if (!hasRelief(plan)) return { rise, going, count };
  const needed = treadsToGrade(step, plan);
  const n = Math.min(MAX_TREADS, Math.max(Math.ceil(count - 1e-9), needed));
  return { rise, going, count: n };
}

// How many saved risers it takes for this flight to meet the ground.
// Zero when the start is already at grade. The run direction is the step's rot.
export function treadsToGrade(step, plan) {
  if (!hasRelief(plan)) return 0;
  const rise = Number(step?.rise) > 0 ? Number(step.rise) : STEP_RISE;
  const going = Number(step?.going) > 0 ? Number(step.going) : STEP_GOING;
  const x0 = Number.isFinite(Number(step?.x)) ? Number(step.x) : 0;
  const z0 = Number.isFinite(Number(step?.z)) ? Number(step.z) : 0;
  const ang = Number(step?.rot) || 0;
  const runX = Math.cos(ang);
  const runZ = Math.sin(ang);
  const floorY = floorYOf(plan);
  if (floorY - groundHeight(x0, z0, plan) <= 0.02) return 0;
  for (let n = 1; n < MAX_TREADS; n++) {
    const ground = groundHeight(x0 + runX * going * n, z0 + runZ * going * n, plan);
    if (floorY - rise * n <= ground + 0.02) return n;
  }
  return MAX_TREADS;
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

function addFootprintSamples(pts, x, z, w, d) {
  const x0 = w < 0 ? x + w : x;
  const z0 = d < 0 ? z + d : z;
  const ww = Math.abs(w);
  const dd = Math.abs(d);
  if (!(ww > 0) || !(dd > 0)) return;
  const step = 0.5;
  for (let px = x0; px <= x0 + ww + 1e-9; px += step) {
    for (let pz = z0; pz <= z0 + dd + 1e-9; pz += step) pts.push([px, pz]);
  }
  pts.push([x0 + ww, z0], [x0, z0 + dd], [x0 + ww, z0 + dd]);
}

export function footprintHigh(plan) {
  const pts = [];
  const box = bounds(plan?.walls || []);
  if (box) addFootprintSamples(pts, box.minX, box.minZ, box.w, box.h);
  for (const deck of plan?.decks || []) addFootprintSamples(pts, Number(deck.x), Number(deck.z), Number(deck.w), Number(deck.d));
  for (const stump of plan?.stumps || []) {
    const x = Number(stump.x);
    const z = Number(stump.z);
    if (Number.isFinite(x) && Number.isFinite(z)) pts.push([x, z]);
  }
  if (!pts.length) pts.push([0, 0]);
  let high = -Infinity;
  for (const [x, z] of pts) {
    const sampled = hasTerrain(plan?.site) ? sampleTerrain(plan.site.terrain, x, z) : null;
    const h = sampled != null ? sampled : groundHeight(x, z, plan);
    if (Number.isFinite(h)) high = Math.max(high, h);
  }
  return high;
}

// Wizard and template terrain is generated around Y = 0, while the floor
// stays at Y = 0. Drop the grid so the high ground under the house sits
// at -clearance for posts, or at the floor for a slab, then restamp posts.
export function seatTerrainUnderPlan(plan) {
  if (!plan) return plan;
  if (!hasTerrain(plan.site)) {
    if (plan.site) plan.stumps = stampStumpHeights(plan.stumps || [], plan.site, plan);
    return plan;
  }
  const site = plan.site;
  const gap = site.foundation === "slab" ? 0 : Number(site.clearance);
  const clearance = Number.isFinite(gap) ? gap : 0;
  const high = footprintHigh(plan);
  if (Number.isFinite(high)) {
    const delta = roundMm(-clearance - high);
    if (Math.abs(delta) >= 0.001) {
      site.terrain = offsetTerrain(site.terrain, delta);
      if (site.water != null) {
        const water = normalizeWater(Number(site.water) + delta);
        if (water != null) site.water = water;
        else delete site.water;
      }
    }
  }
  plan.stumps = stampStumpHeights(plan.stumps || [], site, plan);
  return plan;
}
