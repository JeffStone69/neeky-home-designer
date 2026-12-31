// Starter plans for the setup wizard. Metres, centreline footprints.
// The baseline is the Belli Park file. The other three are built here.

import belliPark from "../plans/belli-park-6x9-plan.json" with { type: "json" };
import hilltopOffGrid from "../plans/hilltop-off-grid.json" with { type: "json" };
import servicesDemo from "../plans/services-demo.json" with { type: "json" };
import { DOOR_H, DOOR_W } from "./constants.js";
import { roomsToPlan } from "./generate.js";
import { bounds, uid } from "./geom.js";
import { cloneRoof } from "./roof.js";
import { importPlanData } from "./schema.js";
import { hasSlope, normalizeSite, postsForFoundation, seatTerrainUnderPlan, stampStumpHeights, treadsToGrade, uphillSide } from "./site.js";

const BAY = 2.4;

function room(name, x, z, w, h) {
  return { name, x, z, w, h };
}

function sideWalls(walls, box, side) {
  if (!box) return [];
  const eps = 0.02;
  const out = [];
  for (const w of walls || []) {
    const horizontal = Math.abs(w.a[1] - w.b[1]) < eps;
    const vertical = Math.abs(w.a[0] - w.b[0]) < eps;
    let on = false;
    if (side === "south" && horizontal) on = Math.abs(w.a[1] - box.minZ) < eps;
    if (side === "north" && horizontal) on = Math.abs(w.a[1] - box.maxZ) < eps;
    if (side === "west" && vertical) on = Math.abs(w.a[0] - box.minX) < eps;
    if (side === "east" && vertical) on = Math.abs(w.a[0] - box.maxX) < eps;
    if (on) out.push(w);
  }
  return out;
}

export function hasAccessDoor(plan, side) {
  const box = bounds(plan?.walls || []);
  const ids = new Set(sideWalls(plan?.walls, box, side).map((w) => w.id));
  return (plan?.openings || []).some((o) => o.type === "door" && ids.has(o.wallId));
}

function ensureAccessDoor(plan, side) {
  if (hasAccessDoor(plan, side)) return;
  const box = bounds(plan.walls || []);
  let best = null;
  let bestLen = 0;
  for (const w of sideWalls(plan.walls, box, side)) {
    const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
    if (len > bestLen) {
      best = w;
      bestLen = len;
    }
  }
  if (!best || bestLen < DOOR_W + 0.2) return;
  plan.openings.push({
    id: uid("d"),
    type: "door",
    wallId: best.id,
    t: 0.5,
    width: DOOR_W,
    height: DOOR_H,
    sill: 0,
  });
}

function skillion(plan, high = "north") {
  plan.roof = cloneRoof({ shape: "skillion", high });
  return plan;
}

const SIDE_ORDER = ["north", "east", "south", "west"];

function rotateSide(side, turns) {
  const i = SIDE_ORDER.indexOf(side);
  if (i < 0) return side;
  return SIDE_ORDER[(i + turns) % 4];
}

function spin(x, z, turns) {
  let px = x;
  let pz = z;
  for (let i = 0; i < turns; i++) {
    const nx = pz;
    const nz = -px;
    px = nx;
    pz = nz;
  }
  return [Math.round(px * 1000) / 1000, Math.round(pz * 1000) / 1000];
}

function spinBox(x, z, w, d, turns) {
  const corners = [spin(x, z, turns), spin(x + w, z, turns), spin(x + w, z + d, turns), spin(x, z + d, turns)];
  const xs = corners.map((p) => p[0]);
  const zs = corners.map((p) => p[1]);
  const minX = Math.min(...xs);
  const minZ = Math.min(...zs);
  return { x: minX, z: minZ, w: Math.max(...xs) - minX, d: Math.max(...zs) - minZ };
}

