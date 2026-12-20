// Map import geometry. Pure JS, no document, no network.
// North is +Z. Local metres are measured around the site-box centre.

import { TERRAIN_MAX_CELLS } from "./terrain.js";

export const MAP_SHORTLINK_MESSAGE =
  "Short Google Maps links cannot be opened from this page. Paste the full URL or the coordinates.";

export const QLD_BOUNDS = { south: -29.2, north: -9.1, west: 137.9, east: 153.6 };

const MERCATOR_R = 6378137;
const MAX_LAT = 85.05112878;

function roundMm(n) {
  return Math.round(n * 1000) / 1000;
}

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

export function isFiniteCoord(lat, lon) {
  return Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
}

export function inQueensland(lat, lon) {
  return (
    isFiniteCoord(lat, lon) &&
    lat >= QLD_BOUNDS.south &&
    lat <= QLD_BOUNDS.north &&
    lon >= QLD_BOUNDS.west &&
    lon <= QLD_BOUNDS.east
  );
}

export function looksLikeQueensland(text) {
  return /\b(qld|queensland)\b/i.test(String(text || ""));
}

function parsePair(a, b) {
  const lat = Number(a);
  const lon = Number(b);
  if (!isFiniteCoord(lat, lon)) return null;
  return { lat, lon };
}

export function parseLatLngText(text) {
  const raw = String(text || "").trim();
  const match = raw.match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
  if (!match) return null;
  return parsePair(match[1], match[2]);
}

function decodeUrl(text) {
  try {
    return decodeURIComponent(String(text || "").replace(/\+/g, " "));
  } catch {
    return String(text || "");
  }
}

export function parseGoogleMapsUrl(text) {
  const raw = String(text || "").trim();
  if (!raw) return null;
  if (/maps\.app\.goo\.gl/i.test(raw) || /(?:^|\/\/)goo\.gl\/maps\//i.test(raw)) {
    return { error: MAP_SHORTLINK_MESSAGE };
  }
  if (!/google\.[^/\s]+\/maps|maps\.google\.|\/maps\//i.test(raw) && !/^https?:/i.test(raw)) return null;
  const href = decodeUrl(raw);
  const bang = href.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (bang) {
    const pair = parsePair(bang[1], bang[2]);
    if (pair) return pair;
  }
  const at = href.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (at) {
    const pair = parsePair(at[1], at[2]);
    if (pair) return pair;
  }
  const q = href.match(/[?&](?:q|query|ll)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/i);
  if (q) {
    const pair = parsePair(q[1], q[2]);
    if (pair) return pair;
  }
  const search = href.match(/\/maps\/search\/(-?\d+(?:\.\d+)?),\s*\+?(-?\d+(?:\.\d+)?)/i);
  if (search) {
    const pair = parsePair(search[1], search[2]);
    if (pair) return pair;
  }
  return null;
}

export function parseLocationInput(text) {
  const raw = String(text || "").trim();
  if (!raw) return { kind: "empty" };
  if (/maps\.app\.goo\.gl/i.test(raw) || /(?:^|\/\/)goo\.gl\/maps\//i.test(raw)) {
    return { kind: "error", message: MAP_SHORTLINK_MESSAGE };
  }
  const maps = parseGoogleMapsUrl(raw);
  if (maps?.error) return { kind: "error", message: maps.error };
  if (maps) return { kind: "coords", lat: maps.lat, lon: maps.lon, source: "maps-url" };
  const pair = parseLatLngText(raw);
  if (pair) return { kind: "coords", lat: pair.lat, lon: pair.lon, source: "coords" };
  return { kind: "address", query: raw };
}

export function lonLatToMercator(lon, lat) {
  const clamped = clamp(lat, -MAX_LAT, MAX_LAT);
  const x = (MERCATOR_R * lon * Math.PI) / 180;
  const y = MERCATOR_R * Math.log(Math.tan(Math.PI / 4 + (clamped * Math.PI) / 360));
  return [x, y];
}

export function mercatorToLonLat(x, y) {
  const lon = (x / MERCATOR_R) * (180 / Math.PI);
  const lat = (2 * Math.atan(Math.exp(y / MERCATOR_R)) - Math.PI / 2) * (180 / Math.PI);
  return [lon, lat];
}

export function mercatorGroundScale(lat) {
  const c = Math.cos((Number(lat) * Math.PI) / 180);
  return 1 / Math.max(0.01, Math.abs(c));
}

export function metresPerDegree(lat) {
  const phi = (Number(lat) * Math.PI) / 180;
  const mLat = 111132.92 - 559.82 * Math.cos(2 * phi) + 1.175 * Math.cos(4 * phi);
  const mLon = 111412.84 * Math.cos(phi) - 93.5 * Math.cos(3 * phi);
  return { mLat, mLon };
}

export function lonLatToLocal(lon, lat, origin) {
  const { mLat, mLon } = metresPerDegree(origin.lat);
  return [roundMm((lon - origin.lon) * mLon), roundMm((lat - origin.lat) * mLat)];
}

export function localToLonLat(x, z, origin) {
  const { mLat, mLon } = metresPerDegree(origin.lat);
  return {
    lon: origin.lon + x / mLon,
    lat: origin.lat + z / mLat,
  };
}

export function lonLatToTile(lon, lat, z) {
  const n = 2 ** z;
  const x = ((lon + 180) / 360) * n;
  const clamped = clamp(lat, -MAX_LAT, MAX_LAT);
  const s = Math.sin((clamped * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n;
  return [x, y];
}

export function tileToLonLat(x, y, z) {
  const n = 2 ** z;
  const lon = (x / n) * 360 - 180;
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n)));
  return { lon, lat: (latRad * 180) / Math.PI };
}

