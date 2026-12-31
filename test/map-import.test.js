import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import test from "node:test";
import {
  MAP_SHORTLINK_MESSAGE,
  boxLonLat,
  chooseMapGrid,
  clipPolygon,
  clipPolyline,
  inQueensland,
  lonLatToLocal,
  lonLatToMercator,
  mercatorGroundScale,
  mercatorToLonLat,
  parseGoogleMapsUrl,
  parseLocationInput,
  siteBoxFromSize,
} from "../js/map-geo.js";
import { decodeFloat32GeoTiff, sampleGeoTiff } from "../js/map-tiff.js";
import { centreRelief, decodeTerrarium, decodeTerrariumPng, decodeTerrariumRgba } from "../js/map-elev.js";
import { featuresFromGeojson, fetchElevation, resolveLocation } from "../js/map-fetch.js";
import { applyPlacement, translateAssembly } from "../js/place.js";
import { importPlanData, serializePlan } from "../js/schema.js";
import { cloneSite, normalizeSite } from "../js/site.js";
import { applyWizard } from "../js/templates.js";
import { applyMapImportToDraft, defaultWizardDraft } from "../js/wizard.js";

function writeTiff({ width, height, values, tiled = false, le = true, nodata = null, tile = 8 }) {
  const u16 = (n) => {
    const b = Buffer.alloc(2);
    le ? b.writeUInt16LE(n) : b.writeUInt16BE(n);
    return b;
  };
  const u32 = (n) => {
    const b = Buffer.alloc(4);
    le ? b.writeUInt32LE(n) : b.writeUInt32BE(n);
    return b;
  };
  const writeF32 = (buf, n, offset) => (le ? buf.writeFloatLE(n, offset) : buf.writeFloatBE(n, offset));
  let payload;
  const tileCount = tiled ? Math.ceil(width / tile) * Math.ceil(height / tile) : 0;
  const tileBytes = tile * tile * 4;
  if (tiled) {
    const tilesX = Math.ceil(width / tile);
    const tilesY = Math.ceil(height / tile);
    const chunks = [];
    for (let ty = 0; ty < tilesY; ty++) {
      for (let tx = 0; tx < tilesX; tx++) {
        const buf = Buffer.alloc(tileBytes);
        for (let row = 0; row < tile; row++) {
          for (let col = 0; col < tile; col++) {
            const x = tx * tile + col;
            const y = ty * tile + row;
            writeF32(buf, x < width && y < height ? values[y * width + x] : nodata ?? 0, (row * tile + col) * 4);
          }
        }
        chunks.push(buf);
      }
    }
    payload = Buffer.concat(chunks);
  } else {
    payload = Buffer.alloc(width * height * 4);
    for (let i = 0; i < width * height; i++) writeF32(payload, values[i], i * 4);
  }
  const nodataText = nodata == null ? null : Buffer.from(`${nodata}\0`, "ascii");
  const tags = [
    [256, 3, 1, u16(width)],
    [257, 3, 1, u16(height)],
    [258, 3, 1, u16(32)],
    [259, 3, 1, u16(1)],
    [262, 3, 1, u16(1)],
    [277, 3, 1, u16(1)],
    [339, 3, 1, u16(3)],
  ];
  if (tiled) {
    tags.push([322, 3, 1, u16(tile)], [323, 3, 1, u16(tile)], [324, 4, tileCount, null], [325, 4, tileCount, null]);
  } else {
    tags.push([273, 4, 1, null], [278, 3, 1, u16(height)], [279, 4, 1, u32(payload.length)]);
  }
  if (nodataText) tags.push([42113, 2, nodataText.length, nodataText]);
  const ifdSize = 2 + tags.length * 12 + 4;
  let extraOff = 8 + ifdSize;
  const extras = [];
  const packed = tags.map(([tag, type, count, raw]) => {
    const valueField = Buffer.alloc(4);
    if (raw && raw.length <= 4 && tag !== 324 && tag !== 325 && tag !== 273) raw.copy(valueField);
    else if (tag === 42113) {
      extras.push(nodataText);
      u32(extraOff).copy(valueField);
      extraOff += nodataText.length;
    } else if (tag === 324 && count > 1) {
      extras.push(Buffer.alloc(count * 4));
      u32(extraOff).copy(valueField);
      extraOff += count * 4;
    } else if (tag === 325 && count > 1) {
      extras.push(Buffer.concat(Array.from({ length: count }, () => u32(tileBytes))));
      u32(extraOff).copy(valueField);
      extraOff += count * 4;
    } else if (tag === 325 && count === 1) u32(tileBytes).copy(valueField);
    return { tag, type, count, valueField };
  });
  const payloadOff = extraOff;
  if (!tiled) u32(payloadOff).copy(packed.find((e) => e.tag === 273).valueField);
  else if (tileCount === 1) u32(payloadOff).copy(packed.find((e) => e.tag === 324).valueField);
  else {
    const buf = extras.find((b) => b.length === tileCount * 4 && b !== nodataText);
    for (let i = 0; i < tileCount; i++) {
      const off = u32(payloadOff + i * tileBytes);
      off.copy(buf, i * 4);
    }
  }
  const header = Buffer.concat([Buffer.from(le ? "II" : "MM"), u16(42), u32(8)]);
  const ifd = [u16(tags.length)];
  for (const entry of packed) ifd.push(u16(entry.tag), u16(entry.type), u32(entry.count), entry.valueField);
  ifd.push(u32(0));
  return Buffer.concat([header, ...ifd, ...extras, payload]);
}

