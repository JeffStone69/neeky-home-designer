// Original house templates for the gallery. Metres, centreline rooms.
// Layouts are authored here. They are not copied from published plans.

import { DOOR_H, DOOR_W, WIN_H, WIN_SILL, WIN_W } from "./constants.js";
import { roomsToPlan } from "./generate.js";
import { bounds, grossFloorArea, normalizePlan, pointInPoly, uid } from "./geom.js";
import { cloneRoof, defaultRoof } from "./roof.js";
import { cloneSite, defaultSite, normalizeSite, postsForFoundation, stampStumpHeights } from "./site.js";
import { TEMPLATES, TEMPLATE_ORDER } from "./templates.js";
import { seatFoundation } from "./place.js";

export const GALLERY_STYLES = [
  ["queenslander", "Queenslander"],
  ["farmhouse", "Farmhouse"],
  ["barndominium", "Barndominium"],
  ["ranch", "Ranch"],
  ["craftsman", "Craftsman"],
  ["contemporary", "Contemporary"],
  ["coastal", "Coastal"],
  ["homestead", "Homestead"],
  ["cabin", "Cabin"],
  ["adu", "ADU"],
  ["split-level", "Split-level"],
  ["courtyard", "Courtyard"],
  ["classic", "NHD classic"],
];

export const FOUNDATION_LABELS = [
  ["stumps", "Stumps"],
  ["piers", "Piers"],
  ["slab", "Slab"],
  ["skids", "Skids"],
];

const SIDE_ORDER = ["north", "east", "south", "west"];

function room(name, x, z, w, h) {
  return { name, x, z, w, h };
}

function coverFor(name) {
  if (/bath|ensuite|laundry|wc/i.test(name)) return "tiles";
  if (/bed/i.test(name)) return "carpet";
  if (/workshop|garage/i.test(name)) return "concrete";
  return "timber";
}

function habitable(name) {
  return /living|kitchen|dining|bed|study|studio|lounge/i.test(name || "");
}

function wallLen(wall) {
  return Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
}

function wallMid(wall) {
  return [(wall.a[0] + wall.b[0]) / 2, (wall.a[1] + wall.b[1]) / 2];
}

function roomsOnWall(plan, wall) {
  const len = wallLen(wall);
  if (len < 0.2) return [];
  const [mx, mz] = wallMid(wall);
  const nx = -(wall.b[1] - wall.a[1]) / len;
  const nz = (wall.b[0] - wall.a[0]) / len;
  return (plan.rooms || []).filter(
    (room) => pointInPoly([mx + nx * 0.25, mz + nz * 0.25], room.points || []) || pointInPoly([mx - nx * 0.25, mz - nz * 0.25], room.points || []),
  );
}

function addDoor(plan, wall, width = DOOR_W) {
  if ((plan.openings || []).some((op) => op.wallId === wall.id && op.type === "door")) return;
  plan.openings = plan.openings || [];
  plan.openings.push({
    id: uid("d"),
    type: "door",
    wallId: wall.id,
    t: 0.5,
    width: Math.min(width, Math.max(0.7, wallLen(wall) - 0.2)),
    height: DOOR_H,
    sill: 0,
  });
}

function addWindow(plan, wall) {
  if ((plan.openings || []).some((op) => op.wallId === wall.id && op.type === "window")) return;
  const len = wallLen(wall);
  if (len < 1.6) return;
  const hasDoor = (plan.openings || []).some((op) => op.wallId === wall.id && op.type === "door");
  plan.openings = plan.openings || [];
  plan.openings.push({
    id: uid("win"),
    type: "window",
    wallId: wall.id,
    t: hasDoor ? 0.22 : 0.5,
    width: Math.min(WIN_W, len - (hasDoor ? 1.3 : 0.4)),
    height: WIN_H,
    sill: WIN_SILL,
  });
}

function pairKey(a, b) {
  return [a, b].sort().join("|");
}

function wallOnSide(wall, box, side) {
  const [mx, mz] = wallMid(wall);
  if (side === "north") return Math.abs(mz - box.maxZ) < 0.05;
  if (side === "south") return Math.abs(mz - box.minZ) < 0.05;
  if (side === "east") return Math.abs(mx - box.maxX) < 0.05;
  if (side === "west") return Math.abs(mx - box.minX) < 0.05;
  return false;
}

