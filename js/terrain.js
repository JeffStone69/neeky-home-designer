// Sculpted site terrain for schema 7. Optional on plan.site.
// Heights are Three.js Y in metres, the same sense as groundHeight.
// No document. The 2D and 3D views read this grid; they do not own it.

import { bounds } from "./geom.js";

export const TERRAIN_CELL = 0.5;
export const TERRAIN_PAD = 12;
export const TERRAIN_MAX_CELLS = 80;
export const TERRAIN_H_MIN = -8;
export const TERRAIN_H_MAX = 8;
export const TERRAIN_STEPS = [0.1, 0.25, 0.5, 1];
export const TERRAIN_RADII = [0.5, 1, 1.5, 2.5, 4];
export const WAND_TOL = 0.12;
export const TERRAIN_TOOLS = ["raise", "lower", "level", "smooth", "ramp", "wand"];
export const DEFAULT_WATER = -0.8;

function roundMm(n) {
  return Math.round(n * 1000) / 1000;
}

function clampH(n) {
  return roundMm(Math.min(TERRAIN_H_MAX, Math.max(TERRAIN_H_MIN, n)));
}

export function vertexCount(terrain) {
  return (terrain.cols + 1) * (terrain.rows + 1);
}

export function vertexIndex(terrain, i, j) {
  return j * (terrain.cols + 1) + i;
}

export function vertexXZ(terrain, i, j) {
  return [terrain.x + i * terrain.cell, terrain.z + j * terrain.cell];
}

export function hasTerrain(site) {
  return Boolean(site?.terrain && Array.isArray(site.terrain.heights) && site.terrain.heights.length);
}

export function hasWater(site) {
  return Number.isFinite(Number(site?.water));
}

export function normalizeTerrain(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const x = Number(raw.x);
  const z = Number(raw.z);
  let cell = Number(raw.cell);
  let cols = Number(raw.cols);
  let rows = Number(raw.rows);
  if (![x, z, cell, cols, rows].every(Number.isFinite)) return null;
  cell = Math.min(2, Math.max(0.25, roundMm(cell)));
  cols = Math.round(cols);
  rows = Math.round(rows);
  if (cols < 1 || rows < 1 || cols > TERRAIN_MAX_CELLS || rows > TERRAIN_MAX_CELLS) return null;
  const need = (cols + 1) * (rows + 1);
  if (!Array.isArray(raw.heights) || raw.heights.length !== need) return null;
  const heights = [];
  for (let i = 0; i < need; i++) {
    const h = Number(raw.heights[i]);
    if (!Number.isFinite(h)) return null;
    heights.push(clampH(h));
  }
  return { x: roundMm(x), z: roundMm(z), cell, cols, rows, heights };
}

export function cloneTerrain(raw) {
  const terrain = normalizeTerrain(raw);
  if (!terrain) return null;
  return { ...terrain, heights: terrain.heights.slice() };
}

export function offsetTerrain(raw, delta) {
  const terrain = cloneTerrain(raw);
  if (!terrain) return null;
  const shift = Number(delta);
  if (!Number.isFinite(shift) || shift === 0) return terrain;
  terrain.heights = terrain.heights.map((h) => clampH(h + shift));
  return terrain;
}

export function normalizeWater(raw) {
  if (raw == null || raw === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return clampH(n);
}

export function terrainExtent(plan) {
  const box = bounds(plan?.walls || []);
  const minX = box ? box.minX : -4;
  const maxX = box ? box.maxX : 12;
  const minZ = box ? box.minZ : -4;
  const maxZ = box ? box.maxZ : 12;
  const cell = TERRAIN_CELL;
  let x0 = Math.floor((minX - TERRAIN_PAD) / cell) * cell;
  let z0 = Math.floor((minZ - TERRAIN_PAD) / cell) * cell;
  let x1 = Math.ceil((maxX + TERRAIN_PAD) / cell) * cell;
  let z1 = Math.ceil((maxZ + TERRAIN_PAD) / cell) * cell;
  let cols = Math.round((x1 - x0) / cell);
  let rows = Math.round((z1 - z0) / cell);
  if (cols > TERRAIN_MAX_CELLS) {
    const extra = cols - TERRAIN_MAX_CELLS;
    x0 += Math.floor(extra / 2) * cell;
    cols = TERRAIN_MAX_CELLS;
  }
  if (rows > TERRAIN_MAX_CELLS) {
    const extra = rows - TERRAIN_MAX_CELLS;
    z0 += Math.floor(extra / 2) * cell;
    rows = TERRAIN_MAX_CELLS;
  }
  return { x: roundMm(x0), z: roundMm(z0), cell, cols, rows };
}

export function makeTerrain(extent, sample) {
  const { x, z, cell, cols, rows } = extent;
  const heights = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const h = sample(x + i * cell, z + j * cell);
      heights.push(clampH(Number.isFinite(h) ? h : 0));
    }
  }
  return { x, z, cell, cols, rows, heights };
}

