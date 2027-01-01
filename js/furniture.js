import { SMART_MOUNT_H } from "./au-standards.js";
import { COLORS, SNAP, SNAP_FINE, WALL_HEIGHT, WALL_THICK } from "./constants.js";
import { clamp, dist, insetArea, nearestWall, pointInPoly, snapPt, uid, wallLen } from "./geom.js";

export const FURN_CATS = [
  { id: "living", label: "Living & Media" },
  { id: "kitchen", label: "Kitchen & Dining" },
  { id: "bedroom", label: "Bedroom" },
  { id: "bathroom", label: "Bathroom" },
  { id: "laundry", label: "Laundry & Utility" },
  { id: "office", label: "Home Office" },
  { id: "entry", label: "Entryway & Storage" },
  { id: "outdoor", label: "Outdoor & Patio" },
  { id: "garage", label: "Garage & Workshop" },
  { id: "smart", label: "Smart Home Devices" },
  { id: "hvac", label: "HVAC & Ventilation" },
];

function piece(w, d, h, label, category, form, extra = {}) {
  return { w, d, h, label, category, form, ...extra };
}

export const FURN = {
  sofa: piece(2.2, 0.9, 0.74, "Sofa", "living", "sofa"),
  sectional: piece(2.6, 1.8, 0.74, "Sectional", "living", "sectional"),
  armchair: piece(0.85, 0.85, 0.78, "Armchair", "living", "seat"),
  recliner: piece(0.9, 0.95, 1.02, "Recliner", "living", "seat"),
  coffee: piece(1.1, 0.6, 0.42, "Coffee table", "living", "table"),
  side: piece(0.45, 0.45, 0.55, "Side table", "living", "table"),
  tvstand: piece(1.6, 0.42, 0.5, "TV console", "living", "cabinet"),
  bookshelf: piece(0.9, 0.32, 1.8, "Bookshelf", "living", "cabinet"),
  lamp: piece(0.4, 0.4, 1.55, "Floor lamp", "living", "lamp", { round: true, min: 0.2 }),
  rug: piece(2.0, 1.4, 0.02, "Rug", "living", "rug", { minH: 0.01 }),
  fireplace: piece(1.4, 0.4, 1.1, "Fireplace", "living", "fire"),
  table: piece(1.4, 0.8, 0.75, "Table", "kitchen", "table"),
  bench: piece(2.4, 0.6, 0.92, "Bench", "kitchen", "bench"),
  chair: piece(0.45, 0.5, 0.9, "Dining chair", "kitchen", "seat"),
  island: piece(1.8, 0.9, 0.92, "Kitchen island", "kitchen", "bench"),
  stool: piece(0.4, 0.4, 0.75, "Bar stool", "kitchen", "stool", { round: true, min: 0.25 }),
  fridge: piece(0.7, 0.7, 1.8, "Fridge", "kitchen", "appliance"),
  oven: piece(0.6, 0.6, 0.9, "Oven", "kitchen", "appliance"),
  cooktop: piece(0.6, 0.52, 0.05, "Cooktop", "kitchen", "appliance", { min: 0.3, minH: 0.02 }),
  rangehood: piece(0.6, 0.5, 0.4, "Rangehood", "kitchen", "appliance", { elev: 1.5, min: 0.3, minH: 0.15 }),
  dishwasher: piece(0.6, 0.6, 0.85, "Dishwasher", "kitchen", "appliance"),
  sink: piece(0.8, 0.5, 0.9, "Kitchen sink", "kitchen", "sanitary"),
  microwave: piece(0.5, 0.4, 0.3, "Microwave", "kitchen", "appliance", { min: 0.2 }),
  pantry: piece(0.6, 0.6, 2.1, "Pantry", "kitchen", "cabinet"),
  bed: piece(2.0, 1.6, 0.8, "Bed", "bedroom", "bed"),
  king: piece(2.03, 1.83, 0.8, "King bed", "bedroom", "bed"),
  queen: piece(2.03, 1.53, 0.8, "Queen bed", "bedroom", "bed"),
  single: piece(1.9, 0.92, 0.8, "Single bed", "bedroom", "bed"),
  bunk: piece(1.9, 0.92, 1.7, "Bunk bed", "bedroom", "bunk"),
  nightstand: piece(0.45, 0.4, 0.55, "Nightstand", "bedroom", "cabinet"),
  robe: piece(1.8, 0.6, 2.1, "Robe", "bedroom", "robe"),
  dresser: piece(1.2, 0.5, 0.8, "Dresser", "bedroom", "cabinet"),
  vanitydesk: piece(1.0, 0.45, 0.76, "Vanity desk", "bedroom", "table"),
  shower: piece(0.9, 0.9, 2.0, "Shower", "bathroom", "sanitary"),
  tub: piece(1.7, 0.75, 0.58, "Bathtub", "bathroom", "tub"),
  wc: piece(0.4, 0.7, 0.71, "WC", "bathroom", "wc"),
  basin: piece(0.8, 0.48, 0.85, "Vanity basin", "bathroom", "sanitary"),
  towel: piece(0.5, 0.12, 0.8, "Towel rail", "bathroom", "wall", { elev: 0.9, min: 0.08, minH: 0.2 }),
  linen: piece(0.6, 0.4, 1.8, "Linen cabinet", "bathroom", "cabinet"),
  washer: piece(0.6, 0.6, 0.85, "Washer", "laundry", "appliance"),
  dryer: piece(0.6, 0.6, 0.85, "Dryer", "laundry", "appliance"),
  laundry: piece(0.55, 0.45, 0.9, "Laundry tub", "laundry", "sanitary"),
  shelf: piece(0.9, 0.4, 1.8, "Utility shelf", "laundry", "cabinet"),
  hwu: piece(0.55, 0.55, 1.6, "Hot water", "laundry", "appliance"),
  desk: piece(1.4, 0.7, 0.75, "Desk", "office", "table"),
  standdesk: piece(1.4, 0.7, 1.1, "Standing desk", "office", "table"),
  officechair: piece(0.65, 0.65, 1.05, "Office chair", "office", "seat"),
  filing: piece(0.47, 0.62, 0.72, "Filing cabinet", "office", "cabinet"),
  monitor: piece(0.6, 0.2, 0.45, "Monitor", "office", "screen", { min: 0.15 }),
  printer: piece(0.5, 0.4, 0.7, "Printer stand", "office", "cabinet"),
  console: piece(1.1, 0.35, 0.8, "Entry console", "entry", "cabinet"),
  shoes: piece(0.8, 0.35, 0.5, "Shoe bench", "entry", "cabinet"),
  coat: piece(0.4, 0.4, 1.75, "Coat stand", "entry", "coat", { round: true, min: 0.2 }),
  ottoman: piece(0.6, 0.6, 0.42, "Ottoman", "entry", "seat"),
  plant: piece(0.45, 0.45, 0.45, "Plant", "outdoor", "plant"),
  tank: piece(1.8, 0.6, 0.52, "Blue-tongue", "outdoor", "tank"),
  patio: piece(1.2, 0.8, 0.74, "Patio table", "outdoor", "table"),
  lounge: piece(1.9, 0.7, 0.4, "Daybed", "outdoor", "bed"),
  bbq: piece(1.3, 0.6, 1.1, "BBQ", "outdoor", "bbq"),
  poollounge: piece(1.9, 0.7, 0.35, "Pool lounger", "outdoor", "bed"),
  workbench: piece(1.6, 0.7, 0.9, "Workbench", "garage", "table"),
  tools: piece(0.7, 0.45, 1.0, "Tool chest", "garage", "cabinet"),
  bike: piece(1.8, 0.5, 1.1, "Bike rack", "garage", "bike"),
  bay: piece(2.4, 5.4, 0.02, "Parking bay", "garage", "bay", { minH: 0.01 }),
  rack: piece(1.2, 0.5, 1.8, "Storage rack", "garage", "cabinet"),
  hub: piece(0.12, 0.12, 0.04, "Smart hub", "smart", "device", { min: 0.05, minH: 0.02 }),
  router: piece(0.22, 0.16, 0.18, "Mesh router", "smart", "device", { min: 0.08, minH: 0.04 }),
  speaker: piece(0.12, 0.12, 0.2, "Smart speaker", "smart", "device", { round: true, min: 0.06, minH: 0.04 }),
  thermostat: piece(0.1, 0.03, 0.1, "Thermostat", "smart", "wall", { elev: SMART_MOUNT_H.thermostat, min: 0.03, minH: 0.04 }),
  smarttv: piece(1.2, 0.06, 0.7, "Smart TV", "smart", "screen", { elev: SMART_MOUNT_H.smarttv, min: 0.3, minH: 0.3 }),
  doorbell: piece(0.06, 0.03, 0.13, "Doorbell", "smart", "wall", { elev: SMART_MOUNT_H.doorbell, min: 0.03, minH: 0.06 }),
  camin: piece(0.08, 0.08, 0.1, "Indoor camera", "smart", "camera", { elev: SMART_MOUNT_H.camin, min: 0.04, minH: 0.04 }),
  camout: piece(0.1, 0.12, 0.1, "Outdoor camera", "smart", "camera", { elev: SMART_MOUNT_H.camout, min: 0.04, minH: 0.04 }),
  lock: piece(0.07, 0.04, 0.16, "Smart lock", "smart", "wall", { elev: SMART_MOUNT_H.lock, min: 0.03, minH: 0.08 }),
  dimmer: piece(0.08, 0.02, 0.12, "Smart dimmer", "smart", "wall", { elev: SMART_MOUNT_H.dimmer, min: 0.02, minH: 0.06 }),
  blinds: piece(1.4, 0.08, 0.12, "Smart blinds", "smart", "wall", { elev: SMART_MOUNT_H.blinds, min: 0.3, minH: 0.06 }),
  vacuum: piece(0.35, 0.35, 0.1, "Robot vacuum", "smart", "vacuum", { round: true, min: 0.2, minH: 0.05 }),
  detector: piece(0.12, 0.12, 0.04, "Smoke / CO", "smart", "device", { elev: SMART_MOUNT_H.detector, round: true, min: 0.06, minH: 0.02 }),
  plug: piece(0.06, 0.04, 0.08, "Smart plug", "smart", "device", { elev: SMART_MOUNT_H.plug, min: 0.03, minH: 0.03 }),
  evcharge: piece(0.28, 0.16, 0.4, "EV charger", "smart", "wall", { elev: SMART_MOUNT_H.evcharge, min: 0.1, minH: 0.15 }),
  solarinv: piece(0.5, 0.18, 0.7, "Solar inverter", "smart", "wall", { elev: SMART_MOUNT_H.solarinv, min: 0.15, minH: 0.2 }),
  homebatt: piece(0.7, 0.18, 1.1, "Home battery", "smart", "wall", { elev: SMART_MOUNT_H.homebatt, min: 0.15, minH: 0.3 }),
  split: piece(0.9, 0.22, 0.3, "Split-system indoor", "hvac", "wall", { elev: 2.15, min: 0.4, minH: 0.2 }),
  condenser: piece(0.85, 0.35, 0.6, "Split-system outdoor", "hvac", "appliance"),
  ducted: piece(1.0, 0.6, 0.4, "Ducted indoor", "hvac", "appliance"),
  exhaust: piece(0.3, 0.3, 0.12, "Exhaust fan", "hvac", "device", { elev: 2.55, round: true, min: 0.15, minH: 0.06 }),
};