function circulate(plan, spec = {}) {
  plan.openings = [];
  const wanted = new Set((spec.doors || []).map(([a, b]) => pairKey(a, b)));
  const best = new Map();
  for (const wall of plan.walls || []) {
    const rooms = roomsOnWall(plan, wall);
    if (rooms.length !== 2) continue;
    const key = pairKey(rooms[0].name, rooms[1].name);
    if (!wanted.has(key)) continue;
    const prev = best.get(key);
    if (!prev || wallLen(wall) > wallLen(prev.wall)) best.set(key, { wall, rooms });
  }
  for (const { wall, rooms } of best.values()) {
    const live = rooms.every((room) => /living|kitchen|dining|studio/i.test(room.name));
    addDoor(plan, wall, live ? 2.2 : DOOR_W);
  }
  const box = bounds(plan.walls || []);
  const entry = spec.entry;
  if (box && entry) {
    const wall = (plan.walls || []).find((item) => {
      const rooms = roomsOnWall(plan, item);
      return rooms.length === 1 && rooms[0].name === entry.room && wallOnSide(item, box, entry.side) && wallLen(item) > 1.4;
    });
    if (wall) addDoor(plan, wall, 0.92);
  }
  for (const wall of plan.walls || []) {
    const rooms = roomsOnWall(plan, wall);
    if (rooms.length !== 1 || !habitable(rooms[0].name)) continue;
    addWindow(plan, wall);
  }
}

function finishHouse(plan, roof, spec) {
  const norm = normalizePlan(plan);
  circulate(norm, spec);
  const labels = (norm.rooms || []).map((room) => ({ name: room.name, at: insidePoint(room), cover: coverFor(room.name) }));
  return {
    ...norm,
    labels,
    title: plan.title,
    roof: cloneRoof(roof || defaultRoof()),
    decks: plan.decks || [],
    floors: [],
    furniture: [],
    fittings: [],
    cables: [],
    fixtures: [],
    pipes: [],
    equipment: [],
  };
}

function layout(title, rooms, roof, decks = [], spec = {}) {
  const open = spec.openHalls ? [["Hall", "Hall"]] : [];
  const plan = roomsToPlan(rooms, open);
  plan.title = title;
  plan.decks = decks.map((deck) => ({ ...deck, id: deck.id || uid("deck") }));
  plan.openings = [];
  return finishHouse(plan, roof, spec);
}

function queenslander() {
  return layout(
    "Queenslander",
    [
      room("Living", 0, 6.2, 6.5, 4.8),
      room("Kitchen", 6.5, 6.2, 6, 4.8),
      room("Bedroom 1", 0, 0, 4, 6.2),
      room("Hall", 4, 0, 1.4, 6.2),
      room("Bedroom 2", 5.4, 0, 3.3, 2.7),
      room("Bath", 5.4, 2.7, 3.3, 2),
      room("Hall", 5.4, 4.7, 7.1, 1.5),
      room("Bedroom 3", 8.7, 0, 3.8, 4.7),
    ],
    { shape: "gable", pitch: 25, eave: 0.6, gable: 0.3, high: "north", rainfall: 1600, fillWalls: true },
    [{ kind: "veranda", name: "Front verandah", x: 0, z: 11, w: 12.5, d: 2.4 }],
    {
      openHalls: true,
      entry: { room: "Living", side: "north" },
      doors: [
        ["Hall", "Living"],
        ["Living", "Kitchen"],
        ["Hall", "Bedroom 1"],
        ["Hall", "Bedroom 2"],
        ["Hall", "Bedroom 3"],
        ["Hall", "Bath"],
      ],
    },
  );
}

