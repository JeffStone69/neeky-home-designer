// Positions for the framing view. Counts and lengths come from the same
// rules as takeoff() and roofModel(). Wastage is an order allowance, so it
// is not drawn. A rafter longer than stock is still one member: the cut list
// joins it.
//
// Studs stand on the 600 mm grid along each wall centreline, including both
// ends, and two jack studs are added for every opening. Grid studs that fall
// in an opening stay, matching the takeoff. Plates follow the same door
// gaps. Rafters are the common rafters from the roof model, not trusses.
// Bearers are the beams the 3D view already spans along stump rows that
// share a northing. Stumps are the posts on the plan.

import { STUMP_HEIGHT, STUMP_SIZE, WALL_HEIGHT, WALL_THICK } from "./constants.js";
import { STUD_SPACING } from "./materials.js";
import { RAFTER_SPACING, roofModel } from "./roof.js";
import { wallLen } from "./geom.js";

const JACK_NUDGE = 0.045;

function roundMm(n) {
  return Math.round(n * 1000) / 1000;
}

function stations(length, spacing) {
  if (!(length > 1e-6) || !(spacing > 0)) return [];
  const n = Math.ceil(length / spacing - 1e-9) + 1;
  const out = [];
  for (let i = 0; i < n; i++) {
    const d = i === n - 1 ? length : Math.min(length, i * spacing);
    const v = roundMm(d);
    if (!out.length || Math.abs(out[out.length - 1] - v) > 1e-4) out.push(v);
  }
  return out;
}

function openingSpan(opening, length) {
  const width = Math.min(Math.max(Number(opening.width) || 0, 0), length);
  if (!(width > 0.01)) return null;
  const centre = length * (Number(opening.t) || 0);
  return {
    a: Math.max(0, centre - width / 2),
    b: Math.min(length, centre + width / 2),
    door: opening.type === "door",
  };
}

function platePieces(length, doors) {
  const gaps = doors
    .map((d) => ({ a: d.a, b: d.b }))
    .filter((d) => d.b - d.a > 1e-6)
    .sort((p, q) => p.a - q.a);
  const merged = [];
  for (const gap of gaps) {
    const last = merged[merged.length - 1];
    if (!last || gap.a > last.b + 1e-6) merged.push({ ...gap });
    else last.b = Math.max(last.b, gap.b);
  }
  const pieces = [];
  let cursor = 0;
  for (const gap of merged) {
    if (gap.a - cursor > 1e-4) pieces.push({ start: cursor, end: gap.a, length: roundMm(gap.a - cursor) });
    cursor = gap.b;
  }
  if (length - cursor > 1e-4) pieces.push({ start: cursor, end: length, length: roundMm(length - cursor) });
  return pieces;
}

function along(wall, dist, length) {
  const t = length > 0 ? dist / length : 0;
  return [wall.a[0] + (wall.b[0] - wall.a[0]) * t, wall.a[1] + (wall.b[1] - wall.a[1]) * t];
}

function jackStation(edge, span, length, grid) {
  const hit = grid.some((d) => Math.abs(d - edge) < 0.02);
  if (!hit) return roundMm(edge);
  const centre = (span.a + span.b) / 2;
  const outside = edge <= centre ? -1 : 1;
  let d = edge + outside * JACK_NUDGE;
  if (d < 0.02 || d > length - 0.02) d = edge - outside * JACK_NUDGE;
  return roundMm(Math.min(length, Math.max(0, d)));
}