export function furnCatLabel(id) {
  return FURN_CATS.find((c) => c.id === id)?.label || "";
}

export function furnDimText(id) {
  const spec = FURN[id];
  if (!spec) return "";
  if (id === "plant") return `${spec.w.toFixed(2)} m`;
  if (id === "tank") return `${spec.w.toFixed(2)} × ${spec.d.toFixed(2)} m · wall`;
  return `${spec.w.toFixed(2)} × ${spec.d.toFixed(2)} m`;
}

export function furnMatches(id, query, cat) {
  const spec = FURN[id];
  if (!spec) return false;
  const q = String(query || "")
    .trim()
    .toLowerCase();
  if (q) {
    const hay = `${id} ${spec.label} ${furnCatLabel(spec.category)}`.toLowerCase();
    return hay.includes(q);
  }
  return !cat || cat === "all" || spec.category === cat;
}

const TANK_W = 1.8;
const TANK_D = 0.6;

export function furnLabel(f) {
  if (f?.name && String(f.name).trim()) return String(f.name).trim();
  if (f?.type === "tank") return "Blue-tongue";
  return FURN[f?.type]?.label || "Furniture";
}

export function furnHeight(f) {
  const spec = FURN[f?.type];
  const h = Number(f?.h);
  if (Number.isFinite(h)) return h;
  return spec?.h ?? 0.8;
}