function farmhouse() {
  return layout(
    "Modern Farmhouse",
    [
      room("Bedroom 1", 0, 0, 4, 4),
      room("Ensuite", 4, 0, 2.5, 4),
      room("Bedroom 2", 6.5, 0, 3, 4),
      room("Bedroom 3", 9.5, 0, 3, 4),
      room("Bedroom 4", 12.5, 0, 3, 4),
      room("Hall", 0, 4, 15.5, 1.75),
      room("Living", 0, 5.75, 8, 7.25),
      room("Kitchen", 8, 5.75, 3.5, 3.75),
      room("Dining", 8, 9.5, 3.5, 3.5),
      room("Laundry", 11.5, 9.5, 4, 3.5),
      room("Bath", 11.5, 5.75, 4, 3.75),
    ],
    { shape: "gable", pitch: 28, eave: 0.45, gable: 0.3, high: "north", rainfall: 1200, fillWalls: true },
    [],
    {
      entry: { room: "Living", side: "north" },
      doors: [
        ["Hall", "Bedroom 1"],
        ["Hall", "Bedroom 2"],
        ["Hall", "Bedroom 3"],
        ["Hall", "Bedroom 4"],
        ["Bedroom 1", "Ensuite"],
        ["Hall", "Bath"],
        ["Dining", "Laundry"],
        ["Hall", "Living"],
        ["Hall", "Kitchen"],
        ["Living", "Kitchen"],
        ["Kitchen", "Dining"],
        ["Living", "Dining"],
      ],
    },
  );
}

function barndominium() {
  return layout(
    "Barndominium",
    [
      room("Workshop", 0, 0, 7, 11),
      room("Bedroom 1", 7, 0, 4, 4.75),
      room("Ensuite", 11, 0, 2.25, 2.4),
      room("Bath", 11, 2.4, 2.25, 2.35),
      room("Bedroom 2", 13.25, 0, 2.75, 4.75),
      room("Hall", 7, 4.75, 9, 1.5),
      room("Kitchen", 7, 6.25, 4.5, 4.75),
      room("Living", 11.5, 6.25, 4.5, 4.75),
    ],
    { shape: "gable", pitch: 18, eave: 0.4, gable: 0.25, high: "east", rainfall: 1000, fillWalls: true },
    [],
    {
      entry: { room: "Living", side: "north" },
      doors: [
        ["Hall", "Bedroom 1"],
        ["Hall", "Bedroom 2"],
        ["Bedroom 1", "Ensuite"],
        ["Hall", "Bath"],
        ["Hall", "Kitchen"],
        ["Hall", "Living"],
        ["Living", "Kitchen"],
        ["Hall", "Workshop"],
      ],
    },
  );
}

function ranch() {
  return layout(
    "Ranch",
    [
      room("Bedroom 1", 0, 0, 4, 3.5),
      room("Ensuite", 4, 0, 2.5, 3.5),
      room("Bath", 6.5, 0, 2.25, 3.5),
      room("Bedroom 2", 8.75, 0, 2.75, 3.5),
      room("Bedroom 3", 11.5, 0, 2.75, 3.5),
      room("Hall", 0, 3.5, 14.25, 1.5),
      room("Living", 0, 5, 7, 5.5),
      room("Kitchen", 7, 5, 3.5, 5.5),
      room("Dining", 10.5, 5, 3.75, 5.5),
    ],
    { shape: "gable", pitch: 16, eave: 0.5, gable: 0.25, high: "north", rainfall: 900, fillWalls: true },
    [],
    {
      entry: { room: "Living", side: "north" },
      doors: [
        ["Hall", "Bedroom 1"],
        ["Hall", "Bedroom 2"],
        ["Hall", "Bedroom 3"],
        ["Bedroom 1", "Ensuite"],
        ["Hall", "Bath"],
        ["Hall", "Living"],
        ["Hall", "Kitchen"],
        ["Hall", "Dining"],
        ["Living", "Kitchen"],
        ["Kitchen", "Dining"],
      ],
    },
  );
}

function craftsman() {
  return layout(
    "Craftsman Bungalow",
    [
      room("Bedroom 1", 0, 0, 3, 4),
      room("Bedroom 2", 3, 0, 3, 4),
      room("Bath", 6, 0, 2.25, 4),
      room("Bedroom 3", 8.25, 0, 2.75, 4),
      room("Hall", 0, 4, 11, 1.5),
      room("Living", 0, 5.5, 6.5, 4.5),
      room("Kitchen", 6.5, 5.5, 4.5, 4.5),
    ],
    { shape: "gable", pitch: 32, eave: 0.55, gable: 0.35, high: "north", rainfall: 1100, fillWalls: true },
    [{ kind: "veranda", name: "Front porch", x: 0.4, z: 10, w: 5.6, d: 2.2 }],
    {
      entry: { room: "Living", side: "north" },
      doors: [
        ["Hall", "Bedroom 1"],
        ["Hall", "Bedroom 2"],
        ["Hall", "Bedroom 3"],
        ["Hall", "Bath"],
        ["Hall", "Living"],
        ["Hall", "Kitchen"],
        ["Living", "Kitchen"],
      ],
    },
  );
}

