import { DOOR_H, DOOR_W, SNAP, WIN_H, WIN_SILL, WIN_W } from "./constants.js";
import { assignLabels, computeRooms, dist, normalizePlan, pointInPoly, uid, wallLen } from "./geom.js";
import { PLAN_LIBRARY } from "./plan-library.js";

export { PLAN_LIBRARY };

export const BEDROOM_MIN_AREA = 7.5;
export const BEDROOM_MIN_SIDE = 2.7;

function snap(v) {
  return Math.round(v / SNAP) * SNAP;
}

function rect(name, x, z, w, h) {
  return { name, x: snap(x), z: snap(z), w: snap(w), h: snap(h) };
}

export function roomsToPlan(rects, openPairs = [], nextId = uid) {
  const open = new Set(openPairs.map((p) => [p[0], p[1]].sort().join("|")));
  const horiz = [];
  const vert = [];
  for (const r of rects) {
    horiz.push({ k: r.z, a: r.x, b: r.x + r.w, name: r.name });
    horiz.push({ k: r.z + r.h, a: r.x, b: r.x + r.w, name: r.name });
    vert.push({ k: r.x, a: r.z, b: r.z + r.h, name: r.name });
    vert.push({ k: r.x + r.w, a: r.z, b: r.z + r.h, name: r.name });
  }

  const segs = [];
  emitSplit(horiz, true, segs);
  emitSplit(vert, false, segs);

  const walls = [];
  const meta = [];
  for (const s of segs) {
    if (s.names.length === 2) {
      const pair = [...s.names].sort().join("|");
      if (open.has(pair) && s.names.every((n) => n === "Hall")) continue;
    }
    if (s.L < 0.2) continue;
    const wall = { id: nextId("w"), a: [...s.a], b: [...s.b] };
    walls.push(wall);
    meta.push({ wall, names: s.names, L: s.L });
  }

  const openings = [];
  const hallish = (n) => n === "Hall" || n === "Entry";
  const livingish = (n) => n === "Living" || n === "Kitchen" || n === "Dining";
  const minZ = Math.min(...rects.map((r) => r.z));

  for (const m of meta) {
    const names = m.names;
    const L = m.L;
    const wall = m.wall;
    if (names.length === 2) {
      const [a, b] = names;
      const pair = [a, b].sort().join("|");
      if (open.has(pair) && !names.every((n) => n === "Hall")) {
        openings.push({
          id: nextId("d"),
          type: "door",
          wallId: wall.id,
          t: 0.5,
          width: Math.min(2.4, L - 0.3),
          height: DOOR_H,
          sill: 0,
        });
        continue;
      }
      const connectHall = hallish(a) !== hallish(b);
      const connectLive = livingish(a) && livingish(b);
      const ensuite = (a === "Ensuite" && b.startsWith("Bedroom")) || (b === "Ensuite" && a.startsWith("Bedroom"));
      if ((connectHall || connectLive || ensuite) && L >= 1.0) {
        openings.push({
          id: nextId("d"),
          type: "door",
          wallId: wall.id,
          t: 0.5,
          width: Math.min(DOOR_W, L - 0.2),
          height: DOOR_H,
          sill: 0,
        });
      }
    } else if (names.length === 1) {
      const n = names[0];
      const horizontal = almostEq(wall.a[1], wall.b[1]);
      const z = Math.min(wall.a[1], wall.b[1]);
      const isSouth = horizontal && Math.abs(z - minZ) < 1e-6;
      if (hallish(n) && isSouth && L >= 1.0) {
        openings.push({
          id: nextId("d"),
          type: "door",
          wallId: wall.id,
          t: 0.45,
          width: DOOR_W,
          height: DOOR_H,
          sill: 0,
        });
      } else if (!hallish(n) && L >= 1.6) {
        if (!openings.some((o) => o.wallId === wall.id)) {
          openings.push({
            id: nextId("win"),
            type: "window",
            wallId: wall.id,
            t: 0.5,
            width: Math.min(WIN_W, L - 0.4),
            height: WIN_H,
            sill: WIN_SILL,
          });
        }
      }
    }
  }

  const labels = rects.map((r) => ({
    name: r.name,
    at: [r.x + r.w / 2, r.z + r.h / 2],
  }));
  return { walls, openings, labels };
}

