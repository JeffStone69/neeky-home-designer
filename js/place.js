// Move and rotate the house assembly as one unit. Terrain stays in world
// coordinates. Floor seating and stump heights follow groundHeight().
// Schema 7 optional fields only. No document.

import { cloneBasement } from "./basement.js";
import { deckCorners, floorCorners } from "./elements.js";
import { bounds } from "./geom.js";
import { cloneMep } from "./mep.js";
import { equipmentCorners } from "./power.js";
import { cloneRoof } from "./roof.js";
import {
  bakeTerrain,
  floorYOf,
  footprintHigh,
  groundHeight,
  stampStumpHeights,
  treadsToGrade,
} from "./site.js";
import { TERRAIN_MAX_CELLS, cloneTerrain, hasTerrain, makeTerrain, sampleTerrain } from "./terrain.js";

const COMPASS = ["east", "north", "west", "south"];

function roundMm(n) {
  return Math.round(n * 1000) / 1000;
}

function roundRot(n) {
  return Math.round(n * 1e6) / 1e6;
}

export function rotatePoint(x, z, cx, cz, angle) {
  const dx = x - cx;
  const dz = z - cz;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [roundMm(cx + dx * c - dz * s), roundMm(cz + dx * s + dz * c)];
}

function movePair(p, dx, dz) {
  if (!p) return p;
  p[0] = roundMm(p[0] + dx);
  p[1] = roundMm(p[1] + dz);
  return p;
}

function spinPair(p, cx, cz, angle) {
  if (!p) return p;
  const n = rotatePoint(p[0], p[1], cx, cz, angle);
  p[0] = n[0];
  p[1] = n[1];
  return p;
}

function rectCentre(item) {
  return [(Number(item.x) || 0) + (Number(item.w) || 0) / 2, (Number(item.z) || 0) + (Number(item.d) || 0) / 2];
}

function setRectCentre(item, cx, cz) {
  item.x = roundMm(cx - (Number(item.w) || 0) / 2);
  item.z = roundMm(cz - (Number(item.d) || 0) / 2);
}

function rotateCompass(side, angle) {
  if (!side || side === "none") return side;
  const i = COMPASS.indexOf(side);
  if (i < 0) return side;
  const turns = Math.round(angle / (Math.PI / 2));
  if (!turns) return side;
  return COMPASS[(i + turns + 16) % 4];
}

export function assemblyPoints(plan) {
  const pts = [];
  for (const w of plan?.walls || []) {
    if (w.a) pts.push(w.a);
    if (w.b) pts.push(w.b);
  }
  for (const l of plan?.labels || []) if (l.at) pts.push(l.at);
  for (const d of plan?.decks || []) pts.push(...deckCorners(d));
  for (const f of plan?.floors || []) pts.push(...floorCorners(f));
  for (const s of plan?.stumps || []) pts.push([s.x, s.z]);
  for (const s of plan?.steps || []) pts.push([s.x, s.z]);
  for (const f of plan?.furniture || []) pts.push([f.x, f.z]);
  for (const e of plan?.equipment || []) pts.push(...equipmentCorners(e));
  for (const f of plan?.fittings || []) pts.push([f.x, f.z]);
  for (const f of plan?.fixtures || []) pts.push([f.x, f.z]);
  for (const c of [...(plan?.cables || []), ...(plan?.pipes || [])]) {
    if (c.a) pts.push(c.a);
    if (c.b) pts.push(c.b);
  }
  const mep = cloneMep(plan?.mep);
  for (const wall of mep.wetWalls) pts.push(wall.a, wall.b);
  for (const duct of mep.ducts) pts.push(duct.a, duct.b);
  for (const node of mep.nodes) pts.push([node.x, node.z]);
  if (plan?.basement) {
    const b = plan.basement;
    pts.push([b.x, b.z], [b.x + b.w, b.z], [b.x + b.w, b.z + b.d], [b.x, b.z + b.d]);
  }
  return pts.filter((p) => p && Number.isFinite(p[0]) && Number.isFinite(p[1]));
}