function pavilion() {
  return layout(
    "Contemporary Pavilion",
    [
      room("Bedroom 1", 0, 0, 3.5, 4.25),
      room("Ensuite", 3.5, 0, 2.25, 4.25),
      room("Bedroom 2", 5.75, 0, 3.25, 4.25),
      room("Bedroom 3", 9, 0, 3.25, 4.25),
      room("Bath", 12.25, 0, 2.25, 4.25),
      room("Hall", 0, 4.25, 14.5, 1.5),
      room("Living", 0, 5.75, 9.5, 5.75),
      room("Kitchen", 9.5, 5.75, 5, 5.75),
    ],
    { shape: "skillion", pitch: 8, eave: 0.8, gable: 0.4, high: "north", rainfall: 1000, fillWalls: true },
    [],
    {
      entry: { room: "Living", side: "north" },
      doors: [
        ["Hall", "Bedroom 1"],
        ["Hall", "Bedroom 2"],
        ["Hall", "Bedroom 3"],
        ["Bedroom 1", "Ensuite"],
        ["Hall", "Bath"],
        ["Hall", "Living"],
        ["Hall", "Kitchen"],
        ["Living", "Kitchen"],
      ],
    },
  );
}

function coastal() {
  return layout(
    "Coastal Cottage",
    [
      room("Bedroom 1", 0, 0, 3.5, 3),
      room("Bath", 3.5, 0, 2.25, 3),
      room("Bedroom 2", 5.75, 0, 3.25, 3),
      room("Hall", 0, 3, 9, 1.25),
      room("Living", 0, 4.25, 5.5, 4.25),
      room("Kitchen", 5.5, 4.25, 3.5, 4.25),
    ],
    { shape: "gable", pitch: 26, eave: 0.4, gable: 0.25, high: "north", rainfall: 1400, fillWalls: true },
    [{ kind: "deck", name: "Coast deck", x: 0, z: 8.5, w: 9, d: 2.2 }],
    {
      entry: { room: "Living", side: "north" },
      doors: [
        ["Hall", "Bedroom 1"],
        ["Hall", "Bedroom 2"],
        ["Hall", "Bath"],
        ["Hall", "Living"],
        ["Hall", "Kitchen"],
        ["Living", "Kitchen"],
      ],
    },
  );
}

function homestead() {
  return layout(
    "Country Homestead",
    [
      room("Bedroom 1", 0, 0, 4, 3.5),
      room("Ensuite", 4, 0, 2.5, 3.5),
      room("Bedroom 2", 6.5, 0, 3.75, 3.5),
      room("Bedroom 3", 10.25, 0, 3.75, 3.5),
      room("Bedroom 4", 14, 0, 4, 3.5),
      room("Hall", 0, 3.5, 18, 1.75),
      room("Living", 0, 5.25, 9, 8),
      room("Kitchen", 9, 5.25, 4.5, 8),
      room("Dining", 13.5, 5.25, 4.5, 4),
      room("Study", 13.5, 9.25, 4.5, 2),
      room("Laundry", 13.5, 11.25, 2.25, 2),
      room("Bath", 15.75, 11.25, 2.25, 2),
    ],
    { shape: "gable", pitch: 24, eave: 0.5, gable: 0.3, high: "north", rainfall: 800, fillWalls: true },
    [],
    {
      entry: { room: "Living", side: "north" },
      doors: [
        ["Hall", "Bedroom 1"],
        ["Hall", "Bedroom 2"],
        ["Hall", "Bedroom 3"],
        ["Hall", "Bedroom 4"],
        ["Bedroom 1", "Ensuite"],
        ["Hall", "Living"],
        ["Hall", "Kitchen"],
        ["Hall", "Dining"],
        ["Living", "Kitchen"],
        ["Kitchen", "Dining"],
        ["Dining", "Study"],
        ["Study", "Laundry"],
        ["Study", "Bath"],
      ],
    },
  );
}