export function sampleTerrain(terrain, x, z) {
  const t = terrain;
  if (!t) return null;
  const fx = (x - t.x) / t.cell;
  const fz = (z - t.z) / t.cell;
  if (fx < -1e-6 || fz < -1e-6 || fx > t.cols + 1e-6 || fz > t.rows + 1e-6) return null;
  const i0 = Math.max(0, Math.min(t.cols - 1, Math.floor(fx)));
  const j0 = Math.max(0, Math.min(t.rows - 1, Math.floor(fz)));
  const tx = Math.max(0, Math.min(1, fx - i0));
  const tz = Math.max(0, Math.min(1, fz - j0));
  const h00 = t.heights[vertexIndex(t, i0, j0)];
  const h10 = t.heights[vertexIndex(t, i0 + 1, j0)];
  const h01 = t.heights[vertexIndex(t, i0, j0 + 1)];
  const h11 = t.heights[vertexIndex(t, i0 + 1, j0 + 1)];
  const a = h00 + (h10 - h00) * tx;
  const b = h01 + (h11 - h01) * tx;
  return roundMm(a + (b - a) * tz);
}

export function nearestVertex(terrain, x, z) {
  const i = Math.max(0, Math.min(terrain.cols, Math.round((x - terrain.x) / terrain.cell)));
  const j = Math.max(0, Math.min(terrain.rows, Math.round((z - terrain.z) / terrain.cell)));
  return { i, j, index: vertexIndex(terrain, i, j), height: terrain.heights[vertexIndex(terrain, i, j)] };
}

export function heightAtVertex(terrain, i, j) {
  const ii = Math.max(0, Math.min(terrain.cols, i));
  const jj = Math.max(0, Math.min(terrain.rows, j));
  return terrain.heights[vertexIndex(terrain, ii, jj)];
}

function brushWeight(dist, radius) {
  if (!(radius > 0) || dist > radius) return 0;
  const t = 1 - dist / radius;
  return t * t * (3 - 2 * t);
}

function forBrush(terrain, x, z, radius, fn) {
  const r = Math.max(terrain.cell, radius);
  const i0 = Math.max(0, Math.floor((x - r - terrain.x) / terrain.cell));
  const i1 = Math.min(terrain.cols, Math.ceil((x + r - terrain.x) / terrain.cell));
  const j0 = Math.max(0, Math.floor((z - r - terrain.z) / terrain.cell));
  const j1 = Math.min(terrain.rows, Math.ceil((z + r - terrain.z) / terrain.cell));
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const [vx, vz] = vertexXZ(terrain, i, j);
      const w = brushWeight(Math.hypot(vx - x, vz - z), r);
      if (w > 0) fn(i, j, vertexIndex(terrain, i, j), w);
    }
  }
}

function neighborAverage(terrain, i, j) {
  let sum = 0;
  let n = 0;
  for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) {
      sum += heightAtVertex(terrain, i + di, j + dj);
      n += 1;
    }
  }
  return sum / n;
}

export function applyBrush(terrain, tool, x, z, opts = {}) {
  const next = cloneTerrain(terrain);
  if (!next) return terrain;
  const radius = Number(opts.radius) > 0 ? Number(opts.radius) : 1.5;
  const step = Number(opts.step) > 0 ? Number(opts.step) : 0.25;
  const target = Number.isFinite(Number(opts.target)) ? Number(opts.target) : sampleTerrain(next, x, z);
  if (tool === "smooth") {
    const averaged = next.heights.slice();
    forBrush(next, x, z, radius, (i, j, index, w) => {
      const avg = neighborAverage(next, i, j);
      averaged[index] = clampH(next.heights[index] + (avg - next.heights[index]) * w);
    });
    next.heights = averaged;
    return next;
  }
  forBrush(next, x, z, radius, (_i, _j, index, w) => {
    const h = next.heights[index];
    if (tool === "raise") next.heights[index] = clampH(h + step * w);
    else if (tool === "lower") next.heights[index] = clampH(h - step * w);
    else if (tool === "level") next.heights[index] = clampH(h + (target - h) * w);
  });
  return next;
}

