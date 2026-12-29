// Original house templates for the gallery. Metres, centreline rooms.
// Layouts are authored here. They are not copied from published plans.

import { roomsToPlan } from "./generate.js";
import { bounds, grossFloorArea, normalizePlan, pointInPoly } from "./geom.js";
import { cloneRoof, defaultRoof } from "./roof.js";
import { cloneSite, defaultSite, normalizeSite, postsForFoundation, stampStumpHeights } from "./site.js";
import { TEMPLATES, TEMPLATE_ORDER } from "./templates.js";
import { seatFoundation } from "./place.js";

export const GALLERY_STYLES = [
  "queenslander",
  "farmhouse",
  "barndominium",
  "ranch",
  "craftsman",
  "contemporary",
  "coastal",
  "homestead",
  "cabin",
  "adu",
  "split-level",
  "courtyard",
  "classic",
];

function room(name, x, z, w, h) {
  return { name, x, z, w, h };
}

function coverFor(name) {
  if (/bath|ensuite|laundry|wc/i.test(name)) return "tiles";
  if (/bed/i.test(name)) return "carpet";
  if (/workshop|garage/i.test(name)) return "concrete";
  return "timber";
}

function finishPlan(plan, roof) {
  const norm = normalizePlan(plan);
  ensureDoors(norm);
  const labels = (norm.labels || []).map((label) => ({ ...label, cover: coverFor(label.name) }));
  return {
    ...norm,
    labels,
    title: plan.title,
    roof: cloneRoof(roof || defaultRoof()),
    decks: plan.decks || [],
    floors: plan.floors || [],
    furniture: [],
    fittings: [],
    cables: [],
    fixtures: [],
    pipes: [],
    equipment: [],
  };
}

function ensureDoors(plan) {
  const rooms = plan.rooms || [];
  for (const wall of plan.walls || []) {
    if ((plan.openings || []).some((op) => op.wallId === wall.id)) continue;
    const len = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
    if (len < 1.1) continue;
    const mx = (wall.a[0] + wall.b[0]) / 2;
    const mz = (wall.a[1] + wall.b[1]) / 2;
    const dx = wall.b[0] - wall.a[0];
    const dz = wall.b[1] - wall.a[1];
    const nx = -dz / len;
    const nz = dx / len;
    const left = rooms.find((room) => pointNear(room, mx + nx * 0.2, mz + nz * 0.2));
    const right = rooms.find((room) => pointNear(room, mx - nx * 0.2, mz - nz * 0.2));
    if (left && right && left.id !== right.id) {
      plan.openings.push({ id: `d-${wall.id}`, type: "door", wallId: wall.id, t: 0.5, width: 0.82, height: 2.04, sill: 0 });
    }
  }
  if (!(plan.openings || []).some((op) => op.type === "door" && exteriorWall(plan, op.wallId))) {
    const box = bounds(plan.walls || []);
    const south = (plan.walls || []).find((wall) => Math.abs(wall.a[1] - wall.b[1]) < 0.02 && Math.abs(wall.a[1] - box.minZ) < 0.05 && Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]) > 1.2);
    if (south) plan.openings.push({ id: "d-entry", type: "door", wallId: south.id, t: 0.5, width: 0.92, height: 2.04, sill: 0 });
  }
}

function pointNear(room, x, z) {
  return pointInPoly([x, z], room.points || []);
}

function exteriorWall(plan, wallId) {
  const wall = (plan.walls || []).find((item) => item.id === wallId);
  if (!wall) return false;
  const box = bounds(plan.walls || []);
  const mx = (wall.a[0] + wall.b[0]) / 2;
  const mz = (wall.a[1] + wall.b[1]) / 2;
  return Math.abs(mx - box.minX) < 0.05 || Math.abs(mx - box.maxX) < 0.05 || Math.abs(mz - box.minZ) < 0.05 || Math.abs(mz - box.maxZ) < 0.05;
}

function layout(title, rooms, openPairs, roof, decks = []) {
  const plan = roomsToPlan(rooms, openPairs);
  plan.title = title;
  plan.decks = decks;
  return finishPlan(plan, roof);
}