function cabin() {
  return layout(
    "Bush Cabin",
    [
      room("Bedroom 1", 0, 0, 4.25, 3),
      room("Bath", 4.25, 0, 2.75, 3),
      room("Living", 0, 3, 4.5, 3),
      room("Kitchen", 4.5, 3, 2.5, 3),
    ],
    { shape: "skillion", pitch: 14, eave: 0.35, gable: 0.2, high: "north", rainfall: 1200, fillWalls: true },
    [],
    {
      entry: { room: "Living", side: "north" },
      doors: [
        ["Living", "Kitchen"],
        ["Living", "Bedroom 1"],
        ["Living", "Bath"],
      ],
    },
  );
}

function adu() {
  return layout(
    "ADU Studio",
    [
      room("Bath", 0, 0, 2.5, 2.25),
      room("Entry", 2.5, 0, 2.25, 2.25),
      room("Kitchen", 4.75, 0, 2.25, 2.25),
      room("Studio", 0, 2.25, 7, 3.25),
    ],
    { shape: "skillion", pitch: 10, eave: 0.3, gable: 0.2, high: "south", rainfall: 1000, fillWalls: true },
    [],
    {
      entry: { room: "Entry", side: "south" },
      doors: [
        ["Entry", "Studio"],
        ["Entry", "Bath"],
        ["Entry", "Kitchen"],
        ["Studio", "Kitchen"],
      ],
    },
  );
}

function splitLevel() {
  return layout(
    "Narrow-Lot Split-Level",
    [
      room("Living", 0, 0, 7.5, 5.5),
      room("Kitchen", 0, 5.5, 7.5, 3.5),
      room("Hall", 0, 9, 1.5, 5.5),
      room("Bedroom 1", 1.5, 9, 3.5, 3.25),
      room("Ensuite", 5, 9, 2.5, 3.25),
      room("Bath", 1.5, 12.25, 3.25, 2.25),
      room("Hall", 4.75, 12.25, 2.75, 2.25),
      room("Hall", 0, 14.5, 7.5, 1.25),
      room("Bedroom 2", 0, 15.75, 3.75, 2.75),
      room("Bedroom 3", 3.75, 15.75, 3.75, 2.75),
    ],
    { shape: "skillion", pitch: 12, eave: 0.35, gable: 0.2, high: "north", rainfall: 1100, fillWalls: true },
    [],
    {
      openHalls: true,
      entry: { room: "Living", side: "south" },
      doors: [
        ["Living", "Kitchen"],
        ["Kitchen", "Hall"],
        ["Hall", "Bedroom 1"],
        ["Bedroom 1", "Ensuite"],
        ["Hall", "Bath"],
        ["Hall", "Bedroom 2"],
        ["Hall", "Bedroom 3"],
      ],
    },
  );
}