function crc32(buf) {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function pngChunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function writeRgbPng(width, height, rgbAt) {
  const raw = [];
  for (let y = 0; y < height; y++) {
    raw.push(0);
    for (let x = 0; x < width; x++) {
      const [r, g, b] = rgbAt(x, y);
      raw.push(r, g, b);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const idat = deflateSync(Buffer.from(raw));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

const TINY_JPEG =
  "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";

test("Google Maps URLs and raw coordinates parse, and short links ask for the full URL", () => {
  assert.deepEqual(parseLocationInput("-27.4698, 153.0251"), {
    kind: "coords",
    lat: -27.4698,
    lon: 153.0251,
    source: "coords",
  });
  assert.equal(parseGoogleMapsUrl("https://www.google.com/maps/@-27.4698,153.0251,17z").lat, -27.4698);
  assert.equal(parseGoogleMapsUrl("https://maps.google.com/?q=-27.4698,153.0251").lon, 153.0251);
  const bang = parseGoogleMapsUrl(
    "https://www.google.com/maps/place/Brisbane/@-27.47,153.03,17z/data=!3m1!4b1!4m5!3m4!1s0x0:0x0!8m2!3d-27.4698!4d153.0251",
  );
  assert.equal(bang.lat, -27.4698);
  assert.equal(bang.lon, 153.0251);
  assert.equal(parseGoogleMapsUrl("https://www.google.com/maps/search/-27.4698,153.0251").lat, -27.4698);
  const shortLink = parseLocationInput("https://maps.app.goo.gl/abc123");
  assert.equal(shortLink.kind, "error");
  assert.equal(shortLink.message, MAP_SHORTLINK_MESSAGE);
  assert.equal(parseLocationInput("Brisbane CBD").kind, "address");
});

test("Web Mercator round-trips and local metres keep north as +Z", () => {
  const lat = -27.4698;
  const lon = 153.0251;
  const [x, y] = lonLatToMercator(lon, lat);
  const [lon2, lat2] = mercatorToLonLat(x, y);
  assert.ok(Math.abs(lat2 - lat) < 1e-8);
  assert.ok(Math.abs(lon2 - lon) < 1e-8);
  assert.ok(mercatorGroundScale(lat) > 1);
  const origin = { lat, lon };
  const north = lonLatToLocal(lon, lat + 0.001, origin);
  const east = lonLatToLocal(lon + 0.001, lat, origin);
  assert.ok(north[1] > 100);
  assert.ok(Math.abs(north[0]) < 1);
  assert.ok(east[0] > 80);
  assert.ok(Math.abs(east[1]) < 1);
  assert.equal(inQueensland(lat, lon), true);
  assert.equal(inQueensland(-33.86, 151.21), false);
  const grid = chooseMapGrid(80, 80);
  assert.equal(grid.cell, 1);
  assert.equal(grid.cols, 80);
  const wide = chooseMapGrid(160, 160);
  assert.equal(wide.cell, 2);
  assert.equal(wide.cols, 80);
});

test("uncompressed Float32 GeoTIFF decodes striped, tiled, both endians, and NoData", () => {
  const values = [10, 11, 12, 13, 20, 21, 22, 23, 30, 31, 32, 33, 40, 41, 42, 43];
  const striped = decodeFloat32GeoTiff(writeTiff({ width: 4, height: 4, values, tiled: false, le: true }));
  assert.equal(striped.width, 4);
  assert.equal(striped.values[0], 10);
  assert.equal(striped.values[15], 43);
  const tiled = decodeFloat32GeoTiff(writeTiff({ width: 4, height: 4, values, tiled: true, le: true, tile: 8 }));
  assert.equal(tiled.values[5], 21);
  const wide = Array.from({ length: 12 * 10 }, (_, i) => i);
  const multi = decodeFloat32GeoTiff(writeTiff({ width: 12, height: 10, values: wide, tiled: true, le: true, tile: 8 }));
  assert.equal(multi.values[0], 0);
  assert.equal(multi.values[11], 11);
  assert.equal(multi.values[9 * 12 + 11], 9 * 12 + 11);
  const be = decodeFloat32GeoTiff(writeTiff({ width: 4, height: 4, values, tiled: false, le: false }));
  assert.equal(be.littleEndian, false);
  assert.ok(Math.abs(be.values[6] - 22) < 1e-5);
  const withNodata = values.slice();
  withNodata[0] = -9999;
  const decoded = decodeFloat32GeoTiff(writeTiff({ width: 4, height: 4, values: withNodata, tiled: true, nodata: -9999 }));
  assert.equal(decoded.nodata, -9999);
  assert.equal(Number.isNaN(decoded.values[0]), true);
  assert.equal(sampleGeoTiff(decoded, 1, 0), 11);
});

test("Terrarium pixels and PNG tiles decode to metres", async () => {
  assert.equal(decodeTerrarium(128, 0, 0), 0);
  assert.equal(decodeTerrarium(128, 1, 0), 1);
  assert.ok(Math.abs(decodeTerrarium(127, 255, 0) - -1) < 1e-9);
  const rgba = decodeTerrariumRgba({
    width: 1,
    height: 1,
    rgba: Uint8Array.from([128, 10, 128, 255]),
  });
  assert.ok(Math.abs(rgba.values[0] - 10.5) < 1e-6);
  const png = writeRgbPng(2, 1, (x) => (x === 0 ? [128, 0, 0] : [128, 2, 0]));
  const decoded = await decodeTerrariumPng(png);
  assert.equal(decoded.width, 2);
  assert.equal(decoded.values[0], 0);
  assert.equal(decoded.values[1], 2);
});

test("GeoJSON polygons and polylines clip to the terrain box", () => {
  const box = { x: -10, z: -10, w: 20, d: 20 };
  const poly = clipPolygon(
    [
      [-20, -2],
      [0, -2],
      [0, 2],
      [-20, 2],
    ],
    box,
  );
  assert.ok(poly.length >= 3);
  assert.ok(poly.every((p) => p[0] >= -10 - 1e-6 && p[0] <= 10 + 1e-6));
  const lines = clipPolyline(
    [
      [-30, 0],
      [0, 0],
      [30, 0],
    ],
    box,
  );
  assert.equal(lines.length, 1);
  assert.ok(Math.abs(lines[0][0][0] + 10) < 1e-6);
  assert.ok(Math.abs(lines[0][lines[0].length - 1][0] - 10) < 1e-6);
  const origin = { lat: -27.4698, lon: 153.0251 };
  const site = siteBoxFromSize(40, 40);
  const lonlat = boxLonLat(site, origin);
  const features = featuresFromGeojson(
    {
      features: [
        {
          properties: { lotplan: "1RP1" },
          geometry: {
            type: "Polygon",
            coordinates: [
              [
                [lonlat.west, lonlat.south],
                [lonlat.east, lonlat.south],
                [lonlat.east, lonlat.north],
                [lonlat.west, lonlat.north],
                [lonlat.west, lonlat.south],
              ],
            ],
          },
        },
      ],
    },
    origin,
    site,
    "boundary",
  );
  assert.equal(features[0].kind, "boundary");
  assert.ok(features[0].pts.length >= 3);
});

test("relief is centred on the median and warned above 16 m", () => {
  const low = centreRelief([10, 11, 12, 13]);
  assert.equal(low.warning, null);
  assert.ok(Math.abs(low.heights[1] + low.heights[2]) < 0.01);
  const steep = centreRelief([0, 20]);
  assert.match(steep.warning, /16|relief/);
  assert.ok(steep.heights.every((h) => h >= -8 && h <= 8));
});

test("schema 7 round-trips map geo, features, and overlay, and older files stay valid", () => {
  const plan = applyWizard({ template: "baseline", grade: 0, fall: "south", clearance: 0.45, foundation: "stumps" });
  const site = normalizeSite({
    ...plan.site,
    terrain: {
      x: -20,
      z: -20,
      cell: 1,
      cols: 4,
      rows: 4,
      heights: Array.from({ length: 25 }, (_, i) => (i % 5) * 0.1),
    },
    geo: {
      lat: -27.4698,
      lon: 153.0251,
      source: "qld-dem",
      attribution: "© State of Queensland",
      importedAt: "2026-12-20T00:00:00.000Z",
    },
    features: [
      { kind: "boundary", pts: [[-8, -8], [8, -8], [8, 8], [-8, 8]], closed: true, name: "Lot" },
      { kind: "road", pts: [[-10, 0], [10, 0]], width: 4, name: "Road" },
    ],
    overlay: { image: TINY_JPEG, x: -20, z: -20, w: 40, d: 40, opacity: 0.7 },
  });
  plan.site = site;
  const saved = serializePlan({ ...plan, rooms: plan.labels.map((l) => ({ name: l.name, centroid: l.at })) });
  assert.equal(saved.version, 7);
  assert.equal(saved.site.geo.lat, -27.4698);
  assert.equal(saved.site.features.length, 2);
  assert.equal(saved.site.overlay.opacity, 0.7);
  const back = importPlanData(saved);
  assert.equal(back.site.geo.source, "qld-dem");
  assert.equal(back.site.features[1].kind, "road");
  assert.equal(back.site.overlay.w, 40);
  const older = importPlanData({
    app: "neeky-home-designer",
    version: 7,
    walls: plan.walls.map((w) => ({ a: w.a, b: w.b })),
    openings: [],
    rooms: [{ name: "Room", labelAt: [1, 1] }],
    site: { grade: 0, fall: "south", clearance: 0.45, access: "north", foundation: "stumps" },
  });
  assert.equal(older.site.geo, undefined);
  assert.equal(older.site.features, undefined);
  assert.equal(older.site.overlay, undefined);
  const cloned = cloneSite(back.site);
  cloned.features[0].pts[0][0] = 99;
  assert.notEqual(back.site.features[0].pts[0][0], 99);
});

test("Move / Place House leaves lot boundaries, roads, and the aerial overlay anchored", () => {
  const plan = applyWizard({ template: "baseline", grade: 0, fall: "south", clearance: 0.45, foundation: "stumps" });
  plan.site = normalizeSite({
    ...plan.site,
    terrain: {
      x: -20,
      z: -20,
      cell: 1,
      cols: 8,
      rows: 8,
      heights: Array.from({ length: 81 }, () => 0),
    },
    geo: { lat: -27.4698, lon: 153.0251, source: "qld-dem", attribution: "QLD", importedAt: "2026-12-20" },
    features: [
      { kind: "boundary", pts: [[-6, -6], [6, -6], [6, 6], [-6, 6]], closed: true },
      { kind: "road", pts: [[-12, -2], [12, -2]], width: 4 },
    ],
    overlay: { image: TINY_JPEG, x: -20, z: -20, w: 40, d: 40, opacity: 0.65 },
  });
  const before = {
    feature: plan.site.features[0].pts.map((p) => [...p]),
    overlay: { ...plan.site.overlay },
    wall: [...plan.walls[0].a],
  };
  translateAssembly(plan, 3, -2);
  applyPlacement(plan, { dx: 1, dz: 1 });
  assert.deepEqual(plan.site.features[0].pts, before.feature);
  assert.equal(plan.site.overlay.x, before.overlay.x);
  assert.equal(plan.site.overlay.z, before.overlay.z);
  assert.notEqual(plan.walls[0].a[0], before.wall[0]);
});

test("map import fetch uses injected responses and never needs the live network", async () => {
  const origin = { lat: -27.4698, lon: 153.0251 };
  const box = { ...siteBoxFromSize(8, 8), lonlat: null };
  box.lonlat = boxLonLat(box, origin);
  const values = Array.from({ length: 81 }, (_, i) => 100 + (i % 9) * 0.2);
  const tiff = writeTiff({ width: 9, height: 9, values, tiled: true, tile: 16 });
  const fetchImpl = async (url) => {
    if (String(url).includes("QldDem")) {
      return { ok: true, status: 200, arrayBuffer: async () => tiff.buffer.slice(tiff.byteOffset, tiff.byteOffset + tiff.byteLength) };
    }
    if (String(url).includes("QldCompositeLocator")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ address: "Baseline", location: { x: origin.lon, y: origin.lat } }] }),
      };
    }
    throw new Error(`unexpected ${url}`);
  };
  const hit = await resolveLocation("Brisbane CBD", { fetchImpl, preferQld: true });
  assert.equal(hit.lat, origin.lat);
  const elev = await fetchElevation(box, origin, { fetchImpl });
  assert.equal(elev.source, "qld-dem");
  assert.equal(elev.terrain.heights.length, (box.cols + 1) * (box.rows + 1));
  const draft = applyMapImportToDraft(defaultWizardDraft(), {
    terrain: elev.terrain,
    geo: { lat: origin.lat, lon: origin.lon, source: elev.source, attribution: elev.attribution, importedAt: "2026-12-20" },
    features: [],
    warning: elev.warning,
  });
  assert.equal(draft.source, "map");
  assert.ok(draft.site.terrain.heights.length > 4);
});
