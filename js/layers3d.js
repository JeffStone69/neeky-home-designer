// 3D layer visibility. View only, not saved. Schema 7 stays unchanged.
import { wrapRuns } from "./barriers.js";
import { ghostMat, glassGhost } from "./look3d.js";

export const LAYER_IDS = ["ground", "exterior", "interior", "roof", "services"];
export const LAYER_MODES = ["solid", "ghost", "hidden"];
export const LAYER_PRESETS = ["solid", "cutaway", "xray"];

export const LAYER_INFO = {
  ground: { label: "Ground", hint: "Ground" },
  exterior: { label: "Exterior", hint: "Exterior walls" },
  interior: { label: "Interior", hint: "Interior partitions" },
  roof: { label: "Roof", hint: "Roof" },
  services: { label: "Services", hint: "Services / MEP" },
};

export const PRESET_INFO = {
  solid: { label: "Solid", hint: "Solid house" },
  cutaway: { label: "Cut", hint: "Cutaway: ghost exterior, hide roof" },
  xray: { label: "X-Ray", hint: "X-ray: ghost walls, roof, and ground" },
};

export const GHOST_OPACITY = {
  exterior: 0.22,
  interior: 0.38,
  roof: 0.22,
  ground: 0.22,
  glass: 0.1,
};

const NAME_LAYER = {
  roof: "roof",
  rafter: "roof",
  ground: "ground",
  "ground-skirt": "ground",
  water: "ground",
  "terrain-wand": "ground",
  "terrain-hover": "ground",
  "floor-grid": "ground",
  stump: "ground",
  "floor-slab": "ground",
  bearer: "ground",
  basement: "ground",
  "basement-door": "ground",
  "basement-ramp": "ground",
  "basement-bay": "ground",
  "basement-stair": "ground",
  cable: "services",
  pipe: "services",
  "pipe-insul": "services",
  fitting: "services",
  fixture: "services",
  duct: "services",
  "duct-insul": "services",
  msb: "services",
  hws: "services",
  poeswitch: "services",
  ont: "services",
  fcu: "services",
  manifold: "services",
  prv: "services",
  diffuser: "services",
  return: "services",
  wifiap: "services",
  camera: "services",
  vent: "services",
  condenser: "services",
};

export function defaultLayers() {
  return { ground: "solid", exterior: "solid", interior: "solid", roof: "solid", services: "solid" };
}

export function normalizeMode(value, layer) {
  if (layer === "services") return value === "hidden" ? "hidden" : "solid";
  return LAYER_MODES.includes(value) ? value : "solid";
}

export function normalizeLayers(value) {
  const next = defaultLayers();
  if (!value || typeof value !== "object") return next;
  for (const id of LAYER_IDS) next[id] = normalizeMode(value[id], id);
  return next;
}

export function cycleLayerMode(layer, mode) {
  if (layer === "services") return normalizeMode(mode, layer) === "hidden" ? "solid" : "hidden";
  const i = LAYER_MODES.indexOf(normalizeMode(mode, layer));
  return LAYER_MODES[(i + 1) % LAYER_MODES.length];
}

export function presetLayers(name) {
  if (name === "cutaway") {
    return { ground: "solid", exterior: "ghost", interior: "solid", roof: "hidden", services: "solid" };
  }
  if (name === "xray") {
    return { ground: "ghost", exterior: "ghost", interior: "ghost", roof: "ghost", services: "solid" };
  }
  return defaultLayers();
}

export function matchingPreset(modes) {
  const current = normalizeLayers(modes);
  for (const name of LAYER_PRESETS) {
    const preset = presetLayers(name);
    if (LAYER_IDS.every((id) => current[id] === preset[id])) return name;
  }
  return null;
}

export function exteriorWallIds(plan) {
  return new Set(wrapRuns(plan || {}).map((wall) => wall.id));
}

function nearestWallLayer(x, z, plan, exteriorIds) {
  let best = null;
  let bestD = Infinity;
  for (const wall of plan?.walls || []) {
    const mx = (wall.a[0] + wall.b[0]) / 2;
    const mz = (wall.a[1] + wall.b[1]) / 2;
    const d = Math.hypot(x - mx, z - mz);
    if (d < bestD) {
      bestD = d;
      best = wall;
    }
  }
  if (!best) return "exterior";
  return exteriorIds.has(best.id) ? "exterior" : "interior";
}