export function assemblyBounds(plan) {
  const pts = assemblyPoints(plan);
  const box = bounds(plan?.walls || []);
  if (!pts.length) return box;
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p[0]);
    minZ = Math.min(minZ, p[1]);
    maxX = Math.max(maxX, p[0]);
    maxZ = Math.max(maxZ, p[1]);
  }
  return { minX, minZ, maxX, maxZ, w: maxX - minX, h: maxZ - minZ };
}

export function assemblyPivot(plan) {
  const box = bounds(plan?.walls || []) || assemblyBounds(plan);
  if (!box) return [0, 0];
  return [roundMm((box.minX + box.maxX) / 2), roundMm((box.minZ + box.maxZ) / 2)];
}

export function pointInAssembly(plan, p, pad = 0.6) {
  const box = assemblyBounds(plan);
  if (!box || !p) return false;
  return p[0] >= box.minX - pad && p[0] <= box.maxX + pad && p[1] >= box.minZ - pad && p[1] <= box.maxZ + pad;
}

export function rotateHandle(plan) {
  const box = assemblyBounds(plan);
  const pivot = assemblyPivot(plan);
  if (!box) return [pivot[0], pivot[1] + 2];
  return [pivot[0], roundMm(box.maxZ + 1.4)];
}

export function translateAssembly(plan, dx, dz) {
  if (!plan || (!dx && !dz)) return plan;
  const shift = (p) => movePair(p, dx, dz);
  for (const w of plan.walls || []) {
    shift(w.a);
    shift(w.b);
  }
  for (const l of plan.labels || []) if (l.at) shift(l.at);
  for (const p of plan.pins || []) shift(p);
  for (const key of ["furniture", "decks", "floors", "steps", "stumps", "fittings", "fixtures", "equipment"]) {
    for (const item of plan[key] || []) {
      if (Number.isFinite(item.x)) item.x = roundMm(item.x + dx);
      if (Number.isFinite(item.z)) item.z = roundMm(item.z + dz);
    }
  }
  for (const c of [...(plan.cables || []), ...(plan.pipes || [])]) {
    shift(c.a);
    shift(c.b);
  }
  if (plan.mep) {
    const mep = cloneMep(plan.mep);
    for (const wall of mep.wetWalls) {
      shift(wall.a);
      shift(wall.b);
    }
    for (const duct of mep.ducts) {
      shift(duct.a);
      shift(duct.b);
    }
    for (const node of mep.nodes) {
      node.x = roundMm(node.x + dx);
      node.z = roundMm(node.z + dz);
    }
    plan.mep = mep;
  }
  if (plan.basement) {
    const b = cloneBasement(plan.basement);
    b.x = roundMm(b.x + dx);
    b.z = roundMm(b.z + dz);
    plan.basement = b;
  }
  return plan;
}