function queenslander() {
  return layout(
    "Queenslander",
    [
      room("Verandah", 0, 10, 14, 2.5),
      room("Living", 0, 5.5, 7, 4.5),
      room("Kitchen", 7, 5.5, 7, 4.5),
      room("Hall", 5.5, 3, 3.5, 2.5),
      room("Bedroom 1", 0, 0, 4.5, 5.5),
      room("Bedroom 2", 4.5, 0, 4.5, 3),
      room("Bath", 4.5, 3, 4.5, 2.5),
      room("Bedroom 3", 9, 0, 5, 5.5),
    ],
    [
      ["Verandah", "Living"],
      ["Living", "Kitchen"],
      ["Living", "Hall"],
    ],
    { shape: "skillion", pitch: 12, eave: 0.6, gable: 0.3, high: "north", rainfall: 1600, fillWalls: true },
    [{ kind: "veranda", name: "Front verandah", x: 0, z: 12.5, w: 14, d: 2.4 }],
  );
}

function farmhouse() {
  return layout(
    "Modern Farmhouse",
    [
      room("Living", 0, 8, 10, 6),
      room("Kitchen", 10, 8, 6, 6),
      room("Dining", 0, 4, 6, 4),
      room("Hall", 6, 4, 4, 4),
      room("Laundry", 10, 4, 6, 4),
      room("Bedroom 1", 0, 0, 4, 4),
      room("Ensuite", 4, 0, 2.5, 4),
      room("Bedroom 2", 6.5, 0, 3.5, 4),
      room("Bedroom 3", 10, 0, 3, 4),
      room("Bedroom 4", 13, 0, 3, 4),
      room("Bath", 16, 0, 3, 4),
    ],
    [
      ["Living", "Kitchen"],
      ["Living", "Dining"],
      ["Dining", "Hall"],
      ["Bedroom 1", "Ensuite"],
    ],
    { shape: "gable", pitch: 28, eave: 0.45, gable: 0.3, high: "north", rainfall: 1200, fillWalls: true },
  );
}

function barndominium() {
  return layout(
    "Barndominium",
    [
      room("Workshop", 0, 0, 8, 10),
      room("Living", 8, 5, 8, 5),
      room("Kitchen", 8, 2.5, 4, 2.5),
      room("Bath", 12, 2.5, 2, 2.5),
      room("Ensuite", 14, 2.5, 2, 2.5),
      room("Bedroom 1", 8, 0, 4, 2.5),
      room("Bedroom 2", 12, 0, 4, 2.5),
    ],
    [
      ["Living", "Kitchen"],
      ["Workshop", "Living"],
    ],
    { shape: "gable", pitch: 18, eave: 0.4, gable: 0.25, high: "east", rainfall: 1000, fillWalls: true },
  );
}

function ranch() {
  return layout(
    "Ranch",
    [
      room("Living", 0, 4, 8, 5),
      room("Kitchen", 8, 4, 5, 5),
      room("Dining", 13, 4, 5, 5),
      room("Bedroom 1", 0, 0, 4.5, 4),
      room("Bath", 4.5, 0, 3, 4),
      room("Bedroom 2", 7.5, 0, 3.5, 4),
      room("Bedroom 3", 11, 0, 3.5, 4),
      room("Ensuite", 14.5, 0, 3.5, 4),
    ],
    [
      ["Living", "Kitchen"],
      ["Kitchen", "Dining"],
      ["Bedroom 1", "Bath"],
    ],
    { shape: "gable", pitch: 16, eave: 0.5, gable: 0.25, high: "north", rainfall: 900, fillWalls: true },
  );
}

function craftsman() {
  return layout(
    "Craftsman Bungalow",
    [
      room("Porch", 2, 8, 6, 2),
      room("Living", 0, 4, 6, 4),
      room("Kitchen", 6, 4, 4, 4),
      room("Bedroom 1", 0, 0, 3.5, 4),
      room("Bath", 3.5, 0, 2.5, 4),
      room("Bedroom 2", 6, 0, 2, 4),
      room("Bedroom 3", 8, 0, 2, 4),
    ],
    [
      ["Porch", "Living"],
      ["Living", "Kitchen"],
    ],
    { shape: "gable", pitch: 32, eave: 0.55, gable: 0.35, high: "north", rainfall: 1100, fillWalls: true },
  );
}