function allPoints(plan) {
  const pts = [];
  for (const w of plan.walls || []) pts.push(w.a, w.b);
  for (const d of plan.decks || []) pts.push([d.x, d.z], [d.x + d.w, d.z + d.d]);
  for (const s of plan.stumps || []) pts.push([s.x, s.z]);
  for (const s of plan.steps || []) pts.push([s.x, s.z]);
  for (const f of plan.furniture || []) pts.push([f.x, f.z]);
  for (const f of plan.fittings || []) pts.push([f.x, f.z]);
  for (const c of plan.cables || []) {
    if (c.a) pts.push(c.a);
    if (c.b) pts.push(c.b);
  }
  for (const f of plan.fixtures || []) pts.push([f.x, f.z]);
  for (const p of plan.pipes || []) {
    if (p.a) pts.push(p.a);
    if (p.b) pts.push(p.b);
  }
  for (const e of plan.equipment || []) pts.push([e.x, e.z]);
  for (const l of plan.labels || []) if (l.at) pts.push(l.at);
  return pts.filter((p) => p && Number.isFinite(p[0]) && Number.isFinite(p[1]));
}

function shiftPlan(plan, dx, dz) {
  const move = (p) => {
    if (!p) return p;
    p[0] = Math.round((p[0] + dx) * 1000) / 1000;
    p[1] = Math.round((p[1] + dz) * 1000) / 1000;
    return p;
  };
  for (const w of plan.walls || []) {
    move(w.a);
    move(w.b);
  }
  for (const l of plan.labels || []) if (l.at) move(l.at);
  for (const f of plan.furniture || []) {
    f.x += dx;
    f.z += dz;
  }
  for (const d of plan.decks || []) {
    d.x += dx;
    d.z += dz;
  }
  for (const s of plan.steps || []) {
    s.x += dx;
    s.z += dz;
  }
  for (const s of plan.stumps || []) {
    s.x += dx;
    s.z += dz;
  }
  for (const f of plan.fittings || []) {
    f.x += dx;
    f.z += dz;
  }
  for (const e of plan.equipment || []) {
    e.x += dx;
    e.z += dz;
  }
  for (const c of plan.cables || []) {
    move(c.a);
    move(c.b);
  }
  for (const f of plan.fixtures || []) {
    f.x += dx;
    f.z += dz;
  }
  for (const p of plan.pipes || []) {
    move(p.a);
    move(p.b);
  }
  for (const p of plan.pins || []) move(p);
}

// Canonical plans face north. Clockwise quarter-turns aim that front downhill.
function orientFrontToFall(plan, fall) {
  const turns = { north: 0, east: 1, south: 2, west: 3 }[fall] || 0;
  if (turns) {
    const ang = -turns * (Math.PI / 2);
    for (const w of plan.walls || []) {
      w.a = spin(w.a[0], w.a[1], turns);
      w.b = spin(w.b[0], w.b[1], turns);
    }
    for (const l of plan.labels || []) if (l.at) l.at = spin(l.at[0], l.at[1], turns);
    for (const f of plan.furniture || []) {
      const p = spin(f.x, f.z, turns);
      f.x = p[0];
      f.z = p[1];
      f.rot = (f.rot || 0) + ang;
    }
    for (const d of plan.decks || []) Object.assign(d, spinBox(d.x, d.z, d.w, d.d, turns));
    for (const e of plan.equipment || []) Object.assign(e, spinBox(e.x, e.z, e.w, e.d, turns));
    for (const s of plan.steps || []) {
      const p = spin(s.x, s.z, turns);
      s.x = p[0];
      s.z = p[1];
      s.rot = (s.rot || 0) + ang;
    }
    for (const s of plan.stumps || []) {
      const p = spin(s.x, s.z, turns);
      s.x = p[0];
      s.z = p[1];
    }
    for (const f of plan.fittings || []) {
      const p = spin(f.x, f.z, turns);
      f.x = p[0];
      f.z = p[1];
    }
    for (const c of plan.cables || []) {
      if (c.a) c.a = spin(c.a[0], c.a[1], turns);
      if (c.b) c.b = spin(c.b[0], c.b[1], turns);
    }
    for (const f of plan.fixtures || []) {
      const p = spin(f.x, f.z, turns);
      f.x = p[0];
      f.z = p[1];
    }
    for (const p of plan.pipes || []) {
      if (p.a) p.a = spin(p.a[0], p.a[1], turns);
      if (p.b) p.b = spin(p.b[0], p.b[1], turns);
    }
    for (const p of plan.pins || []) {
      const n = spin(p[0], p[1], turns);
      p[0] = n[0];
      p[1] = n[1];
    }
    if (plan.roof) plan.roof = cloneRoof({ ...plan.roof, high: rotateSide(plan.roof.high, turns) });
  }
  const pts = allPoints(plan);
  if (!pts.length) return;
  const minX = Math.min(...pts.map((p) => p[0]));
  const minZ = Math.min(...pts.map((p) => p[1]));
  if (minX || minZ) shiftPlan(plan, -minX, -minZ);
  for (const d of plan.decks || []) {
    if (d.name === "North deck") d.name = "Outlook deck";
  }
}

