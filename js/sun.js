// Sun position and the shadow of the house on flat ground.
//
// North is +Z, east is +X. Azimuth is degrees clockwise from north, the same
// convention as a solar array. Altitude is degrees above the horizon.
//
// The position is the NOAA / Meeus approximation: Julian day, solar longitude,
// the equation of time, then altitude and azimuth. It ignores elevation and
// atmospheric refraction. Time is the civil clock at `tz` hours from UTC.
//
// The shadow is the convex hull of the outside wall box and the roof, each
// top point dropped to the ground along the sun ray. A sun on the horizon or
// below it casts no shadow. A very low sun is stopped at 80 m so a sheet
// cannot grow without a bound.

import { WALL_HEIGHT } from "./constants.js";
import { POWER_NOTE, formatNum, wrapWords } from "./power.js";
import { roofModel } from "./roof.js";

export const DEFAULT_SITE_LAT = -27.4698;
export const DEFAULT_SITE_LON = 153.0251;
export const DEFAULT_SITE_TZ = 10;
export const DEFAULT_SUN_DATE = "2026-06-21";
export const DEFAULT_SUN_TIME = "15:00";
export const SHADOW_LIMIT = 80;
export const SUN_LIMIT =
  "Sun position uses the clock time at the UTC offset. The shadow is the roof and outside walls on flat ground.";

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const COMPASS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];

function finite(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

function wrap360(deg) {
  const n = deg % 360;
  return n < 0 ? n + 360 : n;
}

export function sunDateOk(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? "").trim());
  if (!m) return false;
  const y = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(y, month - 1, day));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

export function canonicalTime(value) {
  const m = /^(\d{2}):(\d{2})(?::\d{2})?$/.exec(String(value ?? "").trim());
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour > 23 || minute > 59) return null;
  return `${m[1]}:${m[2]}`;
}

export function defaultSun() {
  return {
    date: DEFAULT_SUN_DATE,
    time: DEFAULT_SUN_TIME,
    lat: DEFAULT_SITE_LAT,
    lon: DEFAULT_SITE_LON,
    tz: DEFAULT_SITE_TZ,
  };
}

export function normalizeSun(raw) {
  const d = defaultSun();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return d;
  return {
    date: sunDateOk(raw.date) ? String(raw.date).trim() : d.date,
    time: canonicalTime(raw.time) || d.time,
    lat: clamp(finite(raw.lat, d.lat), -90, 90),
    lon: clamp(finite(raw.lon, d.lon), -180, 180),
    tz: clamp(finite(raw.tz, d.tz), -12, 14),
  };
}

export function cloneSun(raw) {
  return normalizeSun(raw);
}

function julianDay(year, month, day, hourUt) {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + b - 1524.5 + hourUt / 24;
}

export function sunPosition(raw) {
  const s = normalizeSun(raw);
  const [year, month, day] = s.date.split("-").map(Number);
  const [hour, minute] = s.time.split(":").map(Number);
  const localHours = hour + minute / 60;
  const jd = julianDay(year, month, day, localHours - s.tz);
  const t = (jd - 2451545) / 36525;

  const l0 = wrap360(280.46646 + t * (36000.76983 + t * 0.0003032));
  const anomaly = 357.52911 + t * (35999.05029 - t * 0.0001537);
  const ecc = 0.016708634 - t * (0.000042037 + t * 0.0000001267);
  const mr = anomaly * RAD;
  const centre =
    Math.sin(mr) * (1.914602 - t * (0.004817 + t * 0.000014)) +
    Math.sin(2 * mr) * (0.019993 - t * 0.000101) +
    Math.sin(3 * mr) * 0.000289;
  const omega = 125.04 - 1934.136 * t;
  const lambda = l0 + centre - 0.00569 - 0.00478 * Math.sin(omega * RAD);
  const seconds = 21.448 - t * (46.815 + t * (0.00059 - t * 0.001813));
  const eps = 23 + (26 + seconds / 60) / 60 + 0.00256 * Math.cos(omega * RAD);
  const decl = Math.asin(Math.sin(eps * RAD) * Math.sin(lambda * RAD));

  const yTerm = Math.tan((eps * RAD) / 2);
  const y2 = yTerm * yTerm;
  const l0r = l0 * RAD;
  const eot =
    DEG *
    (y2 * Math.sin(2 * l0r) -
      2 * ecc * Math.sin(mr) +
      4 * ecc * y2 * Math.sin(mr) * Math.cos(2 * l0r) -
      0.5 * y2 * y2 * Math.sin(4 * l0r) -
      1.25 * ecc * ecc * Math.sin(2 * mr)) *
    4;

  let solarMinutes = localHours * 60 + eot + 4 * s.lon - 60 * s.tz;
  solarMinutes = ((solarMinutes % 1440) + 1440) % 1440;
  let hourAngle = solarMinutes / 4 - 180;
  if (hourAngle < -180) hourAngle += 360;

  const lat = s.lat * RAD;
  let cosZen = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(hourAngle * RAD);
  cosZen = Math.min(1, Math.max(-1, cosZen));
  const zenith = Math.acos(cosZen);
  const altitude = 90 - zenith * DEG;

  let azimuth;
  const denom = Math.cos(lat) * Math.sin(zenith);
  if (Math.abs(denom) > 0.001) {
    let ratio = (Math.sin(lat) * Math.cos(zenith) - Math.sin(decl)) / denom;
    ratio = Math.min(1, Math.max(-1, ratio));
    azimuth = 180 - Math.acos(ratio) * DEG;
    if (hourAngle > 0) azimuth = -azimuth;
  } else {
    azimuth = s.lat > 0 ? 180 : 0;
  }
  if (azimuth < 0) azimuth += 360;

  return { altitude, azimuth: wrap360(azimuth) };
}