function emitSplit(lines, horizontal, out) {
  const groups = new Map();
  for (const ln of lines) {
    const key = ln.k.toFixed(4);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(ln);
  }
  for (const lns of groups.values()) {
    const cuts = new Set();
    for (const ln of lns) {
      cuts.add(ln.a);
      cuts.add(ln.b);
    }
    const ts = [...cuts].sort((x, y) => x - y);
    const k = lns[0].k;
    for (let i = 0; i < ts.length - 1; i++) {
      const a = ts[i];
      const b = ts[i + 1];
      const L = b - a;
      if (L < 0.05) continue;
      const mid = (a + b) / 2;
      const names = [];
      for (const ln of lns) {
        const lo = Math.min(ln.a, ln.b);
        const hi = Math.max(ln.a, ln.b);
        if (mid > lo + 1e-9 && mid < hi - 1e-9) names.push(ln.name);
      }
      if (!names.length) continue;
      out.push({
        a: horizontal ? [a, k] : [k, a],
        b: horizontal ? [b, k] : [k, b],
        names,
        L,
      });
    }
  }
}

function almostEq(a, b) {
  return Math.abs(a - b) < 1e-6;
}

export function parseBrief(text) {
  const t = (text || "").toLowerCase();
  let bedrooms = 3;
  if (/\bstudio\b/.test(t)) bedrooms = 0;
  else {
    const m = t.match(/(\d+)\s*-?\s*bed/);
    if (m) bedrooms = Number(m[1]);
    else if (/two-bed|two bed|2 bed/.test(t)) bedrooms = 2;
    else if (/one-bed|one bed|1 bed/.test(t)) bedrooms = 1;
    else if (/family/.test(t)) bedrooms = 3;
  }
  let bathrooms = bedrooms >= 3 ? 2 : 1;
  const bm = t.match(/(\d+)\s*-?\s*bath/);
  if (bm) bathrooms = Number(bm[1]);
  else if (/two baths|2 baths/.test(t)) bathrooms = 2;
  let targetArea = bedrooms === 0 ? 45 : bedrooms === 1 ? 60 : bedrooms === 2 ? 85 : 160;
  const am = t.match(/(\d+(?:\.\d+)?)\s*(m²|m2|sqm|m\^2)/i);
  if (am) targetArea = Number(am[1]);
  else {
    const about = t.match(/about\s+(\d+)/);
    if (about) targetArea = Number(about[1]);
  }
  const openKitchen = bedrooms === 0 || /open/.test(t) || /kitchen to living/.test(t) || !/separate kitchen/.test(t);
  return { bedrooms, bathrooms, openKitchen, targetArea };
}