export function rotateAssembly(plan, angle, pivot = null) {
  if (!plan || !angle) return plan;
  const [cx, cz] = pivot || assemblyPivot(plan);
  const spin = (p) => spinPair(p, cx, cz, angle);
  for (const w of plan.walls || []) {
    spin(w.a);
    spin(w.b);
  }
  for (const l of plan.labels || []) if (l.at) spin(l.at);
  for (const p of plan.pins || []) spin(p);
  for (const item of [...(plan.furniture || []), ...(plan.steps || []), ...(plan.stumps || []), ...(plan.fittings || []), ...(plan.fixtures || [])]) {
    const n = rotatePoint(item.x, item.z, cx, cz, angle);
    item.x = n[0];
    item.z = n[1];
  }
  for (const f of plan.furniture || []) f.rot = roundRot((f.rot || 0) + angle);
  for (const s of plan.steps || []) s.rot = roundRot((s.rot || 0) + angle);
  for (const d of plan.decks || []) {
    const [mx, mz] = rectCentre(d);
    const n = rotatePoint(mx, mz, cx, cz, angle);
    setRectCentre(d, n[0], n[1]);
    d.rot = roundRot((Number(d.rot) || 0) + angle);
  }
  for (const f of plan.floors || []) {
    const [mx, mz] = rectCentre(f);
    const n = rotatePoint(mx, mz, cx, cz, angle);
    setRectCentre(f, n[0], n[1]);
    f.rot = roundRot((Number(f.rot) || 0) + angle);
  }
  for (const e of plan.equipment || []) {
    const [mx, mz] = rectCentre(e);
    const n = rotatePoint(mx, mz, cx, cz, angle);
    setRectCentre(e, n[0], n[1]);
    e.rot = roundRot((Number(e.rot) || 0) + angle);
    if (Number.isFinite(Number(e.azimuth))) {
      e.azimuth = ((Number(e.azimuth) + (angle * 180) / Math.PI) % 360 + 360) % 360;
    }
  }
  for (const c of [...(plan.cables || []), ...(plan.pipes || [])]) {
    spin(c.a);
    spin(c.b);
  }
  if (plan.mep) {
    const mep = cloneMep(plan.mep);
    for (const wall of mep.wetWalls) {
      spin(wall.a);
      spin(wall.b);
    }
    for (const duct of mep.ducts) {
      spin(duct.a);
      spin(duct.b);
    }
    for (const node of mep.nodes) {
      const n = rotatePoint(node.x, node.z, cx, cz, angle);
      node.x = n[0];
      node.z = n[1];
    }
    plan.mep = mep;
  }
  if (plan.basement) {
    const b = cloneBasement(plan.basement);
    const [mx, mz] = rectCentre(b);
    const n = rotatePoint(mx, mz, cx, cz, angle);
    setRectCentre(b, n[0], n[1]);
    b.stairRot = roundRot((b.stairRot || 0) + angle);
    b.extend = rotateCompass(b.extend, angle);
    b.ramp = rotateCompass(b.ramp, angle);
    plan.basement = b;
  }
  if (plan.roof) {
    plan.roof = cloneRoof({ ...plan.roof, high: rotateCompass(plan.roof.high, angle) });
  }
  if (plan.site?.access) {
    plan.site = { ...plan.site, access: rotateCompass(plan.site.access, angle) };
  }
  return plan;
}

export function footprintSamples(plan) {
  const box = bounds(plan?.walls || []) || assemblyBounds(plan);
  const pts = [];
  if (box) {
    const xs = [box.minX, (box.minX + box.maxX) / 2, box.maxX];
    const zs = [box.minZ, (box.minZ + box.maxZ) / 2, box.maxZ];
    for (const x of xs) for (const z of zs) pts.push([x, z]);
  }
  for (const s of plan?.stumps || []) pts.push([Number(s.x), Number(s.z)]);
  for (const d of plan?.decks || []) pts.push(...deckCorners(d));
  for (const f of plan?.floors || []) pts.push(...floorCorners(f));
  return pts.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
}

export function highestGround(plan) {
  const high = footprintHigh(plan);
  if (Number.isFinite(high)) return high;
  const pts = footprintSamples(plan);
  if (!pts.length) return groundHeight(0, 0, plan);
  let fallback = -Infinity;
  for (const p of pts) fallback = Math.max(fallback, groundHeight(p[0], p[1], plan));
  return fallback;
}

export function seatedFloorY(plan) {
  const site = plan?.site;
  if (!site) return 0;
  const high = highestGround(plan);
  if (site.foundation === "slab") return roundMm(high);
  const clearance = Number(site.clearance);
  return roundMm(high + (Number.isFinite(clearance) ? clearance : 0.45));
}

export function ensureWorldTerrain(plan) {
  if (!plan) return plan;
  if (!plan.site) return plan;
  if (hasTerrain(plan.site)) return plan;
  if (!(plan.site.grade > 0) && !(plan.site.sections || []).length) return plan;
  plan.site = { ...plan.site, terrain: bakeTerrain(plan) };
  return plan;
}