export function chooseMapGrid(widthM, depthM) {
  let w = Math.max(8, Number(widthM) || 80);
  let d = Math.max(8, Number(depthM) || 80);
  w = Math.min(160, w);
  d = Math.min(160, d);
  let cell = 1;
  if (w / cell > TERRAIN_MAX_CELLS || d / cell > TERRAIN_MAX_CELLS) cell = 2;
  const cols = Math.max(1, Math.min(TERRAIN_MAX_CELLS, Math.round(w / cell)));
  const rows = Math.max(1, Math.min(TERRAIN_MAX_CELLS, Math.round(d / cell)));
  return {
    cell,
    cols,
    rows,
    w: cols * cell,
    d: rows * cell,
  };
}

export function siteBoxFromSize(widthM, depthM) {
  const grid = chooseMapGrid(widthM, depthM);
  return {
    x: roundMm(-grid.w / 2),
    z: roundMm(-grid.d / 2),
    w: grid.w,
    d: grid.d,
    cell: grid.cell,
    cols: grid.cols,
    rows: grid.rows,
  };
}

export function boxLonLat(box, origin) {
  const sw = localToLonLat(box.x, box.z, origin);
  const ne = localToLonLat(box.x + box.w, box.z + box.d, origin);
  return {
    west: Math.min(sw.lon, ne.lon),
    south: Math.min(sw.lat, ne.lat),
    east: Math.max(sw.lon, ne.lon),
    north: Math.max(sw.lat, ne.lat),
  };
}

function outCode(x, z, box) {
  let code = 0;
  if (x < box.x) code |= 1;
  else if (x > box.x + box.w) code |= 2;
  if (z < box.z) code |= 4;
  else if (z > box.z + box.d) code |= 8;
  return code;
}

function clipSegment(a, b, box) {
  let [x0, z0] = a;
  let [x1, z1] = b;
  let c0 = outCode(x0, z0, box);
  let c1 = outCode(x1, z1, box);
  for (let i = 0; i < 8; i++) {
    if (!(c0 | c1)) return [[roundMm(x0), roundMm(z0)], [roundMm(x1), roundMm(z1)]];
    if (c0 & c1) return null;
    const c = c0 || c1;
    let x = 0;
    let z = 0;
    if (c & 8) {
      x = x0 + ((x1 - x0) * (box.z + box.d - z0)) / (z1 - z0 || 1e-12);
      z = box.z + box.d;
    } else if (c & 4) {
      x = x0 + ((x1 - x0) * (box.z - z0)) / (z1 - z0 || 1e-12);
      z = box.z;
    } else if (c & 2) {
      z = z0 + ((z1 - z0) * (box.x + box.w - x0)) / (x1 - x0 || 1e-12);
      x = box.x + box.w;
    } else {
      z = z0 + ((z1 - z0) * (box.x - x0)) / (x1 - x0 || 1e-12);
      x = box.x;
    }
    if (c === c0) {
      x0 = x;
      z0 = z;
      c0 = outCode(x0, z0, box);
    } else {
      x1 = x;
      z1 = z;
      c1 = outCode(x1, z1, box);
    }
  }
  return null;
}

