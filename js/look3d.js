// Cached 3D look: procedural maps and PBR materials. Generated once.
// Canvas maps in the browser; DataTexture in node so unit tests stay document-free.
import * as THREE from "./vendor/three.module.js";
import { COLORS } from "./constants.js";

export const LOOK = {
  texSize: 256,
  roof: { roughness: 0.5, metalness: 0.3, bumpScale: 0.12 },
  metal: { roughness: 0.4, metalness: 0.5 },
  wall: { roughness: 0.7, metalness: 0, bumpScale: 0.02 },
  plaster: { roughness: 0.92, metalness: 0 },
  timber: { roughness: 0.58, metalness: 0, bumpScale: 0.035 },
  concrete: { roughness: 0.82, metalness: 0, bumpScale: 0.018 },
  frame: { roughness: 0.45, metalness: 0.3 },
  glass: { color: 0x8fb3c4, roughness: 0.05, metalness: 0.05, opacity: 0.34 },
  ground: { roughness: 0.92, metalness: 0, bumpScale: 0.02 },
  service: { roughness: 0.45, metalness: 0, emissiveIntensity: 0.25 },
};

const maps = new Map();
const mats = new Map();

function hash2(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function paint(kind, size) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v = 180;
      if (kind === "roof") {
        const rib = 0.5 + 0.5 * Math.sin((x / size) * Math.PI * 24);
        v = Math.round(70 + rib * 150);
      } else if (kind === "wall") {
        v = Math.round(168 + hash2(x, y) * 28);
      } else if (kind === "timber") {
        const plank = Math.floor(y / 32);
        const seam = y % 32 < 2 ? 40 : 0;
        const grain = hash2(x * 0.35, plank * 17) * 36;
        v = Math.round(150 + grain - seam);
      } else if (kind === "concrete") {
        v = Math.round(150 + hash2(x, y) * 40);
      } else if (kind === "ground") {
        v = Math.round(140 + hash2(x * 0.7, y * 0.7) * 50);
      }
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  return data;
}

