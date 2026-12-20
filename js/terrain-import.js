// Offline terrain import for the setup wizard. Pure JS, no document, no CDN.
// Parses uncompressed meshes, point clouds, and greyscale heightmaps, then
// rasterizes them onto the schema 7 site.terrain grid.

import {
  TERRAIN_CELL,
  TERRAIN_H_MAX,
  TERRAIN_H_MIN,
  TERRAIN_MAX_CELLS,
  makeTerrain,
  terrainRange,
} from "./terrain.js";

export const TERRAIN_IMPORT_ACCEPT =
  ".glb,.obj,.ply,.stl,.las,.png,.jpg,.jpeg,model/gltf-binary,model/obj,image/png,image/jpeg";

export const UNSUPPORTED_TERRAIN_MESSAGE =
  "This file cannot be read offline. Export an uncompressed .glb or .obj from Scaniverse or Blender. Draco, meshopt, .blend, .fbx, .usdz, and .spz are not supported.";

export const RELIEF_WARN_M = 16;
export const POINT_PERCENTILE = 0.1;

const REJECT_EXT = new Set(["blend", "fbx", "usdz", "spz", "laz", "usd", "usda", "usdc"]);

function roundMm(n) {
  return Math.round(n * 1000) / 1000;
}

function asBytes(input) {
  if (!input) return new Uint8Array();
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  return new Uint8Array();
}

function extOf(name) {
  const match = String(name || "")
    .toLowerCase()
    .match(/\.([a-z0-9]+)$/);
  return match ? match[1] : "";
}

function textOf(bytes) {
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}

function startsWith(bytes, ascii) {
  if (bytes.length < ascii.length) return false;
  for (let i = 0; i < ascii.length; i++) if (bytes[i] !== ascii.charCodeAt(i)) return false;
  return true;
}

export function rejectTerrainFile(name, bytes) {
  const ext = extOf(name);
  if (REJECT_EXT.has(ext)) return UNSUPPORTED_TERRAIN_MESSAGE;
  const data = asBytes(bytes);
  if (startsWith(data, "BLENDER") || startsWith(data, "Kaydara FBX")) return UNSUPPORTED_TERRAIN_MESSAGE;
  return null;
}

function scaleFactor(opts) {
  const custom = Number(opts?.customScale);
  if (opts?.scale === "custom" && Number.isFinite(custom) && custom > 0) return custom;
  if (opts?.scale === "cm") return 0.01;
  if (opts?.scale === "ft") return 0.3048;
  if (Number.isFinite(custom) && custom > 0 && opts?.scale !== "m") return custom;
  return 1;
}

function toPlanPoint(x, y, z, upAxis, scale) {
  const s = scale;
  if (upAxis === "z") return [x * s, z * s, -y * s];
  return [x * s, y * s, z * s];
}

function transformCloud(points, opts) {
  const up = opts?.upAxis === "z" ? "z" : "y";
  const scale = scaleFactor(opts);
  return points.map((p) => toPlanPoint(p[0], p[1], p[2], up, scale));
}

function transformMesh(mesh, opts) {
  return {
    positions: transformCloud(mesh.positions, opts),
    indices: mesh.indices,
  };
}

function boundsOf(points) {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (const p of points) {
    if (p[0] < minX) minX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[2] < minZ) minZ = p[2];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] > maxY) maxY = p[1];
    if (p[2] > maxZ) maxZ = p[2];
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 0, maxZ: 1 };
  return { minX, minY, minZ, maxX, maxY, maxZ };
}

function chooseGrid(box, opts) {
  let minX = box.minX;
  let maxX = box.maxX;
  let minZ = box.minZ;
  let maxZ = box.maxZ;
  const crop = opts?.crop === "crop";
  if (crop) {
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const half = Math.min(20, Math.max(4, Math.max(maxX - minX, maxZ - minZ) / 4));
    minX = cx - half;
    maxX = cx + half;
    minZ = cz - half;
    maxZ = cz + half;
  }
  const pad = crop ? 0.5 : 1;
  minX -= pad;
  maxX += pad;
  minZ -= pad;
  maxZ += pad;
  let spanX = Math.max(4, maxX - minX);
  let spanZ = Math.max(4, maxZ - minZ);
  let cell = Number(opts?.cell);
  if (!Number.isFinite(cell) || cell <= 0) cell = TERRAIN_CELL;
  cell = Math.min(2, Math.max(0.25, cell));
  while ((spanX / cell > TERRAIN_MAX_CELLS || spanZ / cell > TERRAIN_MAX_CELLS) && cell < 2) {
    cell = Math.min(2, roundMm(cell * 2));
  }
  if (spanX / cell > TERRAIN_MAX_CELLS) {
    const extra = spanX - TERRAIN_MAX_CELLS * cell;
    minX += extra / 2;
    spanX = TERRAIN_MAX_CELLS * cell;
  }
  if (spanZ / cell > TERRAIN_MAX_CELLS) {
    const extra = spanZ - TERRAIN_MAX_CELLS * cell;
    minZ += extra / 2;
    spanZ = TERRAIN_MAX_CELLS * cell;
  }
  const cols = Math.max(1, Math.min(TERRAIN_MAX_CELLS, Math.round(spanX / cell)));
  const rows = Math.max(1, Math.min(TERRAIN_MAX_CELLS, Math.round(spanZ / cell)));
  return { x: roundMm(minX), z: roundMm(minZ), cell: roundMm(cell), cols, rows };
}