function pavilion() {
  return layout(
    "Contemporary Pavilion",
    [
      room("Living", 0, 5, 12, 6),
      room("Kitchen", 12, 5, 5, 6),
      room("Bedroom 1", 0, 0, 5, 5),
      room("Ensuite", 5, 0, 3, 5),
      room("Bedroom 2", 8, 0, 4.5, 5),
      room("Bedroom 3", 12.5, 0, 4.5, 2.5),
      room("Bath", 12.5, 2.5, 4.5, 2.5),
    ],
    [
      ["Living", "Kitchen"],
      ["Bedroom 1", "Ensuite"],
    ],
    { shape: "skillion", pitch: 8, eave: 0.8, gable: 0.4, high: "north", rainfall: 1000, fillWalls: false },
  );
}

function coastal() {
  return layout(
    "Coastal Cottage",
    [
      room("Living", 0, 4, 6, 4.5),
      room("Kitchen", 6, 4, 4, 4.5),
      room("Bedroom 1", 0, 0, 4, 4),
      room("Bath", 4, 0, 2.5, 4),
      room("Bedroom 2", 6.5, 0, 3.5, 4),
    ],
    [["Living", "Kitchen"]],
    { shape: "gable", pitch: 26, eave: 0.4, gable: 0.25, high: "north", rainfall: 1400, fillWalls: true },
    [{ kind: "deck", name: "Coast deck", x: 0, z: 8.5, w: 10, d: 2.2 }],
  );
}

function homestead() {
  return layout(
    "Country Homestead",
    [
      room("Living", 0, 8, 9, 6),
      room("Kitchen", 9, 8, 6, 6),
      room("Dining", 15, 8, 5, 6),
      room("Study", 0, 4, 4, 4),
      room("Hall", 4, 4, 8, 4),
      room("Laundry", 12, 4, 4, 4),
      room("Bath", 16, 4, 4, 4),
      room("Bedroom 1", 0, 0, 5, 4),
      room("Ensuite", 5, 0, 3, 4),
      room("Bedroom 2", 8, 0, 4, 4),
      room("Bedroom 3", 12, 0, 4, 4),
      room("Bedroom 4", 16, 0, 4, 4),
    ],
    [
      ["Living", "Kitchen"],
      ["Kitchen", "Dining"],
      ["Living", "Hall"],
      ["Bedroom 1", "Ensuite"],
    ],
    { shape: "gable", pitch: 24, eave: 0.5, gable: 0.3, high: "north", rainfall: 800, fillWalls: true },
  );
}

function cabin() {
  return layout(
    "Bush Cabin",
    [
      room("Living", 0, 2.5, 5, 3.5),
      room("Kitchen", 5, 2.5, 2.5, 3.5),
      room("Bedroom 1", 0, 0, 4.5, 2.5),
      room("Bath", 4.5, 0, 3, 2.5),
    ],
    [["Living", "Kitchen"]],
    { shape: "skillion", pitch: 14, eave: 0.35, gable: 0.2, high: "north", rainfall: 1200, fillWalls: true },
  );
}

function adu() {
  return layout(
    "ADU Studio",
    [
      room("Studio", 0, 2.25, 5, 3.5),
      room("Kitchen", 5, 2.25, 2.25, 3.5),
      room("Bath", 0, 0, 2.5, 2.25),
      room("Laundry", 2.5, 0, 2.25, 2.25),
      room("Entry", 4.75, 0, 2.5, 2.25),
    ],
    [
      ["Studio", "Kitchen"],
      ["Entry", "Studio"],
    ],
    { shape: "skillion", pitch: 10, eave: 0.3, gable: 0.2, high: "south", rainfall: 1000, fillWalls: true },
  );
}

