// Residential MEP planning: utility lenses, room stamps, trunk-and-branch
// routing, wet-wall snap, capacity gauges, and advisor checks.
// Derived from the current plan. Optional `mep` on schema 7. No document.

import { cableType, loadSpec } from "./electrical.js";
import { assignLabels, bounds, computeRooms, dist, nearestWall, pointInPoly, projectOnSeg, uid } from "./geom.js";
import { pipeType } from "./plumbing.js";

export const LENSES = ["all", "electrical", "network", "plumbing", "hvac"];

export const LENS_INFO = {
  all: { label: "All", hint: "All utilities", key: "1" },
  electrical: { label: "Power", hint: "Electrical", key: "2" },
  network: { label: "Data", hint: "Network", key: "3" },
  plumbing: { label: "Water", hint: "Plumbing", key: "4" },
  hvac: { label: "Air", hint: "Air conditioning", key: "5" },
};

export const STAMPS = ["kitchen", "bathroom", "study", "living", "bedroom"];

export const STAMP_INFO = {
  kitchen: { label: "Kitchen" },
  bathroom: { label: "Bathroom" },
  study: { label: "Creator Study" },
  living: { label: "Living & Dining" },
  bedroom: { label: "Primary Bedroom" },
};

export const NODE_KINDS = [
  "ont",
  "router",
  "poeswitch",
  "wifiap",
  "camera",
  "manifold",
  "prv",
  "fcu",
  "damper",
  "diffuser",
  "return",
  "vent",
  "io",
];

export const NODE = {
  ont: { label: "ONT / router", mark: "ONT", utility: "network" },
  router: { label: "Router", mark: "RT", utility: "network" },
  poeswitch: { label: "PoE+ switch", mark: "SW", utility: "network" },
  wifiap: { label: "Wi-Fi 7 AP", mark: "AP", utility: "network" },
  camera: { label: "PoE camera", mark: "CAM", utility: "network" },
  manifold: { label: "Cold manifold", mark: "MF", utility: "plumbing" },
  prv: { label: "PRV 500 kPa", mark: "PRV", utility: "plumbing" },
  fcu: { label: "Indoor FCU", mark: "FCU", utility: "hvac" },
  damper: { label: "Zone damper", mark: "ZD", utility: "hvac" },
  diffuser: { label: "Diffuser", mark: "SD", utility: "hvac" },
  return: { label: "Return grille", mark: "RA", utility: "hvac" },
  vent: { label: "Vent stack", mark: "VS", utility: "plumbing" },
  io: { label: "Inspection opening", mark: "IO", utility: "plumbing" },
};

export const DUCT_KINDS = ["supply", "return", "exhaust", "refrigerant"];

export const MEP_PALETTE = {
  electrical: "#F59E0B",
  electricalHeavy: "#D97706",
  electricalLight: "#FBBF24",
  network: "#2563EB",
  networkRun: "#3B82F6",
  networkPoe: "#60A5FA",
  cold: "#06B6D4",
  hot: "#EF4444",
  tempered: "#F97316",
  dwv: "#64748B",
  vent: "#94A3B8",
  supply: "#10B981",
  plant: "#059669",
  returnAir: "#34D399",
  exhaust: "#14B8A6",
  wetWall: "#0891B2",
  hallTrunk: "#64748B",
};

export const DUCT = {
  supply: { label: "Supply duct", color: MEP_PALETTE.supply, y: 2.52, size: 0.2 },
  return: { label: "Return duct", color: MEP_PALETTE.returnAir, y: 2.42, size: 0.25 },
  exhaust: { label: "Exhaust duct", color: MEP_PALETTE.exhaust, y: 2.58, size: 0.15 },
  refrigerant: { label: "Refrigerant pair", color: MEP_PALETTE.plant, y: 2.35, size: 0.06 },
};

export const MEP_NOTE =
  "Planning estimate only. Electrical, network, plumbing, and HVAC must be confirmed by licensed trades.";

export const MSB_AMPS = 63;
export const POE_WATTS = 180;
export const HVAC_LS = 420;
export const WATER_FU = 22;
export const DATA_POWER_SEP = 0.05;
export const BRANCH_FALL = 40;
export const MAIN_FALL = 60;

const WET_FIXTURES = new Set(["sink", "basin", "shower", "wc", "laundry"]);
const HALL = /hall|corridor|passage/i;
const WET_ROOM = /bath|ensuite|laundry|wc|toilet|shower/i;
const KITCHEN = /kitchen/i;
const STUDY = /study|office/i;
const LIVING = /living|lounge|dining|family|meals/i;
const BED = /bedroom|\bbed\b|primary/i;

export function normalizeLens(value) {
  return LENSES.includes(value) ? value : "all";
}

export function defaultMep() {
  return { wetWalls: [], ducts: [], nodes: [] };
}

function finitePair(p) {
  if (!Array.isArray(p) || p.length < 2) return null;
  const x = Number(p[0]);
  const z = Number(p[1]);
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  return [x, z];
}

export function cloneMep(raw) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const wetWalls = [];
  for (const wall of src.wetWalls || []) {
    const a = finitePair(wall?.a);
    const b = finitePair(wall?.b);
    if (a && b) wetWalls.push({ a, b });
  }
  const ducts = [];
  for (const duct of src.ducts || []) {
    const a = finitePair(duct?.a);
    const b = finitePair(duct?.b);
    if (!a || !b) continue;
    const kind = DUCT_KINDS.includes(duct.kind) ? duct.kind : "supply";
    const size = Number(duct.size);
    ducts.push({ a, b, kind, size: Number.isFinite(size) ? size : DUCT[kind].size });
  }
  const nodes = [];
  for (const node of src.nodes || []) {
    if (!NODE_KINDS.includes(node?.kind)) continue;
    const x = Number(node.x);
    const z = Number(node.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    const row = { kind: node.kind, x, z };
    if (node.id) row.id = String(node.id);
    nodes.push(row);
  }
  return { wetWalls, ducts, nodes };
}