function percentile(values, p) {
  if (!values.length) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  const i = Math.max(0, Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p)));
  return sorted[i];
}

function baryY(px, pz, a, b, c) {
  const v0x = c[0] - a[0];
  const v0z = c[2] - a[2];
  const v1x = b[0] - a[0];
  const v1z = b[2] - a[2];
  const v2x = px - a[0];
  const v2z = pz - a[2];
  const dot00 = v0x * v0x + v0z * v0z;
  const dot01 = v0x * v1x + v0z * v1z;
  const dot02 = v0x * v2x + v0z * v2z;
  const dot11 = v1x * v1x + v1z * v1z;
  const dot12 = v1x * v2x + v1z * v2z;
  const den = dot00 * dot11 - dot01 * dot01;
  if (Math.abs(den) < 1e-12) return null;
  const u = (dot11 * dot02 - dot01 * dot12) / den;
  const v = (dot00 * dot12 - dot01 * dot02) / den;
  if (u < -1e-5 || v < -1e-5 || u + v > 1 + 1e-5) return null;
  return a[1] + v * (b[1] - a[1]) + u * (c[1] - a[1]);
}

function rasterizeMesh(mesh, grid) {
  const { positions, indices } = mesh;
  const tris = [];
  const pushTri = (ia, ib, ic) => {
    const a = positions[ia];
    const b = positions[ib];
    const c = positions[ic];
    if (!a || !b || !c) return;
    tris.push({
      a,
      b,
      c,
      minX: Math.min(a[0], b[0], c[0]),
      maxX: Math.max(a[0], b[0], c[0]),
      minZ: Math.min(a[2], b[2], c[2]),
      maxZ: Math.max(a[2], b[2], c[2]),
    });
  };
  if (indices?.length) {
    for (let i = 0; i + 2 < indices.length; i += 3) pushTri(indices[i], indices[i + 1], indices[i + 2]);
  } else {
    for (let i = 0; i + 2 < positions.length; i += 3) pushTri(i, i + 1, i + 2);
  }
  return makeTerrain(grid, (x, z) => {
    let best = null;
    for (const t of tris) {
      if (x < t.minX - 1e-6 || x > t.maxX + 1e-6 || z < t.minZ - 1e-6 || z > t.maxZ + 1e-6) continue;
      const y = baryY(x, z, t.a, t.b, t.c);
      if (y == null) continue;
      if (best == null || y > best) best = y;
    }
    return best == null ? 0 : best;
  });
}

function rasterizePoints(points, grid) {
  const bins = Array.from({ length: (grid.cols + 1) * (grid.rows + 1) }, () => []);
  for (const p of points) {
    const i = Math.round((p[0] - grid.x) / grid.cell);
    const j = Math.round((p[2] - grid.z) / grid.cell);
    if (i < 0 || j < 0 || i > grid.cols || j > grid.rows) continue;
    bins[j * (grid.cols + 1) + i].push(p[1]);
  }
  const filled = bins.map((list) => percentile(list, POINT_PERCENTILE));
  for (let pass = 0; pass < 4; pass++) {
    for (let j = 0; j <= grid.rows; j++) {
      for (let i = 0; i <= grid.cols; i++) {
        const index = j * (grid.cols + 1) + i;
        if (filled[index] != null) continue;
        let sum = 0;
        let n = 0;
        for (const [di, dj] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ]) {
          const ii = i + di;
          const jj = j + dj;
          if (ii < 0 || jj < 0 || ii > grid.cols || jj > grid.rows) continue;
          const h = filled[jj * (grid.cols + 1) + ii];
          if (h == null) continue;
          sum += h;
          n += 1;
        }
        if (n) filled[index] = sum / n;
      }
    }
  }
  return makeTerrain(grid, (x, z) => {
    const i = Math.max(0, Math.min(grid.cols, Math.round((x - grid.x) / grid.cell)));
    const j = Math.max(0, Math.min(grid.rows, Math.round((z - grid.z) / grid.cell)));
    const h = filled[j * (grid.cols + 1) + i];
    return h == null ? 0 : h;
  });
}