export function setFurnitureDim(obj, field, n) {
  if (!obj || !Number.isFinite(n)) return false;
  const spec = FURN[obj.type];
  if (field === "dia") {
    const d = clamp(n, 0.15, 1.8);
    obj.w = d;
    obj.d = d;
    return true;
  }
  if (field === "w" || field === "d") {
    obj[field] = clamp(n, spec?.min ?? 0.25, spec?.max ?? 6);
    return true;
  }
  if (field === "h") {
    obj.h = clamp(n, spec?.minH ?? 0.15, WALL_HEIGHT);
    return true;
  }
  if (field === "rot") {
    obj.rot = ((((n % 360) + 360) % 360) * Math.PI) / 180;
    return true;
  }
  return false;
}

export function cloneFurn(f) {
  return { ...f };
}

function bbox(points) {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p[0]);
    minZ = Math.min(minZ, p[1]);
    maxX = Math.max(maxX, p[0]);
    maxZ = Math.max(maxZ, p[1]);
  }
  return { minX, minZ, maxX, maxZ };
}

export function plantPos(room) {
  const b = bbox(room.points);
  const inset = Math.min(0.7, Math.max(0.32, Math.min(b.maxX - b.minX, b.maxZ - b.minZ) * 0.22));
  const candidates = [
    [b.minX + inset, b.minZ + inset],
    [b.maxX - inset, b.minZ + inset],
    [b.minX + inset, b.maxZ - inset],
    [b.maxX - inset, b.maxZ - inset],
    [room.centroid[0] - 0.85, room.centroid[1] - 0.6],
    [room.centroid[0] + 0.7, room.centroid[1] - 0.55],
    [...room.centroid],
  ];
  for (const p of candidates) {
    if (pointInPoly(p, room.points) && dist(p, room.centroid) > 0.4) return p;
  }
  return [...room.centroid];
}

export function ensurePlants(state) {
  if (!state.rooms?.length) return;
  for (const room of state.rooms) {
    const has = state.furniture.some((f) => f.type === "plant" && pointInPoly([f.x, f.z], room.points));
    if (has) continue;
    const p = plantPos(room);
    const size = insetArea(room) < 4 ? 0.32 : 0.45;
    state.furniture.push({
      id: uid("f"),
      type: "plant",
      x: p[0],
      z: p[1],
      rot: 0,
      w: size,
      d: size,
      h: size,
      auto: true,
      hidden: false,
    });
  }
}

export function aabbOf(f) {
  const c = Math.cos(f.rot);
  const s = Math.sin(f.rot);
  const hw = f.w / 2;
  const hd = f.d / 2;
  const xs = [];
  const zs = [];
  for (const [lx, lz] of [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ]) {
    xs.push(f.x + c * lx - s * lz);
    zs.push(f.z + s * lx + c * lz);
  }
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minZ: Math.min(...zs),
    maxZ: Math.max(...zs),
  };
}

function aabbOverlap(a, b) {
  return a.minX < b.maxX - 1e-6 && a.maxX > b.minX + 1e-6 && a.minZ < b.maxZ - 1e-6 && a.maxZ > b.minZ + 1e-6;
}

function openingClearance(wall, op) {
  const ang = Math.atan2(wall.b[1] - wall.a[1], wall.b[0] - wall.a[0]);
  const cx = wall.a[0] + (wall.b[0] - wall.a[0]) * op.t;
  const cz = wall.a[1] + (wall.b[1] - wall.a[1]) * op.t;
  return aabbOf({ x: cx, z: cz, rot: ang, w: op.width + 0.2, d: 0.9 });
}


export function hitsDoorway(f, walls, openings) {
  for (const op of openings) {
    if (op.type !== "door") continue;
    const wall = walls.find((w) => w.id === op.wallId);
    if (!wall) continue;
    if (aabbOverlap(aabbOf(f), openingClearance(wall, op))) return true;
  }
  return false;
}

export function containsPoint(f, p, pad = 0.06) {
  if (f.hidden) return false;
  if (f.type === "plant" || FURN[f.type]?.round) return dist(p, [f.x, f.z]) <= Math.max(f.w, f.d) / 2 + pad + 0.02;
  const c = Math.cos(-f.rot);
  const s = Math.sin(-f.rot);
  const dx = p[0] - f.x;
  const dz = p[1] - f.z;
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  return Math.abs(lx) <= f.w / 2 + pad && Math.abs(lz) <= f.d / 2 + pad;
}

function insideRoom(p, rooms) {
  return rooms.some((r) => pointInPoly(p, r.points));
}

export function snapTank(world, state) {
  const hit = nearestWall(world, state.walls, 6);
  if (!hit || wallLen(hit.wall) < TANK_W + 0.2) {
    return {
      type: "tank",
      x: world[0],
      z: world[1],
      rot: 0,
      w: TANK_W,
      d: TANK_D,
      valid: false,
      reason: "wall",
    };
  }
  const wall = hit.wall;
  const L = wallLen(wall);
  const ang = Math.atan2(wall.b[1] - wall.a[1], wall.b[0] - wall.a[0]);
  const half = TANK_W / 2;
  const t = clamp(hit.t, (half + 0.06) / L, 1 - (half + 0.06) / L);
  const cx = wall.a[0] + (wall.b[0] - wall.a[0]) * t;
  const cz = wall.a[1] + (wall.b[1] - wall.a[1]) * t;
  const nx = -Math.sin(ang);
  const nz = Math.cos(ang);
  const inset = WALL_THICK / 2 + TANK_D / 2 + 0.01;
  const p1 = [cx + nx * inset, cz + nz * inset];
  const p2 = [cx - nx * inset, cz - nz * inset];
  const in1 = insideRoom(p1, state.rooms);
  const in2 = insideRoom(p2, state.rooms);
  let pos;
  if (in1 && !in2) pos = p1;
  else if (in2 && !in1) pos = p2;
  else if (in1 && in2) pos = dist(world, p1) <= dist(world, p2) ? p1 : p2;
  else {
    return { type: "tank", x: p1[0], z: p1[1], rot: ang, w: TANK_W, d: TANK_D, valid: false, reason: "room" };
  }
  const item = { type: "tank", x: pos[0], z: pos[1], rot: ang, w: TANK_W, d: TANK_D, valid: true };
  if (hitsDoorway(item, state.walls, state.openings)) {
    item.valid = false;
    item.reason = "door";
  }
  return item;
}

