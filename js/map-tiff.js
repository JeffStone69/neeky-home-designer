// Uncompressed Float32 GeoTIFF reader for QLD DEM exportImage.
// Handles striped and tiled IFDs, little and big endian, and NoData.
// Pure JS, no document.

function asBytes(input) {
  if (!input) return new Uint8Array();
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  return new Uint8Array();
}

function typeSize(type) {
  if (type === 1 || type === 2 || type === 6 || type === 7) return 1;
  if (type === 3 || type === 8) return 2;
  if (type === 4 || type === 9 || type === 11) return 4;
  if (type === 5 || type === 10 || type === 12) return 8;
  return 0;
}

function readValues(view, bytes, entry, le) {
  const size = typeSize(entry.type);
  const count = entry.count;
  const nbytes = size * count;
  if (!size || !count) return [];
  let offset = entry.value;
  if (nbytes <= 4) {
    const packed = new Uint8Array(4);
    const tmp = new DataView(packed.buffer);
    tmp.setUint32(0, entry.value, le);
    offset = 0;
    const local = new DataView(packed.buffer);
    return readTyped(local, packed, 0, entry.type, count, le);
  }
  if (offset < 0 || offset + nbytes > bytes.length) return [];
  return readTyped(view, bytes, offset, entry.type, count, le);
}

function readTyped(view, bytes, offset, type, count, le) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const p = offset + i * typeSize(type);
    if (type === 1 || type === 7) out.push(bytes[p]);
    else if (type === 2) out.push(bytes[p]);
    else if (type === 3) out.push(view.getUint16(p, le));
    else if (type === 4) out.push(view.getUint32(p, le));
    else if (type === 5) {
      const n = view.getUint32(p, le);
      const d = view.getUint32(p + 4, le) || 1;
      out.push(n / d);
    } else if (type === 6) out.push(view.getInt8(p));
    else if (type === 8) out.push(view.getInt16(p, le));
    else if (type === 9) out.push(view.getInt32(p, le));
    else if (type === 11) out.push(view.getFloat32(p, le));
    else if (type === 12) out.push(view.getFloat64(p, le));
    else out.push(0);
  }
  if (type === 2) {
    let text = "";
    for (const c of out) {
      if (!c) break;
      text += String.fromCharCode(c);
    }
    return text;
  }
  return out;
}

function first(value, fallback = 0) {
  if (Array.isArray(value)) return value.length ? value[0] : fallback;
  if (typeof value === "number") return value;
  return fallback;
}

function parseNoData(text) {
  if (text == null || text === "") return null;
  const n = Number(String(text).trim());
  return Number.isFinite(n) ? n : null;
}

function readSample(view, offset, bits, format, le) {
  if (bits === 32 && format === 3) return view.getFloat32(offset, le);
  if (bits === 64 && format === 3) return view.getFloat64(offset, le);
  if (bits === 32 && format === 2) return view.getInt32(offset, le);
  if (bits === 16 && format === 1) return view.getUint16(offset, le);
  if (bits === 16 && format === 2) return view.getInt16(offset, le);
  if (bits === 8 && format === 1) return view.getUint8(offset);
  return view.getFloat32(offset, le);
}

