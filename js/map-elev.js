// Elevation decode and resample for map import. Pure JS, no document.

import { TERRAIN_H_MAX, TERRAIN_H_MIN, terrainRange } from "./terrain.js";
import { RELIEF_WARN_M } from "./terrain-import.js";
import { localToLonLat, lonLatToTile } from "./map-geo.js";
import { sampleGeoTiff } from "./map-tiff.js";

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

export function decodeTerrarium(r, g, b) {
  return r * 256 + g + b / 256 - 32768;
}

export function decodeTerrariumRgba(image) {
  const width = image.width;
  const height = image.height;
  const rgba = image.rgba;
  const values = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    values[i] = decodeTerrarium(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
  }
  return { width, height, values, nodata: null };
}

async function inflateZlib(bytes) {
  if (typeof DecompressionStream !== "function") throw new Error("This browser cannot unpack an elevation PNG.");
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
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

export async function decodePngRgba(input) {
  const data = asBytes(input);
  if (data.length < 24 || data[0] !== 137 || data[1] !== 80) throw new Error("The elevation tile is not a PNG.");
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let offset = 8;
  let width = 0;
  let height = 0;
  let depth = 8;
  let color = 0;
  const idat = [];
  while (offset + 8 <= data.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(data[offset + 4], data[offset + 5], data[offset + 6], data[offset + 7]);
    const chunk = data.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = view.getUint32(offset + 8);
      height = view.getUint32(offset + 12);
      depth = data[offset + 16];
      color = data[offset + 17];
    } else if (type === "IDAT") idat.push(chunk);
    else if (type === "IEND") break;
    offset += 12 + length;
  }
  if (!width || !height) throw new Error("The elevation PNG size is missing.");
  if (depth !== 8) throw new Error("The elevation PNG must be 8-bit.");
  const packed = new Uint8Array(idat.reduce((n, c) => n + c.length, 0));
  let cursor = 0;
  for (const chunk of idat) {
    packed.set(chunk, cursor);
    cursor += chunk.length;
  }
  const raw = await inflateZlib(packed);
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[color];
  if (!channels) throw new Error("The elevation PNG colour type is not supported.");
  const stride = width * channels;
  const rgba = new Uint8Array(width * height * 4);
  let src = 0;
  let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[src++];
    const row = raw.subarray(src, src + stride);
    src += stride;
    const out = new Uint8Array(stride);
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? out[i - channels] : 0;
      const up = prev[i];
      const ul = i >= channels ? prev[i - channels] : 0;
      let val = row[i];
      if (filter === 1) val = (val + left) & 255;
      else if (filter === 2) val = (val + up) & 255;
      else if (filter === 3) val = (val + Math.floor((left + up) / 2)) & 255;
      else if (filter === 4) val = (val + paeth(left, up, ul)) & 255;
      out[i] = val;
    }
    prev = out;
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (color === 2) {
        rgba[o] = out[x * 3];
        rgba[o + 1] = out[x * 3 + 1];
        rgba[o + 2] = out[x * 3 + 2];
        rgba[o + 3] = 255;
      } else if (color === 6) {
        rgba[o] = out[x * 4];
        rgba[o + 1] = out[x * 4 + 1];
        rgba[o + 2] = out[x * 4 + 2];
        rgba[o + 3] = out[x * 4 + 3];
      } else if (color === 0) {
        rgba[o] = rgba[o + 1] = rgba[o + 2] = out[x];
        rgba[o + 3] = 255;
      } else {
        rgba[o] = rgba[o + 1] = rgba[o + 2] = out[x * 2];
        rgba[o + 3] = out[x * 2 + 1];
      }
    }
  }
  return { width, height, rgba };
}

export async function decodeTerrariumPng(input) {
  return decodeTerrariumRgba(await decodePngRgba(input));
}