export function placeFurniture(type, world, state, rot = 0) {
  const spec = FURN[type];
  if (!spec) return null;
  if (type === "tank") return snapTank(world, state);
  const g = state.alt ? SNAP_FINE : state.snap || SNAP;
  const pt = snapPt(world, g);
  const item = {
    type,
    x: pt[0],
    z: pt[1],
    rot,
    w: spec.w,
    d: spec.d,
    h: spec.h,
    valid: insideRoom(pt, state.rooms),
    reason: "room",
  };
  if (!item.valid) item.reason = "room";
  else item.reason = "";
  return item;
}

export function moveFurniture(f, world, state) {
  const h = furnHeight(f);
  if (f.type === "tank") {
    const s = snapTank(world, state);
    return s ? { ...s, h } : s;
  }
  const placed = placeFurniture(f.type, world, state, f.rot);
  if (!placed) return placed;
  return { ...placed, w: f.w, d: f.d, h };
}

function roomByName(rooms, pred) {
  return rooms.find(pred);
}

function seedInRoom(state, type, room, rot = 0) {
  if (!room) return null;
  const spec = FURN[type];
  if (!spec) return null;
  const b = bbox(room.points);
  const insetX = Math.min(spec.w / 2 + 0.45, Math.max(0.4, (b.maxX - b.minX) * 0.28));
  const insetZ = Math.min(spec.d / 2 + 0.45, Math.max(0.4, (b.maxZ - b.minZ) * 0.28));
  const tries = [
    [room.centroid[0], b.minZ + insetZ, 0],
    [room.centroid[0], b.maxZ - insetZ, Math.PI],
    [b.minX + insetX, room.centroid[1], Math.PI / 2],
    [b.maxX - insetX, room.centroid[1], -Math.PI / 2],
    [...room.centroid, rot],
  ];
  for (const [x, z, r] of tries) {
    if (!pointInPoly([x, z], room.points)) continue;
    const item = {
      id: uid("f"),
      type,
      x,
      z,
      rot: r,
      w: spec.w,
      d: spec.d,
      h: spec.h,
      auto: false,
      hidden: false,
    };
    state.furniture.push(item);
    return item;
  }
  state.furniture.push({
    id: uid("f"),
    type,
    x: room.centroid[0],
    z: room.centroid[1],
    rot,
    w: spec.w,
    d: spec.d,
    h: spec.h,
    auto: false,
    hidden: false,
  });
  return state.furniture.at(-1);
}

function seedTank(state) {
  const prefer = ["Living", "Kitchen", "Hall"];
  const rooms = [...state.rooms].sort((a, b) => {
    const ia = prefer.indexOf(a.name);
    const ib = prefer.indexOf(b.name);
    return (ia < 0 ? 9 : ia) - (ib < 0 ? 9 : ib);
  });
  for (const room of rooms) {
    const b = bbox(room.points);
    const tries = [
      [b.minX + 0.35, (b.minZ + b.maxZ) / 2],
      [b.maxX - 0.35, (b.minZ + b.maxZ) / 2],
      [(b.minX + b.maxX) / 2, b.maxZ - 0.35],
      [(b.minX + b.maxX) / 2, b.minZ + 0.35],
      [...room.centroid],
    ];
    for (const p of tries) {
      const s = snapTank(p, state);
      if (!s.valid) continue;
      state.furniture.push({
        id: uid("f"),
        type: "tank",
        x: s.x,
        z: s.z,
        rot: s.rot,
        w: s.w,
        d: s.d,
        h: FURN.tank.h,
        auto: false,
        hidden: false,
      });
      return;
    }
  }
}

export function placeDefaultFurniture(state, include = {}) {
  if (include.plants !== false) ensurePlants(state);
  else {
    for (const f of state.furniture) if (f.type === "plant") f.hidden = true;
  }
  if (include.sofa) {
    seedInRoom(
      state,
      "sofa",
      roomByName(state.rooms, (r) => r.name === "Living") || state.rooms[0],
      0,
    );
  }
  if (include.table) {
    seedInRoom(
      state,
      "table",
      roomByName(state.rooms, (r) => r.name === "Kitchen") ||
        roomByName(state.rooms, (r) => r.name === "Living") ||
        state.rooms[0],
      0,
    );
  }
  if (include.bed) {
    const beds = state.rooms.filter((r) => /^Bedroom/.test(r.name));
    for (const room of beds.length ? beds : state.rooms.filter((r) => r.name === "Living")) {
      seedInRoom(state, "bed", room, 0);
    }
  }
  if (include.tank) seedTank(state);
}

