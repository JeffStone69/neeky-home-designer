// Positions for the framing view. Wall counts and lengths come from the same
// rules as takeoff() and roofModel(). Wastage is an order allowance, so it
// is not drawn. A rafter longer than stock is still one member: the cut list
// joins it.
//
// Studs stand on the 600 mm grid along each wall centreline, including both
// ends, and two jack studs are added for every opening. Grid studs that fall
// in an opening stay, matching the takeoff. One noggin sits at mid-height
// between each pair of those studs, in the same section, and stops at a door
// or window. Plates follow the same door gaps. Rafters are the common
// rafters from the roof model, not trusses.
// Bearers are the beams the 3D view already spans along stump rows that
// share a northing. Stumps are the posts on the plan.
//
// When the roof fills the walls, the slope above WALL_HEIGHT is framed on
// the outside-face box. A skillion extends the high wall and rakes both side
// triangles. A gable fills both end triangles and carries a ridge where the
// rafters meet. Those members sit above the wall takeoff. fillWalls false,
// or a flat pitch, leaves them out.

import { STUMP_HEIGHT, STUMP_SIZE, STUD_SPACING, STUD_THICK, WALL_HEIGHT, WALL_THICK } from "./constants.js";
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

function pushRiseStuds(studs, model, a, b) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!(length > 1e-6)) return;
  const rot = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const nx = -Math.sin(rot);
  const nz = Math.cos(rot);
  const half = WALL_THICK / 2;
  for (const dist of stations(length, STUD_SPACING)) {
    const t = dist / length;
    const x = a[0] + (b[0] - a[0]) * t;
    const z = a[1] + (b[1] - a[1]) * t;
    const y1 = model.height(x, z);
    const rise = y1 - WALL_HEIGHT;
    if (rise <= 0.02) continue;
    studs.push({
      at: dist,
      x,
      z,
      a: [x - nx * half, z - nz * half],
      b: [x + nx * half, z + nz * half],
      rot,
      height: rise,
      y0: WALL_HEIGHT,
      y1,
      jack: false,
    });
  }
}

function pushTopPlate(plates, a, b, y0, y1, role) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const dy = y1 - y0;
  const length = Math.hypot(dx, dy, dz);
  if (!(length > 0.02)) return;
  plates.push({
    role,
    a: [a[0], a[1]],
    b: [b[0], b[1]],
    length: roundMm(length),
    rot: Math.atan2(dz, dx),
    y0,
    y1,
  });
}

function skillionFill(model, studs, plates) {
  const { box } = model;
  let highA;
  let highB;
  let sides;
  if (model.slopeAxis === "z") {
    const zHigh = model.high === "south" ? box.minZ : box.maxZ;
    const zLow = model.high === "south" ? box.maxZ : box.minZ;
    highA = [box.minX, zHigh];
    highB = [box.maxX, zHigh];
    sides = [
      [[box.minX, zLow], [box.minX, zHigh]],
      [[box.maxX, zLow], [box.maxX, zHigh]],
    ];
  } else {
    const xHigh = model.high === "west" ? box.minX : box.maxX;
    const xLow = model.high === "west" ? box.maxX : box.minX;
    highA = [xHigh, box.minZ];
    highB = [xHigh, box.maxZ];
    sides = [
      [[xLow, box.minZ], [xHigh, box.minZ]],
      [[xLow, box.maxZ], [xHigh, box.maxZ]],
    ];
  }
  pushRiseStuds(studs, model, highA, highB);
  const highY = model.height(highA[0], highA[1]);
  pushTopPlate(plates, highA, highB, highY, highY, "high");
  for (const [low, hi] of sides) {
    pushRiseStuds(studs, model, low, hi);
    pushTopPlate(plates, low, hi, WALL_HEIGHT, model.height(hi[0], hi[1]), "rake");
  }
}

function gableFill(model, studs, plates) {
  const { box } = model;
  const ends = model.slopeAxis === "z"
    ? [
        [[box.minX, box.minZ], [box.minX, box.maxZ]],
        [[box.maxX, box.minZ], [box.maxX, box.maxZ]],
      ]
    : [
        [[box.minX, box.minZ], [box.maxX, box.minZ]],
        [[box.minX, box.maxZ], [box.maxX, box.maxZ]],
      ];
  for (const [a, b] of ends) {
    pushRiseStuds(studs, model, a, b);
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const ridgeY = model.height(mid[0], mid[1]);
    pushTopPlate(plates, a, mid, WALL_HEIGHT, ridgeY, "rake");
    pushTopPlate(plates, b, mid, WALL_HEIGHT, ridgeY, "rake");
  }
  if (!model.ridge) return;
  const [a, b] = model.ridge;
  pushTopPlate(plates, a, b, model.height(a[0], a[1]), model.height(b[0], b[1]), "ridge");
}

function appendFillFraming(model, studs, plates) {
  if (!model?.fillWalls || !(model.pitch > 0)) return;
  if (model.shape === "gable") gableFill(model, studs, plates);
  else skillionFill(model, studs, plates);
}

function bayOpen(a, b, spans) {
  return spans.some((span) => Math.min(b, span.b) - Math.max(a, span.a) > 1e-4);
}

function nogginsOnWall(wall, wallStuds, spans, length, rot) {
  const ordered = [...wallStuds].sort((p, q) => p.at - q.at);
  const noggins = [];
  const y = WALL_HEIGHT / 2;
  for (let i = 0; i < ordered.length - 1; i++) {
    const left = ordered[i].at;
    const right = ordered[i + 1].at;
    if (bayOpen(left, right, spans)) continue;
    const gap = right - left - STUD_THICK;
    if (!(gap > 0.02)) continue;
    noggins.push({
      wallId: wall.id,
      a: along(wall, left + STUD_THICK / 2, length),
      b: along(wall, right - STUD_THICK / 2, length),
      length: roundMm(gap),
      rot,
      y,
    });
  }
  return noggins;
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
  const noggins = [];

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
    const wallStuds = [];
    for (const dist of grid) wallStuds.push(studAt(wall, dist, length, rot, nx, nz, false));
    for (const span of spans) {
      for (const edge of [span.a, span.b]) {
        const dist = jackStation(edge, span, length, grid);
        wallStuds.push(studAt(wall, dist, length, rot, nx, nz, true));
      }
    }
    studs.push(...wallStuds);
    noggins.push(...nogginsOnWall(wall, wallStuds, spans, length, rot));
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

  const model = roofModel(walls, plan?.roof);
  appendFillFraming(model, studs, plates);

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
    noggins,
    rafters: rafterLines(model),
    bearers: bearerRuns(plan?.stumps),
    stumps,
  };
}