const ENTRY_ROT = { north: Math.PI / 2, south: -Math.PI / 2, east: 0, west: Math.PI };
const ENTRY_NUDGE = { north: [0, 0.15], south: [0, -0.15], east: [0.15, 0], west: [-0.15, 0] };

function placeUphillEntry(plan, site) {
  const uphill = uphillSide(site.fall);
  ensureAccessDoor(plan, uphill);
  const box = bounds(plan.walls || []);
  const walls = sideWalls(plan.walls, box, uphill);
  let best = null;
  let bestLen = 0;
  for (const w of walls) {
    const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
    if (len > bestLen) {
      best = w;
      bestLen = len;
    }
  }
  if (!best || !(site.clearance > 0.02)) {
    plan.steps = [];
    return;
  }
  const nudge = ENTRY_NUDGE[uphill];
  const step = {
    id: uid("steps"),
    x: Math.round(((best.a[0] + best.b[0]) / 2 + nudge[0]) * 1000) / 1000,
    z: Math.round(((best.a[1] + best.b[1]) / 2 + nudge[1]) * 1000) / 1000,
    rot: ENTRY_ROT[uphill],
    width: 1.2,
    count: 1,
    rise: 0.15,
    going: 0.28,
  };
  const needed = hasSlope(site) ? treadsToGrade(step, { ...plan, site }) : Math.ceil((site.clearance - 0.02) / step.rise - 1e-9);
  step.count = Math.max(1, needed);
  plan.steps = [step];
}

function baselinePlan() {
  return importPlanData(structuredClone(belliPark));
}

function mccarrsPlan() {
  const plan = roomsToPlan(
    [
      room("Living", 0, 0, 6, 6),
      room("Bedroom", 6, 2.5, 4, 3.5),
      room("Bath", 6, 0, 4, 2.5),
    ],
    [["Living", "Bedroom"]],
  );
  const bathWall = (plan.walls || []).find((wall) => {
    const vertical = Math.abs(wall.a[0] - wall.b[0]) < 0.02;
    if (!vertical || Math.abs(wall.a[0] - 6) > 0.02) return false;
    const lo = Math.min(wall.a[1], wall.b[1]);
    const hi = Math.max(wall.a[1], wall.b[1]);
    return lo <= 0.02 && hi >= 2.48;
  });
  plan.openings.push({
    id: uid("d"),
    type: "door",
    wallId: bathWall.id,
    t: 0.5,
    width: DOOR_W,
    height: DOOR_H,
    sill: 0,
  });
  plan.title = "McCarrs Creek";
  plan.decks = [
    { id: uid("deck"), kind: "deck", name: "Cantilever deck", x: 0, z: 4.8, w: 10, d: 2.4 },
  ];
  return skillion(plan, "north");
}

function castelloPlan() {
  const plan = roomsToPlan(
    [
      room("Lower living", 0, 0, 6, 5),
      room("Hall", 6, 0, 1.5, 5),
      room("Upper bedroom", 7.5, 2, 4.5, 3),
      room("Upper bath", 7.5, 0, 4.5, 2),
    ],
    [["Lower living", "Hall"]],
  );
  plan.title = "Castello";
  plan.decks = [{ id: uid("deck"), kind: "deck", name: "Outlook deck", x: 0, z: 3.8, w: 12, d: 2.4 }];
  return plan;
}