export function expandTerrainForAssembly(plan) {
  if (!hasTerrain(plan?.site)) return plan;
  const terrain = plan.site.terrain;
  const box = assemblyBounds(plan);
  if (!box) return plan;
  const pad = 6;
  const minX = box.minX - pad;
  const minZ = box.minZ - pad;
  const maxX = box.maxX + pad;
  const maxZ = box.maxZ + pad;
  const tMaxX = terrain.x + terrain.cols * terrain.cell;
  const tMaxZ = terrain.z + terrain.rows * terrain.cell;
  if (minX >= terrain.x && minZ >= terrain.z && maxX <= tMaxX && maxZ <= tMaxZ) return plan;

  const cell = terrain.cell;
  let x0 = Math.min(terrain.x, Math.floor(minX / cell) * cell);
  let z0 = Math.min(terrain.z, Math.floor(minZ / cell) * cell);
  let x1 = Math.max(tMaxX, Math.ceil(maxX / cell) * cell);
  let z1 = Math.max(tMaxZ, Math.ceil(maxZ / cell) * cell);
  let cols = Math.round((x1 - x0) / cell);
  let rows = Math.round((z1 - z0) / cell);
  if (cols > TERRAIN_MAX_CELLS) {
    const extra = cols - TERRAIN_MAX_CELLS;
    x0 += Math.floor(extra / 2) * cell;
    cols = TERRAIN_MAX_CELLS;
    x1 = x0 + cols * cell;
  }
  if (rows > TERRAIN_MAX_CELLS) {
    const extra = rows - TERRAIN_MAX_CELLS;
    z0 += Math.floor(extra / 2) * cell;
    rows = TERRAIN_MAX_CELLS;
    z1 = z0 + rows * cell;
  }
  const host = { ...plan, site: { ...plan.site, terrain: undefined } };
  const next = makeTerrain({ x: x0, z: z0, cell, cols, rows }, (x, z) => {
    const sampled = sampleTerrain(terrain, x, z);
    if (sampled != null) return sampled;
    return groundHeight(x, z, host);
  });
  plan.site = { ...plan.site, terrain: next };
  return plan;
}

export function restampSteps(plan) {
  if (!plan?.site) return plan;
  for (const step of plan.steps || []) {
    const needed = treadsToGrade(step, plan);
    if (needed > 0) step.count = Math.max(1, needed);
  }
  return plan;
}

export function seatFoundation(plan, opts = {}) {
  if (!plan) return plan;
  if (opts.anchorTerrain) ensureWorldTerrain(plan);
  expandTerrainForAssembly(plan);
  if (!plan.site) return plan;
  const auto = opts.autoSeat ?? plan.site.autoSeat !== false;
  if (auto) {
    const y = seatedFloorY(plan);
    if (Math.abs(y) < 1e-9) {
      const next = { ...plan.site };
      delete next.floorY;
      plan.site = next;
    } else {
      plan.site = { ...plan.site, floorY: y };
    }
  }
  if (plan.stumps?.length) plan.stumps = stampStumpHeights(plan.stumps, plan.site, plan);
  restampSteps(plan);
  return plan;
}

export function stumpRange(plan) {
  const heights = (plan?.stumps || []).map((s) => Number(s.height)).filter(Number.isFinite);
  if (!heights.length) return { min: 0, max: 0, count: 0 };
  return { min: Math.min(...heights), max: Math.max(...heights), count: heights.length };
}

export function placementReadout(plan) {
  const pivot = assemblyPivot(plan);
  const range = stumpRange(plan);
  return {
    x: pivot[0],
    z: pivot[1],
    floorY: floorYOf(plan),
    minStump: range.min,
    maxStump: range.max,
    stumps: range.count,
    clearance: plan?.site?.clearance ?? 0.45,
  };
}

