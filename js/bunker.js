// Underground bunker planning for schema 7. Optional. A missing bunker is no bunker.
// Quantities only. No document and no Three.js.

import { bounds, dist, uid } from "./geom.js";
import { groundHeight } from "./site.js";

export const WALL_SYSTEMS = ["rc-250", "rc-300", "rc-350", "block-200"];
export const SOIL_TYPES = ["sand", "clay", "reactive-clay", "rock"];
export const SURCHARGE_PRESETS = ["none", "house-load", "vehicle"];
export const FOUNDATION_TYPES = ["raft", "strip-slab"];
export const FILTER_BANKS = ["hepa-carbon", "nbc", "none"];
export const BUNKER_WALL_KINDS = ["retaining", "partition"];
export const BUNKER_OPENING_TYPES = ["blast-door", "airlock-door", "interior-door"];
export const BUNKER_FEATURE_TYPES = ["stair-hatch", "escape-shaft", "column", "sump", "vent-intake", "vent-exhaust"];
export const BUNKER_DISCLAIMER =
  "Planning estimate only — structural and geotechnical engineering sign-off required before excavation or construction.";

const WALL_THICK = { "rc-250": 0.25, "rc-300": 0.3, "rc-350": 0.35, "block-200": 0.2 };
const SOIL_UNIT = { sand: 18, clay: 19, "reactive-clay": 20, rock: 24 };
const SOIL_KA = { sand: 0.33, clay: 0.45, "reactive-clay": 0.55, rock: 0.2 };
const SURCHARGE_KPA = { none: 0, "house-load": 10, vehicle: 20 };
const MESH = [
  { spec: "SL82", kgM2: 4.5, maxSpan: 4 },
  { spec: "SL92", kgM2: 6.2, maxSpan: 6 },
  { spec: "SL102", kgM2: 8.1, maxSpan: 99 },
];

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function pair(value, fallback = [0, 0]) {
  if (!Array.isArray(value) || value.length < 2) return [...fallback];
  return [num(value[0], fallback[0]), num(value[1], fallback[1])];
}

function flag(value, fallback) {
  return value == null ? fallback : Boolean(value);
}

function houseBox(plan) {
  return bounds(plan?.walls || []) || { minX: 0, minZ: 0, maxX: 6, maxZ: 4, w: 6, h: 4 };
}

export function wallThicknessFor(system, explicit) {
  if (Number.isFinite(Number(explicit)) && Number(explicit) > 0.08) return round3(clamp(Number(explicit), 0.15, 0.5));
  return WALL_THICK[system] || 0.3;
}

export function defaultBunker(plan) {
  const box = houseBox(plan);
  const inset = 0.2;
  const x0 = round3(box.minX + inset);
  const z0 = round3(box.minZ + inset);
  const x1 = round3(box.maxX - inset);
  const z1 = round3(box.maxZ - inset);
  const midX = round3(x0 + Math.max(1.6, (x1 - x0) * 0.28));
  const walls = [
    { id: "bw-s", a: [x0, z0], b: [x1, z0], kind: "retaining" },
    { id: "bw-e", a: [x1, z0], b: [x1, z1], kind: "retaining" },
    { id: "bw-n", a: [x1, z1], b: [x0, z1], kind: "retaining" },
    { id: "bw-w", a: [x0, z1], b: [x0, z0], kind: "retaining" },
    { id: "bw-p", a: [midX, z0], b: [midX, z1], kind: "partition" },
  ];
  const chamberX = round3((midX + x1) / 2);
  const chamberZ = round3((z0 + z1) / 2);
  const escapeX = round3(box.maxX + 3.2);
  const escapeZ = round3((box.minZ + box.maxZ) / 2);
  return normalizeBunker({
    floorElevationM: -3,
    clearHeightM: 2.5,
    overDigMarginM: 0.8,
    wallSystem: "rc-300",
    counterfortSpacingM: 0,
    soilType: "clay",
    surchargePreset: "house-load",
    foundationType: "raft",
    baseSlabThicknessM: 0.25,
    footingWidthM: 0.6,
    footingDepthM: 0.4,
    roofSlabThicknessM: 0.25,
    overburdenM: 0.3,
    waterproofing: { tanking: true, drainageCell: true, agPipe: true, waterstop: true, sumpPit: true, dualPumpBattery: true },
    ventilation: { occupants: 4, filterBank: "hepa-carbon", handCrankBlower: true, blastValves: true },
    walls,
    openings: [
      { id: "bo-blast", wallId: "bw-p", t: 0.5, type: "blast-door", width: 0.9 },
      { id: "bo-air", wallId: "bw-w", t: 0.35, type: "airlock-door", width: 0.9 },
    ],
    features: [
      { id: "bf-hatch", type: "stair-hatch", x: chamberX, z: chamberZ, label: "Stair hatch" },
      { id: "bf-sump", type: "sump", x: round3(x1 - 0.6), z: round3(z0 + 0.6), label: "Sump" },
      { id: "bf-escape", type: "escape-shaft", x: escapeX, z: escapeZ, label: "Escape shaft" },
      { id: "bf-in", type: "vent-intake", x: round3(box.minX - 1.2), z: round3(box.minZ - 0.4), label: "Intake" },
      { id: "bf-out", type: "vent-exhaust", x: round3(box.maxX + 1.2), z: round3(box.maxZ + 0.4), label: "Exhaust" },
      { id: "bf-col", type: "column", x: chamberX, z: round3(z0 + 0.8), label: "Column" },
    ],
  });
}