function hexRgb(hex) {
  const n = Number.parseInt(String(hex).replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixRgb(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

function floorPaint(cover, size, bump) {
  const info = {
    tiles: { colour: "#e6e2d8", accent: "#c8c2b6", pattern: "tile" },
    timber: { colour: "#c59b6d", accent: "#a97d4f", pattern: "planks" },
    carpet: { colour: "#d6cec2", accent: "#c5bcb0", pattern: "carpet" },
    concrete: { colour: "#b7b9b5", accent: "#9ea29e", pattern: "concrete" },
    slate: { colour: "#777e84", accent: "#5d646b", pattern: "slate" },
    subfloor: { colour: "#d3bc98", accent: "#b99e75", pattern: "subfloor" },
  }[cover] || { colour: "#c59b6d", accent: "#a97d4f", pattern: "planks" };
  const base = hexRgb(info.colour);
  const accent = hexRgb(info.accent);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let rgb = base;
      let h = 180;
      if (info.pattern === "tile") {
        const gx = x % 64;
        const gy = y % 64;
        const grout = gx < 3 || gy < 3;
        rgb = grout ? accent : mixRgb(base, accent, hash2(x, y) * 0.12);
        h = grout ? 70 : 190;
      } else if (info.pattern === "planks") {
        const plank = Math.floor(y / 28);
        const seam = y % 28 < 2 || (x + plank * 40) % 96 < 2;
        rgb = seam ? accent : mixRgb(base, accent, hash2(x * 0.4, plank * 13) * 0.35);
        h = seam ? 60 : Math.round(150 + hash2(x * 0.3, plank) * 50);
      } else if (info.pattern === "carpet") {
        const n = hash2(x, y);
        rgb = mixRgb(base, accent, n * 0.55);
        h = Math.round(120 + n * 80);
      } else if (info.pattern === "concrete") {
        const n = hash2(x * 0.6, y * 0.6);
        rgb = mixRgb(base, accent, n * 0.4);
        h = Math.round(160 + n * 30);
      } else if (info.pattern === "slate") {
        const cell = hash2(Math.floor(x / 36), Math.floor(y / 28));
        const edge = x % 36 < 2 || y % 28 < 2;
        rgb = edge ? accent : mixRgb(base, accent, cell * 0.7);
        h = edge ? 50 : Math.round(110 + cell * 70);
      } else {
        const board = Math.floor(y / 36);
        const gap = y % 36 < 3;
        rgb = gap ? accent : mixRgb(base, accent, hash2(board, x * 0.2) * 0.3);
        h = gap ? 55 : 175;
      }
      const i = (y * size + x) * 4;
      if (bump) {
        data[i] = data[i + 1] = data[i + 2] = h;
      } else {
        data[i] = rgb[0];
        data[i + 1] = rgb[1];
        data[i + 2] = rgb[2];
      }
      data[i + 3] = 255;
    }
  }
  return data;
}

function canvasFrom(data, size) {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const img = ctx.createImageData(size, size);
  img.data.set(data);
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function makeTex(data, size, srgb) {
  const canvas = canvasFrom(data, size);
  const tex = canvas ? new THREE.CanvasTexture(canvas) : new THREE.DataTexture(data, size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export function lookMap(kind) {
  let tex = maps.get(kind);
  if (tex) return tex;
  const size = LOOK.texSize;
  tex = makeTex(paint(kind, size), size, false);
  maps.set(kind, tex);
  return tex;
}

export function floorMap(cover, bump = false) {
  const key = `floor:${cover}:${bump ? "b" : "d"}`;
  let tex = maps.get(key);
  if (tex) return tex;
  const size = LOOK.texSize;
  tex = makeTex(floorPaint(cover, size, bump), size, !bump);
  tex.repeat.set(2, 2);
  maps.set(key, tex);
  return tex;
}

function cached(key, make) {
  let mat = mats.get(key);
  if (!mat) {
    mat = make();
    mats.set(key, mat);
  }
  return mat;
}

function withBump(params, kind, scale) {
  if (typeof document === "undefined") return params;
  return { ...params, bumpMap: lookMap(kind), bumpScale: scale };
}

export function pbr(key, params) {
  return cached(key, () => new THREE.MeshStandardMaterial(params));
}

export function serviceMat(color) {
  const hex = new THREE.Color(color).getHex();
  return cached(`svc:${hex}`, () => {
    return new THREE.MeshStandardMaterial({
      color: hex,
      roughness: LOOK.service.roughness,
      metalness: LOOK.service.metalness,
      emissive: hex,
      emissiveIntensity: LOOK.service.emissiveIntensity,
    });
  });
}

export function paintMat(colour, reveal) {
  return cached(`paint:${colour}:${reveal ? 1 : 0}`, () => {
    return new THREE.MeshStandardMaterial({
      color: colour,
      roughness: LOOK.wall.roughness,
      metalness: 0,
      side: THREE.DoubleSide,
      transparent: !!reveal,
      opacity: reveal ? 0.42 : 1,
      depthWrite: !reveal,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
  });
}

export function ghostMat(source, opacity) {
  const src = source?.uuid || "none";
  return cached(`ghost:${src}:${opacity}`, () => {
    const mat = source.clone();
    mat.transparent = true;
    mat.opacity = opacity;
    mat.depthWrite = false;
    mat.side = THREE.DoubleSide;
    return mat;
  });
}

export const wallMat = pbr(
  "wall",
  withBump(
    {
      color: COLORS.wall3d,
      roughness: LOOK.wall.roughness,
      metalness: LOOK.wall.metalness,
      side: THREE.DoubleSide,
    },
    "wall",
    LOOK.wall.bumpScale,
  ),
);
export const wallReveal = pbr(
  "wallReveal",
  withBump(
    {
      color: COLORS.wall3d,
      roughness: LOOK.wall.roughness,
      metalness: 0,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    },
    "wall",
    LOOK.wall.bumpScale,
  ),
);
export const wallSel = pbr("wallSel", {
  color: COLORS.accent,
  roughness: LOOK.wall.roughness,
  metalness: 0,
  side: THREE.DoubleSide,
});
export const floorMat = pbr(
  "floor",
  withBump(
    {
      color: COLORS.floor,
      roughness: LOOK.timber.roughness,
      metalness: 0,
    },
    "timber",
    LOOK.timber.bumpScale,
  ),
);
export const floorSel = pbr("floorSel", {
  color: 0xb7cfc0,
  roughness: LOOK.timber.roughness,
  metalness: 0,
});
export const frameMat = pbr("frame", {
  color: COLORS.frame,
  roughness: LOOK.frame.roughness,
  metalness: LOOK.frame.metalness,
});
export const doorMat = pbr(
  "door",
  withBump(
    {
      color: 0xcbb79a,
      roughness: LOOK.timber.roughness,
      metalness: 0,
    },
    "timber",
    LOOK.timber.bumpScale,
  ),
);
export const roofMat = pbr(
  "roof",
  withBump(
    {
      color: 0xa3aca6,
      roughness: LOOK.roof.roughness,
      metalness: LOOK.roof.metalness,
      side: THREE.DoubleSide,
    },
    "roof",
    LOOK.roof.bumpScale,
  ),
);
export const roofGlass = pbr("roofGlass", {
  color: 0xc5cdc8,
  roughness: 0.2,
  metalness: 0.05,
  side: THREE.DoubleSide,
  transparent: true,
  opacity: 0.14,
  depthWrite: false,
});
export const glassMat = pbr("glass", {
  color: LOOK.glass.color,
  roughness: LOOK.glass.roughness,
  metalness: LOOK.glass.metalness,
  transparent: true,
  opacity: LOOK.glass.opacity,
  depthWrite: false,
});
export const glassGhost = pbr("glassGhost", {
  color: LOOK.glass.color,
  roughness: LOOK.glass.roughness,
  metalness: LOOK.glass.metalness,
  transparent: true,
  opacity: 0.1,
  depthWrite: false,
  side: THREE.DoubleSide,
});
export const timber = pbr(
  "timber",
  withBump(
    {
      color: 0xc4a574,
      roughness: LOOK.timber.roughness,
      metalness: 0,
    },
    "timber",
    LOOK.timber.bumpScale,
  ),
);
export const studMat = pbr("stud", {
  color: 0x6b5344,
  roughness: LOOK.timber.roughness,
  metalness: 0,
});
export const rafterMat = pbr("rafter", {
  color: 0x8a6844,
  roughness: LOOK.timber.roughness,
  metalness: 0,
});
export const stumpMat = pbr("stump", {
  color: 0x6b5344,
  roughness: LOOK.metal.roughness,
  metalness: 0.15,
});
export const bearerMat = pbr("bearer", {
  color: 0x5c4636,
  roughness: LOOK.timber.roughness,
  metalness: 0,
});
export const stepMat = pbr(
  "step",
  withBump(
    {
      color: 0xd9cbb6,
      roughness: LOOK.concrete.roughness,
      metalness: 0,
    },
    "concrete",
    LOOK.concrete.bumpScale,
  ),
);
export const basementFloorMat = pbr(
  "basementFloor",
  withBump(
    {
      color: 0xc2b8a6,
      roughness: LOOK.concrete.roughness,
      metalness: 0,
    },
    "concrete",
    LOOK.concrete.bumpScale,
  ),
);
export const retainMat = pbr("retain", {
  color: 0xd7d1c6,
  roughness: LOOK.concrete.roughness,
  metalness: 0,
  side: THREE.DoubleSide,
});
export const rampMat = pbr(
  "ramp",
  withBump(
    {
      color: 0x8d8474,
      roughness: LOOK.concrete.roughness,
      metalness: 0,
      side: THREE.DoubleSide,
    },
    "concrete",
    LOOK.concrete.bumpScale,
  ),
);
export const bayMat = pbr("bay", {
  color: 0x7f9a8c,
  roughness: LOOK.concrete.roughness,
  metalness: 0,
});
export const plasterMat = pbr("plaster", {
  color: 0xefece4,
  roughness: LOOK.plaster.roughness,
  metalness: 0,
});
export const postMat = pbr("post", {
  color: 0x6b5344,
  roughness: LOOK.metal.roughness,
  metalness: LOOK.metal.metalness,
});
export const insulationMat = pbr("insulation", {
  color: 0xd4a07a,
  roughness: 0.95,
  metalness: 0,
  side: THREE.DoubleSide,
});
export const wrapMat = pbr("wrap", {
  color: 0x3d6b8a,
  roughness: 0.7,
  metalness: 0,
  side: THREE.DoubleSide,
  transparent: true,
  opacity: 0.55,
  depthWrite: false,
});
export const sarkingMat = pbr("sarking", {
  color: 0x8aa0b0,
  roughness: 0.7,
  metalness: 0,
  side: THREE.DoubleSide,
  transparent: true,
  opacity: 0.4,
  depthWrite: false,
});
export const wetMat = pbr("wet", {
  color: 0x7eb8c9,
  roughness: 0.4,
  metalness: 0,
  transparent: true,
  opacity: 0.45,
  depthWrite: false,
});
function coverMaterial(id, roughness, colour) {
  const params = {
    color: typeof document === "undefined" ? colour : 0xffffff,
    roughness,
    metalness: 0,
  };
  if (typeof document !== "undefined") {
    params.map = floorMap(id, false);
    params.bumpMap = floorMap(id, true);
    params.bumpScale = id === "carpet" ? 0.04 : 0.03;
  }
  return pbr(`cover:${id}`, params);
}

export const COVER_MAT = {
  tiles: coverMaterial("tiles", 0.35, 0xe6e2d8),
  timber: coverMaterial("timber", 0.62, 0xc59b6d),
  carpet: coverMaterial("carpet", 0.92, 0xd6cec2),
  concrete: coverMaterial("concrete", 0.45, 0xb7b9b5),
  slate: coverMaterial("slate", 0.78, 0x777e84),
  subfloor: coverMaterial("subfloor", 0.75, 0xd3bc98),
};
const groundBump = typeof document === "undefined" ? null : lookMap("ground");
if (groundBump) groundBump.repeat.set(32, 32);
export const groundMat = pbr("ground", {
  color: COLORS.ground,
  roughness: LOOK.ground.roughness,
  metalness: 0,
  bumpMap: groundBump,
  bumpScale: LOOK.ground.bumpScale,
  side: THREE.DoubleSide,
});
export const pipeWrapMat = pbr("pipeWrap", {
  color: 0xcfc6b6,
  roughness: 0.85,
  metalness: 0,
  transparent: true,
  opacity: 0.55,
});
export const hwsMat = pbr("hws", {
  color: 0xd9d2c5,
  roughness: 0.4,
  metalness: 0.35,
});
export const arrayMat = pbr("array", { color: 0x1b3330, roughness: 0.35, metalness: 0.45 });
export const arraySelMat = pbr("arraySel", { color: 0x6ea894, roughness: 0.35, metalness: 0.45 });
export const equipMats = {
  battery: pbr("eqBattery", { color: 0x2f5d50, roughness: 0.45, metalness: 0.2 }),
  inverter: pbr("eqInverter", { color: 0x2c2a28, roughness: 0.4, metalness: 0.35 }),
  charger: pbr("eqCharger", { color: 0x3d6b4f, roughness: 0.45, metalness: 0.2 }),
  generator: pbr("eqGenerator", { color: 0x6b5344, roughness: 0.5, metalness: 0.25 }),
  selected: pbr("eqSel", { color: 0x8fb9a4, roughness: 0.45, metalness: 0.2 }),
};