export function layoutRooms(spec) {
  const beds = spec.bedrooms;
  const baths = Math.max(1, spec.bathrooms);
  const area = spec.targetArea;

  if (beds <= 0) {
    const w = snap(Math.max(7.5, Math.sqrt(area * 1.4)));
    const d = snap(Math.max(5.25, area / w + 0.5));
    const bathW = 2.0;
    return [
      rect("Kitchen", 0, 0, w - bathW, 2.25),
      rect("Bath", w - bathW, 0, bathW, 2.25),
      rect("Living", 0, 2.25, w, d - 2.25),
    ];
  }

  const southH = 3.5;
  const hallH = 1.25;
  const hallW = 1.25;
  const wetW = 2.0;
  const ensuite = baths >= 2;
  const laundry = area >= 90 || beds >= 2;
  const placed = [];
  let x = 0;

  if (beds >= 4) {
    placed.push(rect("Bedroom 4", x, 0, 3.0, southH));
    x += 3.0;
  }
  if (beds >= 3) {
    placed.push(rect("Bedroom 3", x, 0, 3.5, southH));
    x += 3.5;
  }
  if (beds === 2) {
    placed.push(rect("Bedroom 2", x, 0, 3.5, southH));
    x += 3.5;
  }

  if (laundry) {
    placed.push(rect("Bath", x, 0, wetW, 2.25));
    placed.push(rect("Laundry", x, 2.25, wetW, 1.25));
  } else {
    placed.push(rect("Bath", x, 0, wetW, southH));
  }
  x += wetW;

  placed.push(rect("Hall", x, 0, hallW, southH));
  x += hallW;

  if (beds >= 3) {
    placed.push(rect("Bedroom 2", x, 0, 3.5, southH));
    x += 3.5;
  }

  if (ensuite) {
    placed.push(rect("Ensuite", x, 0, 1.75, southH));
    x += 1.75;
  }

  const bed1W = beds === 1 ? 4.5 : 4.0;
  placed.push(rect("Bedroom 1", x, 0, bed1W, southH));
  x += bed1W;

  const width = x;
  placed.push(rect("Hall", 0, southH, width, hallH));

  const used = placed.reduce((s, p) => s + p.w * p.h, 0);
  const northH = snap(Math.max(4.5, (area - used) / width));
  const kitW = spec.openKitchen ? snap(Math.max(3.5, width * 0.38)) : snap(Math.max(3.25, width * 0.32));
  const liveW = snap(width - kitW);
  const zN = southH + hallH;
  placed.push(rect("Living", 0, zN, liveW, northH));
  placed.push(rect("Kitchen", liveW, zN, kitW, northH));
  return placed;
}

export function generateFromSpec(spec) {
  const rects = layoutRooms(spec);
  const open = spec.openKitchen ? [["Living", "Kitchen"]] : [];
  open.push(["Hall", "Hall"]);
  return roomsToPlan(rects, open);
}

export const PRESETS = {
  studio: { bedrooms: 0, bathrooms: 1, openKitchen: true, targetArea: 45 },
  twoBed: { bedrooms: 2, bathrooms: 1, openKitchen: true, targetArea: 85 },
  family: { bedrooms: 3, bathrooms: 2, openKitchen: true, targetArea: 160 },
};

export function familyPlan() {
  const rects = [
    rect("Bedroom 3", 0, 0, 3.5, 3.5),
    rect("Bath", 3.5, 0, 2.0, 2.25),
    rect("Laundry", 3.5, 2.25, 2.0, 1.25),
    rect("Hall", 5.5, 0, 1.25, 3.5),
    rect("Bedroom 2", 6.75, 0, 3.5, 3.5),
    rect("Ensuite", 10.25, 0, 1.75, 3.5),
    rect("Bedroom 1", 12.0, 0, 4.0, 3.5),
    rect("Hall", 0, 3.5, 16.0, 1.25),
    rect("Living", 0, 4.75, 9.5, 6.5),
    rect("Kitchen", 9.5, 4.75, 6.5, 6.5),
  ];
  return roomsToPlan(rects, [
    ["Living", "Kitchen"],
    ["Hall", "Hall"],
  ]);
}

export function studioPlan() {
  const rects = [
    rect("Kitchen", 0, 0, 5.5, 2.25),
    rect("Bath", 5.5, 0, 2.0, 2.25),
    rect("Living", 0, 2.25, 7.5, 4.5),
  ];
  return roomsToPlan(rects, [["Living", "Kitchen"]]);
}

export function twoBedPlan() {
  const rects = [
    rect("Bedroom 2", 0, 0, 3.5, 3.5),
    rect("Bath", 3.5, 0, 2.0, 2.25),
    rect("Laundry", 3.5, 2.25, 2.0, 1.25),
    rect("Hall", 5.5, 0, 1.25, 3.5),
    rect("Bedroom 1", 6.75, 0, 4.0, 3.5),
    rect("Hall", 0, 3.5, 10.75, 1.25),
    rect("Living", 0, 4.75, 6.5, 5.0),
    rect("Kitchen", 6.5, 4.75, 4.25, 5.0),
  ];
  return roomsToPlan(rects, [
    ["Living", "Kitchen"],
    ["Hall", "Hall"],
  ]);
}