function rasterizeHeightmap(image, opts) {
  const width = image.width;
  const height = image.height;
  const gray = image.gray;
  const points = [];
  const span = Math.max(width, height, 1);
  const metres = Math.min(80, Math.max(8, span * 0.25));
  const sx = metres / Math.max(1, width - 1);
  const sz = metres / Math.max(1, height - 1);
  let lo = 255;
  let hi = 0;
  for (const g of gray) {
    if (g < lo) lo = g;
    if (g > hi) hi = g;
  }
  const relief = Math.max(1, hi - lo);
  const elevScale = Number(opts?.heightScale) > 0 ? Number(opts.heightScale) : 4 / relief;
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const g = gray[j * width + i];
      points.push([i * sx, (g - lo) * elevScale, (height - 1 - j) * sz]);
    }
  }
  return { kind: "points", points };
}

function heightRelief(values) {
  let min = Infinity;
  let max = -Infinity;
  for (const h of values) {
    if (!Number.isFinite(h)) continue;
    if (h < min) min = h;
    if (h > max) max = h;
  }
  if (!Number.isFinite(min)) return 0;
  return max - min;
}

function centreTerrain(terrain, centre, rawRelief) {
  const { min, max } = terrainRange(terrain);
  const relief = Number.isFinite(rawRelief) ? rawRelief : max - min;
  if (!centre) {
    const warning =
      relief > RELIEF_WARN_M
        ? `This terrain has ${relief.toFixed(1)} m of relief. Heights were clamped to ±8 m.`
        : null;
    return { terrain, warning, relief };
  }
  const mid = (min + max) / 2;
  const heights = terrain.heights.map((h) => {
    const next = h - mid;
    return roundMm(Math.min(TERRAIN_H_MAX, Math.max(TERRAIN_H_MIN, next)));
  });
  const warning =
    relief > RELIEF_WARN_M
      ? `This terrain has ${relief.toFixed(1)} m of relief. Heights were centred on 0 m and clamped to ±8 m.`
      : null;
  return { terrain: { ...terrain, heights }, warning, relief };
}

export function rasterizeImport(parsed, opts = {}) {
  const centre = opts.center !== false;
  let terrain;
  let rawRelief = 0;
  if (parsed.kind === "mesh") {
    const mesh = transformMesh(parsed, opts);
    rawRelief = heightRelief(mesh.positions.map((p) => p[1]));
    const grid = chooseGrid(boundsOf(mesh.positions), opts);
    terrain = rasterizeMesh(mesh, grid);
  } else if (parsed.kind === "heightmap") {
    const cloud = rasterizeHeightmap(parsed, opts);
    const points = transformCloud(cloud.points, { upAxis: "y", scale: "m" });
    rawRelief = heightRelief(points.map((p) => p[1]));
    const grid = chooseGrid(boundsOf(points), opts);
    terrain = rasterizePoints(points, grid);
  } else {
    const points = transformCloud(parsed.points || [], opts);
    rawRelief = heightRelief(points.map((p) => p[1]));
    const grid = chooseGrid(boundsOf(points), opts);
    terrain = rasterizePoints(points, grid);
  }
  const centred = centreTerrain(terrain, centre, rawRelief);
  return {
    terrain: centred.terrain,
    warning: centred.warning,
    relief: centred.relief,
  };
}

function parseObj(text) {
  const positions = [];
  const indices = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const parts = line.split(/\s+/);
    if (parts[0] === "v" && parts.length >= 4) {
      positions.push([Number(parts[1]), Number(parts[2]), Number(parts[3])]);
    } else if (parts[0] === "f" && parts.length >= 4) {
      const ids = parts.slice(1).map((tok) => {
        const n = Number(String(tok).split("/")[0]);
        return n < 0 ? positions.length + n : n - 1;
      });
      for (let i = 1; i + 1 < ids.length; i++) indices.push(ids[0], ids[i], ids[i + 1]);
    }
  }
  if (!positions.length) throw new Error("The OBJ file has no vertices.");
  if (indices.length) return { kind: "mesh", positions, indices };
  return { kind: "points", points: positions };
}

