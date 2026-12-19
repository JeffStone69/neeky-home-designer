// Australian residential electrical and smart-home design aid.
// Derived from the current plan. Not saved. No document.
//
// Labels follow the verified reference:
//   MANDATORY → error
//   RECOMMENDATION / GUIDANCE → warning
//   INDUSTRY CONVENTION → default placement only (never flagged)
//   UNVERIFIED → not a rule

import { WALL_HEIGHT } from "./constants.js";
import { cableType } from "./electrical.js";
import { assignLabels, computeRooms, dist, nearestWall, pointInPoly, projectOnSeg } from "./geom.js";
import { pipeType } from "./plumbing.js";

export const AU_DISCLAIMER =
  "Australian standards design aid — verify with a licensed electrician/certifier.";

export const BOARD_CLEAR_M = 0.6;
export const MAIN_SWITCH_MAX_H = 2.0;
export const WET_FLOOR_MIN_H = 0.3;
export const SINK_ZONE2_RIM = 0.15;
export const SINK_ZONE2_ABOVE = 0.4;
export const LAUNDRY_ZONE2_RIM = 0.5;
export const SHOWER_ZONE1_R = 1.2;
export const SHOWER_ZONE2_R = 1.8;
export const SHOWER_ZONE3_R = 4.2;
export const BATH_ZONE2_OUT = 0.6;
export const BATH_ZONE3_OUT = 3.0;
export const DATA_LV_SEP = 0.05;
export const DATA_HAZARD_SEP = 0.15;
export const NBN_GPO_MAX = 1.0;
export const SMOKE_CORNER = 0.3;
export const SMOKE_LIGHT = 0.3;
export const BATTERY_CLEAR = 0.6;
export const COOKTOP_ZONE = 0.15;

export const FITTING_MOUNT_H = {
  point: 0.3,
  light: 2.48,
  switch: 1.1,
  board: 1.4,
  data: 0.3,
  smoke: WALL_HEIGHT,
  ev: 1.2,
};

export const SMART_MOUNT_H = {
  hub: 0,
  router: 0,
  speaker: 0,
  thermostat: 1.45,
  smarttv: 1.05,
  doorbell: 1.2,
  camin: 2.25,
  camout: 2.7,
  lock: 1.0,
  dimmer: 1.1,
  blinds: 2.15,
  vacuum: 0,
  detector: WALL_HEIGHT,
  plug: 0.3,
  evcharge: 1.2,
  solarinv: 1.1,
  homebatt: 0.2,
};

export const SMART_LAYERS = [
  { id: "E-POWR", contents: "230 V LV GPOs and dedicated appliance outlets" },
  { id: "E-LITE", contents: "Lighting points, switches, dimmers" },
  { id: "E-DATA", contents: "ELV Cat6/data, PoE, NBN NTD/hub" },
  { id: "E-SEC", contents: "Security: cameras, doorbell, smart lock" },
  { id: "E-HVAC", contents: "Thermostats and climate sensors" },
  { id: "E-SOLR", contents: "PV, inverter, battery, EV charger" },
  { id: "E-FIRE", contents: "Smoke alarms" },
];

const LV_CABLES = new Set(["power", "lighting", "submain"]);
const WET_KINDS = new Set(["point", "switch"]);
const HABITABLE =
  /^(living|lounge|kitchen|dining|study|family|meals|bedroom|bed\b|rumpus|office)/i;
const BEDROOM = /bedroom|\bbed\b/i;
const HALL = /hall|corridor|passage/i;
const WET_ROOM = /bath|ensuite|laundry|wc|toilet|shower/i;
const COOKING = new Set(["oven", "bbq"]);

export function defaultMountH(kind) {
  return FITTING_MOUNT_H[kind] ?? 0.3;
}

export function fittingMountH(fitting) {
  const n = Number(fitting?.mountH);
  if (Number.isFinite(n)) return n;
  return defaultMountH(fitting?.kind);
}

export function smartMountH(type) {
  return SMART_MOUNT_H[type] ?? 0;
}

function roomsOf(plan) {
  if (Array.isArray(plan?.rooms) && plan.rooms.length && plan.rooms[0]?.points) return plan.rooms;
  const walls = plan?.walls || [];
  if (!walls.length) return [];
  return assignLabels(computeRooms(walls), plan.labels || plan.rooms || []);
}