export function normalizeBunker(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const wallSystem = WALL_SYSTEMS.includes(raw.wallSystem) ? raw.wallSystem : "rc-300";
  const water = raw.waterproofing && typeof raw.waterproofing === "object" ? raw.waterproofing : {};
  const vent = raw.ventilation && typeof raw.ventilation === "object" ? raw.ventilation : {};
  const walls = (Array.isArray(raw.walls) ? raw.walls : []).map((wall, i) => ({
    id: wall?.id ? String(wall.id) : `bw-${i + 1}`,
    a: pair(wall?.a),
    b: pair(wall?.b, [1, 0]),
    kind: BUNKER_WALL_KINDS.includes(wall?.kind) ? wall.kind : "retaining",
    ...(wall?.thicknessM != null ? { thicknessM: wallThicknessFor(wallSystem, wall.thicknessM) } : {}),
  }));
  const openings = (Array.isArray(raw.openings) ? raw.openings : []).map((op, i) => ({
    id: op?.id ? String(op.id) : `bo-${i + 1}`,
    wallId: op?.wallId ? String(op.wallId) : walls[0]?.id || "",
    t: clamp(num(op?.t, 0.5), 0.05, 0.95),
    type: BUNKER_OPENING_TYPES.includes(op?.type) ? op.type : "interior-door",
    width: clamp(num(op?.width, 0.9), 0.6, 1.4),
  }));
  const features = (Array.isArray(raw.features) ? raw.features : [])
    .filter((feature) => BUNKER_FEATURE_TYPES.includes(feature?.type))
    .map((feature, i) => ({
      id: feature.id ? String(feature.id) : `bf-${i + 1}`,
      type: feature.type,
      x: num(feature.x, 0),
      z: num(feature.z, 0),
      rot: num(feature.rot, 0),
      label: feature.label ? String(feature.label).slice(0, 32) : "",
    }));
  return {
    floorElevationM: round3(clamp(num(raw.floorElevationM, -3), -6, -1.8)),
    clearHeightM: round3(clamp(num(raw.clearHeightM, 2.5), 2.1, 3.6)),
    overDigMarginM: round3(clamp(num(raw.overDigMarginM, 0.8), 0.4, 1.5)),
    wallSystem,
    wallThicknessM: wallThicknessFor(wallSystem, raw.wallThicknessM),
    counterfortSpacingM: raw.counterfortSpacingM ? round3(clamp(num(raw.counterfortSpacingM, 0), 0, 6)) : 0,
    soilType: SOIL_TYPES.includes(raw.soilType) ? raw.soilType : "clay",
    surchargePreset: SURCHARGE_PRESETS.includes(raw.surchargePreset) ? raw.surchargePreset : "house-load",
    foundationType: FOUNDATION_TYPES.includes(raw.foundationType) ? raw.foundationType : "raft",
    baseSlabThicknessM: round3(clamp(num(raw.baseSlabThicknessM, 0.25), 0.15, 0.6)),
    footingWidthM: round3(clamp(num(raw.footingWidthM, 0.6), 0.3, 1.2)),
    footingDepthM: round3(clamp(num(raw.footingDepthM, 0.4), 0.2, 1)),
    roofSlabThicknessM: round3(clamp(num(raw.roofSlabThicknessM, 0.25), 0.15, 0.6)),
    overburdenM: round3(clamp(num(raw.overburdenM, 0.3), 0, 1.5)),
    waterproofing: {
      tanking: flag(water.tanking, true),
      drainageCell: flag(water.drainageCell, true),
      agPipe: flag(water.agPipe, true),
      waterstop: flag(water.waterstop, true),
      sumpPit: flag(water.sumpPit, true),
      dualPumpBattery: flag(water.dualPumpBattery, true),
    },
    ventilation: {
      occupants: Math.round(clamp(num(vent.occupants, 4), 1, 20)),
      filterBank: FILTER_BANKS.includes(vent.filterBank) ? vent.filterBank : "hepa-carbon",
      handCrankBlower: flag(vent.handCrankBlower, true),
      blastValves: flag(vent.blastValves, true),
    },
    walls,
    openings,
    features,
  };
}