function parseStl(bytes) {
  const data = asBytes(bytes);
  const ascii = data.length >= 5 && startsWith(data, "solid") && textOf(data.slice(0, 80)).includes("facet");
  if (ascii || (data.length < 84 && startsWith(data, "solid"))) {
    const positions = [];
    const text = textOf(data);
    const re = /vertex\s+([^\s]+)\s+([^\s]+)\s+([^\s]+)/gi;
    let match;
    while ((match = re.exec(text))) positions.push([Number(match[1]), Number(match[2]), Number(match[3])]);
    if (positions.length < 3) throw new Error("The STL file has no triangles.");
    return { kind: "mesh", positions, indices: null };
  }
  if (data.length < 84) throw new Error("The STL file is too short.");
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const count = view.getUint32(80, true);
  const need = 84 + count * 50;
  if (data.length < need) throw new Error("The STL file is truncated.");
  const positions = [];
  for (let i = 0; i < count; i++) {
    const o = 84 + i * 50 + 12;
    for (let v = 0; v < 3; v++) {
      positions.push([view.getFloat32(o + v * 12, true), view.getFloat32(o + v * 12 + 4, true), view.getFloat32(o + v * 12 + 8, true)]);
    }
  }
  return { kind: "mesh", positions, indices: null };
}

function plyTypeSize(type) {
  if (type === "char" || type === "uchar" || type === "int8" || type === "uint8") return 1;
  if (type === "short" || type === "ushort" || type === "int16" || type === "uint16") return 2;
  if (type === "int" || type === "uint" || type === "float" || type === "int32" || type === "uint32" || type === "float32") return 4;
  if (type === "double" || type === "float64") return 8;
  return 0;
}

function readPlyNumber(view, offset, type, le) {
  if (type === "char" || type === "int8") return view.getInt8(offset);
  if (type === "uchar" || type === "uint8") return view.getUint8(offset);
  if (type === "short" || type === "int16") return view.getInt16(offset, le);
  if (type === "ushort" || type === "uint16") return view.getUint16(offset, le);
  if (type === "int" || type === "int32") return view.getInt32(offset, le);
  if (type === "uint" || type === "uint32") return view.getUint32(offset, le);
  if (type === "double" || type === "float64") return view.getFloat64(offset, le);
  return view.getFloat32(offset, le);
}

function parsePly(bytes) {
  const data = asBytes(bytes);
  const text = textOf(data);
  const headerEnd = text.indexOf("end_header");
  if (!text.startsWith("ply") || headerEnd < 0) throw new Error("The PLY header is missing.");
  const header = text.slice(0, headerEnd).split(/\r?\n/);
  let format = "ascii";
  const elements = [];
  let current = null;
  for (const line of header) {
    const parts = line.trim().split(/\s+/);
    if (parts[0] === "format") format = parts[1];
    else if (parts[0] === "element") {
      current = { name: parts[1], count: Number(parts[2]) || 0, props: [] };
      elements.push(current);
    } else if (parts[0] === "property" && current) {
      if (parts[1] === "list") current.props.push({ list: true, countType: parts[2], itemType: parts[3], name: parts[4] });
      else current.props.push({ list: false, type: parts[1], name: parts[2] });
    }
  }
  const vertexEl = elements.find((el) => el.name === "vertex");
  const faceEl = elements.find((el) => el.name === "face");
  if (!vertexEl) throw new Error("The PLY file has no vertices.");
  const xi = vertexEl.props.findIndex((p) => p.name === "x");
  const yi = vertexEl.props.findIndex((p) => p.name === "y");
  const zi = vertexEl.props.findIndex((p) => p.name === "z");
  if (xi < 0 || yi < 0 || zi < 0) throw new Error("The PLY vertices need x, y, and z.");
  const positions = [];
  const indices = [];
  if (format === "ascii") {
    const body = text.slice(headerEnd).split(/\r?\n/).slice(1).filter((line) => line.trim());
    let cursor = 0;
    for (let i = 0; i < vertexEl.count; i++) {
      const parts = body[cursor++].trim().split(/\s+/);
      positions.push([Number(parts[xi]), Number(parts[yi]), Number(parts[zi])]);
    }
    if (faceEl) {
      for (let i = 0; i < faceEl.count; i++) {
        const parts = body[cursor++].trim().split(/\s+/).map(Number);
        const n = parts[0];
        for (let k = 1; k + 1 < n; k++) indices.push(parts[1], parts[k + 1], parts[k + 2]);
      }
    }
  } else {
    const le = format !== "binary_big_endian";
    let offset = new TextEncoder().encode(text.slice(0, headerEnd) + "end_header").length;
    while (offset < data.length && (data[offset] === 10 || data[offset] === 13)) offset += 1;
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    for (const el of elements) {
      for (let i = 0; i < el.count; i++) {
        const values = [];
        const lists = [];
        for (const prop of el.props) {
          if (prop.list) {
            const n = readPlyNumber(view, offset, prop.countType, le);
            offset += plyTypeSize(prop.countType);
            const items = [];
            for (let k = 0; k < n; k++) {
              items.push(readPlyNumber(view, offset, prop.itemType, le));
              offset += plyTypeSize(prop.itemType);
            }
            lists.push(items);
            values.push(null);
          } else {
            values.push(readPlyNumber(view, offset, prop.type, le));
            offset += plyTypeSize(prop.type);
          }
        }
        if (el === vertexEl) positions.push([values[xi], values[yi], values[zi]]);
        if (el === faceEl && lists[0]?.length >= 3) {
          const ids = lists[0];
          for (let k = 1; k + 1 < ids.length; k++) indices.push(ids[0], ids[k], ids[k + 1]);
        }
      }
    }
  }
  if (indices.length) return { kind: "mesh", positions, indices };
  return { kind: "points", points: positions };
}