export function drawFurniture2d(ctx, f, cam, toScreen, opts = {}) {
  if (f.hidden) return;
  const ghost = !!opts.ghost;
  const invalid = !!opts.invalid || f.valid === false;
  const selected = !!opts.selected;
  const c = toScreen([f.x, f.z], cam);
  const sx = f.w * cam.zoom;
  const sy = f.d * cam.zoom;
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(-f.rot);
  ctx.globalAlpha = ghost ? 0.7 : 1;

  if (f.type === "plant") {
    const r = Math.max(sx, sy) / 2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = invalid ? "rgba(143,61,50,0.18)" : selected ? "rgba(47,93,80,0.22)" : "rgba(61,107,79,0.2)";
    ctx.fill();
    ctx.strokeStyle = invalid ? "#8f3d32" : selected ? COLORS.accent : "#3d6b4f";
    ctx.lineWidth = selected ? 2 : 1.2;
    ctx.setLineDash(ghost ? [4, 3] : f.locked ? [3, 2] : []);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = "#2f5d50";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, r * 0.35);
    ctx.quadraticCurveTo(-r * 0.55, -r * 0.1, -r * 0.15, -r * 0.7);
    ctx.moveTo(0, r * 0.35);
    ctx.quadraticCurveTo(r * 0.55, -r * 0.05, r * 0.2, -r * 0.72);
    ctx.moveTo(0, r * 0.35);
    ctx.quadraticCurveTo(0.05 * r, -r * 0.4, -0.05 * r, -r * 0.85);
    ctx.stroke();
    ctx.fillStyle = "#a65b3b";
    ctx.beginPath();
    ctx.moveTo(-r * 0.45, r * 0.25);
    ctx.lineTo(r * 0.45, r * 0.25);
    ctx.lineTo(r * 0.32, r * 0.85);
    ctx.lineTo(-r * 0.32, r * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return;
  }

  const form = FURN[f.type]?.form;
  const fill =
    f.type === "tank"
      ? invalid
        ? "rgba(143,61,50,0.16)"
        : "rgba(196, 176, 138, 0.85)"
      : f.type === "bed" || form === "bed" || form === "bunk"
        ? "rgba(232, 224, 212, 0.95)"
        : f.type === "sofa" || form === "sofa" || form === "sectional" || form === "seat"
          ? "rgba(92, 107, 98, 0.88)"
          : f.type === "bench" || form === "bench"
            ? "rgba(184, 154, 110, 0.95)"
            : f.type === "robe" || form === "robe" || form === "cabinet"
              ? "rgba(232, 224, 208, 0.95)"
              : f.type === "wc" || form === "wc" || form === "sanitary" || form === "tub"
                ? "rgba(247, 244, 236, 0.98)"
                : form === "rug" || form === "bay"
                  ? "rgba(196, 176, 138, 0.35)"
                  : form === "device" || form === "wall" || form === "camera" || form === "screen" || form === "vacuum"
                    ? "rgba(90, 122, 138, 0.88)"
                    : form === "appliance"
                      ? "rgba(214, 210, 202, 0.95)"
                      : "rgba(166, 138, 96, 0.9)";
  ctx.fillStyle = fill;
  ctx.strokeStyle = invalid ? "#8f3d32" : selected ? COLORS.accent : COLORS.ink;
  ctx.lineWidth = selected ? 2 : 1.2;
  ctx.setLineDash(ghost ? [5, 4] : f.locked ? [3, 2] : []);
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") ctx.roundRect(-sx / 2, -sy / 2, sx, sy, Math.min(6, cam.zoom * 0.08));
  else ctx.rect(-sx / 2, -sy / 2, sx, sy);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);

  if (f.type === "sofa") {
    ctx.fillStyle = "rgba(28,25,23,0.12)";
    ctx.fillRect(-sx / 2, -sy / 2, sx, sy * 0.28);
    ctx.fillRect(-sx / 2, -sy / 2, sx * 0.08, sy);
    ctx.fillRect(sx / 2 - sx * 0.08, -sy / 2, sx * 0.08, sy);
  } else if (f.type === "bed") {
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.fillRect(-sx / 2 + 4, -sy / 2 + 4, sx * 0.22, sy - 8);
    ctx.strokeStyle = "rgba(28,25,23,0.25)";
    ctx.strokeRect(-sx / 2 + 3, -sy / 2 + 3, sx - 6, sy - 6);
  } else if (f.type === "table") {
    ctx.strokeStyle = "rgba(28,25,23,0.35)";
    ctx.strokeRect(-sx / 2 + 6, -sy / 2 + 6, sx - 12, sy - 12);
  } else if (f.type === "bench") {
    ctx.strokeStyle = "rgba(28,25,23,0.35)";
    ctx.strokeRect(-sx / 2 + 4, -sy / 2 + 4, sx - 8, sy * 0.35);
    ctx.beginPath();
    ctx.arc(-sx * 0.22, 0, Math.min(sx, sy) * 0.12, 0, Math.PI * 2);
    ctx.stroke();
  } else if (f.type === "robe") {
    ctx.strokeStyle = "rgba(28,25,23,0.4)";
    ctx.beginPath();
    ctx.moveTo(0, -sy / 2);
    ctx.lineTo(0, sy / 2);
    ctx.moveTo(-sx / 2, 0);
    ctx.lineTo(sx / 2, 0);
    ctx.stroke();
  } else if (f.type === "wc") {
    ctx.strokeStyle = COLORS.ink;
    ctx.beginPath();
    ctx.ellipse(0, sy * 0.08, sx * 0.32, sy * 0.28, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeRect(-sx * 0.28, -sy / 2 + 2, sx * 0.56, sy * 0.22);
  } else if (f.type === "tank") {
    ctx.strokeStyle = COLORS.frame;
    ctx.lineWidth = 2;
    ctx.strokeRect(-sx / 2, -sy / 2, sx, sy);
    drawLizard(ctx, Math.min(sx, sy * 1.6));
    if (cam.zoom >= 20 && sx > 48) {
      ctx.fillStyle = COLORS.ink;
      ctx.font = "600 11px IBM Plex Sans, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Blue-tongue", 0, sy * 0.28);
    }
  } else {
    drawForm2d(ctx, form, sx, sy);
  }

  ctx.restore();
}