export function tagHouseLayers(root, plan) {
  const exteriorIds = exteriorWallIds(plan);
  root.traverse((obj) => {
    if (!obj.isMesh && !obj.isLine && !obj.isLineSegments) return;
    if (obj.userData.layer) return;
    if (obj.userData.wallId) {
      obj.userData.layer = exteriorIds.has(obj.userData.wallId) ? "exterior" : "interior";
      return;
    }
    if (obj.name === "stud" || obj.name === "plate" || obj.name === "noggin") {
      obj.userData.layer = nearestWallLayer(obj.position.x, obj.position.z, plan, exteriorIds);
      return;
    }
    if (obj.name === "insulation") {
      obj.userData.layer =
        obj.position.y > 2.6 ? "roof" : nearestWallLayer(obj.position.x, obj.position.z, plan, exteriorIds);
      return;
    }
    if (obj.name === "barrier") {
      obj.userData.layer = obj.position.y > 2.4 ? "roof" : obj.position.y < 0.1 ? "interior" : "exterior";
      return;
    }
    const named = NAME_LAYER[obj.name];
    if (named) obj.userData.layer = named;
  });
}

function remember(mesh) {
  if (mesh.userData.layerBase) return mesh.userData.layerBase;
  mesh.userData.layerBase = {
    material: mesh.material,
    castShadow: mesh.castShadow,
    renderOrder: mesh.renderOrder,
  };
  return mesh.userData.layerBase;
}

function ghostMaterial(mesh, layer) {
  if (mesh.name === "window") return glassGhost;
  return ghostMat(mesh.userData.layerBase.material, GHOST_OPACITY[layer] ?? GHOST_OPACITY.exterior);
}

export function applyLayers(root, modes) {
  const layers = normalizeLayers(modes);
  if (!root) return layers;
  root.traverse((obj) => {
    if (!obj.isMesh && !obj.isLine && !obj.isLineSegments) return;
    const layer = obj.userData.layer;
    if (!layer || !LAYER_IDS.includes(layer)) return;
    const mode = layers[layer];
    const base = remember(obj);
    if (mode === "hidden") {
      obj.visible = false;
      obj.castShadow = false;
      return;
    }
    obj.visible = true;
    if (mode === "solid" || layer === "services") {
      obj.material = base.material;
      obj.castShadow = base.castShadow;
      obj.renderOrder = base.renderOrder;
      return;
    }
    obj.material = ghostMaterial(obj, layer);
    obj.castShadow = false;
    obj.renderOrder = obj.isLine || obj.isLineSegments ? 2 : 1;
  });
  return layers;
}

const PROBE_NAME = {
  ground: new Set(["ground", "stump", "basement"]),
  exterior: new Set(["wall"]),
  interior: new Set(["wall"]),
  roof: new Set(["roof"]),
  services: new Set(["cable", "pipe", "fitting", "fixture", "duct", "msb"]),
};

function probeScore(layer, obj) {
  if (PROBE_NAME[layer]?.has(obj.name)) return 2;
  return obj.isMesh ? 1 : 0;
}

export function layerProbe(root, modes) {
  const layers = normalizeLayers(modes);
  const probe = {};
  const score = {};
  if (!root) return probe;
  root.traverse((obj) => {
    if (!obj.isMesh && !obj.isLineSegments) return;
    const layer = obj.userData.layer;
    if (!layer) return;
    const next = probeScore(layer, obj) + (obj.visible === false ? 0 : 4);
    if (probe[layer] && next <= score[layer]) return;
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    score[layer] = next;
    probe[layer] = {
      mode: layers[layer],
      visible: obj.visible !== false,
      opacity: mat?.opacity ?? 1,
      transparent: !!mat?.transparent,
      depthWrite: mat?.depthWrite !== false,
      castShadow: !!obj.castShadow,
      renderOrder: obj.renderOrder || 0,
      name: obj.name || "",
    };
  });
  return probe;
}