function fabshackPlan() {
  const depth = 50 / (BAY * 4);
  const hall = 1.2;
  const roomD = depth - hall;
  const names = ["Living", "Kitchen", "Bedroom", "Bath"];
  const plan = roomsToPlan(
    [room("Hall", 0, 0, BAY * 4, hall), ...names.map((name, i) => room(name, i * BAY, hall, BAY, roomD))],
    [["Living", "Kitchen"]],
  );
  plan.title = "Fabshack";
  plan.decks = [{ id: uid("deck"), kind: "deck", name: "Outlook deck", x: 0, z: depth - 1.2, w: BAY * 4, d: 2.4 }];
  return skillion(plan, "north");
}

export function servicesDemoPlan() {
  return importPlanData(structuredClone(servicesDemo));
}

export function hilltopOffGridPlan() {
  return importPlanData(structuredClone(hilltopOffGrid));
}

export const TEMPLATES = {
  baseline: { id: "baseline", name: "Baseline", detail: "Belli Park, 9 m × 6 m", build: baselinePlan },
  services: { id: "services", name: "Services", detail: "Cabling and plumbing, fully routed", build: servicesDemoPlan },
  hilltop: { id: "hilltop", name: "Hilltop", detail: "Off-grid pavilion on a ridge", build: hilltopOffGridPlan },
  mccarrs: { id: "mccarrs", name: "McCarrs Creek", detail: "60 m² skillion, cantilevered deck", build: mccarrsPlan },
  castello: { id: "castello", name: "Castello", detail: "60 m² split-level, raked to the fall", build: castelloPlan },
  fabshack: { id: "fabshack", name: "Fabshack", detail: "50 m², four 2.4 m bays", build: fabshackPlan },
};

export const TEMPLATE_ORDER = ["baseline", "services", "hilltop", "mccarrs", "castello", "fabshack"];

export function siteFromWizard(input) {
  const site = normalizeSite({
    ...(input?.site || {}),
    grade: input?.grade ?? input?.site?.grade,
    fall: input?.fall ?? input?.site?.fall,
    clearance: input?.clearance ?? input?.site?.clearance,
    access: uphillSide(input?.fall ?? input?.site?.fall),
    foundation: input?.foundation ?? input?.site?.foundation,
  });
  if (input?.site?.terrain) site.terrain = input.site.terrain;
  if (input?.site?.water != null) site.water = input.site.water;
  if (input?.site?.geo) site.geo = input.site.geo;
  if (input?.site?.features) site.features = input.site.features;
  if (input?.site?.overlay) site.overlay = input.site.overlay;
  site.access = uphillSide(site.fall);
  return site;
}

export function applySiteToPlan(plan, site, opts = {}) {
  orientFrontToFall(plan, site.fall);
  if (opts.castello) plan.roof = cloneRoof({ ...(plan.roof || {}), shape: "skillion", high: uphillSide(site.fall) });
  plan.site = site;
  if (!(opts.keepStumps && site.foundation === "stumps")) {
    plan.stumps = postsForFoundation(bounds(plan.walls || []), site);
  }
  plan.stumps = stampStumpHeights(plan.stumps || [], site, plan);
  seatTerrainUnderPlan(plan);
  placeUphillEntry(plan, plan.site);
  return plan;
}

export function applyWizard(input) {
  const key = TEMPLATES[input?.template] ? input.template : "baseline";
  const plan = TEMPLATES[key].build();
  if (plan.site?.sections?.length) {
    plan.stumps = stampStumpHeights(plan.stumps || [], plan.site, plan);
    return seatTerrainUnderPlan(plan);
  }
  const site = siteFromWizard(input);
  return applySiteToPlan(plan, site, { castello: key === "castello", keepStumps: key === "baseline" });
}