function drawForm2d(ctx, form, sx, sy) {
  ctx.strokeStyle = "rgba(28,25,23,0.35)";
  ctx.lineWidth = 1.1;
  if (form === "sectional") {
    ctx.fillStyle = "rgba(28,25,23,0.12)";
    ctx.fillRect(-sx / 2, -sy / 2, sx, sy * 0.28);
    ctx.fillRect(-sx / 2, -sy / 2, sx * 0.32, sy);
  } else if (form === "seat") {
    ctx.fillRect(-sx / 2, -sy / 2, sx, sy * 0.28);
    ctx.strokeRect(-sx / 2 + 3, -sy / 2 + 3, sx - 6, sy - 6);
  } else if (form === "table") {
    ctx.strokeRect(-sx / 2 + 5, -sy / 2 + 5, sx - 10, sy - 10);
  } else if (form === "cabinet" || form === "robe") {
    ctx.beginPath();
    ctx.moveTo(0, -sy / 2);
    ctx.lineTo(0, sy / 2);
    ctx.stroke();
  } else if (form === "bed" || form === "bunk") {
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.fillRect(-sx / 2 + 4, -sy / 2 + 4, sx * 0.22, sy - 8);
    if (form === "bunk") ctx.strokeRect(-sx / 2 + 3, -sy / 2 + 3, sx - 6, sy - 6);
  } else if (form === "appliance") {
    ctx.strokeRect(-sx / 2 + 4, -sy / 2 + 4, sx - 8, sy - 8);
    ctx.beginPath();
    ctx.arc(0, 0, Math.min(sx, sy) * 0.16, 0, Math.PI * 2);
    ctx.stroke();
  } else if (form === "sanitary" || form === "tub") {
    ctx.beginPath();
    ctx.ellipse(0, 0, sx * 0.32, sy * 0.28, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (form === "lamp" || form === "stool" || form === "coat") {
    ctx.beginPath();
    ctx.arc(0, 0, Math.min(sx, sy) * 0.28, 0, Math.PI * 2);
    ctx.stroke();
  } else if (form === "rug") {
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(-sx / 2 + 4, -sy / 2 + 4, sx - 8, sy - 8);
    ctx.setLineDash([]);
  } else if (form === "fire") {
    ctx.strokeRect(-sx / 2 + 4, -sy / 2 + 4, sx - 8, sy - 8);
    ctx.beginPath();
    ctx.moveTo(0, sy * 0.18);
    ctx.lineTo(-sx * 0.12, -sy * 0.05);
    ctx.lineTo(sx * 0.12, -sy * 0.05);
    ctx.closePath();
    ctx.stroke();
  } else if (form === "device" || form === "wall" || form === "camera" || form === "screen") {
    ctx.fillStyle = "rgba(243,239,230,0.55)";
    ctx.fillRect(-sx * 0.28, -sy * 0.22, sx * 0.56, sy * 0.44);
  } else if (form === "vacuum") {
    ctx.beginPath();
    ctx.arc(0, 0, Math.min(sx, sy) * 0.32, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillRect(sx * 0.18, -sy * 0.08, sx * 0.18, sy * 0.16);
  } else if (form === "bay") {
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(-sx / 2 + 3, -sy / 2 + 3, sx - 6, sy - 6);
    ctx.setLineDash([]);
  } else if (form === "bbq" || form === "bike") {
    ctx.strokeRect(-sx / 2 + 4, -sy / 2 + 4, sx - 8, sy * 0.4);
  }
}

function drawLizard(ctx, scale) {
  const s = Math.max(10, scale * 0.42);
  ctx.save();
  ctx.fillStyle = "#4a4530";
  ctx.beginPath();
  ctx.ellipse(0, 0, s * 0.7, s * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(s * 0.72, 0, s * 0.2, s * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-s * 0.55, 0);
  ctx.quadraticCurveTo(-s * 1.15, s * 0.12, -s * 1.28, 0);
  ctx.quadraticCurveTo(-s * 1.15, -s * 0.12, -s * 0.55, 0);
  ctx.fill();
  for (const [lx, ly] of [
    [0.28, 0.28],
    [0.28, -0.28],
    [-0.18, 0.28],
    [-0.18, -0.28],
  ]) {
    ctx.beginPath();
    ctx.ellipse(s * lx, s * ly, s * 0.14, s * 0.07, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#2f6aa0";
  ctx.fillRect(s * 0.88, -s * 0.035, s * 0.16, s * 0.07);
  ctx.restore();
}

function hashId(id) {
  let h = 0;
  for (const ch of String(id || "")) h = (h * 33 + ch.charCodeAt(0)) | 0;
  return Math.abs(h);
}

export function addFurniture3d(THREE, parent, f, selected) {
  const group = new THREE.Group();
  const spec = FURN[f.type];
  group.position.set(f.x, spec?.elev || 0, f.z);
  group.rotation.y = -(f.rot || 0);
  group.userData.furnId = f.id;
  if (spec) {
    const height = furnHeight(f);
    group.scale.set((f.w || spec.w) / spec.w, (height > 0 ? height : spec.h) / spec.h, (f.d || spec.d) / spec.d);
  }
  const accent = selected ? 0x2f5d50 : null;
  if (f.type === "plant") addPlant3d(THREE, group, hashId(f.id));
  else if (f.type === "sofa") addSofa3d(THREE, group, selected);
  else if (f.type === "bed") addBed3d(THREE, group, selected);
  else if (f.type === "table") addTable3d(THREE, group, selected);
  else if (f.type === "bench") addBench3d(THREE, group);
  else if (f.type === "robe") addRobe3d(THREE, group);
  else if (f.type === "wc") addWc3d(THREE, group);
  else if (f.type === "tank") addTank3d(THREE, group, selected);
  else if (spec) addForm3d(THREE, group, spec, selected);
  if (accent) {
    group.traverse((o) => {
      if (o.material && o.material.emissive) o.material.emissive = new THREE.Color(0x1a3d32);
    });
  }
  parent.add(group);
  return group;
}

function addPlant3d(THREE, group, h) {
  const scale = 1;
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1 * scale, 0.12 * scale, 0.14 * scale, 12),
    new THREE.MeshLambertMaterial({ color: 0xa65b3b }),
  );
  pot.position.y = 0.07 * scale;
  pot.castShadow = true;
  group.add(pot);
  const dirt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09 * scale, 0.09 * scale, 0.02, 12),
    new THREE.MeshLambertMaterial({ color: 0x3a2a22 }),
  );
  dirt.position.y = 0.14 * scale;
  group.add(dirt);
  const greens = [0x3d6b4f, 0x4f7d58, 0x2f5d50];
  const n = 3 + (h % 2);
  for (let i = 0; i < n; i++) {
    const r = (0.16 + (i % 3) * 0.04) * scale;
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(r, 10, 8),
      new THREE.MeshLambertMaterial({ color: greens[i % greens.length] }),
    );
    const a = (h % 7) * 0.3 + i * 2.1;
    ball.position.set(Math.cos(a) * 0.06 * scale, 0.28 * scale + (i % 2) * 0.08 * scale, Math.sin(a) * 0.06 * scale);
    ball.castShadow = true;
    group.add(ball);
  }
}

function addSofa3d(THREE, group, selected) {
  const cloth = new THREE.MeshLambertMaterial({ color: selected ? 0x4e6a5c : 0x5c6b62 });
  const seat = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.38, 0.72), cloth);
  seat.position.set(0, 0.28, 0.04);
  seat.castShadow = true;
  group.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.48, 0.18), cloth);
  back.position.set(0, 0.5, -0.32);
  back.castShadow = true;
  group.add(back);
  for (const x of [-1.04, 1.04]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, 0.74), cloth);
    arm.position.set(x, 0.36, 0.02);
    group.add(arm);
  }
  const feet = new THREE.MeshLambertMaterial({ color: 0x3a2e24 });
  for (const [x, z] of [
    [-0.9, 0.28],
    [0.9, 0.28],
    [-0.9, -0.28],
    [0.9, -0.28],
  ]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.08), feet);
    leg.position.set(x, 0.05, z);
    group.add(leg);
  }
}