export function mepActive(plan) {
  const mep = plan?.mep;
  return !!(
    (plan?.fittings || []).length ||
    (plan?.cables || []).length ||
    (plan?.fixtures || []).length ||
    (plan?.pipes || []).length ||
    mep?.nodes?.length ||
    mep?.ducts?.length ||
    mep?.wetWalls?.length
  );
}

export function roomsOf(plan) {
  if (Array.isArray(plan?.rooms) && plan.rooms.length && plan.rooms[0]?.points) return plan.rooms;
  const walls = plan?.walls || [];
  if (!walls.length) return [];
  return assignLabels(computeRooms(walls), plan.labels || plan.rooms || []);
}

export function roomAt(plan, x, z) {
  return roomsOf(plan).find((room) => pointInPoly([x, z], room.points)) || null;
}

export function stampForRoom(room) {
  const name = String(room?.name || "");
  if (KITCHEN.test(name)) return "kitchen";
  if (WET_ROOM.test(name)) return "bathroom";
  if (STUDY.test(name)) return "study";
  if (LIVING.test(name)) return "living";
  if (BED.test(name)) return "bedroom";
  return null;
}

function roomBox(room) {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const p of room.points || []) {
    minX = Math.min(minX, p[0]);
    minZ = Math.min(minZ, p[1]);
    maxX = Math.max(maxX, p[0]);
    maxZ = Math.max(maxZ, p[1]);
  }
  return { minX, minZ, maxX, maxZ, w: maxX - minX, d: maxZ - minZ };
}

function insetPoint(room, x, z, pad = 0.28) {
  const box = roomBox(room);
  return [
    Math.min(box.maxX - pad, Math.max(box.minX + pad, x)),
    Math.min(box.maxZ - pad, Math.max(box.minZ + pad, z)),
  ];
}

function roomDoors(plan, room) {
  const doors = [];
  for (const op of plan?.openings || []) {
    if (op.type !== "door") continue;
    const wall = (plan.walls || []).find((w) => w.id === op.wallId);
    if (!wall) continue;
    const L = dist(wall.a, wall.b) || 1;
    const p = [wall.a[0] + (wall.b[0] - wall.a[0]) * op.t, wall.a[1] + (wall.b[1] - wall.a[1]) * op.t];
    const near =
      pointInPoly(p, room.points) ||
      (room.points || []).some((q, i) => {
        const n = room.points[(i + 1) % room.points.length];
        return projectOnSeg(p, q, n).dist < 0.28;
      });
    if (near) doors.push({ wall, p, t: op.t, L });
  }
  return doors;
}

function wallInward(wall, room) {
  const mx = (wall.a[0] + wall.b[0]) / 2;
  const mz = (wall.a[1] + wall.b[1]) / 2;
  const dx = wall.b[0] - wall.a[0];
  const dz = wall.b[1] - wall.a[1];
  const len = Math.hypot(dx, dz) || 1;
  let nx = -dz / len;
  let nz = dx / len;
  if (!pointInPoly([mx + nx * 0.2, mz + nz * 0.2], room.points)) {
    nx = -nx;
    nz = -nz;
  }
  return [nx, nz];
}

function alongWall(wall, t, inset, room) {
  const p = [wall.a[0] + (wall.b[0] - wall.a[0]) * t, wall.a[1] + (wall.b[1] - wall.a[1]) * t];
  const [nx, nz] = wallInward(wall, room);
  return [p[0] + nx * inset, p[1] + nz * inset];
}

function longestRoomWall(plan, room) {
  let best = null;
  let bestLen = 0;
  for (const wall of plan?.walls || []) {
    const mid = [(wall.a[0] + wall.b[0]) / 2, (wall.a[1] + wall.b[1]) / 2];
    const near = (room.points || []).some((q, i) => projectOnSeg(mid, q, room.points[(i + 1) % room.points.length]).dist < 0.22);
    if (!near) continue;
    const len = dist(wall.a, wall.b);
    if (len > bestLen) {
      best = wall;
      bestLen = len;
    }
  }
  return best;
}