export function applyRamp(terrain, a, b, opts = {}) {
  const next = cloneTerrain(terrain);
  if (!next || !a || !b) return terrain;
  const width = Number(opts.width) > 0 ? Number(opts.width) : Number(opts.radius) > 0 ? Number(opts.radius) * 2 : 3;
  const half = width / 2;
  const h0 = Number.isFinite(Number(opts.h0)) ? Number(opts.h0) : sampleTerrain(next, a[0], a[1]);
  const h1 = Number.isFinite(Number(opts.h1)) ? Number(opts.h1) : sampleTerrain(next, b[0], b[1]);
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len2 = dx * dx + dz * dz;
  for (let j = 0; j <= next.rows; j++) {
    for (let i = 0; i <= next.cols; i++) {
      const [vx, vz] = vertexXZ(next, i, j);
      let t = 0;
      if (len2 > 1e-9) t = ((vx - a[0]) * dx + (vz - a[1]) * dz) / len2;
      t = Math.max(0, Math.min(1, t));
      const px = a[0] + dx * t;
      const pz = a[1] + dz * t;
      const dist = Math.hypot(vx - px, vz - pz);
      const w = brushWeight(dist, half);
      if (!(w > 0)) continue;
      const target = h0 + (h1 - h0) * t;
      const index = vertexIndex(next, i, j);
      next.heights[index] = clampH(next.heights[index] + (target - next.heights[index]) * w);
    }
  }
  return next;
}

export function floodSelect(terrain, x, z, tol = WAND_TOL) {
  const start = nearestVertex(terrain, x, z);
  const target = start.height;
  const seen = new Set();
  const stack = [start];
  const limit = Number.isFinite(tol) ? Math.max(0, tol) : WAND_TOL;
  while (stack.length) {
    const cur = stack.pop();
    if (seen.has(cur.index)) continue;
    if (Math.abs(terrain.heights[cur.index] - target) > limit) continue;
    seen.add(cur.index);
    const nbrs = [
      [cur.i - 1, cur.j],
      [cur.i + 1, cur.j],
      [cur.i, cur.j - 1],
      [cur.i, cur.j + 1],
    ];
    for (const [i, j] of nbrs) {
      if (i < 0 || j < 0 || i > terrain.cols || j > terrain.rows) continue;
      stack.push({ i, j, index: vertexIndex(terrain, i, j) });
    }
  }
  return [...seen].sort((a, b) => a - b);
}

export function applySelection(terrain, indices, tool, opts = {}) {
  const next = cloneTerrain(terrain);
  if (!next || !indices?.length) return terrain;
  const step = Number(opts.step) > 0 ? Number(opts.step) : 0.25;
  const set = new Set(indices);
  if (tool === "smooth") {
    const averaged = next.heights.slice();
    for (const index of set) {
      const i = index % (next.cols + 1);
      const j = Math.floor(index / (next.cols + 1));
      averaged[index] = clampH(neighborAverage(next, i, j));
    }
    next.heights = averaged;
    return next;
  }
  let target = Number(opts.target);
  if (tool === "level" && !Number.isFinite(target)) {
    let sum = 0;
    for (const index of set) sum += next.heights[index];
    target = sum / set.size;
  }
  for (const index of set) {
    const h = next.heights[index];
    if (tool === "raise") next.heights[index] = clampH(h + step);
    else if (tool === "lower") next.heights[index] = clampH(h - step);
    else if (tool === "level") next.heights[index] = clampH(target);
  }
  return next;
}

export function terrainRange(terrain) {
  if (!terrain?.heights?.length) return { min: 0, max: 0 };
  let min = Infinity;
  let max = -Infinity;
  for (const h of terrain.heights) {
    if (h < min) min = h;
    if (h > max) max = h;
  }
  return { min, max };
}

export function waterCells(terrain, water) {
  if (!terrain || !Number.isFinite(water)) return [];
  const cells = [];
  for (let j = 0; j < terrain.rows; j++) {
    for (let i = 0; i < terrain.cols; i++) {
      const h00 = terrain.heights[vertexIndex(terrain, i, j)];
      const h10 = terrain.heights[vertexIndex(terrain, i + 1, j)];
      const h01 = terrain.heights[vertexIndex(terrain, i, j + 1)];
      const h11 = terrain.heights[vertexIndex(terrain, i + 1, j + 1)];
      if (Math.min(h00, h10, h01, h11) < water - 1e-4) {
        cells.push({ i, j, x: terrain.x + i * terrain.cell, z: terrain.z + j * terrain.cell });
      }
    }
  }
  return cells;
}