function addBed3d(THREE, group, selected, w = 2.0, d = 1.6) {
  const wood = new THREE.MeshLambertMaterial({ color: 0x6b4e37 });
  const linen = new THREE.MeshLambertMaterial({ color: selected ? 0xd5e0d6 : 0xe8e0d4 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.22, d), wood);
  base.position.y = 0.16;
  base.castShadow = true;
  group.add(base);
  const mattress = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 0.16, d * 0.95), linen);
  mattress.position.y = 0.34;
  group.add(mattress);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.7, d), wood);
  head.position.set(-w / 2 + 0.04, 0.45, 0);
  group.add(head);
  const pillow = new THREE.MeshLambertMaterial({ color: 0xf4f0e8 });
  const pz = Math.min(0.32, d * 0.22);
  for (const z of [-pz, pz]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.1, Math.min(0.52, d * 0.32)), pillow);
    p.position.set(-w / 2 + 0.38, 0.46, z);
    group.add(p);
  }
}

function addBench3d(THREE, group) {
  const top = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.04, 0.6),
    new THREE.MeshLambertMaterial({ color: 0xc4a574 }),
  );
  top.position.y = 0.9;
  top.castShadow = true;
  group.add(top);
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(2.32, 0.72, 0.52),
    new THREE.MeshLambertMaterial({ color: 0xe8e0d4 }),
  );
  body.position.set(0, 0.5, 0.02);
  group.add(body);
}

function addRobe3d(THREE, group) {
  const carcass = new THREE.Mesh(
    new THREE.BoxGeometry(1.8, 2.1, 0.58),
    new THREE.MeshLambertMaterial({ color: 0xe4ddd0 }),
  );
  carcass.position.y = 1.05;
  carcass.castShadow = true;
  group.add(carcass);
  const seam = new THREE.Mesh(
    new THREE.BoxGeometry(0.02, 2.0, 0.02),
    new THREE.MeshLambertMaterial({ color: 0x2c2a28 }),
  );
  seam.position.set(0, 1.05, 0.29);
  group.add(seam);
}

function addWc3d(THREE, group) {
  const ceramic = new THREE.MeshLambertMaterial({ color: 0xf4f1ea });
  const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.12, 16), ceramic);
  pan.position.set(0, 0.4, 0.08);
  group.add(pan);
  const cistern = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.32, 0.16), ceramic);
  cistern.position.set(0, 0.55, -0.24);
  group.add(cistern);
}

function addTable3d(THREE, group) {
  const wood = new THREE.MeshLambertMaterial({ color: 0x8a6a44 });
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.05, 0.8), wood);
  top.position.y = 0.74;
  top.castShadow = true;
  group.add(top);
  for (const [x, z] of [
    [-0.58, -0.3],
    [0.58, -0.3],
    [-0.58, 0.3],
    [0.58, 0.3],
  ]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.72, 0.06), wood);
    leg.position.set(x, 0.36, z);
    leg.castShadow = true;
    group.add(leg);
  }
}

function addTank3d(THREE, group, selected) {
  const w = TANK_W;
  const d = TANK_D;
  const h = FURN.tank.h;
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshLambertMaterial({
      color: selected ? 0x9ec4b8 : 0xb7cdd4,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  );
  glass.position.y = h / 2;
  group.add(glass);
  const rim = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.02, 0.03, d + 0.02),
    new THREE.MeshLambertMaterial({ color: 0x2c2a28 }),
  );
  rim.position.y = h;
  group.add(rim);
  const sand = new THREE.Mesh(
    new THREE.BoxGeometry(w - 0.05, 0.05, d - 0.05),
    new THREE.MeshLambertMaterial({ color: 0xd2b48c }),
  );
  sand.position.y = 0.04;
  group.add(sand);
  const hide = new THREE.Mesh(
    new THREE.BoxGeometry(0.3, 0.14, 0.24),
    new THREE.MeshLambertMaterial({ color: 0x6b5344 }),
  );
  hide.position.set(-w * 0.28, 0.11, 0);
  group.add(hide);
  const dish = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.08, 0.03, 12),
    new THREE.MeshLambertMaterial({ color: 0x4a7ea8 }),
  );
  dish.position.set(w * 0.22, 0.08, d * 0.18);
  group.add(dish);
  const skink = skinkMesh(THREE);
  skink.position.set(0.12, 0.07, -0.02);
  group.add(skink);
}

function skinkMesh(THREE) {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: 0x5a5138 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.14), mat);
  body.position.set(0.04, 0.06, 0);
  g.add(body);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.07, 0.11), mat);
  head.position.set(0.28, 0.07, 0);
  g.add(head);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.06), mat);
  tail.position.set(-0.28, 0.05, 0);
  tail.rotation.z = 0.18;
  g.add(tail);
  for (const [x, z] of [
    [0.12, 0.09],
    [0.12, -0.09],
    [-0.08, 0.09],
    [-0.08, -0.09],
  ]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.035, 0.08), mat);
    leg.position.set(x, 0.03, z);
    g.add(leg);
  }
  const tongue = new THREE.Mesh(
    new THREE.BoxGeometry(0.07, 0.012, 0.022),
    new THREE.MeshLambertMaterial({ color: 0x2f6aa0 }),
  );
  tongue.position.set(0.36, 0.055, 0);
  g.add(tongue);
  return g;
}

function addBox3d(THREE, group, w, h, d, color, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  group.add(mesh);
  return mesh;
}