export function detectWetWalls(plan) {
  const marked = cloneMep(plan?.mep).wetWalls;
  if (marked.length) return marked;
  const rooms = roomsOf(plan);
  const wetRooms = rooms.filter((room) => WET_ROOM.test(room.name) || KITCHEN.test(room.name));
  const walls = [];
  const seen = new Set();
  for (const room of wetRooms) {
    const wall = longestRoomWall(plan, room);
    if (!wall) continue;
    const key = `${wall.a[0].toFixed(3)},${wall.a[1].toFixed(3)}|${wall.b[0].toFixed(3)},${wall.b[1].toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    walls.push({ a: [...wall.a], b: [...wall.b] });
  }
  if (!walls.length) {
    for (const fixture of plan?.fixtures || []) {
      if (!WET_FIXTURES.has(fixture.kind)) continue;
      const hit = nearestWall([fixture.x, fixture.z], plan.walls || [], 0.8);
      if (!hit) continue;
      walls.push({ a: [...hit.wall.a], b: [...hit.wall.b] });
    }
  }
  return walls;
}

export function nearestWetWall(point, plan, maxDist = 1.2) {
  let best = null;
  for (const wall of detectWetWalls(plan)) {
    const hit = projectOnSeg(point, wall.a, wall.b);
    if (hit.dist <= maxDist && (!best || hit.dist < best.dist)) best = { wall, ...hit };
  }
  return best;
}

export function snapToWetWall(point, plan, kind) {
  if (!WET_FIXTURES.has(kind) && kind !== "hwu") return { x: point[0], z: point[1], snapped: false };
  const room = roomAt(plan, point[0], point[1]);
  const wetRoom = room && (WET_ROOM.test(room.name) || KITCHEN.test(room.name) || /laundry/i.test(room.name));
  const hit = nearestWetWall(point, plan, wetRoom ? 3.2 : 0.9);
  if (!hit) return { x: point[0], z: point[1], snapped: false };
  let x = hit.point[0];
  let z = hit.point[1];
  if (room) {
    const wall = (plan.walls || []).find((w) => dist(w.a, hit.wall.a) < 1e-4 && dist(w.b, hit.wall.b) < 1e-4) || hit.wall;
    const [nx, nz] = wallInward(wall, room);
    x = hit.point[0] + nx * 0.22;
    z = hit.point[1] + nz * 0.22;
  }
  return { x, z, snapped: true, wall: hit.wall };
}

export function drainDrop(length, main = false) {
  const run = Math.max(0, Number(length) || 0);
  return run / (main ? MAIN_FALL : BRANCH_FALL);
}

export function drainOk(length, available = 0.28, main = false) {
  return drainDrop(length, main) <= available + 1e-6;
}

function keyOf(p) {
  return `${p[0].toFixed(3)},${p[1].toFixed(3)}`;
}

function wallGraph(walls) {
  const nodes = new Map();
  const add = (p) => {
    const k = keyOf(p);
    if (!nodes.has(k)) nodes.set(k, { p: [p[0], p[1]], edges: [] });
    return nodes.get(k);
  };
  for (const wall of walls || []) {
    const a = add(wall.a);
    const b = add(wall.b);
    const len = dist(wall.a, wall.b);
    a.edges.push({ to: keyOf(wall.b), len });
    b.edges.push({ to: keyOf(wall.a), len });
  }
  return nodes;
}

function nearestGraphNode(graph, point) {
  let best = null;
  let bestD = Infinity;
  for (const [k, node] of graph) {
    const d = dist(point, node.p);
    if (d < bestD) {
      bestD = d;
      best = k;
    }
  }
  return best;
}

function dijkstra(graph, start, goal) {
  if (!start || !goal || !graph.has(start) || !graph.has(goal)) return null;
  const distTo = new Map([[start, 0]]);
  const prev = new Map();
  const open = new Set([start]);
  while (open.size) {
    let cur = null;
    let best = Infinity;
    for (const k of open) {
      const d = distTo.get(k);
      if (d < best) {
        best = d;
        cur = k;
      }
    }
    open.delete(cur);
    if (cur === goal) break;
    for (const edge of graph.get(cur).edges) {
      const next = best + edge.len;
      if (next + 1e-9 < (distTo.get(edge.to) ?? Infinity)) {
        distTo.set(edge.to, next);
        prev.set(edge.to, cur);
        open.add(edge.to);
      }
    }
  }
  if (!prev.has(goal) && start !== goal) return null;
  const path = [goal];
  let cur = goal;
  while (cur !== start) {
    cur = prev.get(cur);
    if (!cur) return null;
    path.push(cur);
  }
  path.reverse();
  return path.map((k) => graph.get(k).p);
}

function simplify(points) {
  const out = [];
  for (const p of points) {
    if (!p) continue;
    const last = out[out.length - 1];
    if (last && dist(last, p) < 0.04) continue;
    if (out.length >= 2) {
      const a = out[out.length - 2];
      const b = last;
      const abx = b[0] - a[0];
      const abz = b[1] - a[1];
      const bcx = p[0] - b[0];
      const bcz = p[1] - b[1];
      if (Math.abs(abx * bcz - abz * bcx) < 1e-4 && abx * bcx + abz * bcz >= 0) {
        out[out.length - 1] = [p[0], p[1]];
        continue;
      }
    }
    out.push([p[0], p[1]]);
  }
  return out;
}

function manhattan(a, b) {
  if (Math.abs(a[0] - b[0]) < 0.04 || Math.abs(a[1] - b[1]) < 0.04) return [a, b];
  return [a, [b[0], a[1]], b];
}

export function routeAlongWalls(plan, from, to, opts = {}) {
  const start = [Number(from[0]), Number(from[1])];
  const end = [Number(to[0]), Number(to[1])];
  const walls = plan?.walls || [];
  if (!walls.length) return simplify(manhattan(start, end));
  const graph = wallGraph(walls);
  const startHit = nearestWall(start, walls, 6);
  const endHit = nearestWall(end, walls, 6);
  const startNode = nearestGraphNode(graph, startHit?.point || start);
  const endNode = nearestGraphNode(graph, endHit?.point || end);
  const mid = dijkstra(graph, startNode, endNode);
  const pts = [start];
  if (startHit) pts.push(startHit.point);
  if (mid) pts.push(...mid);
  else pts.push(...manhattan(startHit?.point || start, endHit?.point || end).slice(1));
  if (endHit) pts.push(endHit.point);
  pts.push(end);
  let path = simplify(pts);
  if (opts.separate) path = offsetPath(path, opts.offset ?? 0.12);
  return path;
}

function offsetPath(points, offset) {
  if (points.length < 2) return points;
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    out.push([points[i][0] - (dz / len) * offset, points[i][1] + (dx / len) * offset]);
  }
  return out;
}

export function pathLength(points) {
  let total = 0;
  for (let i = 1; i < (points || []).length; i++) total += dist(points[i - 1], points[i]);
  return Math.round(total * 1000) / 1000;
}

export function pathSegments(points, extra = {}) {
  const segs = [];
  for (let i = 1; i < (points || []).length; i++) {
    if (dist(points[i - 1], points[i]) < 0.04) continue;
    segs.push({ a: [...points[i - 1]], b: [...points[i]], ...extra });
  }
  return segs;
}

function hallRooms(plan) {
  return roomsOf(plan).filter((room) => HALL.test(room.name));
}

export function hallwaySpine(plan) {
  const halls = hallRooms(plan);
  if (!halls.length) {
    const rooms = roomsOf(plan);
    if (!rooms.length) return [];
    const box = bounds(plan.walls || []);
    if (!box) return [];
    const z = (box.minZ + box.maxZ) / 2;
    return [
      [box.minX + 0.3, z],
      [box.maxX - 0.3, z],
    ];
  }
  const pts = halls.map((room) => room.centroid);
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return pts;
}

function houseBox(plan) {
  return bounds(plan?.walls || []) || { minX: 0, minZ: 0, maxX: 6, maxZ: 6 };
}

function insideCorner(plan, prefer) {
  const rooms = roomsOf(plan);
  const named = rooms.find((room) => prefer.test(room.name));
  if (named) return insetPoint(named, named.centroid[0], named.centroid[1], 0.4);
  const box = houseBox(plan);
  return [box.minX + 0.45, box.minZ + 0.45];
}

export function headends(plan) {
  const nodes = cloneMep(plan?.mep).nodes;
  const byKind = (kind) => nodes.find((n) => n.kind === kind);
  const board = (plan?.fittings || []).find((f) => f.kind === "board");
  const hwu = (plan?.fixtures || []).find((f) => f.kind === "hwu");
  const fcuFurn = (plan?.furniture || []).find((f) => f.type === "ducted" && !f.hidden);
  const condFurn = (plan?.furniture || []).find((f) => f.type === "condenser" && !f.hidden);
  const hall = hallwaySpine(plan);
  const hallPt = hall[Math.floor(hall.length / 2)] || insideCorner(plan, HALL);
  const util = insideCorner(plan, /laundry|garage|utility/i);
  return {
    msb: board ? [board.x, board.z] : util,
    poe: byKind("poeswitch") ? [byKind("poeswitch").x, byKind("poeswitch").z] : [util[0] + 0.4, util[1]],
    ont: byKind("ont") ? [byKind("ont").x, byKind("ont").z] : [util[0], util[1] + 0.35],
    manifold: byKind("manifold") ? [byKind("manifold").x, byKind("manifold").z] : insideCorner(plan, /laundry|kitchen/i),
    hws: hwu ? [hwu.x, hwu.z] : insideCorner(plan, /laundry/i),
    fcu: byKind("fcu") ? [byKind("fcu").x, byKind("fcu").z] : fcuFurn ? [fcuFurn.x, fcuFurn.z] : hallPt,
    condenser: condFurn ? [condFurn.x, condFurn.z] : [houseBox(plan).maxX + 0.6, hallPt[1]],
    prv: byKind("prv") ? [byKind("prv").x, byKind("prv").z] : [houseBox(plan).minX - 0.4, util[1]],
  };
}

function addUniqueFitting(list, kind, x, z) {
  if (list.some((f) => f.kind === kind && Math.hypot(f.x - x, f.z - z) < 0.22)) return;
  list.push({ kind, x, z });
}

function addUniqueFixture(list, kind, x, z) {
  if (list.some((f) => f.kind === kind && Math.hypot(f.x - x, f.z - z) < 0.22)) return;
  list.push({ kind, x, z });
}

function addUniqueNode(list, kind, x, z) {
  if (list.some((n) => n.kind === kind && Math.hypot(n.x - x, n.z - z) < 0.22)) return;
  list.push({ kind, x, z });
}

function addUniqueFurn(list, type, x, z, w, d, h) {
  if (list.some((f) => f.type === type && Math.hypot(f.x - x, f.z - z) < 0.3)) return;
  list.push({ type, x, z, rot: 0, w, d, h, hidden: false, auto: false, name: "", locked: false });
}

export function stampRoom(plan, room, stampId) {
  const stamp = STAMPS.includes(stampId) ? stampId : stampForRoom(room);
  if (!stamp || !room?.points) return null;
  const fittings = [];
  const fixtures = [];
  const furniture = [];
  const nodes = [];
  const wetWalls = [];
  const doors = roomDoors(plan, room);
  const door = doors[0];
  const wall = door?.wall || longestRoomWall(plan, room);
  const box = roomBox(room);
  const cx = room.centroid[0];
  const cz = room.centroid[1];

  if (wall) {
    const sw = door ? alongWall(wall, Math.min(0.86, Math.max(0.14, door.t + 0.12)), 0.22, room) : insetPoint(room, box.minX + 0.35, box.minZ + 0.35);
    addUniqueFitting(fittings, "switch", sw[0], sw[1]);
  }
  addUniqueFitting(fittings, "light", cx, cz);
  if (stamp !== "bathroom") addUniqueFitting(fittings, "smoke", cx + 0.35, cz);

  const gpoCount = stamp === "study" ? 4 : stamp === "kitchen" ? 4 : stamp === "living" ? 3 : stamp === "bedroom" ? 3 : 1;
  for (let i = 0; i < gpoCount; i++) {
    const t = (i + 1) / (gpoCount + 1);
    const host = wall || longestRoomWall(plan, room);
    const p = host ? alongWall(host, t, 0.2, room) : insetPoint(room, box.minX + t * box.w, box.minZ + 0.3);
    addUniqueFitting(fittings, "point", p[0], p[1]);
  }

  const dataCount = stamp === "study" ? 4 : stamp === "living" ? 2 : stamp === "bedroom" ? 2 : 1;
  for (let i = 0; i < dataCount; i++) {
    const p = insetPoint(room, box.maxX - 0.35, box.minZ + 0.4 + i * 0.35);
    addUniqueFitting(fittings, "data", p[0], p[1]);
  }

  if (stamp === "kitchen") {
    const wet = longestRoomWall(plan, room);
    if (wet) wetWalls.push({ a: [...wet.a], b: [...wet.b] });
    const sink = wet ? alongWall(wet, 0.5, 0.32, room) : [cx, cz];
    addUniqueFixture(fixtures, "sink", sink[0], sink[1]);
    addUniqueFurn(furniture, "exhaust", cx, box.maxZ - 0.4, 0.3, 0.3, 0.12);
    addUniqueNode(nodes, "diffuser", cx - 0.6, cz);
    addUniqueNode(nodes, "diffuser", cx + 0.6, cz);
  } else if (stamp === "bathroom") {
    const wet = longestRoomWall(plan, room);
    if (wet) wetWalls.push({ a: [...wet.a], b: [...wet.b] });
    const wc = wet ? alongWall(wet, 0.28, 0.38, room) : insetPoint(room, box.minX + 0.45, cz);
    const basin = wet ? alongWall(wet, 0.55, 0.32, room) : [cx, cz];
    const shower = wet ? alongWall(wet, 0.8, 0.5, room) : insetPoint(room, box.maxX - 0.55, cz);
    addUniqueFixture(fixtures, "wc", wc[0], wc[1]);
    addUniqueFixture(fixtures, "basin", basin[0], basin[1]);
    addUniqueFixture(fixtures, "shower", shower[0], shower[1]);
    addUniqueFurn(furniture, "exhaust", cx, cz, 0.3, 0.3, 0.12);
  } else if (stamp === "study") {
    addUniqueNode(nodes, "diffuser", cx, cz);
  } else if (stamp === "living") {
    addUniqueNode(nodes, "diffuser", cx - 0.8, cz);
    addUniqueNode(nodes, "diffuser", cx + 0.8, cz);
  } else if (stamp === "bedroom") {
    addUniqueNode(nodes, "diffuser", cx, cz);
  }

  return { stamp, fittings, fixtures, furniture, nodes, wetWalls };
}

export function ensureHeadendPatch(plan) {
  const fittings = [];
  const fixtures = [];
  const furniture = [];
  const nodes = [];
  const ends = headends(plan);
  if (!(plan.fittings || []).some((f) => f.kind === "board")) addUniqueFitting(fittings, "board", ends.msb[0], ends.msb[1]);
  if (!(plan.fittings || []).some((f) => f.kind === "ev") && (plan.equipment || []).some((e) => e.kind === "charger")) {
    addUniqueFitting(fittings, "ev", ends.msb[0] + 0.6, ends.msb[1]);
  }
  addUniqueNode(nodes, "ont", ends.ont[0], ends.ont[1]);
  addUniqueNode(nodes, "poeswitch", ends.poe[0], ends.poe[1]);
  addUniqueNode(nodes, "prv", ends.prv[0], ends.prv[1]);
  addUniqueNode(nodes, "manifold", ends.manifold[0], ends.manifold[1]);
  if (!(plan.fixtures || []).some((f) => f.kind === "hwu")) addUniqueFixture(fixtures, "hwu", ends.hws[0], ends.hws[1]);
  addUniqueNode(nodes, "fcu", ends.fcu[0], ends.fcu[1]);
  addUniqueFurn(furniture, "ducted", ends.fcu[0], ends.fcu[1], 1.0, 0.6, 0.4);
  addUniqueFurn(furniture, "condenser", ends.condenser[0], ends.condenser[1], 0.85, 0.35, 0.6);
  const hall = hallwaySpine(plan);
  const ap = hall[Math.floor(hall.length / 2)] || ends.fcu;
  addUniqueNode(nodes, "wifiap", ap[0], ap[1] + 0.25);
  addUniqueNode(nodes, "return", ap[0], ap[1] - 0.2);
  const box = houseBox(plan);
  addUniqueNode(nodes, "camera", box.minX - 0.15, box.minZ - 0.15);
  addUniqueNode(nodes, "camera", box.maxX + 0.15, box.maxZ + 0.15);
  addUniqueNode(nodes, "vent", ends.manifold[0], ends.manifold[1] + 0.3);
  addUniqueNode(nodes, "io", box.minX - 0.5, ends.manifold[1]);
  return { fittings, fixtures, furniture, nodes };
}

function endpoints(plan) {
  const electrical = [];
  const network = [];
  const plumbing = [];
  const hvac = [];
  for (const fitting of plan.fittings || []) {
    if (fitting.kind === "data") network.push([fitting.x, fitting.z]);
    else if (fitting.kind !== "board") electrical.push({ kind: fitting.kind, p: [fitting.x, fitting.z] });
  }
  for (const node of cloneMep(plan.mep).nodes) {
    if (node.kind === "wifiap" || node.kind === "camera") network.push([node.x, node.z]);
    if (node.kind === "diffuser" || node.kind === "return" || node.kind === "damper") hvac.push({ kind: node.kind, p: [node.x, node.z] });
  }
  for (const fixture of plan.fixtures || []) {
    if (fixture.kind !== "tank") plumbing.push({ kind: fixture.kind, p: [fixture.x, fixture.z] });
  }
  for (const piece of plan.furniture || []) {
    if (piece.hidden) continue;
    if (piece.type === "exhaust") hvac.push({ kind: "exhaust", p: [piece.x, piece.z] });
    const load = loadSpec(piece.type);
    if (!load) continue;
    if (load.cable === "data") network.push([piece.x, piece.z]);
    else electrical.push({ kind: load.cable === "lighting" ? "light" : load.cable === "submain" ? "ev" : "point", type: load.cable, p: [piece.x, piece.z] });
  }
  return { electrical, network, plumbing, hvac };
}

export function routePlan(plan) {
  const ends = headends(plan);
  const pts = endpoints(plan);
  const cables = [];
  const pipes = [];
  const ducts = [];
  const spine = hallwaySpine(plan);

  cables.push(...pathSegments(routeAlongWalls(plan, [ends.msb[0] - 1.2, ends.msb[1]], ends.msb), { type: "submain", circuit: "msb" }));

  for (const item of pts.electrical) {
    const type = item.type || (item.kind === "light" || item.kind === "switch" || item.kind === "smoke" ? "lighting" : "power");
    const circuit =
      item.kind === "ev" ? "ev" : item.kind === "light" || item.kind === "smoke" ? "lighting" : "gpo";
    cables.push(...pathSegments(routeAlongWalls(plan, ends.msb, item.p), { type, circuit }));
  }

  cables.push(...pathSegments(routeAlongWalls(plan, ends.ont, ends.poe, { separate: true }), { type: "data", circuit: "uplink" }));
  for (const drop of pts.network) {
    cables.push(...pathSegments(routeAlongWalls(plan, ends.poe, drop, { separate: true, offset: 0.14 }), { type: "data", circuit: "star" }));
  }

  pipes.push(...pathSegments(routeAlongWalls(plan, ends.prv, ends.manifold), { type: "cold", circuit: "main", size: 25 }));
  pipes.push(...pathSegments(routeAlongWalls(plan, ends.manifold, ends.hws), { type: "cold", circuit: "hws", size: 20 }));
  for (const item of pts.plumbing) {
    if (item.kind === "hwu") continue;
    pipes.push(...pathSegments(routeAlongWalls(plan, ends.manifold, item.p), { type: "cold", circuit: "branch", size: 15 }));
    pipes.push(...pathSegments(routeAlongWalls(plan, ends.hws, item.p), { type: "hot", circuit: "branch", size: 15 }));
    const wasteMain = [ends.manifold[0], houseBox(plan).minZ - 0.6];
    pipes.push(...pathSegments(routeAlongWalls(plan, item.p, wasteMain), { type: "waste", circuit: item.kind === "wc" ? "main" : "branch", size: item.kind === "wc" ? 100 : 50 }));
  }

  if (spine.length >= 2) {
    ducts.push(...pathSegments(spine, { kind: "supply", size: 0.25, trunk: true }));
  }
  ducts.push(...pathSegments(routeAlongWalls(plan, ends.condenser, ends.fcu), { kind: "refrigerant", size: 0.06 }));
  for (const item of pts.hvac) {
    const kind = item.kind === "return" ? "return" : item.kind === "exhaust" ? "exhaust" : "supply";
    const size = kind === "return" ? 0.25 : kind === "exhaust" ? 0.15 : 0.18;
    const from = kind === "exhaust" ? item.p : ends.fcu;
    const to = kind === "exhaust" ? [houseBox(plan).maxX + 0.4, item.p[1]] : item.p;
    ducts.push(...pathSegments(kind === "exhaust" ? [from, to] : routeAlongWalls(plan, from, to), { kind, size }));
  }

  return {
    cables,
    pipes,
    ducts,
    lengths: {
      electrical: pathLengthFromSegs(cables.filter((c) => c.type !== "data")),
      network: pathLengthFromSegs(cables.filter((c) => c.type === "data")),
      plumbing: pathLengthFromSegs(pipes),
      hvac: pathLengthFromSegs(ducts),
    },
  };
}

function pathLengthFromSegs(segs) {
  let total = 0;
  for (const seg of segs || []) total += dist(seg.a, seg.b);
  return Math.round(total * 1000) / 1000;
}

function nearFitting(plan, cable, kind) {
  return (plan?.fittings || []).some(
    (fitting) => fitting.kind === kind && (dist(cable.a, [fitting.x, fitting.z]) < 0.45 || dist(cable.b, [fitting.x, fitting.z]) < 0.45),
  );
}

function nearFixture(plan, pipe, kinds) {
  return (plan?.fixtures || []).some(
    (fixture) => kinds.includes(fixture.kind) && (dist(pipe.a, [fixture.x, fixture.z]) < 0.45 || dist(pipe.b, [fixture.x, fixture.z]) < 0.45),
  );
}

export function cableOverlayColor(cable, plan) {
  const type = cableType(cable);
  if (type === "data") return MEP_PALETTE.networkRun;
  if (type === "submain" || cable?.circuit === "msb") return MEP_PALETTE.electrical;
  if (cable?.circuit === "ev" || cable?.circuit === "cooktop" || cable?.circuit === "ac" || nearFitting(plan, cable, "ev")) {
    return MEP_PALETTE.electricalHeavy;
  }
  return MEP_PALETTE.electricalLight;
}

export function pipeOverlayColor(pipe, plan) {
  const type = pipeType(pipe);
  if (type === "cold") return MEP_PALETTE.cold;
  if (type === "hot") {
    if (pipe?.grade === "tempered" || pipe?.circuit === "tempered" || nearFixture(plan, pipe, ["basin", "shower"])) return MEP_PALETTE.tempered;
    return MEP_PALETTE.hot;
  }
  if (type === "storm" || pipe?.circuit === "vent") return MEP_PALETTE.vent;
  return MEP_PALETTE.dwv;
}

export function flowPaths(plan, lens = "all") {
  const active = normalizeLens(lens);
  const paths = [];
  const show = (utility) => active === "all" || active === utility;
  if (show("electrical") || show("network")) {
    for (const cable of plan?.cables || []) {
      const type = cableType(cable);
      const utility = type === "data" ? "network" : "electrical";
      if (!show(utility)) continue;
      paths.push({
        utility,
        a: cable.a,
        b: cable.b,
        color: cableOverlayColor(cable, plan),
        label: utility === "network" ? "Cat6A" : type === "lighting" ? "10A" : type === "submain" ? "63A" : "20A",
        trunk: type === "submain",
      });
    }
  }
  if (show("plumbing")) {
    for (const pipe of plan?.pipes || []) {
      const type = pipeType(pipe);
      paths.push({
        utility: "plumbing",
        a: pipe.a,
        b: pipe.b,
        color: pipeOverlayColor(pipe, plan),
        label: type === "waste" ? (dist(pipe.a, pipe.b) > 3 ? "Ø100 1:60" : "Ø50 1:40") : type === "hot" ? "Ø15 hot" : "Ø15 PEX",
        trunk: type === "cold" && dist(pipe.a, pipe.b) > 2.4,
      });
    }
    for (const wall of detectWetWalls(plan)) {
      paths.push({ utility: "plumbing", a: wall.a, b: wall.b, color: MEP_PALETTE.wetWall, label: "Wet wall", trunk: true, spine: "wet" });
    }
  }
  if (show("hvac")) {
    for (const duct of cloneMep(plan?.mep).ducts) {
      const spec = DUCT[duct.kind] || DUCT.supply;
      paths.push({
        utility: "hvac",
        a: duct.a,
        b: duct.b,
        color: spec.color,
        label: `Ø${Math.round((duct.size || spec.size) * 1000)}`,
        trunk: !!duct.trunk || duct.kind === "return",
      });
    }
    const spine = hallwaySpine(plan);
    for (let i = 1; i < spine.length; i++) {
      paths.push({ utility: "hvac", a: spine[i - 1], b: spine[i], color: MEP_PALETTE.hallTrunk, label: "Hall spine", trunk: true, spine: "hall" });
    }
  }
  return paths;
}

function roomArea(room) {
  return Number(room?.area) || 0;
}

export function roomAirflow(room) {
  const area = roomArea(room);
  const name = String(room?.name || "");
  if (WET_ROOM.test(name)) return Math.max(25, Math.round(area * 8));
  if (KITCHEN.test(name)) return Math.max(40, Math.round(area * 6));
  if (HALL.test(name)) return Math.max(15, Math.round(area * 3));
  return Math.max(20, Math.round(area * 5));
}

export function capacity(plan) {
  const fittings = plan?.fittings || [];
  const fixtures = plan?.fixtures || [];
  const nodes = cloneMep(plan?.mep).nodes;
  const rooms = roomsOf(plan);
  let amps = 10;
  if (fittings.some((f) => f.kind === "ev") || (plan.equipment || []).some((e) => e.kind === "charger")) amps += 32;
  if ((plan.furniture || []).some((f) => f.type === "ducted" || f.type === "split") || nodes.some((n) => n.kind === "fcu")) amps += 25;
  if (rooms.some((r) => KITCHEN.test(r.name)) || (plan.furniture || []).some((f) => f.type === "oven")) amps += 32;
  const gpo = fittings.filter((f) => f.kind === "point").length;
  amps += Math.min(40, Math.ceil(Math.max(gpo, 1) / 8) * 20) * 0.4;
  amps += fittings.filter((f) => f.kind === "light" || f.kind === "smoke").length * 0.3;
  amps *= 0.72;
  const poe =
    nodes.filter((n) => n.kind === "wifiap").length * 25.5 +
    nodes.filter((n) => n.kind === "camera").length * 12 +
    (plan.furniture || []).filter((f) => f.type === "camout" || f.type === "camin").length * 12;
  const fu = fixtures.reduce((sum, f) => {
    if (f.kind === "wc") return sum + 4;
    if (f.kind === "shower") return sum + 2;
    if (f.kind === "sink") return sum + 3;
    if (f.kind === "laundry") return sum + 3;
    if (f.kind === "basin") return sum + 1;
    return sum;
  }, 0);
  const airflow = rooms.reduce((sum, room) => sum + (HALL.test(room.name) ? 0 : roomAirflow(room)), 0);
  return {
    msb: { used: Math.round(amps * 10) / 10, max: MSB_AMPS, pct: Math.min(100, Math.round((amps / MSB_AMPS) * 100)) },
    poe: { used: Math.round(poe * 10) / 10, max: POE_WATTS, pct: Math.min(100, Math.round((poe / POE_WATTS) * 100)) },
    water: { used: fu, max: WATER_FU, pct: Math.min(100, Math.round((fu / WATER_FU) * 100)) },
    hvac: { used: airflow, max: HVAC_LS, pct: Math.min(100, Math.round((airflow / HVAC_LS) * 100)) },
  };
}

function parallelClose(a, b) {
  const power = [];
  const data = [];
  for (const cable of a || []) {
    if (cableType(cable) === "data") data.push(cable);
    else power.push(cable);
  }
  const hits = [];
  for (const d of data) {
    for (const p of power) {
      const mid = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];
      const gap = projectOnSeg(mid, p.a, p.b).dist;
      const dAng = Math.atan2(d.b[1] - d.a[1], d.b[0] - d.a[0]);
      const pAng = Math.atan2(p.b[1] - p.a[1], p.b[0] - p.a[0]);
      const parallel = Math.abs(Math.sin(dAng - pAng)) < 0.2;
      if (parallel && gap < DATA_POWER_SEP + 0.02 && dist(d.a, d.b) > 0.4) hits.push({ data: d, power: p, gap });
    }
  }
  return hits;
}

export function advisors(plan) {
  const list = [];
  const add = (severity, code, text, at) => list.push({ severity, code, text, at: at || null });
  const caps = capacity(plan);
  if (caps.msb.pct > 80) add("warning", "msb-load", `Main switchboard load is ${caps.msb.pct}% of 63 A.`);
  if (caps.poe.pct > 80) add("warning", "poe-load", `PoE+ budget is ${caps.poe.pct}% of 180 W.`);
  if (caps.hvac.pct > 100) add("error", "hvac-air", `Airflow ${caps.hvac.used} L/s exceeds the 420 L/s fan coil.`);
  const rooms = roomsOf(plan);
  for (const fitting of plan?.fittings || []) {
    if (fitting.kind !== "point" && fitting.kind !== "switch") continue;
    for (const fixture of plan?.fixtures || []) {
      if (!WET_FIXTURES.has(fixture.kind)) continue;
      const gap = Math.hypot(fitting.x - fixture.x, fitting.z - fixture.z);
      if (gap < 0.6) {
        add("warning", "gpo-wet", `A ${fitting.kind === "switch" ? "switch" : "GPO"} is ${gap.toFixed(2)} m from a wet fixture.`, [fitting.x, fitting.z]);
      }
    }
  }
  for (const hit of parallelClose(plan?.cables)) {
    add("warning", "lv-sep", `Cat6A runs ${hit.gap.toFixed(2)} m from a 230 V cable.`, hit.data.a);
  }
  for (const room of rooms) {
    if (!WET_ROOM.test(room.name) && !KITCHEN.test(room.name) && !/laundry/i.test(room.name)) continue;
    const exhaust = (plan.furniture || []).some((f) => f.type === "exhaust" && !f.hidden && pointInPoly([f.x, f.z], room.points));
    if (!exhaust) add("warning", "wet-exhaust", `${room.name} has no wet-area exhaust.`, room.centroid);
  }
  const wetWalls = detectWetWalls(plan);
  for (const fixture of plan?.fixtures || []) {
    if (!WET_FIXTURES.has(fixture.kind)) continue;
    const hit = nearestWetWall([fixture.x, fixture.z], plan, 4);
    if (!hit || hit.dist > 0.85) add("warning", "wet-wall", `${fixture.kind} is not on a wet wall.`, [fixture.x, fixture.z]);
  }
  for (const pipe of plan?.pipes || []) {
    if (pipeType(pipe) !== "waste") continue;
    const len = dist(pipe.a, pipe.b);
    const main = len > 3.2;
    if (!drainOk(len, 0.28, main)) {
      add("error", "drain-fall", `Waste run ${len.toFixed(2)} m cannot keep ${main ? "1:60" : "1:40"} fall.`, pipe.a);
    }
  }
  const trapped = (plan.fixtures || []).filter((f) => WET_FIXTURES.has(f.kind));
  const hasVent = cloneMep(plan?.mep).nodes.some((n) => n.kind === "vent") || (plan.pipes || []).some((p) => pipeType(p) === "storm");
  if (trapped.length && !hasVent) add("warning", "unvented", "Wet fixtures have no roof vent stack.");
  if (!wetWalls.length && trapped.length) add("warning", "no-wet-wall", "No wet wall is marked or detected.");
  return list;
}

export function roomMep(plan, room) {
  if (!room) return null;
  const inside = (x, z) => pointInPoly([x, z], room.points);
  const fittings = (plan.fittings || []).filter((f) => inside(f.x, f.z));
  const fixtures = (plan.fixtures || []).filter((f) => inside(f.x, f.z));
  const nodes = cloneMep(plan.mep).nodes.filter((n) => inside(n.x, n.z));
  return {
    name: room.name,
    stamp: stampForRoom(room),
    circuits: fittings.filter((f) => f.kind !== "data").map((f) => f.kind),
    data: fittings.filter((f) => f.kind === "data").length + nodes.filter((n) => n.kind === "wifiap").length,
    plumbing: fixtures.map((f) => f.kind),
    airflow: roomAirflow(room),
    exhaust: (plan.furniture || []).some((f) => f.type === "exhaust" && inside(f.x, f.z)),
    diffusers: nodes.filter((n) => n.kind === "diffuser").length,
  };
}

export function applyStampToPlan(plan, room, stampId) {
  const patch = stampRoom(plan, room, stampId);
  if (!patch) return false;
  plan.fittings = [...(plan.fittings || [])];
  plan.fixtures = [...(plan.fixtures || [])];
  plan.furniture = [...(plan.furniture || [])];
  plan.mep = cloneMep(plan.mep);
  for (const fitting of patch.fittings) addUniqueFitting(plan.fittings, fitting.kind, fitting.x, fitting.z);
  for (const fixture of patch.fixtures) addUniqueFixture(plan.fixtures, fixture.kind, fixture.x, fixture.z);
  for (const piece of patch.furniture) addUniqueFurn(plan.furniture, piece.type, piece.x, piece.z, piece.w, piece.d, piece.h);
  for (const node of patch.nodes) addUniqueNode(plan.mep.nodes, node.kind, node.x, node.z);
  for (const wall of patch.wetWalls) {
    if (!plan.mep.wetWalls.some((w) => dist(w.a, wall.a) < 0.05 && dist(w.b, wall.b) < 0.05)) plan.mep.wetWalls.push(wall);
  }
  for (const fitting of plan.fittings) if (!fitting.id) fitting.id = uid("fit");
  for (const fixture of plan.fixtures) if (!fixture.id) fixture.id = uid("fix");
  for (const piece of plan.furniture) if (!piece.id) piece.id = uid("f");
  for (const node of plan.mep.nodes) if (!node.id) node.id = uid("mep");
  return true;
}

export function applyHeadendsToPlan(plan) {
  const patch = ensureHeadendPatch(plan);
  plan.fittings = [...(plan.fittings || [])];
  plan.fixtures = [...(plan.fixtures || [])];
  plan.furniture = [...(plan.furniture || [])];
  plan.mep = cloneMep(plan.mep);
  for (const fitting of patch.fittings) addUniqueFitting(plan.fittings, fitting.kind, fitting.x, fitting.z);
  for (const fixture of patch.fixtures) addUniqueFixture(plan.fixtures, fixture.kind, fixture.x, fixture.z);
  for (const piece of patch.furniture) addUniqueFurn(plan.furniture, piece.type, piece.x, piece.z, piece.w, piece.d, piece.h);
  for (const node of patch.nodes) addUniqueNode(plan.mep.nodes, node.kind, node.x, node.z);
  for (const fitting of plan.fittings) if (!fitting.id) fitting.id = uid("fit");
  for (const fixture of plan.fixtures) if (!fixture.id) fixture.id = uid("fix");
  for (const piece of plan.furniture) if (!piece.id) piece.id = uid("f");
  for (const node of plan.mep.nodes) if (!node.id) node.id = uid("mep");
  return true;
}

export function applyRouteToPlan(plan) {
  applyHeadendsToPlan(plan);
  const routed = routePlan(plan);
  plan.cables = routed.cables.map((c) => ({ id: uid("cable"), type: c.type || "power", a: [...c.a], b: [...c.b] }));
  plan.pipes = routed.pipes.map((p) => ({ id: uid("pipe"), type: p.type || "cold", a: [...p.a], b: [...p.b] }));
  plan.mep = cloneMep(plan.mep);
  plan.mep.ducts = routed.ducts.map((d) => ({ kind: d.kind, a: [...d.a], b: [...d.b], size: d.size }));
  if (!plan.mep.wetWalls.length) plan.mep.wetWalls = detectWetWalls(plan);
  return routed.lengths;
}

export function cloneMepState(plan) {
  return {
    fittings: (plan.fittings || []).map((f) => ({ ...f })),
    cables: (plan.cables || []).map((c) => ({ ...c, a: [...c.a], b: [...c.b] })),
    fixtures: (plan.fixtures || []).map((f) => ({ ...f })),
    pipes: (plan.pipes || []).map((p) => ({ ...p, a: [...p.a], b: [...p.b] })),
    furniture: (plan.furniture || []).map((f) => ({ ...f })),
    mep: cloneMep(plan.mep),
  };
}

export function lensShowsFitting(lens, fitting) {
  const active = normalizeLens(lens);
  if (active === "all") return true;
  if (active === "electrical") return fitting?.kind !== "data";
  if (active === "network") return fitting?.kind === "data";
  return false;
}

export function lensShowsCable(lens, cable) {
  const active = normalizeLens(lens);
  if (active === "all") return true;
  const data = cableType(cable) === "data";
  if (active === "network") return data;
  if (active === "electrical") return !data;
  return false;
}

export function nearestNode(point, nodes, tol) {
  let best = null;
  for (const node of nodes || []) {
    const d = Math.hypot(point[0] - node.x, point[1] - node.z);
    if (d <= tol && (!best || d < best.dist)) best = { node, dist: d };
  }
  return best;
}