function splitLevel() {
  return layout(
    "Narrow-Lot Split-Level",
    [
      room("Lower living", 0, 0, 7, 6),
      room("Lower kitchen", 0, 6, 7, 4),
      room("Hall", 0, 10, 2.5, 6),
      room("Upper bedroom 1", 2.5, 10, 4.5, 3),
      room("Upper bath", 2.5, 13, 4.5, 3),
      room("Upper bedroom 2", 0, 16, 3.5, 4),
      room("Upper bedroom 3", 3.5, 16, 3.5, 4),
      room("Upper ensuite", 0, 20, 7, 3),
    ],
    [
      ["Lower living", "Lower kitchen"],
      ["Lower kitchen", "Hall"],
    ],
    { shape: "skillion", pitch: 12, eave: 0.35, gable: 0.2, high: "north", rainfall: 1100, fillWalls: true },
  );
}

function courtyard() {
  return layout(
    "Courtyard U-Shape",
    [
      room("Bath", 0, 0, 4.5, 4),
      room("Bedroom 1", 0, 4, 4.5, 5),
      room("Ensuite", 0, 9, 4.5, 4),
      room("Living", 4.5, 0, 8, 4),
      room("Kitchen", 12.5, 0, 4.5, 4),
      room("Bedroom 2", 12.5, 4, 4.5, 5),
      room("Bedroom 3", 12.5, 9, 4.5, 4),
    ],
    [
      ["Living", "Kitchen"],
      ["Kitchen", "Bedroom 2"],
    ],
    { shape: "gable", pitch: 20, eave: 0.4, gable: 0.25, high: "north", rainfall: 1000, fillWalls: true },
  );
}

const HOUSES = [
  { id: "queenslander", name: "Queenslander", style: "queenslander", beds: 3, baths: 1, area: 140, detail: "3 bed · 1 bath · about 140 m²", build: queenslander },
  { id: "farmhouse", name: "Modern Farmhouse", style: "farmhouse", beds: 4, baths: 2, area: 210, detail: "4 bed · 2 bath · about 210 m²", build: farmhouse },
  { id: "barndominium", name: "Barndominium", style: "barndominium", beds: 2, baths: 2, area: 180, detail: "2 bed · 2 bath · workshop · about 180 m²", build: barndominium },
  { id: "ranch", name: "Ranch", style: "ranch", beds: 3, baths: 2, area: 150, detail: "3 bed · 2 bath · about 150 m²", build: ranch },
  { id: "craftsman", name: "Craftsman Bungalow", style: "craftsman", beds: 3, baths: 1, area: 110, detail: "3 bed · 1 bath · about 110 m²", build: craftsman },
  { id: "pavilion", name: "Contemporary Pavilion", style: "contemporary", beds: 3, baths: 2, area: 170, detail: "3 bed · 2 bath · about 170 m²", build: pavilion },
  { id: "coastal", name: "Coastal Cottage", style: "coastal", beds: 2, baths: 1, area: 80, detail: "2 bed · 1 bath · about 80 m²", build: coastal },
  { id: "homestead", name: "Country Homestead", style: "homestead", beds: 4, baths: 2, area: 230, detail: "4 bed · 2 bath · study · about 230 m²", build: homestead },
  { id: "cabin", name: "Bush Cabin", style: "cabin", beds: 1, baths: 1, area: 45, detail: "1 bed · 1 bath · about 45 m²", build: cabin },
  { id: "adu", name: "ADU Studio", style: "adu", beds: 0, baths: 1, area: 40, detail: "Studio · 1 bath · about 40 m²", build: adu },
  { id: "split-level", name: "Narrow-Lot Split-Level", style: "split-level", beds: 3, baths: 2, area: 140, detail: "3 bed · 2 bath · about 140 m²", build: splitLevel },
  { id: "courtyard", name: "Courtyard U-Shape", style: "courtyard", beds: 3, baths: 2, area: 190, detail: "3 bed · 2 bath · about 190 m²", build: courtyard },
];

function classicMeta(id) {
  const item = TEMPLATES[id];
  return {
    id: `classic-${id}`,
    name: item.name,
    style: "classic",
    beds: id === "fabshack" || id === "mccarrs" ? 1 : id === "castello" ? 1 : 3,
    baths: 1,
    area: id === "baseline" ? 54 : id === "hilltop" ? 80 : 60,
    detail: item.detail,
    classic: true,
    build: () => item.build(),
  };
}

export const GALLERY = [...HOUSES, ...TEMPLATE_ORDER.map(classicMeta)];