function addForm3d(THREE, group, spec, selected) {
  const w = spec.w;
  const d = spec.d;
  const h = spec.h;
  const form = spec.form;
  const cloth = selected ? 0x4e6a5c : 0x5c6b62;
  const wood = 0x8a6a44;
  const linen = selected ? 0xd5e0d6 : 0xe8e0d4;
  const steel = 0xc5c1b8;
  const device = selected ? 0x3d5c6b : 0x4d6d7c;
  if (form === "sectional") {
    addBox3d(THREE, group, w, 0.38, d * 0.42, cloth, 0, 0.28, -d * 0.28);
    addBox3d(THREE, group, w, 0.48, 0.18, cloth, 0, 0.5, -d / 2 + 0.1);
    addBox3d(THREE, group, w * 0.34, 0.38, d, cloth, -w * 0.33, 0.28, 0);
    addBox3d(THREE, group, 0.16, 0.48, d, cloth, -w / 2 + 0.08, 0.5, 0);
  } else if (form === "seat") {
    addBox3d(THREE, group, w * 0.86, h * 0.28, d * 0.8, cloth, 0, h * 0.28, 0.04);
    addBox3d(THREE, group, w * 0.86, h * 0.42, d * 0.16, cloth, 0, h * 0.55, -d * 0.32);
    addBox3d(THREE, group, w * 0.12, h * 0.22, d * 0.7, cloth, -w * 0.4, h * 0.38, 0);
    addBox3d(THREE, group, w * 0.12, h * 0.22, d * 0.7, cloth, w * 0.4, h * 0.38, 0);
  } else if (form === "table") {
    addBox3d(THREE, group, w, 0.05, d, wood, 0, h - 0.03, 0);
    for (const [x, z] of [
      [-w * 0.4, -d * 0.35],
      [w * 0.4, -d * 0.35],
      [-w * 0.4, d * 0.35],
      [w * 0.4, d * 0.35],
    ]) {
      addBox3d(THREE, group, 0.05, h - 0.05, 0.05, wood, x, (h - 0.05) / 2, z);
    }
  } else if (form === "cabinet" || form === "robe") {
    addBox3d(THREE, group, w, h, d, 0xe4ddd0, 0, h / 2, 0);
    addBox3d(THREE, group, 0.02, h * 0.92, 0.02, 0x2c2a28, 0, h / 2, d / 2);
  } else if (form === "bed") {
    addBed3d(THREE, group, selected, w, d);
  } else if (form === "bunk") {
    addBed3d(THREE, group, selected, w, d);
    addBox3d(THREE, group, w, 0.12, d, linen, 0, h - 0.2, 0);
    addBox3d(THREE, group, 0.06, h, 0.06, 0x6b4e37, -w / 2 + 0.04, h / 2, d / 2 - 0.04);
    addBox3d(THREE, group, 0.06, h, 0.06, 0x6b4e37, w / 2 - 0.04, h / 2, d / 2 - 0.04);
  } else if (form === "appliance") {
    addBox3d(THREE, group, w, h, d, steel, 0, h / 2, 0);
    addBox3d(THREE, group, w * 0.7, h * 0.08, 0.02, 0x2c2a28, 0, h * 0.72, d / 2);
  } else if (form === "sanitary") {
    addBox3d(THREE, group, w, h * 0.82, d, 0xf4f1ea, 0, h * 0.41, 0);
    addBox3d(THREE, group, w * 0.55, 0.06, d * 0.5, 0xd7e2e6, 0, h * 0.84, 0);
  } else if (form === "tub") {
    addBox3d(THREE, group, w, h, d, 0xf4f1ea, 0, h / 2, 0);
    addBox3d(THREE, group, w * 0.82, h * 0.35, d * 0.7, 0xd7e2e6, 0, h * 0.7, 0);
  } else if (form === "lamp") {
    addBox3d(THREE, group, 0.04, h * 0.78, 0.04, 0x3a2e24, 0, h * 0.39, 0);
    const shade = new THREE.Mesh(
      new THREE.CylinderGeometry(w * 0.38, w * 0.46, h * 0.22, 12),
      new THREE.MeshLambertMaterial({ color: 0xe8d7b0 }),
    );
    shade.position.y = h * 0.88;
    group.add(shade);
  } else if (form === "stool" || form === "coat") {
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.04, h * 0.9, 10),
      new THREE.MeshLambertMaterial({ color: wood }),
    );
    post.position.y = h * 0.45;
    group.add(post);
    addBox3d(THREE, group, w * 0.7, 0.05, d * 0.7, wood, 0, form === "stool" ? h * 0.72 : h * 0.92, 0);
  } else if (form === "rug" || form === "bay") {
    addBox3d(THREE, group, w, Math.max(0.015, h), d, form === "bay" ? 0xb7c4b0 : 0xc4b08a, 0, h / 2, 0);
  } else if (form === "fire") {
    addBox3d(THREE, group, w, h, d, 0x6b5344, 0, h / 2, 0);
    addBox3d(THREE, group, w * 0.55, h * 0.4, 0.04, 0x2c2a28, 0, h * 0.38, d / 2);
  } else if (form === "screen") {
    addBox3d(THREE, group, w, h, Math.max(0.03, d * 0.4), 0x2c2a28, 0, h / 2, 0);
    addBox3d(THREE, group, w * 0.92, h * 0.86, 0.01, 0x8fb4c4, 0, h / 2, d * 0.2);
  } else if (form === "device" || form === "wall" || form === "camera") {
    addBox3d(THREE, group, w, h, d, device, 0, h / 2, 0);
    if (form === "camera") addBox3d(THREE, group, w * 0.4, h * 0.4, d * 0.4, 0x1c1917, 0, h * 0.55, d * 0.3);
  } else if (form === "vacuum") {
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(w * 0.46, w * 0.46, h, 16),
      new THREE.MeshLambertMaterial({ color: device }),
    );
    body.position.y = h / 2;
    group.add(body);
    addBox3d(THREE, group, w * 0.4, h * 0.7, d * 0.28, 0x2c2a28, w * 0.55, h * 0.35, 0);
  } else if (form === "bbq") {
    addBox3d(THREE, group, w, h * 0.55, d, 0x3a3a38, 0, h * 0.55, 0);
    addBox3d(THREE, group, w * 0.9, 0.04, d * 0.9, 0x2c2a28, 0, h * 0.84, 0);
    addBox3d(THREE, group, 0.05, h * 0.4, 0.05, 0x2c2a28, -w * 0.35, h * 0.2, d * 0.3);
    addBox3d(THREE, group, 0.05, h * 0.4, 0.05, 0x2c2a28, w * 0.35, h * 0.2, d * 0.3);
  } else if (form === "bike") {
    addBox3d(THREE, group, w, 0.04, d, steel, 0, 0.08, 0);
    addBox3d(THREE, group, 0.04, h, 0.04, steel, -w * 0.3, h / 2, 0);
    addBox3d(THREE, group, 0.04, h, 0.04, steel, w * 0.3, h / 2, 0);
  } else if (form === "bench") {
    addBox3d(THREE, group, w, 0.04, d, 0xc4a574, 0, h - 0.02, 0);
    addBox3d(THREE, group, w * 0.96, h - 0.08, d * 0.86, 0xe8e0d4, 0, (h - 0.08) / 2, 0);
  } else {
    addBox3d(THREE, group, w, h, d, wood, 0, h / 2, 0);
  }
}