function roomAt(rooms, x, z) {
  return rooms.find((room) => pointInPoly([x, z], room.points)) || null;
}

function add(list, severity, code, clause, text) {
  list.push({ severity, code, clause, text: `${text} (${clause})` });
}

function furnitureBox(piece) {
  const w = Number(piece.w) || 0.4;
  const d = Number(piece.d) || 0.4;
  const rot = Number(piece.rot) || 0;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const hw = w / 2;
  const hd = d / 2;
  const corners = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ].map(([x, z]) => [piece.x + x * c - z * s, piece.z + x * s + z * c]);
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const p of corners) {
    minX = Math.min(minX, p[0]);
    minZ = Math.min(minZ, p[1]);
    maxX = Math.max(maxX, p[0]);
    maxZ = Math.max(maxZ, p[1]);
  }
  return { minX, minZ, maxX, maxZ, cx: piece.x, cz: piece.z, hw: (maxX - minX) / 2, hd: (maxZ - minZ) / 2 };
}

function distToBox(x, z, box) {
  const dx = Math.max(box.minX - x, 0, x - box.maxX);
  const dz = Math.max(box.minZ - z, 0, z - box.maxZ);
  return Math.hypot(dx, dz);
}

function wetContainers(plan) {
  const out = [];
  for (const fixture of plan?.fixtures || []) {
    const x = Number(fixture.x);
    const z = Number(fixture.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    if (fixture.kind === "shower") out.push({ kind: "shower", x, z, rim: 0.45 });
    else if (fixture.kind === "basin" || fixture.kind === "sink") out.push({ kind: "sink", x, z, rim: 0.22 });
    else if (fixture.kind === "laundry") out.push({ kind: "laundry", x, z, rim: 0.22 });
  }
  for (const piece of plan?.furniture || []) {
    if (!piece || piece.hidden) continue;
    const x = Number(piece.x);
    const z = Number(piece.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    if (piece.type === "shower") out.push({ kind: "shower", x, z, rim: Math.max(piece.w, piece.d, 0.9) / 2 });
    else if (piece.type === "tub") out.push({ kind: "bath", x, z, box: furnitureBox(piece) });
    else if (piece.type === "basin" || piece.type === "sink") {
      out.push({ kind: "sink", x, z, rim: Math.max(piece.w, piece.d, 0.4) / 2 });
    } else if (piece.type === "laundry") out.push({ kind: "laundry", x, z, rim: Math.max(piece.w, piece.d, 0.4) / 2 });
  }
  return out;
}

export function wetZoneAt(plan, x, z) {
  let best = null;
  const rank = { 0: 0, 1: 1, 2: 2, 3: 3 };
  for (const item of wetContainers(plan)) {
    let zone = null;
    if (item.kind === "shower") {
      const d = Math.hypot(x - item.x, z - item.z);
      if (d <= item.rim) zone = 0;
      else if (d <= SHOWER_ZONE1_R) zone = 1;
      else if (d <= SHOWER_ZONE2_R) zone = 2;
      else if (d <= SHOWER_ZONE3_R) zone = 3;
    } else if (item.kind === "bath") {
      const d = distToBox(x, z, item.box);
      const inside =
        x >= item.box.minX && x <= item.box.maxX && z >= item.box.minZ && z <= item.box.maxZ;
      if (inside) zone = 1;
      else if (d <= BATH_ZONE2_OUT) zone = 2;
      else if (d <= BATH_ZONE3_OUT) zone = 3;
    } else if (item.kind === "sink") {
      const d = Math.hypot(x - item.x, z - item.z);
      if (d <= item.rim + SINK_ZONE2_RIM) zone = 2;
    } else if (item.kind === "laundry") {
      const d = Math.hypot(x - item.x, z - item.z);
      if (d <= item.rim + LAUNDRY_ZONE2_RIM) zone = 2;
    }
    if (zone != null && (best == null || rank[zone] < rank[best.zone])) best = { zone, kind: item.kind };
  }
  return best;
}

function openingPoint(plan, opening) {
  const wall = (plan.walls || []).find((w) => w.id === opening.wallId) || (plan.walls || [])[opening.wallIndex];
  if (!wall) return null;
  const t = Number(opening.t);
  if (!Number.isFinite(t)) return null;
  return [wall.a[0] + (wall.b[0] - wall.a[0]) * t, wall.a[1] + (wall.b[1] - wall.a[1]) * t];
}

function batteriesOf(plan) {
  const out = [];
  for (const item of plan?.equipment || []) {
    if (item?.kind !== "battery") continue;
    out.push({
      x: Number(item.x) + (Number(item.w) || 0.6) / 2,
      z: Number(item.z) + (Number(item.d) || 0.4) / 2,
      w: Number(item.w) || 0.6,
      d: Number(item.d) || 0.4,
    });
  }
  for (const piece of plan?.furniture || []) {
    if (piece?.type !== "homebatt" || piece.hidden) continue;
    out.push({ x: Number(piece.x), z: Number(piece.z), w: Number(piece.w) || 0.7, d: Number(piece.d) || 0.18 });
  }
  return out.filter((b) => Number.isFinite(b.x) && Number.isFinite(b.z));
}

function appliancesOf(plan) {
  const out = [];
  for (const fixture of plan?.fixtures || []) {
    if (fixture.kind === "hwu") out.push({ x: fixture.x, z: fixture.z, name: "hot-water unit" });
  }
  for (const piece of plan?.furniture || []) {
    if (piece.hidden) continue;
    if (piece.type === "hwu") out.push({ x: piece.x, z: piece.z, name: "hot-water unit" });
  }
  return out;
}

function cookingOf(plan) {
  return (plan?.furniture || []).filter((piece) => COOKING.has(piece?.type) && !piece.hidden);
}

function sinksOf(plan) {
  const out = [];
  for (const fixture of plan?.fixtures || []) {
    if (fixture.kind === "sink" || fixture.kind === "basin" || fixture.kind === "laundry") {
      out.push({ x: fixture.x, z: fixture.z });
    }
  }
  for (const piece of plan?.furniture || []) {
    if (piece.hidden) continue;
    if (piece.type === "sink" || piece.type === "basin" || piece.type === "laundry" || piece.type === "tub") {
      out.push({ x: piece.x, z: piece.z });
    }
  }
  return out;
}

function boardFront(plan, board) {
  const hit = nearestWall([board.x, board.z], plan.walls || [], 0.45);
  let nx = 1;
  let nz = 0;
  let tx = 0;
  let tz = 1;
  if (hit) {
    const dx = hit.wall.b[0] - hit.wall.a[0];
    const dz = hit.wall.b[1] - hit.wall.a[1];
    const len = Math.hypot(dx, dz) || 1;
    tx = dx / len;
    tz = dz / len;
    nx = -tz;
    nz = tx;
    const vx = board.x - hit.point[0];
    const vz = board.z - hit.point[1];
    if (vx * nx + vz * nz < 0) {
      nx = -nx;
      nz = -nz;
    }
  }
  const hw = 0.2;
  const depth = BOARD_CLEAR_M;
  const corners = [
    [board.x - tx * hw, board.z - tz * hw],
    [board.x + tx * hw, board.z + tz * hw],
    [board.x + tx * hw + nx * depth, board.z + tz * hw + nz * depth],
    [board.x - tx * hw + nx * depth, board.z - tz * hw + nz * depth],
  ];
  return { corners, nx, nz, tx, tz, depth };
}

function pointInFront(board, front, x, z) {
  const vx = x - board.x;
  const vz = z - board.z;
  const along = vx * front.nx + vz * front.nz;
  const across = vx * front.tx + vz * front.tz;
  return along > 0.02 && along < front.depth && Math.abs(across) < 0.28;
}

function segsIntersect(a, b, c, d) {
  const cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

function minSegDist(a, b, c, d) {
  if (segsIntersect(a, b, c, d)) return 0;
  return Math.min(projectOnSeg(a, c, d).dist, projectOnSeg(b, c, d).dist, projectOnSeg(c, a, b).dist, projectOnSeg(d, a, b).dist);
}

function nearlyParallel(a, b, c, d) {
  const d1x = b[0] - a[0];
  const d1z = b[1] - a[1];
  const d2x = d[0] - c[0];
  const d2z = d[1] - c[1];
  const l1 = Math.hypot(d1x, d1z);
  const l2 = Math.hypot(d2x, d2z);
  if (l1 < 1e-6 || l2 < 1e-6) return false;
  const cross = Math.abs((d1x / l1) * (d2z / l2) - (d1z / l1) * (d2x / l2));
  return cross < 0.26;
}

function overlapLen(a, b, c, d) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  const proj = (p) => (p[0] - a[0]) * ux + (p[1] - a[1]) * uz;
  const a0 = 0;
  const a1 = len;
  const b0 = Math.min(proj(c), proj(d));
  const b1 = Math.max(proj(c), proj(d));
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

function parallelClose(runA, runB, limit) {
  if (!runA?.a || !runA?.b || !runB?.a || !runB?.b) return false;
  if (!nearlyParallel(runA.a, runA.b, runB.a, runB.b)) return false;
  if (overlapLen(runA.a, runA.b, runB.a, runB.b) < 0.05) return false;
  return minSegDist(runA.a, runA.b, runB.a, runB.b) < limit - 1e-9;
}

function wallCorners(walls) {
  const pts = [];
  for (const wall of walls || []) {
    pts.push(wall.a, wall.b);
  }
  return pts;
}

export function auChecks(plan) {
  const checks = [];
  const rooms = roomsOf(plan);
  const fittings = plan?.fittings || [];
  const cables = plan?.cables || [];
  const electricalOn = fittings.length > 0 || cables.length > 0;

  for (const fitting of fittings) {
    const x = Number(fitting.x);
    const z = Number(fitting.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    const h = fittingMountH(fitting);
    const room = roomAt(rooms, x, z);
    const wet = wetZoneAt(plan, x, z);

    if (fitting.kind === "board") {
      if (h > MAIN_SWITCH_MAX_H + 1e-9) {
        add(checks, "error", "board-height", "AS/NZS 3000 cl. 2.3.3.4", `Switchboard operating height is ${h.toFixed(2)} m AFFL, above 2.00 m`);
      }
      if (wet && wet.zone <= 3 && (wet.kind === "shower" || wet.kind === "bath")) {
        add(checks, "error", "board-wet", "AS/NZS 3000 cl. 2.10.2.5", "Switchboard sits in a bath or shower zone");
      }
      if (room && WET_ROOM.test(room.name || "") && wet && wet.zone <= 3) {
        add(checks, "error", "board-wet-room", "AS/NZS 3000 cl. 2.10.2.5", `Switchboard sits in ${room.name}`);
      }
      for (const sink of sinksOf(plan)) {
        if (Math.hypot(x - sink.x, z - sink.z) < 0.35) {
          add(checks, "error", "board-sink", "AS/NZS 3000 cl. 2.10.2.5", "Switchboard sits above a sink, basin, tub, or laundry trough");
          break;
        }
      }
      for (const cooker of cookingOf(plan)) {
        if (Math.hypot(x - cooker.x, z - cooker.z) < 0.4) {
          add(checks, "error", "board-cook", "AS/NZS 3000 cl. 2.10.2.5", "Switchboard sits above a cooking appliance");
          break;
        }
      }
      const front = boardFront(plan, fitting);
      let blocked = false;
      for (const piece of plan.furniture || []) {
        if (piece.hidden) continue;
        if (pointInFront(fitting, front, piece.x, piece.z)) blocked = true;
      }
      for (const item of plan.equipment || []) {
        const cx = Number(item.x) + (Number(item.w) || 0) / 2;
        const cz = Number(item.z) + (Number(item.d) || 0) / 2;
        if (pointInFront(fitting, front, cx, cz)) blocked = true;
      }
      if (blocked) {
        add(checks, "error", "board-clear", "AS/NZS 3000 cl. 2.10.2.2", "Switchboard front clearance is under 0.60 m");
      }
      if (room && HALL.test(room.name || "")) {
        add(checks, "warning", "board-egress", "AS/NZS 3000 cl. 2.10.2.5", `Switchboard is in ${room.name}; a corridor cupboard needs doors sealed against smoke`);
      }
    }

    if (WET_KINDS.has(fitting.kind)) {
      if (wet && (wet.kind === "shower" || wet.kind === "bath") && wet.zone <= 1) {
        add(
          checks,
          "error",
          "wet-zone01",
          "AS/NZS 3000 cl. 6.2.4",
          `${fitting.kind === "switch" ? "Switch" : "Power point"} sits in wet-area Zone ${wet.zone}`,
        );
      } else if (wet && wet.zone === 2 && fitting.kind === "point") {
        add(checks, "error", "wet-zone2-gpo", "AS/NZS 3000 cl. 6.2.4.2", "Power point sits in wet-area Zone 2");
      } else if (wet && wet.zone === 2 && fitting.kind === "switch" && h < WET_FLOOR_MIN_H - 1e-9) {
        add(checks, "error", "wet-zone2-switch", "AS/NZS 3000 cl. 6.2.4.3", "Switch in Zone 2 is under 0.30 m AFFL");
      } else if (wet && wet.zone === 2 && fitting.kind === "switch") {
        add(checks, "warning", "wet-zone2-ip", "AS/NZS 3000 cl. 6.2.4.1", "Switch in Zone 2 needs IPX4");
      }
      if (wet && wet.zone === 3 && h < WET_FLOOR_MIN_H - 1e-9) {
        add(checks, "error", "wet-zone3-h", "AS/NZS 3000 cl. 6.2.4", `${fitting.kind === "switch" ? "Switch" : "Power point"} in Zone 3 is under 0.30 m AFFL`);
      }
      if (room && WET_ROOM.test(room.name || "") && h < WET_FLOOR_MIN_H - 1e-9) {
        add(checks, "error", "wet-floor-h", "AS/NZS 3000 cl. 6.2.4.2", `${fitting.kind === "switch" ? "Switch" : "Power point"} in ${room.name} is under 0.30 m AFFL`);
      }
      for (const cooker of cookingOf(plan)) {
        const box = furnitureBox(cooker);
        if (distToBox(x, z, box) < COOKTOP_ZONE && h >= 0.85) {
          add(checks, "error", "cook-zone", "AS/NZS 3000 cl. 4.7.3", `${fitting.kind === "switch" ? "Switch" : "Power point"} is within 150 mm of a cooking surface`);
        }
      }
    }

    if (fitting.kind === "smoke") {
      for (const corner of wallCorners(plan.walls)) {
        if (dist([x, z], corner) < SMOKE_CORNER - 1e-9) {
          add(checks, "error", "smoke-corner", "AS 3786 / QLD", "Smoke alarm is within 300 mm of a wall corner");
          break;
        }
      }
      for (const light of fittings) {
        if (light.kind !== "light") continue;
        if (Math.hypot(x - light.x, z - light.z) < SMOKE_LIGHT - 1e-9) {
          add(checks, "error", "smoke-light", "AS 3786 / QLD", "Smoke alarm is within 300 mm of a light fitting");
          break;
        }
      }
    }
  }

  if (electricalOn && rooms.length) {
    const smokes = fittings.filter((f) => f.kind === "smoke");
    const bedrooms = rooms.filter((room) => BEDROOM.test(room.name || ""));
    const halls = rooms.filter((room) => HALL.test(room.name || ""));
    for (const room of bedrooms) {
      if (!smokes.some((s) => pointInPoly([s.x, s.z], room.points))) {
        add(checks, "error", "smoke-bedroom", "AS 3786 / QLD", `No smoke alarm in ${room.name}`);
      }
    }
    if (halls.length) {
      for (const room of halls) {
        if (!smokes.some((s) => pointInPoly([s.x, s.z], room.points))) {
          add(checks, "error", "smoke-hall", "AS 3786 / QLD", `No smoke alarm in ${room.name}`);
        }
      }
    } else if (bedrooms.length && !smokes.some((s) => {
      const room = roomAt(rooms, s.x, s.z);
      return room && !BEDROOM.test(room.name || "");
    })) {
      add(checks, "error", "smoke-path", "AS 3786 / QLD", "No smoke alarm between the bedrooms and the rest of the storey");
    }
    if (!bedrooms.length && rooms.length && !smokes.length) {
      add(checks, "error", "smoke-storey", "AS 3786 / QLD", "This storey has no smoke alarm on the exit path");
    }
  }

  const dataCables = cables.filter((c) => cableType(c) === "data");
  const lvCables = cables.filter((c) => LV_CABLES.has(cableType(c)));
  for (const data of dataCables) {
    for (const lv of lvCables) {
      if (parallelClose(data, lv, DATA_LV_SEP)) {
        add(checks, "error", "data-lv", "AS/CA S009 Table G1", "Data cable runs within 50 mm of an LV cable with no barrier shown");
      }
    }
    for (const pipe of plan?.pipes || []) {
      if (pipeType(pipe) !== "hot") continue;
      if (parallelClose(data, pipe, DATA_HAZARD_SEP)) {
        add(checks, "error", "data-hot", "AS/CA S009 cl. 9.2.2", "Data cable runs within 150 mm of a hot-water service");
      } else if (parallelClose(data, pipe, DATA_LV_SEP)) {
        add(checks, "warning", "data-plumb", "AS/CA S009 cl. 9.2.1", "Data cable runs within 50 mm of a plumbing service");
      }
    }
    for (const pipe of plan?.pipes || []) {
      if (pipeType(pipe) === "hot") continue;
      if (parallelClose(data, pipe, DATA_LV_SEP)) {
        add(checks, "warning", "data-plumb", "AS/CA S009 cl. 9.2.1", "Data cable runs within 50 mm of a plumbing service");
      }
    }
  }

  const dataPoints = fittings.filter((f) => f.kind === "data");
  const gpos = fittings.filter((f) => f.kind === "point");
  if (dataPoints.length) {
    const served = dataPoints.some((d) => gpos.some((g) => Math.hypot(d.x - g.x, d.z - g.z) <= NBN_GPO_MAX + 1e-9));
    if (!served) {
      add(checks, "warning", "nbn-gpo", "nbn NTD location guide", "No power point is within 1.00 m of a data point used as the NTD");
    }
  }

  for (const battery of batteriesOf(plan)) {
    const room = roomAt(rooms, battery.x, battery.z);
    if (room && HABITABLE.test(room.name || "")) {
      add(checks, "error", "batt-room", "AS/NZS 5139 cl. 4.2.2.2", `Home battery sits in ${room.name}, a habitable room`);
    }
    for (const opening of plan.openings || []) {
      const p = openingPoint(plan, opening);
      if (!p) continue;
      if (Math.hypot(battery.x - p[0], battery.z - p[1]) < BATTERY_CLEAR - 1e-9) {
        const kind = opening.type === "window" ? "window" : "exit";
        add(
          checks,
          "error",
          kind === "window" ? "batt-window" : "batt-exit",
          "AS/NZS 5139 cl. 4.2.2.2",
          `Home battery is within 600 mm of a ${kind}`,
        );
      }
    }
    for (const app of appliancesOf(plan)) {
      if (Math.hypot(battery.x - app.x, battery.z - app.z) < BATTERY_CLEAR - 1e-9) {
        add(checks, "error", "batt-appliance", "AS/NZS 5139 cl. 4.2.2.2", `Home battery is within 600 mm of a ${app.name}`);
      }
    }
    if (room && !HABITABLE.test(room.name || "")) {
      add(
        checks,
        "warning",
        "batt-barrier",
        "AS/NZS 5139 cl. 4.2.4.2",
        "Keep a non-combustible barrier 600 mm each side and 900 mm above the battery where a habitable room is behind, beside, or above",
      );
    }
  }

  const seen = new Set();
  return checks.filter((item) => {
    const key = `${item.severity}|${item.code}|${item.text}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function auOverlays(plan) {
  const overlays = [];
  for (const fitting of plan?.fittings || []) {
    if (fitting.kind !== "board") continue;
    overlays.push({ kind: "board", corners: boardFront(plan, fitting).corners });
  }
  for (const item of wetContainers(plan)) {
    if (item.kind === "shower") {
      overlays.push({ kind: "wet", zone: 1, x: item.x, z: item.z, r: SHOWER_ZONE1_R });
      overlays.push({ kind: "wet", zone: 2, x: item.x, z: item.z, r: SHOWER_ZONE2_R });
    } else if (item.kind === "bath") {
      overlays.push({
        kind: "wet-box",
        zone: 2,
        minX: item.box.minX - BATH_ZONE2_OUT,
        minZ: item.box.minZ - BATH_ZONE2_OUT,
        maxX: item.box.maxX + BATH_ZONE2_OUT,
        maxZ: item.box.maxZ + BATH_ZONE2_OUT,
      });
    } else if (item.kind === "sink") {
      overlays.push({ kind: "wet", zone: 2, x: item.x, z: item.z, r: item.rim + SINK_ZONE2_RIM });
    } else if (item.kind === "laundry") {
      overlays.push({ kind: "wet", zone: 2, x: item.x, z: item.z, r: item.rim + LAUNDRY_ZONE2_RIM });
    }
  }
  for (const battery of batteriesOf(plan)) {
    overlays.push({ kind: "battery", x: battery.x, z: battery.z, r: BATTERY_CLEAR });
  }
  return overlays;
}

export function auCheckLines(plan) {
  return auChecks(plan).map((item) => item.text);
}