function median(values) {
  const list = values.filter(Number.isFinite).slice().sort((a, b) => a - b);
  if (!list.length) return 0;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

function fillMissing(values) {
  const next = values.slice();
  for (let pass = 0; pass < 6; pass++) {
    let missing = 0;
    for (let i = 0; i < next.length; i++) {
      if (Number.isFinite(next[i])) continue;
      missing += 1;
      let sum = 0;
      let n = 0;
      for (const j of [i - 1, i + 1]) {
        if (j >= 0 && j < next.length && Number.isFinite(next[j])) {
          sum += next[j];
          n += 1;
        }
      }
      if (n) next[i] = sum / n;
    }
    if (!missing) break;
  }
  return next.map((h) => (Number.isFinite(h) ? h : 0));
}

export function centreRelief(heights) {
  const filled = fillMissing(heights);
  const rawMin = Math.min(...filled);
  const rawMax = Math.max(...filled);
  const relief = rawMax - rawMin;
  const mid = median(filled);
  const centred = filled.map((h) => roundMm(Math.min(TERRAIN_H_MAX, Math.max(TERRAIN_H_MIN, h - mid))));
  const warning =
    relief > RELIEF_WARN_M
      ? `This terrain has ${relief.toFixed(1)} m of relief. Heights were centred on the median and clamped to ±8 m.`
      : null;
  return { heights: centred, warning, relief, median: mid };
}

function sampleGrid(box, sample) {
  const heights = [];
  for (let j = 0; j <= box.rows; j++) {
    for (let i = 0; i <= box.cols; i++) {
      heights.push(sample(box.x + i * box.cell, box.z + j * box.cell));
    }
  }
  return heights;
}

function terrainFromHeights(box, heights) {
  return { x: box.x, z: box.z, cell: box.cell, cols: box.cols, rows: box.rows, heights };
}

export function resampleGeoTiffToTerrain(dem, box, origin) {
  const raw = sampleGrid(box, (x, z) => {
    const ll = localToLonLat(x, z, origin);
    const geo = box.lonlat;
    const u = ((ll.lon - geo.west) / Math.max(1e-12, geo.east - geo.west)) * (dem.width - 1);
    const v = ((geo.north - ll.lat) / Math.max(1e-12, geo.north - geo.south)) * (dem.height - 1);
    const h = sampleGeoTiff(dem, u, v);
    return h == null ? Number.NaN : h;
  });
  const centred = centreRelief(raw);
  return {
    terrain: terrainFromHeights(box, centred.heights),
    warning: centred.warning,
    relief: centred.relief,
  };
}

function mosaicSample(tiles, lon, lat, z) {
  const [fx, fy] = lonLatToTile(lon, lat, z);
  const tx = Math.floor(fx);
  const ty = Math.floor(fy);
  const tile = tiles.get(`${z}/${tx}/${ty}`);
  if (!tile) return null;
  const u = (fx - tx) * (tile.width - 1);
  const v = (fy - ty) * (tile.height - 1);
  return sampleGeoTiff(tile, u, v);
}

export function resampleTerrariumToTerrain(tiles, box, origin, zoom) {
  const z = Math.max(0, Math.min(15, zoom || 15));
  const raw = sampleGrid(box, (x, zLocal) => {
    const ll = localToLonLat(x, zLocal, origin);
    const h = mosaicSample(tiles, ll.lon, ll.lat, z);
    return h == null ? Number.NaN : h;
  });
  const centred = centreRelief(raw);
  return {
    terrain: terrainFromHeights(box, centred.heights),
    warning: centred.warning,
    relief: centred.relief,
  };
}

export function terrariumTilesForBox(lonlat, zoom = 15) {
  const z = Math.max(0, Math.min(15, zoom));
  const nw = lonLatToTile(lonlat.west, lonlat.north, z);
  const se = lonLatToTile(lonlat.east, lonlat.south, z);
  const x0 = Math.floor(Math.min(nw[0], se[0]));
  const x1 = Math.floor(Math.max(nw[0], se[0]));
  const y0 = Math.floor(Math.min(nw[1], se[1]));
  const y1 = Math.floor(Math.max(nw[1], se[1]));
  const tiles = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) tiles.push({ z, x, y });
  }
  return tiles;
}

export function terrainReliefWarning(terrain) {
  const { min, max } = terrainRange(terrain);
  const relief = max - min;
  if (relief > RELIEF_WARN_M) {
    return `This terrain has ${relief.toFixed(1)} m of relief. Heights were centred on the median and clamped to ±8 m.`;
  }
  return null;
}