const LAS_RECORD = { 0: 20, 1: 28, 2: 26, 3: 34, 4: 57, 5: 63, 6: 30, 7: 36, 8: 38, 9: 59, 10: 67 };

function parseLas(bytes) {
  const data = asBytes(bytes);
  if (!startsWith(data, "LASF") || data.length < 227) throw new Error("The LAS header is missing.");
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const offset = view.getUint32(96, true);
  const format = view.getUint8(104) & 0x3f;
  const record = view.getUint16(105, true) || LAS_RECORD[format] || 20;
  let count = view.getUint32(107, true);
  if (!count && data.length >= 255) count = Number(view.getBigUint64(247, true));
  const sx = view.getFloat64(131, true);
  const sy = view.getFloat64(139, true);
  const sz = view.getFloat64(147, true);
  const ox = view.getFloat64(155, true);
  const oy = view.getFloat64(163, true);
  const oz = view.getFloat64(171, true);
  const points = [];
  for (let i = 0; i < count; i++) {
    const o = offset + i * record;
    if (o + 12 > data.length) break;
    points.push([view.getInt32(o, true) * sx + ox, view.getInt32(o + 4, true) * sy + oy, view.getInt32(o + 8, true) * sz + oz]);
  }
  if (!points.length) throw new Error("The LAS file has no points.");
  return { kind: "points", points };
}

function mat4Identity() {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

function mat4Mul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return o;
}

function mat4FromTrs(node) {
  if (Array.isArray(node.matrix) && node.matrix.length === 16) return node.matrix.map(Number);
  const t = node.translation || [0, 0, 0];
  const q = node.rotation || [0, 0, 0, 1];
  const s = node.scale || [1, 1, 1];
  const [x, y, z, w] = q;
  const xx = x * x;
  const yy = y * y;
  const zz = z * z;
  const xy = x * y;
  const xz = x * z;
  const yz = y * z;
  const wx = w * x;
  const wy = w * y;
  const wz = w * z;
  return [
    (1 - 2 * (yy + zz)) * s[0],
    2 * (xy + wz) * s[0],
    2 * (xz - wy) * s[0],
    0,
    2 * (xy - wz) * s[1],
    (1 - 2 * (xx + zz)) * s[1],
    2 * (yz + wx) * s[1],
    0,
    2 * (xz + wy) * s[2],
    2 * (yz - wx) * s[2],
    (1 - 2 * (xx + yy)) * s[2],
    0,
    t[0],
    t[1],
    t[2],
    1,
  ];
}

function applyMat(m, p) {
  const x = p[0];
  const y = p[1];
  const z = p[2];
  return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
}

function compressedGltf(json) {
  const names = [...(json.extensionsUsed || []), ...(json.extensionsRequired || [])];
  if (names.some((n) => /draco|meshopt/i.test(n))) return true;
  for (const mesh of json.meshes || []) {
    for (const prim of mesh.primitives || []) {
      const ext = prim.extensions || {};
      if (ext.KHR_draco_mesh_compression || ext.EXT_meshopt_compression) return true;
    }
  }
  for (const view of json.bufferViews || []) {
    if (view.extensions?.EXT_meshopt_compression) return true;
  }
  return false;
}