export function cloneBunker(raw) {
  const bunker = normalizeBunker(raw);
  if (!bunker) return null;
  return {
    ...bunker,
    waterproofing: { ...bunker.waterproofing },
    ventilation: { ...bunker.ventilation },
    walls: bunker.walls.map((wall) => ({ ...wall, a: [...wall.a], b: [...wall.b] })),
    openings: bunker.openings.map((op) => ({ ...op })),
    features: bunker.features.map((feature) => ({ ...feature })),
  };
}

export function bunkerFootprint(bunker) {
  const walls = (bunker?.walls || []).filter((wall) => wall.kind === "retaining");
  const pts = [];
  for (const wall of walls.length ? walls : bunker?.walls || []) {
    pts.push(wall.a, wall.b);
  }
  if (!pts.length) return null;
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p[0]);
    minZ = Math.min(minZ, p[1]);
    maxX = Math.max(maxX, p[0]);
    maxZ = Math.max(maxZ, p[1]);
  }
  return { minX, minZ, maxX, maxZ, w: maxX - minX, d: maxZ - minZ };
}

export function bunkerCuts(plan) {
  const box = bunkerFootprint(plan?.bunker);
  if (!box) return [];
  const m = plan.bunker.overDigMarginM || 0.8;
  return [[
    [box.minX - m, box.minZ - m],
    [box.maxX + m, box.minZ - m],
    [box.maxX + m, box.maxZ + m],
    [box.minX - m, box.maxZ + m],
  ]];
}

function wallLen(wall) {
  return dist(wall.a, wall.b);
}

function sampleGround(plan, sampler, x, z) {
  if (typeof sampler === "function") {
    const y = Number(sampler(x, z));
    if (Number.isFinite(y)) return y;
  }
  return groundHeight(x, z, plan);
}

function meshFor(span) {
  return MESH.find((row) => span <= row.maxSpan) || MESH[MESH.length - 1];
}

function escapeClear(plan, feature, margin = 2) {
  const box = houseBox(plan);
  if (!feature) return false;
  return (
    feature.x < box.minX - margin ||
    feature.x > box.maxX + margin ||
    feature.z < box.minZ - margin ||
    feature.z > box.maxZ + margin
  );
}

function alignedCount(plan, bunker) {
  let aligned = 0;
  const targets = [
    ...(plan?.walls || []).flatMap((wall) => [wall.a, wall.b]),
    ...(plan?.stumps || []).map((stump) => [stump.x, stump.z]),
  ];
  const sources = [
    ...bunker.walls.filter((wall) => wall.kind === "retaining").flatMap((wall) => [wall.a, wall.b]),
    ...bunker.features.filter((feature) => feature.type === "column").map((feature) => [feature.x, feature.z]),
  ];
  for (const src of sources) {
    if (targets.some((dst) => dist(src, dst) <= 0.35)) aligned += 1;
  }
  return aligned;
}