export function compassName(azimuth) {
  const a = wrap360(Number(azimuth) || 0);
  return COMPASS[Math.round(a / 45) % 8];
}

function convexHull(points) {
  const uniq = [];
  const seen = new Set();
  for (const p of points) {
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    const x = Math.round(p[0] * 1000) / 1000;
    const z = Math.round(p[1] * 1000) / 1000;
    const key = `${x},${z}`;
    if (seen.has(key)) continue;
    seen.add(key);
    uniq.push([x, z]);
  }
  if (uniq.length < 3) return null;
  uniq.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const build = (list) => {
    const hull = [];
    for (const p of list) {
      while (hull.length >= 2 && cross(hull[hull.length - 2], hull[hull.length - 1], p) <= 0) hull.pop();
      hull.push(p);
    }
    return hull;
  };
  const lower = build(uniq);
  const upper = build(uniq.slice().reverse());
  lower.pop();
  upper.pop();
  const hull = lower.concat(upper);
  return hull.length >= 3 ? hull : null;
}

function castPoint(x, z, y, east, north, up) {
  if (!(y > 0) || !(up > 0)) return [x, z];
  const horiz = Math.hypot(east, north);
  const t = horiz > 1e-8 ? Math.min(y / up, SHADOW_LIMIT / horiz) : 0;
  return [x - east * t, z - north * t];
}

export function shadowPolygon(walls, roof, where) {
  const altitude = Number(where?.altitude);
  const azimuth = Number(where?.azimuth);
  if (!Number.isFinite(altitude) || !Number.isFinite(azimuth) || altitude <= 0) return null;
  const model = roofModel(walls, roof);
  if (!model) return null;
  const alt = altitude * RAD;
  const az = azimuth * RAD;
  const up = Math.sin(alt);
  if (!(up > 0)) return null;
  const east = Math.sin(az) * Math.cos(alt);
  const north = Math.cos(az) * Math.cos(alt);
  const { box } = model;
  const corners = [
    [box.minX, box.minZ],
    [box.maxX, box.minZ],
    [box.maxX, box.maxZ],
    [box.minX, box.maxZ],
  ];
  const pts = [];
  for (const [x, z] of corners) {
    pts.push([x, z]);
    pts.push(castPoint(x, z, WALL_HEIGHT, east, north, up));
  }
  for (const [x, z] of model.outline) pts.push(castPoint(x, z, model.height(x, z), east, north, up));
  if (model.ridge) {
    for (const [x, z] of model.ridge) pts.push(castPoint(x, z, model.height(x, z), east, north, up));
  }
  return convexHull(pts);
}

export function planShadow(walls, roof, sun) {
  return shadowPolygon(walls, roof, sunPosition(sun));
}

export function formatSunWhen(raw) {
  const s = normalizeSun(raw);
  const [year, month, day] = s.date.split("-").map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

export function formatOffset(tz) {
  const n = Math.round(Number(tz) * 100) / 100;
  const sign = n < 0 ? "-" : "+";
  const abs = Math.abs(n);
  const body = Number.isInteger(abs) ? String(abs) : String(abs);
  return `UTC${sign}${body}`;
}

export function sunSheetLines(sun, walls) {
  if (!Array.isArray(walls) || !walls.length) return [];
  const s = normalizeSun(sun);
  const pos = sunPosition(s);
  const lines = ["Sun", `${formatSunWhen(s)} ${s.time} ${formatOffset(s.tz)}`];
  if (pos.altitude <= 0) lines.push("Sun is down");
  else lines.push(`Alt ${formatNum(pos.altitude, 0)} deg  Az ${formatNum(pos.azimuth, 0)} deg ${compassName(pos.azimuth)}`);
  lines.push(...wrapWords(POWER_NOTE, 40));
  return lines;
}