export function optionCombinations() {
  const out = [];
  for (const bedrooms of [1, 2, 3]) {
    for (const bathrooms of [1, 2]) {
      for (const shower of [true, false]) {
        for (const combinedLaundry of [true, false]) {
          for (const openKitchen of [true, false]) {
            out.push({ bedrooms, bathrooms, shower, combinedLaundry, openKitchen });
          }
        }
      }
    }
  }
  return out;
}

export function normalizeBuildingOptions(input = {}) {
  const bedrooms = Math.min(3, Math.max(1, Number(input.bedrooms) || 1));
  const bathrooms = Number(input.bathrooms) >= 2 ? 2 : 1;
  return {
    bedrooms,
    bathrooms,
    shower: input.shower !== false && input.shower !== "bath",
    combinedLaundry: !!input.combinedLaundry,
    openKitchen: input.openKitchen !== false,
    seed: input.seed == null || input.seed === "" ? 1 : input.seed,
  };
}

function hashSeed(seed) {
  const text = String(seed);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function rngFromSeed(seed) {
  let state = hashSeed(seed) || 1;
  return function rng() {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rectBounds(rects) {
  return {
    minX: Math.min(...rects.map((r) => r.x)),
    minZ: Math.min(...rects.map((r) => r.z)),
    maxX: Math.max(...rects.map((r) => r.x + r.w)),
    maxZ: Math.max(...rects.map((r) => r.z + r.h)),
  };
}

function shiftRects(rects) {
  const box = rectBounds(rects);
  return rects.map((r) => ({
    ...r,
    x: snap(r.x - box.minX),
    z: snap(r.z - box.minZ),
    w: snap(r.w),
    h: snap(r.h),
  }));
}

function mirrorRects(rects, axis) {
  const box = rectBounds(rects);
  return rects.map((r) => {
    if (axis === "x") return { ...r, x: snap(box.minX + box.maxX - (r.x + r.w)) };
    return { ...r, z: snap(box.minZ + box.maxZ - (r.z + r.h)) };
  });
}

function rotateRects(rects, turns) {
  let next = rects.map((r) => ({ ...r }));
  for (let i = 0; i < turns; i++) {
    next = next.map((r) => ({ name: r.name, x: r.z, z: -(r.x + r.w), w: r.h, h: r.w }));
  }
  return shiftRects(next);
}

function varyOpenings(plan, rng) {
  for (const opening of plan.openings || []) {
    const wall = (plan.walls || []).find((item) => item.id === opening.wallId);
    if (!wall) continue;
    const length = wallLen(wall);
    if (length < opening.width + 0.3) continue;
    const margin = (opening.width / 2 + 0.12) / length;
    const lo = Math.max(0.18, margin);
    const hi = Math.min(0.82, 1 - margin);
    if (hi > lo) opening.t = lo + rng() * (hi - lo);
  }
}

function ensureExteriorDoor(plan, nextId = uid) {
  const walls = plan.walls || [];
  if (!walls.length) return;
  const xs = walls.flatMap((w) => [w.a[0], w.b[0]]);
  const zs = walls.flatMap((w) => [w.a[1], w.b[1]]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);
  const exterior = (wall) => {
    const horizontal = almostEq(wall.a[1], wall.b[1]);
    const vertical = almostEq(wall.a[0], wall.b[0]);
    if (horizontal && (almostEq(wall.a[1], minZ) || almostEq(wall.a[1], maxZ))) return true;
    if (vertical && (almostEq(wall.a[0], minX) || almostEq(wall.a[0], maxX))) return true;
    return false;
  };
  const hasEntry = (plan.openings || []).some((opening) => {
    if (opening.type !== "door") return false;
    const wall = walls.find((item) => item.id === opening.wallId);
    return wall && exterior(wall);
  });
  if (hasEntry) return;
  let best = null;
  let bestLen = 0;
  for (const wall of walls) {
    if (!exterior(wall)) continue;
    const length = wallLen(wall);
    if (length > bestLen) {
      best = wall;
      bestLen = length;
    }
  }
  if (!best || bestLen < DOOR_W + 0.2) return;
  plan.openings.push({
    id: nextId("d"),
    type: "door",
    wallId: best.id,
    t: 0.5,
    width: DOOR_W,
    height: DOOR_H,
    sill: 0,
  });
}

export function generateBuilding(input = {}) {
  const spec = normalizeBuildingOptions(input);
  const rng = rngFromSeed(spec.seed);
  const matches = PLAN_LIBRARY.filter((plan) => plan.matches(spec));
  const picked = matches[Math.floor(rng() * matches.length)] || PLAN_LIBRARY[0];
  const built = picked.build(spec, rng);
  let rects = shiftRects(built.rects);
  if (rng() < 0.5) rects = mirrorRects(rects, "x");
  if (rng() < 0.5) rects = mirrorRects(rects, "z");
  rects = rotateRects(rects, Math.floor(rng() * 4));
  let seq = 0;
  const tag = hashSeed(spec.seed).toString(36);
  const nextId = (prefix) => `${prefix}_${tag}_${(seq++).toString(36)}`;
  const plan = roomsToPlan(rects, built.openPairs || [], nextId);
  varyOpenings(plan, rng);
  ensureExteriorDoor(plan, nextId);
  plan.rects = rects;
  plan.seed = spec.seed;
  plan.planId = picked.id;
  plan.wetGrouped = true;
  plan.title = spec.bedrooms === 1 ? "One-bed" : spec.bedrooms === 2 ? "Two-bed" : "Family";
  return plan;
}

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

function wallKey(wall) {
  const a = `${round3(wall.a[0])},${round3(wall.a[1])}`;
  const b = `${round3(wall.b[0])},${round3(wall.b[1])}`;
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export function planFingerprint(plan) {
  const walls = (plan.walls || []).map(wallKey).sort();
  const openings = (plan.openings || [])
    .map((opening) => {
      const wall = (plan.walls || []).find((item) => item.id === opening.wallId);
      return `${opening.type}:${wall ? wallKey(wall) : "?"}:${round3(opening.t)}:${round3(opening.width)}`;
    })
    .sort();
  const labels = (plan.labels || []).map((label) => `${label.name}@${round3(label.at[0])},${round3(label.at[1])}`).sort();
  return JSON.stringify({ walls, openings, labels });
}

function rectsOverlap(a, b) {
  return a.x < b.x + b.w - 1e-6 && a.x + a.w > b.x + 1e-6 && a.z < b.z + b.h - 1e-6 && a.z + a.h > b.z + 1e-6;
}

function shareEdge(a, b) {
  const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const overlapZ = Math.min(a.z + a.h, b.z + b.h) - Math.max(a.z, b.z);
  const touchX = Math.abs(a.x + a.w - b.x) < 1e-6 || Math.abs(b.x + b.w - a.x) < 1e-6;
  const touchZ = Math.abs(a.z + a.h - b.z) < 1e-6 || Math.abs(b.z + b.h - a.z) < 1e-6;
  return (touchX && overlapZ > 0.4) || (touchZ && overlapX > 0.4);
}

function isWetName(name) {
  return /^(Bath|Ensuite|Shower|Laundry|WC)$/.test(name);
}

function roomsOf(plan) {
  const norm = normalizePlan({
    walls: plan.walls || [],
    openings: plan.openings || [],
    labels: plan.labels || [],
  });
  return norm.rooms || assignLabels(computeRooms(plan.walls || []), plan.labels || []);
}

function wallPoint(wall, t) {
  return [wall.a[0] + (wall.b[0] - wall.a[0]) * t, wall.a[1] + (wall.b[1] - wall.a[1]) * t];
}

function roomAt(rooms, point) {
  return rooms.find((room) => pointInPoly(point, room.points)) || null;
}

export function validateGeneratedPlan(plan, spec = {}) {
  const errors = [];
  const rects = plan.rects || [];
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      if (rectsOverlap(rects[i], rects[j])) errors.push(`Rooms overlap: ${rects[i].name} and ${rects[j].name}.`);
    }
  }

  const rooms = roomsOf(plan);
  if (!rects.length) {
    for (let i = 0; i < rooms.length; i++) {
      for (let j = i + 1; j < rooms.length; j++) {
        if (pointInPoly(rooms[i].centroid, rooms[j].points) || pointInPoly(rooms[j].centroid, rooms[i].points)) {
          errors.push(`Rooms overlap: ${rooms[i].name} and ${rooms[j].name}.`);
        }
      }
    }
  }

  const beds = (plan.labels || []).filter((label) => /^Bedroom \d+$/.test(label.name));
  const baths = (plan.labels || []).filter((label) => /^(Bath|Ensuite|Shower)$/.test(label.name));
  if (spec.bedrooms != null && beds.length !== Number(spec.bedrooms)) {
    errors.push(`Expected ${spec.bedrooms} bedrooms, found ${beds.length}.`);
  }
  if (spec.bathrooms != null && baths.length !== Number(spec.bathrooms)) {
    errors.push(`Expected ${spec.bathrooms} bathrooms, found ${baths.length}.`);
  }

  for (const rect of rects) {
    if (!rect.name.startsWith("Bedroom")) continue;
    const area = rect.w * rect.h;
    const side = Math.min(rect.w, rect.h);
    if (area + 1e-9 < BEDROOM_MIN_AREA || side + 1e-9 < BEDROOM_MIN_SIDE) {
      errors.push(`${rect.name} is below the minimum bedroom size.`);
    }
  }
  if (!rects.length) {
    for (const room of rooms) {
      if (!String(room.name).startsWith("Bedroom")) continue;
      if (room.area + 1e-9 < BEDROOM_MIN_AREA) errors.push(`${room.name} is below the minimum bedroom size.`);
    }
  }

  const walls = plan.walls || [];
  const graph = new Map();
  const add = (a, b) => {
    if (!graph.has(a)) graph.set(a, new Set());
    if (!graph.has(b)) graph.set(b, new Set());
    graph.get(a).add(b);
    graph.get(b).add(a);
  };
  for (const room of rooms) graph.set(room.id, graph.get(room.id) || new Set());
  graph.set("outside", new Set());

  for (const opening of plan.openings || []) {
    if (opening.type !== "door") continue;
    const wall = walls.find((item) => item.id === opening.wallId);
    if (!wall) continue;
    const mid = wallPoint(wall, opening.t ?? 0.5);
    const dx = wall.b[0] - wall.a[0];
    const dz = wall.b[1] - wall.a[1];
    const length = Math.hypot(dx, dz) || 1;
    const nx = -dz / length;
    const nz = dx / length;
    const left = roomAt(rooms, [mid[0] + nx * 0.2, mid[1] + nz * 0.2]);
    const right = roomAt(rooms, [mid[0] - nx * 0.2, mid[1] - nz * 0.2]);
    const a = left ? left.id : "outside";
    const b = right ? right.id : "outside";
    if (a !== b) add(a, b);
  }

  const seen = new Set(["outside"]);
  const queue = ["outside"];
  while (queue.length) {
    const id = queue.pop();
    for (const next of graph.get(id) || []) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  for (const room of rooms) {
    if (!seen.has(room.id)) errors.push(`${room.name} is not reachable through doors.`);
  }

  if (spec.wetGrouped !== false && (plan.wetGrouped !== false || spec.wetGrouped === true)) {
    const wet = rects.filter((rect) => isWetName(rect.name));
    if (wet.length >= 2) {
      const linked = new Set([0]);
      const stack = [0];
      while (stack.length) {
        const i = stack.pop();
        for (let j = 0; j < wet.length; j++) {
          if (linked.has(j)) continue;
          if (shareEdge(wet[i], wet[j])) {
            linked.add(j);
            stack.push(j);
          }
        }
      }
      if (linked.size !== wet.length) errors.push("Wet areas are not grouped.");
    }
  }

  return { ok: errors.length === 0, errors };
}