export function clipPolyline(pts, box) {
  if (!Array.isArray(pts) || pts.length < 2 || !box) return [];
  const parts = [];
  let current = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const clipped = clipSegment(pts[i], pts[i + 1], box);
    if (!clipped) {
      if (current.length >= 2) parts.push(current);
      current = [];
      continue;
    }
    if (!current.length) current.push(clipped[0]);
    else {
      const last = current[current.length - 1];
      if (Math.hypot(last[0] - clipped[0][0], last[1] - clipped[0][1]) > 1e-6) {
        if (current.length >= 2) parts.push(current);
        current = [clipped[0]];
      }
    }
    current.push(clipped[1]);
  }
  if (current.length >= 2) parts.push(current);
  return parts;
}

function insideEdge(p, edge, box) {
  if (edge === 0) return p[0] >= box.x - 1e-9;
  if (edge === 1) return p[0] <= box.x + box.w + 1e-9;
  if (edge === 2) return p[1] >= box.z - 1e-9;
  return p[1] <= box.z + box.d + 1e-9;
}

function intersectEdge(a, b, edge, box) {
  const [x0, z0] = a;
  const [x1, z1] = b;
  if (edge === 0 || edge === 1) {
    const x = edge === 0 ? box.x : box.x + box.w;
    const t = (x - x0) / (x1 - x0 || 1e-12);
    return [roundMm(x), roundMm(z0 + (z1 - z0) * t)];
  }
  const z = edge === 2 ? box.z : box.z + box.d;
  const t = (z - z0) / (z1 - z0 || 1e-12);
  return [roundMm(x0 + (x1 - x0) * t), roundMm(z)];
}

export function clipPolygon(pts, box) {
  if (!Array.isArray(pts) || pts.length < 3 || !box) return [];
  let ring = pts.map((p) => [Number(p[0]), Number(p[1])]).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (ring.length >= 2) {
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-9) ring = ring.slice(0, -1);
  }
  for (let edge = 0; edge < 4; edge++) {
    const next = [];
    for (let i = 0; i < ring.length; i++) {
      const cur = ring[i];
      const prev = ring[(i + ring.length - 1) % ring.length];
      const curIn = insideEdge(cur, edge, box);
      const prevIn = insideEdge(prev, edge, box);
      if (curIn) {
        if (!prevIn) next.push(intersectEdge(prev, cur, edge, box));
        next.push([roundMm(cur[0]), roundMm(cur[1])]);
      } else if (prevIn) {
        next.push(intersectEdge(prev, cur, edge, box));
      }
    }
    ring = next;
    if (!ring.length) return [];
  }
  return ring.length >= 3 ? ring : [];
}

export function pointInRing(pt, ring) {
  if (!pt || !ring?.length) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const zi = ring[i][1];
    const xj = ring[j][0];
    const zj = ring[j][1];
    const hit = zi > pt[1] !== zj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - zi)) / (zj - zi || 1e-12) + xi;
    if (hit) inside = !inside;
  }
  return inside;
}

export function geojsonRings(geometry) {
  if (!geometry) return [];
  if (geometry.type === "Polygon") return geometry.coordinates || [];
  if (geometry.type === "MultiPolygon") return (geometry.coordinates || []).flat();
  return [];
}

export function geojsonLines(geometry) {
  if (!geometry) return [];
  if (geometry.type === "LineString") return [geometry.coordinates || []];
  if (geometry.type === "MultiLineString") return geometry.coordinates || [];
  if (geometry.type === "Polygon") return geometry.coordinates || [];
  if (geometry.type === "MultiPolygon") return (geometry.coordinates || []).flat();
  return [];
}

export function projectRing(coords, origin) {
  return (coords || [])
    .map((c) => lonLatToLocal(Number(c[0]), Number(c[1]), origin))
    .filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
}