function accessorValues(json, buffers, index) {
  const acc = json.accessors[index];
  const view = json.bufferViews[acc.bufferView];
  const bytes = buffers[view.buffer || 0];
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type] || 1;
  const ctype = acc.componentType;
  const size = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }[ctype] || 4;
  const stride = view.byteStride || comps * size;
  const start = (view.byteOffset || 0) + (acc.byteOffset || 0);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = [];
  for (let i = 0; i < acc.count; i++) {
    const o = start + i * stride;
    const item = [];
    for (let c = 0; c < comps; c++) {
      const p = o + c * size;
      if (ctype === 5126) item.push(dv.getFloat32(p, true));
      else if (ctype === 5123) item.push(dv.getUint16(p, true));
      else if (ctype === 5125) item.push(dv.getUint32(p, true));
      else if (ctype === 5121) item.push(dv.getUint8(p));
      else if (ctype === 5122) item.push(dv.getInt16(p, true));
      else item.push(dv.getInt8(p));
    }
    out.push(comps === 1 ? item[0] : item);
  }
  return out;
}

function parseGltfJson(json, buffers) {
  if (compressedGltf(json)) throw new Error(UNSUPPORTED_TERRAIN_MESSAGE);
  const positions = [];
  const indices = [];
  const meshes = json.meshes || [];
  const nodes = json.nodes || [];
  const visit = (nodeIndex, parent) => {
    const node = nodes[nodeIndex];
    if (!node) return;
    const world = mat4Mul(parent, mat4FromTrs(node));
    if (node.mesh != null) addMesh(meshes[node.mesh], world);
    for (const child of node.children || []) visit(child, world);
  };
  const addMesh = (mesh, world) => {
    if (!mesh) return;
    for (const prim of mesh.primitives || []) {
      if (prim.mode != null && prim.mode !== 4) continue;
      const pos = accessorValues(json, buffers, prim.attributes.POSITION);
      const base = positions.length;
      for (const p of pos) positions.push(applyMat(world, p));
      if (prim.indices != null) {
        const ids = accessorValues(json, buffers, prim.indices);
        for (let i = 0; i + 2 < ids.length; i += 3) indices.push(base + ids[i], base + ids[i + 1], base + ids[i + 2]);
      } else {
        for (let i = 0; i + 2 < pos.length; i += 3) indices.push(base + i, base + i + 1, base + i + 2);
      }
    }
  };
  if (nodes.length) {
    const scene = json.scenes?.[json.scene || 0];
    const roots = scene?.nodes || nodes.map((_, i) => i);
    for (const root of roots) visit(root, mat4Identity());
  } else {
    for (const mesh of meshes) addMesh(mesh, mat4Identity());
  }
  if (!positions.length) throw new Error("The glTF file has no mesh positions.");
  if (indices.length) return { kind: "mesh", positions, indices };
  return { kind: "points", points: positions };
}

function parseGlb(bytes) {
  const data = asBytes(bytes);
  if (data.length < 20 || !startsWith(data, "glTF")) throw new Error("The GLB header is missing.");
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let offset = 12;
  let json = null;
  let bin = new Uint8Array();
  while (offset + 8 <= data.length) {
    const length = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    const chunk = data.subarray(offset + 8, offset + 8 + length);
    if (type === 0x4e4f534a) json = JSON.parse(textOf(chunk).replace(/\0+$/, "").trim());
    if (type === 0x004e4942) bin = chunk;
    offset += 8 + length;
  }
  if (!json) throw new Error("The GLB file has no JSON chunk.");
  return parseGltfJson(json, [bin]);
}