function courtyard() {
  return layout(
    "Courtyard U-Shape",
    [
      room("Living", 0, 0, 9, 5),
      room("Kitchen", 9, 0, 6.5, 5),
      room("Hall", 0, 5, 15.5, 1.25),
      room("Hall", 4.5, 6.25, 1.25, 8.5),
      room("Bedroom 1", 0, 6.25, 4.5, 3.5),
      room("Ensuite", 0, 9.75, 4.5, 2.75),
      room("Bedroom 3", 0, 12.5, 4.5, 3.25),
      room("Hall", 9.75, 6.25, 1.25, 6.75),
      room("Bath", 11, 6.25, 4.5, 3),
      room("Bedroom 2", 11, 9.25, 4.5, 3.75),
    ],
    { shape: "gable", pitch: 20, eave: 0.4, gable: 0.25, high: "north", rainfall: 1000, fillWalls: true },
    [],
    {
      openHalls: true,
      entry: { room: "Living", side: "south" },
      doors: [
        ["Living", "Kitchen"],
        ["Living", "Hall"],
        ["Kitchen", "Hall"],
        ["Hall", "Bedroom 1"],
        ["Bedroom 1", "Ensuite"],
        ["Hall", "Bedroom 2"],
        ["Hall", "Bedroom 3"],
        ["Hall", "Bath"],
      ],
    },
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
  const plan = normalizePlan(item.build());
  const names = (plan.rooms || []).map((room) => room.name);
  const beds = names.filter((name) => /bed/i.test(name)).length;
  const baths = names.filter((name) => /bath|ensuite/i.test(name)).length;
  const area = Math.round(grossFloorArea(plan.walls || []));
  return {
    id: `classic-${id}`,
    name: item.name,
    style: "classic",
    beds,
    baths,
    area,
    detail: /m²/.test(item.detail) ? item.detail : `${item.detail} · ${area} m²`,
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

export function syncGalleryPick(pick, filter) {
  const items = filterGallery(filter);
  if (items.some((item) => item.id === pick)) return pick;
  return items[0]?.id || "";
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

function rotateSide(side, turns) {
  const i = SIDE_ORDER.indexOf(side);
  if (i < 0) return side;
  return SIDE_ORDER[(i + turns) % 4];
}

export function shiftPlan(plan, dx, dz) {
  const seen = new Map();
  const move = (p) => {
    if (!p) return p;
    if (seen.has(p)) return seen.get(p);
    const next = [Math.round((p[0] + dx) * 1000) / 1000, Math.round((p[1] + dz) * 1000) / 1000];
    seen.set(p, next);
    return next;
  };
  for (const wall of plan.walls || []) {
    wall.a = move(wall.a);
    wall.b = move(wall.b);
  }
  for (const label of plan.labels || []) if (label.at) label.at = move(label.at);
  for (const room of plan.rooms || []) {
    if (room.labelAt) room.labelAt = move(room.labelAt);
    if (room.centroid) room.centroid = move(room.centroid);
    if (room.points) room.points = room.points.map((p) => move(p));
  }
  for (const item of [...(plan.furniture || []), ...(plan.fittings || []), ...(plan.fixtures || []), ...(plan.equipment || []), ...(plan.stumps || []), ...(plan.steps || [])]) {
    item.x += dx;
    item.z += dz;
  }
  for (const deck of [...(plan.decks || []), ...(plan.floors || [])]) {
    deck.x += dx;
    deck.z += dz;
  }
  for (const seg of [...(plan.cables || []), ...(plan.pipes || []), ...(plan.mep?.wetWalls || []), ...(plan.mep?.ducts || [])]) {
    if (seg.a) seg.a = move(seg.a);
    if (seg.b) seg.b = move(seg.b);
  }
  for (const node of plan.mep?.nodes || []) {
    node.x += dx;
    node.z += dz;
  }
}

export function rotateGalleryPlan(plan, turns = 0) {
  const n = ((Number(turns) % 4) + 4) % 4;
  if (!n || !plan) return plan;
  const ang = -n * (Math.PI / 2);
  for (const wall of plan.walls || []) {
    wall.a = spin(wall.a[0], wall.a[1], n);
    wall.b = spin(wall.b[0], wall.b[1], n);
  }
  for (const label of plan.labels || []) if (label.at) label.at = spin(label.at[0], label.at[1], n);
  for (const item of [...(plan.furniture || []), ...(plan.fittings || []), ...(plan.fixtures || []), ...(plan.stumps || [])]) {
    const p = spin(item.x, item.z, n);
    item.x = p[0];
    item.z = p[1];
    if (item.rot != null) item.rot = (item.rot || 0) + ang;
  }
  for (const step of plan.steps || []) {
    const p = spin(step.x, step.z, n);
    step.x = p[0];
    step.z = p[1];
    step.rot = (step.rot || 0) + ang;
  }
  for (const deck of plan.decks || []) Object.assign(deck, spinBox(deck.x, deck.z, deck.w, deck.d, n));
  for (const floor of plan.floors || []) Object.assign(floor, spinBox(floor.x, floor.z, floor.w, floor.d, n));
  for (const item of plan.equipment || []) Object.assign(item, spinBox(item.x, item.z, item.w || 0, item.d || 0, n));
  for (const seg of [...(plan.cables || []), ...(plan.pipes || []), ...(plan.mep?.wetWalls || []), ...(plan.mep?.ducts || [])]) {
    if (seg.a) seg.a = spin(seg.a[0], seg.a[1], n);
    if (seg.b) seg.b = spin(seg.b[0], seg.b[1], n);
  }
  for (const node of plan.mep?.nodes || []) {
    const p = spin(node.x, node.z, n);
    node.x = p[0];
    node.z = p[1];
  }
  if (plan.roof) plan.roof = cloneRoof({ ...plan.roof, high: rotateSide(plan.roof.high, n) });
  const box = bounds(plan.walls || []);
  if (box && (box.minX || box.minZ)) shiftPlan(plan, -box.minX, -box.minZ);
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
  if (keepTerrain && current?.walls?.length) {
    const prev = bounds(current.walls);
    const next = bounds(built.walls || []);
    if (prev && next) {
      const dx = (prev.minX + prev.maxX) / 2 - (next.minX + next.maxX) / 2;
      const dz = (prev.minZ + prev.maxZ) / 2 - (next.minZ + next.maxZ) / 2;
      shiftPlan(built, dx, dz);
    }
  }
  const plan = {
    ...built,
    furniture: (built.furniture || []).map((item) => ({ ...item })),
    fittings: (built.fittings || []).map((item) => ({ ...item })),
    cables: (built.cables || []).map((item) => ({ ...item, a: [...item.a], b: [...item.b] })),
    fixtures: (built.fixtures || []).map((item) => ({ ...item })),
    pipes: (built.pipes || []).map((item) => ({ ...item, a: [...item.a], b: [...item.b] })),
    equipment: (built.equipment || []).map((item) => ({ ...item })),
    basement: null,
    bunker: null,
  };
  if (keepTerrain && current?.site) plan.site = { ...cloneSite(current.site), foundation, clearance };
  else plan.site = normalizeSite({ ...defaultSite(), foundation, clearance });
  const box = bounds(plan.walls || []);
  plan.stumps = stampStumpHeights(postsForFoundation(box, plan.site), plan.site, plan);
  if (keepTerrain) seatFoundation(plan, { anchorTerrain: true });
  return plan;
}

export function galleryArea(plan) {
  return grossFloorArea(plan?.walls || []);
}

function edgeDistance(p, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / len2));
    best = Math.min(best, Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dz * t)));
  }
  return best;
}

