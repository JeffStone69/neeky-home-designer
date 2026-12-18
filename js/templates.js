// Starter plans for the setup wizard. Metres, centreline footprints.
// The baseline is the Belli Park file. The other three are built here.

import belliPark from "../plans/belli-park-6x9-plan.json" with { type: "json" };
import { DOOR_H, DOOR_W } from "./constants.js";
import { roomsToPlan } from "./generate.js";
import { bounds, uid } from "./geom.js";
import { cloneRoof } from "./roof.js";
import { importPlanData } from "./schema.js";
import { normalizeSite, postsForFoundation, stampStumpHeights, uphillSide } from "./site.js";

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
  plan.steps = [
    {
      id: uid("steps"),
      x: 6.75,
      z: -0.15,
      rot: Math.PI / 2,
      width: 1.2,
      count: 4,
      rise: 0.15,
      going: 0.28,
    },
  ];
  return plan;
}

function fabshackPlan() {
  const depth = 50 / (BAY * 4);
  const names = ["Living", "Kitchen", "Bedroom", "Bath"];
  const plan = roomsToPlan(
    names.map((name, i) => room(name, i * BAY, 0, BAY, depth)),
    [
      ["Living", "Kitchen"],
      ["Kitchen", "Bedroom"],
      ["Bedroom", "Bath"],
    ],
  );
  plan.title = "Fabshack";
  return skillion(plan, "north");
}

export const TEMPLATES = {
  baseline: { id: "baseline", name: "Baseline", detail: "Belli Park, 9 m × 6 m", build: baselinePlan },
  mccarrs: { id: "mccarrs", name: "McCarrs Creek", detail: "60 m² skillion, cantilevered deck", build: mccarrsPlan },
  castello: { id: "castello", name: "Castello", detail: "60 m² split-level, raked to the fall", build: castelloPlan },
  fabshack: { id: "fabshack", name: "Fabshack", detail: "50 m², four 2.4 m bays", build: fabshackPlan },
};

export const TEMPLATE_ORDER = ["baseline", "mccarrs", "castello", "fabshack"];

export function applyWizard(input) {
  const key = TEMPLATES[input?.template] ? input.template : "baseline";
  const plan = TEMPLATES[key].build();
  const site = normalizeSite({
    grade: input?.grade,
    fall: input?.fall,
    clearance: input?.clearance,
    access: input?.access,
    foundation: input?.foundation,
  });
  plan.site = site;
  if (key === "castello") plan.roof = cloneRoof({ shape: "skillion", high: uphillSide(site.fall) });
  ensureAccessDoor(plan, site.access);
  if (!(key === "baseline" && site.foundation === "stumps")) {
    plan.stumps = postsForFoundation(bounds(plan.walls || []), site);
  }
  plan.stumps = stampStumpHeights(plan.stumps || [], site);
  return plan;
}