export function bearerRuns(stumps) {
  const rows = new Map();
  for (const s of stumps || []) {
    const x = Number(s.x);
    const z = Number(s.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    const k = z.toFixed(3);
    if (!rows.has(k)) rows.set(k, []);
    rows.get(k).push({ x, z });
  }
  const runs = [];
  for (const row of rows.values()) {
    if (row.length < 2) continue;
    const sorted = [...row].sort((a, b) => a.x - b.x);
    const z = sorted[0].z;
    const span = sorted[sorted.length - 1].x - sorted[0].x;
    if (span < 0.2) continue;
    runs.push({
      a: [sorted[0].x, z],
      b: [sorted[sorted.length - 1].x, z],
    });
  }
  return runs;
}

function rafterLines(model) {
  if (!model?.planes?.length) return [];
  const alongLen = model.planes[0].along;
  const marks = stations(alongLen, RAFTER_SPACING);
  if (!marks.length || !(alongLen > 0)) return [];
  const minX = model.outline[0][0];
  const minZ = model.outline[0][1];
  const maxX = model.outline[2][0];
  const maxZ = model.outline[2][1];
  const span = model.slopeAxis === "z" ? maxX - minX : maxZ - minZ;
  const at = (i) => (marks[i] / alongLen) * span;
  const lines = [];
  const push = (a, b) => {
    lines.push({
      a,
      b,
      y0: model.height(a[0], a[1]),
      y1: model.height(b[0], b[1]),
    });
  };
  if (model.shape === "gable" && model.slopeAxis === "z") {
    const midZ = (model.box.minZ + model.box.maxZ) / 2;
    for (let i = 0; i < marks.length; i++) {
      const x = minX + at(i);
      push([x, minZ], [x, midZ]);
      push([x, midZ], [x, maxZ]);
    }
  } else if (model.shape === "gable") {
    const midX = (model.box.minX + model.box.maxX) / 2;
    for (let i = 0; i < marks.length; i++) {
      const z = minZ + at(i);
      push([minX, z], [midX, z]);
      push([midX, z], [maxX, z]);
    }
  } else if (model.slopeAxis === "z") {
    for (let i = 0; i < marks.length; i++) {
      const x = minX + at(i);
      push([x, minZ], [x, maxZ]);
    }
  } else {
    for (let i = 0; i < marks.length; i++) {
      const z = minZ + at(i);
      push([minX, z], [maxX, z]);
    }
  }
  return lines;
}

function studAt(wall, dist, length, rot, nx, nz, jack) {
  const p = along(wall, dist, length);
  const half = WALL_THICK / 2;
  return {
    wallId: wall.id,
    at: dist,
    x: p[0],
    z: p[1],
    a: [p[0] - nx * half, p[1] - nz * half],
    b: [p[0] + nx * half, p[1] + nz * half],
    rot,
    height: WALL_HEIGHT,
    jack,
  };
}

export function framingMembers(plan) {
  const walls = plan?.walls || [];
  const openings = plan?.openings || [];
  const studs = [];
  const plates = [];

  for (const wall of walls) {
    const length = wallLen(wall);
    if (!(length > 1e-6)) continue;
    const dx = (wall.b[0] - wall.a[0]) / length;
    const dz = (wall.b[1] - wall.a[1]) / length;
    const rot = Math.atan2(dz, dx);
    const nx = -dz;
    const nz = dx;
    const spans = [];
    for (const opening of openings) {
      if (!opening || opening.wallId !== wall.id) continue;
      const span = openingSpan(opening, length);
      if (span) spans.push(span);
    }
    const grid = stations(length, STUD_SPACING);
    for (const dist of grid) studs.push(studAt(wall, dist, length, rot, nx, nz, false));
    for (const span of spans) {
      for (const edge of [span.a, span.b]) {
        const dist = jackStation(edge, span, length, grid);
        studs.push(studAt(wall, dist, length, rot, nx, nz, true));
      }
    }
    const doors = spans.filter((span) => span.door);
    for (const role of ["top", "bottom"]) {
      const pieces = platePieces(length, role === "bottom" ? doors : []);
      for (const piece of pieces) {
        plates.push({
          wallId: wall.id,
          role,
          a: along(wall, piece.start, length),
          b: along(wall, piece.end, length),
          length: piece.length,
          rot,
        });
      }
    }
  }

  const stumps = [];
  for (const s of plan?.stumps || []) {
    const x = Number(s.x);
    const z = Number(s.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    const size = Number(s.size);
    const height = Number(s.height);
    stumps.push({
      x,
      z,
      size: Number.isFinite(size) && size > 0 ? size : STUMP_SIZE,
      height: Number.isFinite(height) && height > 0 ? height : STUMP_HEIGHT,
    });
  }

  return {
    studs,
    plates,
    rafters: rafterLines(roofModel(walls, plan?.roof)),
    bearers: bearerRuns(plan?.stumps),
    stumps,
  };
}