export function galleryById(id) {
  return GALLERY.find((item) => item.id === id) || null;
}

export function buildGalleryPlan(id) {
  const item = galleryById(id);
  if (!item) return null;
  const plan = item.build();
  plan.title = item.name;
  return plan;
}

export function filterGallery({ style = "", beds = "", baths = "", area = "", search = "" } = {}) {
  const q = String(search || "").trim().toLowerCase();
  return GALLERY.filter((item) => {
    if (style && item.style !== style) return false;
    if (beds !== "" && beds != null && Number(item.beds) !== Number(beds)) return false;
    if (baths !== "" && baths != null && Number(item.baths) !== Number(baths)) return false;
    if (area === "small" && item.area > 90) return false;
    if (area === "medium" && (item.area <= 90 || item.area > 160)) return false;
    if (area === "large" && item.area <= 160) return false;
    if (!q) return true;
    return `${item.name} ${item.detail} ${item.style}`.toLowerCase().includes(q);
  });
}

function spin(x, z, turns) {
  let px = x;
  let pz = z;
  for (let i = 0; i < ((turns % 4) + 4) % 4; i++) {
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
  return { x: Math.min(...xs), z: Math.min(...zs), w: Math.max(...xs) - Math.min(...xs), d: Math.max(...zs) - Math.min(...zs) };
}

export function rotateGalleryPlan(plan, turns = 0) {
  const n = ((Number(turns) % 4) + 4) % 4;
  if (!n || !plan) return plan;
  for (const wall of plan.walls || []) {
    wall.a = spin(wall.a[0], wall.a[1], n);
    wall.b = spin(wall.b[0], wall.b[1], n);
  }
  for (const label of plan.labels || []) if (label.at) label.at = spin(label.at[0], label.at[1], n);
  for (const deck of plan.decks || []) Object.assign(deck, spinBox(deck.x, deck.z, deck.w, deck.d, n));
  for (const floor of plan.floors || []) Object.assign(floor, spinBox(floor.x, floor.z, floor.w, floor.d, n));
  const pts = [];
  for (const wall of plan.walls || []) pts.push(wall.a, wall.b);
  if (!pts.length) return plan;
  const minX = Math.min(...pts.map((p) => p[0]));
  const minZ = Math.min(...pts.map((p) => p[1]));
  if (minX || minZ) {
    for (const wall of plan.walls || []) {
      wall.a = [wall.a[0] - minX, wall.a[1] - minZ];
      wall.b = [wall.b[0] - minX, wall.b[1] - minZ];
    }
    for (const label of plan.labels || []) if (label.at) label.at = [label.at[0] - minX, label.at[1] - minZ];
    for (const deck of plan.decks || []) {
      deck.x -= minX;
      deck.z -= minZ;
    }
  }
  return plan;
}

function clampClearance(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0.45;
  return Math.min(3, Math.max(0, n));
}

export function applyGalleryPlacement(current, templateId, opts = {}) {
  const built = buildGalleryPlan(templateId);
  if (!built) return null;
  rotateGalleryPlan(built, opts.turns || 0);
  const foundation = ["stumps", "piers", "slab", "skids"].includes(opts.foundation) ? opts.foundation : "stumps";
  const clearance = clampClearance(opts.clearance);
  const keepTerrain = opts.siteMode !== "blank";
  const site = keepTerrain && current?.site ? cloneSite(current.site) : defaultSite();
  site.foundation = foundation;
  site.clearance = clearance;
  const plan = {
    ...built,
    site: normalizeSite(site),
    furniture: [],
    fittings: [],
    cables: [],
    fixtures: [],
    pipes: [],
    equipment: [],
    basement: null,
    bunker: null,
    mep: { wetWalls: [], ducts: [], nodes: [] },
  };
  if (keepTerrain && current?.site) {
    plan.site = { ...cloneSite(current.site), foundation, clearance };
  }
  const box = bounds(plan.walls || []);
  plan.stumps = stampStumpHeights(postsForFoundation(box, plan.site), plan.site, plan);
  if (keepTerrain) seatFoundation(plan, { anchorTerrain: true });
  return plan;
}

export function galleryArea(plan) {
  return grossFloorArea(plan?.walls || []);
}