export function contourSegments(terrain, interval = 0.25) {
  if (!terrain) return [];
  const step = interval > 0 ? interval : 0.25;
  const { min, max } = terrainRange(terrain);
  const start = Math.ceil(min / step) * step;
  const segs = [];
  for (let level = start; level <= max + 1e-9; level = roundMm(level + step)) {
    for (let j = 0; j < terrain.rows; j++) {
      for (let i = 0; i < terrain.cols; i++) {
        const pts = [
          [i, j, terrain.heights[vertexIndex(terrain, i, j)]],
          [i + 1, j, terrain.heights[vertexIndex(terrain, i + 1, j)]],
          [i + 1, j + 1, terrain.heights[vertexIndex(terrain, i + 1, j + 1)]],
          [i, j + 1, terrain.heights[vertexIndex(terrain, i, j + 1)]],
        ];
        const hits = [];
        for (let e = 0; e < 4; e++) {
          const a = pts[e];
          const b = pts[(e + 1) % 4];
          const da = a[2] - level;
          const db = b[2] - level;
          if (da === 0 && db === 0) continue;
          if (da * db > 0) continue;
          const t = da === db ? 0 : da / (da - db);
          hits.push([
            terrain.x + (a[0] + (b[0] - a[0]) * t) * terrain.cell,
            terrain.z + (a[1] + (b[1] - a[1]) * t) * terrain.cell,
          ]);
        }
        if (hits.length >= 2) segs.push([hits[0], hits[1]]);
        if (hits.length === 4) segs.push([hits[2], hits[3]]);
      }
    }
  }
  return segs;
}

export function hypoColour(h, min, max) {
  const span = Math.max(0.2, max - min);
  const t = Math.max(0, Math.min(1, (h - min) / span));
  const stops = [
    [0, 62, 98, 92],
    [0.35, 92, 132, 78],
    [0.6, 168, 154, 96],
    [0.82, 150, 112, 72],
    [1, 214, 206, 188],
  ];
  let a = stops[0];
  let b = stops[stops.length - 1];
  for (let i = 0; i < stops.length - 1; i++) {
    if (t >= stops[i][0] && t <= stops[i + 1][0]) {
      a = stops[i];
      b = stops[i + 1];
      break;
    }
  }
  const u = (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
  const mix = (k) => Math.round(a[k] + (b[k] - a[k]) * u);
  return `rgb(${mix(1)}, ${mix(2)}, ${mix(3)})`;
}

export function isTerrainTool(tool) {
  return TERRAIN_TOOLS.includes(tool);
}

export const TERRAIN_PRESETS = ["flat", "slope", "hills", "ridge", "valley", "coastal"];

const FALL_DIR = {
  north: [0, 1],
  south: [0, -1],
  east: [1, 0],
  west: [-1, 0],
};

export function defaultTerrainExtent() {
  return { x: -20, z: -20, cell: TERRAIN_CELL, cols: TERRAIN_MAX_CELLS, rows: TERRAIN_MAX_CELLS };
}

export function terrainPreset(kind, opts = {}) {
  const extent = opts.extent || defaultTerrainExtent();
  const grade = Math.max(0, Number(opts.grade) || 0);
  const fall = FALL_DIR[opts.fall] ? opts.fall : "south";
  const [fx, fz] = FALL_DIR[fall];
  const tan = Math.tan((grade * Math.PI) / 180);
  const cx = extent.x + (extent.cols * extent.cell) / 2;
  const cz = extent.z + (extent.rows * extent.cell) / 2;
  const sample = (x, z) => {
    const dx = x - cx;
    const dz = z - cz;
    if (kind === "flat") return 0;
    if (kind === "slope") return -(dx * fx + dz * fz) * tan;
    if (kind === "hills") return 0.7 * Math.sin(x * 0.28) * Math.cos(z * 0.22) + 0.35 * Math.sin((x + z) * 0.16);
    if (kind === "ridge") return 1.6 * Math.exp(-(dx * dx) / 48) - 0.15;
    if (kind === "valley") return -1.5 * Math.exp(-(dx * dx) / 42) + 0.08 * Math.sin(z * 0.2);
    if (kind === "coastal") {
      const along = dx * fx + dz * fz;
      return -along * Math.max(tan, Math.tan((8 * Math.PI) / 180)) - (along > 8 ? 0.8 : 0);
    }
    return 0;
  };
  const terrain = makeTerrain(extent, sample);
  const water = kind === "coastal" ? -0.6 : null;
  return { terrain, water, grade: kind === "slope" || kind === "coastal" ? grade : 0, fall };
}