export function cloneAssembly(plan) {
  return {
    walls: (plan.walls || []).map((w) => ({ ...w, a: [...w.a], b: [...w.b] })),
    labels: (plan.labels || []).map((l) => ({ ...l, at: l.at ? [...l.at] : l.at })),
    pins: (plan.pins || []).map((p) => [...p]),
    furniture: (plan.furniture || []).map((f) => ({ ...f })),
    decks: (plan.decks || []).map((d) => ({ ...d })),
    floors: (plan.floors || []).map((f) => ({ ...f })),
    steps: (plan.steps || []).map((s) => ({ ...s })),
    stumps: (plan.stumps || []).map((s) => ({ ...s })),
    fittings: (plan.fittings || []).map((f) => ({ ...f })),
    fixtures: (plan.fixtures || []).map((f) => ({ ...f })),
    equipment: (plan.equipment || []).map((e) => ({ ...e })),
    cables: (plan.cables || []).map((c) => ({ ...c, a: [...c.a], b: [...c.b] })),
    pipes: (plan.pipes || []).map((p) => ({ ...p, a: [...p.a], b: [...p.b] })),
    mep: cloneMep(plan.mep),
    basement: plan.basement ? cloneBasement(plan.basement) : null,
    roof: plan.roof ? cloneRoof(plan.roof) : plan.roof,
    site: plan.site
      ? {
          ...plan.site,
          terrain: plan.site.terrain ? cloneTerrain(plan.site.terrain) : plan.site.terrain,
          geo: plan.site.geo ? { ...plan.site.geo } : plan.site.geo,
          features: plan.site.features
            ? plan.site.features.map((feature) => ({ ...feature, pts: feature.pts.map((p) => [...p]) }))
            : plan.site.features,
          overlay: plan.site.overlay ? { ...plan.site.overlay } : plan.site.overlay,
        }
      : plan.site,
  };
}

export function restoreAssembly(plan, snap) {
  if (!plan || !snap) return plan;
  plan.walls = snap.walls.map((w) => ({ ...w, a: [...w.a], b: [...w.b] }));
  plan.labels = snap.labels.map((l) => ({ ...l, at: l.at ? [...l.at] : l.at }));
  plan.pins = snap.pins.map((p) => [...p]);
  plan.furniture = snap.furniture.map((f) => ({ ...f }));
  plan.decks = snap.decks.map((d) => ({ ...d }));
  plan.floors = (snap.floors || []).map((f) => ({ ...f }));
  plan.steps = snap.steps.map((s) => ({ ...s }));
  plan.stumps = snap.stumps.map((s) => ({ ...s }));
  plan.fittings = snap.fittings.map((f) => ({ ...f }));
  plan.fixtures = snap.fixtures.map((f) => ({ ...f }));
  plan.equipment = snap.equipment.map((e) => ({ ...e }));
  plan.cables = snap.cables.map((c) => ({ ...c, a: [...c.a], b: [...c.b] }));
  plan.pipes = snap.pipes.map((p) => ({ ...p, a: [...p.a], b: [...p.b] }));
  plan.mep = cloneMep(snap.mep);
  plan.basement = snap.basement ? cloneBasement(snap.basement) : null;
  if (snap.roof) plan.roof = cloneRoof(snap.roof);
  if (snap.site) {
    plan.site = {
      ...snap.site,
      terrain: snap.site.terrain ? cloneTerrain(snap.site.terrain) : snap.site.terrain,
      geo: snap.site.geo ? { ...snap.site.geo } : snap.site.geo,
      features: snap.site.features
        ? snap.site.features.map((feature) => ({ ...feature, pts: feature.pts.map((p) => [...p]) }))
        : snap.site.features,
      overlay: snap.site.overlay ? { ...snap.site.overlay } : snap.site.overlay,
    };
  }
  return plan;
}

export function applyPlacement(plan, { dx = 0, dz = 0, angle = 0, pivot = null } = {}) {
  if (dx || dz) translateAssembly(plan, dx, dz);
  if (angle) rotateAssembly(plan, angle, pivot);
  seatFoundation(plan, { anchorTerrain: true });
  return plan;
}