async function inflateZlib(bytes) {
  if (typeof DecompressionStream === "function") {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  throw new Error("This browser cannot unpack a PNG heightmap.");
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

async function parsePng(bytes) {
  const data = asBytes(bytes);
  if (data.length < 24 || data[0] !== 137 || data[1] !== 80) throw new Error("The PNG header is missing.");
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let offset = 8;
  let width = 0;
  let height = 0;
  let depth = 8;
  let color = 0;
  const idat = [];
  let palette = null;
  while (offset + 8 <= data.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(data[offset + 4], data[offset + 5], data[offset + 6], data[offset + 7]);
    const chunk = data.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = view.getUint32(offset + 8);
      height = view.getUint32(offset + 12);
      depth = data[offset + 16];
      color = data[offset + 17];
    } else if (type === "PLTE") palette = chunk;
    else if (type === "IDAT") idat.push(chunk);
    else if (type === "IEND") break;
    offset += 12 + length;
  }
  if (!width || !height) throw new Error("The PNG size is missing.");
  const packed = new Uint8Array(idat.reduce((n, c) => n + c.length, 0));
  let cursor = 0;
  for (const chunk of idat) {
    packed.set(chunk, cursor);
    cursor += chunk.length;
  }
  const raw = await inflateZlib(packed);
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[color] || 1;
  const bpp = Math.max(1, Math.ceil((channels * depth) / 8));
  const stride = Math.ceil((width * channels * depth) / 8);
  const gray = new Uint8Array(width * height);
  let src = 0;
  let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[src++];
    const row = raw.subarray(src, src + stride);
    src += stride;
    const out = new Uint8Array(stride);
    for (let i = 0; i < stride; i++) {
      const left = i >= bpp ? out[i - bpp] : 0;
      const up = prev[i];
      const ul = i >= bpp ? prev[i - bpp] : 0;
      let val = row[i];
      if (filter === 1) val = (val + left) & 255;
      else if (filter === 2) val = (val + up) & 255;
      else if (filter === 3) val = (val + Math.floor((left + up) / 2)) & 255;
      else if (filter === 4) val = (val + paeth(left, up, ul)) & 255;
      out[i] = val;
    }
    prev = out;
    for (let x = 0; x < width; x++) {
      let g = 0;
      if (color === 0 || color === 4) g = depth === 16 ? out[x * (color === 4 ? 4 : 2)] : out[x * channels];
      else if (color === 3 && palette) {
        const idx = out[x];
        g = Math.round((palette[idx * 3] + palette[idx * 3 + 1] + palette[idx * 3 + 2]) / 3);
      } else {
        const o = x * channels * (depth === 16 ? 2 : 1);
        const r = out[o];
        const gg = out[o + (depth === 16 ? 2 : 1)];
        const b = out[o + (depth === 16 ? 4 : 2)];
        g = Math.round((r + gg + b) / 3);
      }
      gray[y * width + x] = g;
    }
  }
  return { kind: "heightmap", width, height, gray };
}

function parseJpeg(bytes) {
  const data = asBytes(bytes);
  if (data[0] !== 0xff || data[1] !== 0xd8) throw new Error("The JPEG header is missing.");
  let offset = 2;
  let width = 0;
  let height = 0;
  let comps = 1;
  const qt = [];
  const dc = [];
  const ac = [];
  let scan = null;
  const read16 = () => {
    const n = (data[offset] << 8) | data[offset + 1];
    offset += 2;
    return n;
  };
  while (offset < data.length) {
    if (data[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (data[offset] === 0xff) offset += 1;
    const marker = data[offset++];
    if (marker === 0xd9 || marker === 0xda) {
      if (marker === 0xda) {
        const len = read16();
        scan = { start: offset + len - 2, info: data.subarray(offset, offset + len - 2) };
      }
      break;
    }
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const len = read16();
    const start = offset;
    if (marker === 0xc0 || marker === 0xc1) {
      height = (data[offset + 1] << 8) | data[offset + 2];
      width = (data[offset + 3] << 8) | data[offset + 4];
      comps = data[offset + 5];
    } else if (marker === 0xdb) {
      let p = offset;
      while (p < start + len - 2) {
        const info = data[p++];
        const table = new Int32Array(64);
        for (let i = 0; i < 64; i++) table[i] = info >> 4 ? (data[p++] << 8) | data[p++] : data[p++];
        qt[info & 15] = table;
      }
    } else if (marker === 0xc4) {
      let p = offset;
      while (p < start + len - 2) {
        const info = data[p++];
        const counts = data.subarray(p, p + 16);
        p += 16;
        const total = counts.reduce((n, v) => n + v, 0);
        const symbols = data.subarray(p, p + total);
        p += total;
        const table = buildHuffman(counts, symbols);
        if (info >> 4) ac[info & 15] = table;
        else dc[info & 15] = table;
      }
    }
    offset = start + len - 2;
  }
  if (!width || !height || !scan) throw new Error("The JPEG image data is missing.");
  const bits = jpegBits(data, scan.start);
  const blocksX = Math.ceil(width / 8);
  const blocksY = Math.ceil(height / 8);
  const gray = new Uint8Array(width * height);
  const pred = [0, 0, 0];
  const zz = [
    0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56,
    57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63,
  ];
  for (let by = 0; by < blocksY; by++) {
    for (let bx = 0; bx < blocksX; bx++) {
      const samples = [];
      for (let c = 0; c < comps; c++) {
        const coef = new Int32Array(64);
        const dcCat = decodeHuff(bits, dc[0] || dc[c] || dc[0]);
        pred[c] += dcCat ? receive(bits, dcCat) : 0;
        coef[0] = pred[c];
        let k = 1;
        const acTable = ac[c === 0 ? 0 : 1] || ac[0];
        while (k < 64) {
          const rs = decodeHuff(bits, acTable);
          if (rs === 0) break;
          const r = rs >> 4;
          const s = rs & 15;
          k += r;
          if (s) coef[zz[k]] = receive(bits, s);
          k += 1;
        }
        const table = qt[c === 0 ? 0 : Math.min(1, qt.length - 1)] || qt[0];
        for (let i = 0; i < 64; i++) coef[i] *= table ? table[i] : 1;
        samples.push(idct8(coef));
      }
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          const px = bx * 8 + x;
          const py = by * 8 + y;
          if (px >= width || py >= height) continue;
          const yv = samples[0][y * 8 + x] + 128;
          gray[py * width + px] = Math.max(0, Math.min(255, Math.round(yv)));
        }
      }
    }
  }
  return { kind: "heightmap", width, height, gray };
}