function insidePoint(room) {
  const pts = room.points || [];
  if (!pts.length) return [0, 0];
  const xs = pts.map((p) => p[0]);
  const zs = pts.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);
  let best = room.centroid && pointInPoly(room.centroid, pts) ? room.centroid : null;
  let bestD = best ? edgeDistance(best, pts) : -1;
  for (let i = 1; i < 10; i++) {
    for (let j = 1; j < 10; j++) {
      const p = [minX + ((maxX - minX) * i) / 10, minZ + ((maxZ - minZ) * j) / 10];
      if (!pointInPoly(p, pts)) continue;
      const d = edgeDistance(p, pts);
      if (d > bestD) {
        best = p;
        bestD = d;
      }
    }
  }
  return best || pts[0];
}

function roomAnchor(plan, room) {
  const label = (plan.labels || []).find((item) => item.name === room.name && pointInPoly(item.at, room.points || []));
  if (label) return label.at;
  return insidePoint(room);
}

export function roomsOverlap(plan) {
  const rooms = plan.rooms || [];
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      const a = rooms[i];
      const b = rooms[j];
      if (!a.points?.length || !b.points?.length) continue;
      const ac = roomAnchor(plan, a);
      const bc = roomAnchor(plan, b);
      if (ac && pointInPoly(ac, b.points)) return true;
      if (bc && pointInPoly(bc, a.points)) return true;
    }
  }
  return false;
}

export function unreachableRooms(plan) {
  const rooms = plan.rooms || [];
  if (!rooms.length) return [];
  const links = new Map(rooms.map((room) => [room.id, new Set()]));
  for (const op of plan.openings || []) {
    if (op.type !== "door") continue;
    const wall = (plan.walls || []).find((item) => item.id === op.wallId);
    if (!wall) continue;
    const touching = roomsOnWall(plan, wall);
    if (touching.length === 2) {
      links.get(touching[0].id)?.add(touching[1].id);
      links.get(touching[1].id)?.add(touching[0].id);
    }
  }
  const start = rooms.find((room) => /living|studio|entry|hall/i.test(room.name)) || rooms[0];
  const seen = new Set([start.id]);
  const queue = [start.id];
  while (queue.length) {
    const id = queue.pop();
    for (const next of links.get(id) || []) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return rooms.filter((room) => !seen.has(room.id)).map((room) => room.name);
}