export function bunkerTakeoff(plan, terrainSampler) {
  const bunker = normalizeBunker(plan?.bunker);
  if (!bunker) return null;
  const box = bunkerFootprint(bunker);
  const warnings = [];
  if (!box || box.w < 1 || box.d < 1) {
    return { disclaimer: BUNKER_DISCLAIMER, warnings: ["Bunker footprint is too small."], bulkCutM3: 0 };
  }
  const margin = bunker.overDigMarginM;
  const cutW = box.w + margin * 2;
  const cutD = box.d + margin * 2;
  const floorY = bunker.floorElevationM;
  const centreGround = sampleGround(plan, terrainSampler, (box.minX + box.maxX) / 2, (box.minZ + box.maxZ) / 2);
  const cutDepth = Math.max(0.2, centreGround - floorY + bunker.baseSlabThicknessM);
  const bulkCutM3 = round3(cutW * cutD * cutDepth);
  const drainageGravelM3 = bunker.waterproofing.drainageCell ? round3(box.w * box.d * 0.15) : 0;
  const structuralBackfillM3 = round3(margin * 2 * (box.w + box.d) * cutDepth * 0.5);
  const netSpoilM3 = round3(Math.max(0, bulkCutM3 - structuralBackfillM3));
  const shoringRequired = cutDepth > 1.5 || bunker.soilType === "reactive-clay";
  if (shoringRequired) warnings.push("Cut depth or reactive clay needs shoring or a battered excavation.");

  const peri = 2 * (box.w + box.d);
  const footingConcreteM3 =
    bunker.foundationType === "raft" ? 0 : round3(peri * bunker.footingWidthM * bunker.footingDepthM);
  const baseSlabConcreteM3 = round3(box.w * box.d * bunker.baseSlabThicknessM);
  const roofSlabConcreteM3 = round3(box.w * box.d * bunker.roofSlabThicknessM);
  const mesh = meshFor(Math.min(box.w, box.d));
  const meshAreaM2 = round3(box.w * box.d * 2);

  const wallRows = [];
  let retainingWallConcreteM3 = 0;
  let partitionConcreteM3 = 0;
  let formworkM2 = 0;
  let counterfortCount = 0;
  let maxBuried = 0;
  let walkout = 0;
  for (const wall of bunker.walls) {
    const len = wallLen(wall);
    if (len < 0.2) continue;
    const mx = (wall.a[0] + wall.b[0]) / 2;
    const mz = (wall.a[1] + wall.b[1]) / 2;
    const ground = sampleGround(plan, terrainSampler, mx, mz);
    const buriedHeightM = round3(Math.max(0, ground - floorY));
    const isWalkout = buriedHeightM < 0.6;
    const thick = wall.thicknessM || bunker.wallThicknessM;
    const height = bunker.clearHeightM + bunker.roofSlabThicknessM;
    const volume = round3(len * thick * height);
    if (wall.kind === "partition") partitionConcreteM3 += volume;
    else retainingWallConcreteM3 += volume;
    formworkM2 += round3(len * height * 2);
    maxBuried = Math.max(maxBuried, buriedHeightM);
    if (isWalkout) walkout += 1;
    if (wall.kind === "retaining" && bunker.counterfortSpacingM > 0.5) {
      counterfortCount += Math.max(0, Math.floor(len / bunker.counterfortSpacingM));
    }
    wallRows.push({ id: wall.id, kind: wall.kind, lengthM: round3(len), buriedHeightM, isWalkout });
  }
  retainingWallConcreteM3 = round3(retainingWallConcreteM3);
  partitionConcreteM3 = round3(partitionConcreteM3);
  formworkM2 = round3(formworkM2);
  const lateralPressureKpa = round3(
    SOIL_KA[bunker.soilType] * SOIL_UNIT[bunker.soilType] * Math.max(maxBuried, 0.5) + SURCHARGE_KPA[bunker.surchargePreset],
  );
  if (maxBuried > 2.4) warnings.push("Buried retaining height is over 2.4 m.");
  if ((bunker.soilType === "clay" || bunker.soilType === "reactive-clay" || bunker.surchargePreset !== "none") && bunker.wallSystem === "block-200") {
    warnings.push("Clay or surcharge suggests reinforced concrete thicker than 200 mm block.");
  }
  if (maxBuried > 2.4 && !(bunker.counterfortSpacingM > 0)) warnings.push("Counterforts are advised for this buried height.");

  const totalConcreteM3 = round3(footingConcreteM3 + baseSlabConcreteM3 + roofSlabConcreteM3 + retainingWallConcreteM3 + partitionConcreteM3);
  const rebarMetres = round3(meshAreaM2 * 4 + peri * 8);
  const rebarKg = round3(meshAreaM2 * mesh.kgM2 + rebarMetres * 0.89);
  const loadTransferAlignedCount = alignedCount(plan, bunker);
  if (loadTransferAlignedCount < 2) warnings.push("Few bunker walls or columns sit under house walls or stumps.");

  const tankingM2 = bunker.waterproofing.tanking ? round3(peri * Math.max(maxBuried, bunker.clearHeightM) + box.w * box.d) : 0;
  const drainageCellM2 = bunker.waterproofing.drainageCell ? round3(peri * Math.max(maxBuried, bunker.clearHeightM)) : 0;
  const waterstopM = bunker.waterproofing.waterstop ? round3(peri) : 0;
  const agPipeM = bunker.waterproofing.agPipe ? round3(peri + margin * 4) : 0;
  const geofabricM2 = bunker.waterproofing.agPipe ? round3(agPipeM * 0.6) : 0;
  const sumpCount = bunker.features.filter((feature) => feature.type === "sump").length || (bunker.waterproofing.sumpPit ? 1 : 0);
  const pumpCount = bunker.waterproofing.dualPumpBattery ? 2 : sumpCount ? 1 : 0;
  if (!bunker.waterproofing.tanking || !bunker.waterproofing.agPipe) warnings.push("Tanking and ag-pipe are the usual drainage pair.");

  const hatch = bunker.features.find((feature) => feature.type === "stair-hatch");
  const escape = bunker.features.find((feature) => feature.type === "escape-shaft");
  const intake = bunker.features.find((feature) => feature.type === "vent-intake");
  const exhaust = bunker.features.find((feature) => feature.type === "vent-exhaust");
  const stairCutoutM2 = hatch ? 1.8 : 0;
  const blastDoorCount = bunker.openings.filter((op) => op.type === "blast-door").length;
  const airlockDoorCount = bunker.openings.filter((op) => op.type === "airlock-door").length;
  const escapeShaftM = escape ? round3(Math.max(0.5, sampleGround(plan, terrainSampler, escape.x, escape.z) - floorY)) : 0;
  const escapeClearOfHouse = escapeClear(plan, escape);
  if (escape && !escapeClearOfHouse) warnings.push("Escape shaft sits inside the house collapse zone.");
  const bunkerVolumeM3 = round3(box.w * box.d * bunker.clearHeightM);
  const freshAirLs = round3(bunker.ventilation.occupants * 10);
  const freshAirM3h = round3(freshAirLs * 3.6);
  const ductRunM = round3(
    (intake ? dist([intake.x, intake.z], [(box.minX + box.maxX) / 2, (box.minZ + box.maxZ) / 2]) : 0) +
      (exhaust ? dist([exhaust.x, exhaust.z], [(box.minX + box.maxX) / 2, (box.minZ + box.maxZ) / 2]) : 0),
  );
  const ventSeparationM = intake && exhaust ? round3(dist([intake.x, intake.z], [exhaust.x, exhaust.z])) : 0;
  const ventSeparationOk = ventSeparationM >= 3;
  if (intake && exhaust && !ventSeparationOk) warnings.push("Vent intake and exhaust should be at least 3 m apart.");

  return {
    disclaimer: BUNKER_DISCLAIMER,
    warnings,
    bulkCutM3,
    drainageGravelM3,
    structuralBackfillM3,
    netSpoilM3,
    shoringRequired,
    footingConcreteM3,
    baseSlabConcreteM3,
    roofSlabConcreteM3,
    totalConcreteM3,
    vapourBarrierM2: round3(box.w * box.d),
    meshSpec: mesh.spec,
    meshAreaM2,
    rebarMetres,
    rebarKg,
    loadTransferAlignedCount,
    walls: wallRows,
    retainingWallConcreteM3,
    partitionConcreteM3,
    formworkM2,
    counterfortCount,
    lateralPressureKpa,
    walkoutWallCount: walkout,
    tankingM2,
    drainageCellM2,
    waterstopM,
    agPipeM,
    geofabricM2,
    sumpCount,
    pumpCount,
    stairCutoutM2,
    blastDoorCount,
    airlockDoorCount,
    escapeShaftM,
    escapeClearOfHouse,
    bunkerVolumeM3,
    freshAirLs,
    freshAirM3h,
    ductRunM,
    blastValveCount: bunker.ventilation.blastValves ? 2 : 0,
    filterBank: bunker.ventilation.filterBank,
    handCrankBlowerCount: bunker.ventilation.handCrankBlower ? 1 : 0,
    ventSeparationM,
    ventSeparationOk,
    footprint: box,
  };
}

export function addBunkerWall(bunker, a, b, kind) {
  const next = cloneBunker(bunker);
  if (!next || dist(a, b) < 0.4) return next;
  next.walls.push({ id: uid("bw"), a: [...a], b: [...b], kind: kind === "partition" ? "partition" : "retaining" });
  return next;
}

export function addBunkerFeature(bunker, type, x, z) {
  const next = cloneBunker(bunker);
  if (!next || !BUNKER_FEATURE_TYPES.includes(type)) return next;
  next.features.push({ id: uid("bf"), type, x, z, rot: 0, label: "" });
  return next;
}

export function addBunkerOpening(bunker, wallId, t, type) {
  const next = cloneBunker(bunker);
  if (!next || !next.walls.some((wall) => wall.id === wallId)) return next;
  next.openings.push({
    id: uid("bo"),
    wallId,
    t: clamp(t, 0.05, 0.95),
    type: BUNKER_OPENING_TYPES.includes(type) ? type : "blast-door",
    width: 0.9,
  });
  return next;
}