function buildHuffman(counts, symbols) {
  const table = [];
  let code = 0;
  let si = 0;
  for (let len = 1; len <= 16; len++) {
    for (let i = 0; i < counts[len - 1]; i++) {
      table.push({ code, len, sym: symbols[si++] });
    }
    code = (code + counts[len - 1]) << 1;
  }
  return table;
}

function jpegBits(data, start) {
  return { data, offset: start, bits: 0, n: 0 };
}

function readBit(state) {
  if (state.n === 0) {
    if (state.offset >= state.data.length) return 0;
    let b = state.data[state.offset++];
    if (b === 0xff) {
      const next = state.data[state.offset];
      if (next === 0x00) state.offset += 1;
      else b = 0;
    }
    state.bits = b;
    state.n = 8;
  }
  state.n -= 1;
  return (state.bits >> state.n) & 1;
}

function decodeHuff(state, table) {
  if (!table) return 0;
  let code = 0;
  for (let len = 1; len <= 16; len++) {
    code = (code << 1) | readBit(state);
    const hit = table.find((row) => row.len === len && row.code === code);
    if (hit) return hit.sym;
  }
  return 0;
}

function receive(state, n) {
  let v = 0;
  for (let i = 0; i < n; i++) v = (v << 1) | readBit(state);
  if (n && v < 1 << (n - 1)) v -= (1 << n) - 1;
  return v;
}

function idct8(coef) {
  const out = new Float64Array(64);
  const tmp = new Float64Array(64);
  const c = (u) => (u === 0 ? Math.SQRT1_2 : 1);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      let sum = 0;
      for (let u = 0; u < 8; u++) sum += c(u) * coef[y * 8 + u] * Math.cos(((2 * x + 1) * u * Math.PI) / 16);
      tmp[y * 8 + x] = sum / 2;
    }
  }
  for (let x = 0; x < 8; x++) {
    for (let y = 0; y < 8; y++) {
      let sum = 0;
      for (let v = 0; v < 8; v++) sum += c(v) * tmp[v * 8 + x] * Math.cos(((2 * y + 1) * v * Math.PI) / 16);
      out[y * 8 + x] = sum / 2;
    }
  }
  return out;
}

export async function parseTerrainFile(name, input) {
  const bytes = asBytes(input);
  const rejected = rejectTerrainFile(name, bytes);
  if (rejected) throw new Error(rejected);
  const ext = extOf(name);
  if (ext === "obj" || (!ext && /(?:^|\n)v\s+-?\d/.test(textOf(bytes.slice(0, 200))))) return parseObj(textOf(bytes));
  if (ext === "stl" || startsWith(bytes, "solid")) return parseStl(bytes);
  if (ext === "ply" || startsWith(bytes, "ply")) return parsePly(bytes);
  if (ext === "las" || startsWith(bytes, "LASF")) return parseLas(bytes);
  if (ext === "glb" || startsWith(bytes, "glTF")) return parseGlb(bytes);
  if (ext === "png" || (bytes[0] === 137 && bytes[1] === 80)) return parsePng(bytes);
  if (ext === "jpg" || ext === "jpeg" || (bytes[0] === 0xff && bytes[1] === 0xd8)) return parseJpeg(bytes);
  throw new Error(UNSUPPORTED_TERRAIN_MESSAGE);
}

export async function importTerrainFile(name, input, opts = {}) {
  const parsed = await parseTerrainFile(name, input);
  return { parsed, ...rasterizeImport(parsed, opts) };
}