export function decodeFloat32GeoTiff(input) {
  const bytes = asBytes(input);
  if (bytes.length < 8) throw new Error("The elevation file is too short.");
  const le = bytes[0] === 0x49 && bytes[1] === 0x49;
  const be = bytes[0] === 0x4d && bytes[1] === 0x4d;
  if (!le && !be) throw new Error("The elevation file is not a TIFF.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint16(2, le);
  if (magic !== 42) throw new Error("The elevation file is not a classic TIFF.");
  let ifd = view.getUint32(4, le);
  if (ifd + 2 > bytes.length) throw new Error("The elevation TIFF directory is missing.");
  const count = view.getUint16(ifd, le);
  const tags = {};
  let cursor = ifd + 2;
  for (let i = 0; i < count; i++) {
    if (cursor + 12 > bytes.length) break;
    const tag = view.getUint16(cursor, le);
    const type = view.getUint16(cursor + 2, le);
    const n = view.getUint32(cursor + 4, le);
    const value = view.getUint32(cursor + 8, le);
    tags[tag] = readValues(view, bytes, { type, count: n, value }, le);
    cursor += 12;
  }
  const width = first(tags[256]);
  const height = first(tags[257]);
  const bits = first(tags[258], 32);
  const compression = first(tags[259], 1);
  const samples = first(tags[277], 1);
  const format = first(tags[339], 3);
  if (!width || !height) throw new Error("The elevation TIFF size is missing.");
  if (compression !== 1) throw new Error("The elevation TIFF is compressed. This import reads uncompressed Float32 only.");
  if (bits !== 32 && bits !== 64) throw new Error("The elevation TIFF is not floating-point.");
  const nodata = parseNoData(typeof tags[42113] === "string" ? tags[42113] : null);
  const values = new Float32Array(width * height);
  values.fill(Number.NaN);
  const bytesPer = bits / 8;
  const tileW = first(tags[322], 0);
  const tileH = first(tags[323], 0);
  if (tileW && tileH && tags[324]) {
    const offsets = Array.isArray(tags[324]) ? tags[324] : [tags[324]];
    const counts = Array.isArray(tags[325]) ? tags[325] : [first(tags[325], tileW * tileH * bytesPer * samples)];
    const tilesX = Math.ceil(width / tileW);
    const tilesY = Math.ceil(height / tileH);
    for (let ty = 0; ty < tilesY; ty++) {
      for (let tx = 0; tx < tilesX; tx++) {
        const index = ty * tilesX + tx;
        const start = offsets[index];
        const length = counts[index] || tileW * tileH * bytesPer * samples;
        if (start == null || start + length > bytes.length) continue;
        for (let row = 0; row < tileH; row++) {
          const y = ty * tileH + row;
          if (y >= height) break;
          for (let col = 0; col < tileW; col++) {
            const x = tx * tileW + col;
            if (x >= width) break;
            const p = start + (row * tileW + col) * bytesPer * samples;
            values[y * width + x] = readSample(view, p, bits, format, le);
          }
        }
      }
    }
  } else {
    const rowsPerStrip = first(tags[278], height);
    const offsets = Array.isArray(tags[273]) ? tags[273] : [first(tags[273])];
    const counts = Array.isArray(tags[279]) ? tags[279] : [first(tags[279], width * rowsPerStrip * bytesPer * samples)];
    for (let strip = 0; strip < offsets.length; strip++) {
      const start = offsets[strip];
      const y0 = strip * rowsPerStrip;
      const rows = Math.min(rowsPerStrip, height - y0);
      if (start == null || start + (counts[strip] || 0) > bytes.length) continue;
      for (let row = 0; row < rows; row++) {
        for (let x = 0; x < width; x++) {
          const p = start + (row * width + x) * bytesPer * samples;
          values[(y0 + row) * width + x] = readSample(view, p, bits, format, le);
        }
      }
    }
  }
  if (nodata != null) {
    for (let i = 0; i < values.length; i++) {
      if (values[i] === nodata || !Number.isFinite(values[i])) values[i] = Number.NaN;
    }
  }
  return { width, height, values, nodata, littleEndian: le };
}

export function sampleGeoTiff(dem, u, v) {
  if (!dem?.values || !dem.width || !dem.height) return null;
  const x = Math.min(dem.width - 1, Math.max(0, u));
  const y = Math.min(dem.height - 1, Math.max(0, v));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(dem.width - 1, x0 + 1);
  const y1 = Math.min(dem.height - 1, y0 + 1);
  const tx = x - x0;
  const ty = y - y0;
  const h00 = dem.values[y0 * dem.width + x0];
  const h10 = dem.values[y0 * dem.width + x1];
  const h01 = dem.values[y1 * dem.width + x0];
  const h11 = dem.values[y1 * dem.width + x1];
  const pick = [h00, h10, h01, h11].filter(Number.isFinite);
  if (!pick.length) return null;
  const a = Number.isFinite(h00) ? h00 : pick[0];
  const b = Number.isFinite(h10) ? h10 : a;
  const c = Number.isFinite(h01) ? h01 : a;
  const d = Number.isFinite(h11) ? h11 : b;
  const top = a + (b - a) * tx;
  const bot = c + (d - c) * tx;
  return top + (bot - top) * ty;
}
