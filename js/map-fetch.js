// User-triggered map fetches. Called only from Import from map.
// No document. Tests inject fetchImpl so CI stays offline.

import {
  boxLonLat,
  clipPolygon,
  clipPolyline,
  geojsonLines,
  geojsonRings,
  inQueensland,
  localToLonLat,
  lonLatToLocal,
  looksLikeQueensland,
  parseLocationInput,
  projectRing,
} from "./map-geo.js";
import { decodeFloat32GeoTiff } from "./map-tiff.js";
import {
  decodeTerrariumPng,
  resampleGeoTiffToTerrain,
  resampleTerrariumToTerrain,
  terrariumTilesForBox,
} from "./map-elev.js";

export const QLD_GEOCODE =
  "https://spatial-gis.information.qld.gov.au/arcgis/rest/services/Location/QldCompositeLocator/GeocodeServer/findAddressCandidates";
export const QLD_DEM = "https://spatial-img.information.qld.gov.au/arcgis/rest/services/Elevation/QldDem/ImageServer/exportImage";
export const QLD_IMAGERY =
  "https://spatial-img.information.qld.gov.au/arcgis/rest/services/Basemaps/LatestStateProgram_AllUsers/ImageServer/exportImage";
export const QLD_CADASTRE =
  "https://spatial-gis.information.qld.gov.au/arcgis/rest/services/PlanningCadastre/LandParcelPropertyFramework/MapServer/4/query";
export const QLD_ROADS =
  "https://spatial-gis.information.qld.gov.au/arcgis/rest/services/Transportation/RoadsAndTracks/MapServer/10/query";
export const ESRI_IMAGERY = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile";
export const TERRARIUM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";
export const NOMINATIM = "https://nominatim.openstreetmap.org/search";
export const PHOTON = "https://photon.komoot.io/api/";

export const QLD_ATTRIBUTION =
  "Elevation, cadastre, roads, and imagery © State of Queensland. Planning-only site import.";
export const GLOBAL_ATTRIBUTION =
  "Elevation © Mapzen / AWS Terrain Tiles. Imagery © Esri, Maxar, Earthstar Geographics. Geocoding © OpenStreetMap contributors.";

function fetchOf(opts) {
  return opts?.fetchImpl || globalThis.fetch;
}

async function get(url, opts, as = "json") {
  const fetchImpl = fetchOf(opts);
  if (typeof fetchImpl !== "function") throw new Error("This browser cannot fetch map data.");
  let response;
  try {
    response = await fetchImpl(url, { method: "GET" });
  } catch {
    throw new Error("The map service could not be reached. Check the connection and try again.");
  }
  if (!response || !response.ok) {
    throw new Error(`The map service returned ${response?.status || "an error"}.`);
  }
  if (as === "bytes") return new Uint8Array(await response.arrayBuffer());
  if (as === "blob") return response.blob();
  return response.json();
}

function qldGeocodeUrl(query) {
  const params = new URLSearchParams({
    SingleLine: query,
    f: "json",
    maxLocations: "5",
    outSR: "4326",
  });
  return `${QLD_GEOCODE}?${params}`;
}

function nominatimUrl(query) {
  const params = new URLSearchParams({ q: query, format: "json", limit: "5" });
  return `${NOMINATIM}?${params}`;
}

function photonUrl(query) {
  const params = new URLSearchParams({ q: query, limit: "5" });
  return `${PHOTON}?${params}`;
}

export async function searchAddress(query, opts = {}) {
  const text = String(query || "").trim();
  if (!text) throw new Error("Type an address, coordinates, or a Google Maps URL.");
  const preferQld = opts.preferQld || looksLikeQueensland(text);
  const hits = [];
  if (preferQld) {
    try {
      const data = await get(qldGeocodeUrl(text), opts);
      for (const row of data?.candidates || []) {
        const lon = Number(row.location?.x);
        const lat = Number(row.location?.y);
        if (Number.isFinite(lat) && Number.isFinite(lon)) {
          hits.push({ lat, lon, label: row.address || text, source: "qld-locator" });
        }
      }
    } catch (err) {
      if (!opts.allowFallback) throw err;
    }
  }
  if (!hits.length) {
    try {
      const data = await get(photonUrl(text), opts);
      for (const row of data?.features || []) {
        const lon = Number(row.geometry?.coordinates?.[0]);
        const lat = Number(row.geometry?.coordinates?.[1]);
        const label = row.properties?.name || row.properties?.street || text;
        if (Number.isFinite(lat) && Number.isFinite(lon)) hits.push({ lat, lon, label, source: "photon" });
      }
    } catch {
      // Photon is optional. Nominatim is the global fallback.
    }
  }
  if (!hits.length) {
    const data = await get(nominatimUrl(text), opts);
    for (const row of Array.isArray(data) ? data : []) {
      const lat = Number(row.lat);
      const lon = Number(row.lon);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        hits.push({ lat, lon, label: row.display_name || text, source: "nominatim" });
      }
    }
  }
  if (!hits.length) throw new Error("No matching location was found.");
  return hits;
}

export async function resolveLocation(text, opts = {}) {
  const parsed = parseLocationInput(text);
  if (parsed.kind === "empty") throw new Error("Type an address, coordinates, or a Google Maps URL.");
  if (parsed.kind === "error") throw new Error(parsed.message);
  if (parsed.kind === "coords") {
    return { lat: parsed.lat, lon: parsed.lon, label: `${parsed.lat.toFixed(5)}, ${parsed.lon.toFixed(5)}`, source: parsed.source };
  }
  const hits = await searchAddress(parsed.query, { ...opts, preferQld: opts.preferQld ?? looksLikeQueensland(parsed.query) });
  return hits[0];
}

function envelopeQuery(base, lonlat, extra = {}) {
  const params = new URLSearchParams({
    geometry: `${lonlat.west},${lonlat.south},${lonlat.east},${lonlat.north}`,
    geometryType: "esriGeometryEnvelope",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "*",
    returnGeometry: "true",
    outSR: "4326",
    f: "geojson",
    ...extra,
  });
  return `${base}?${params}`;
}

export function qldDemUrl(lonlat, width, height) {
  const params = new URLSearchParams({
    bbox: `${lonlat.west},${lonlat.south},${lonlat.east},${lonlat.north}`,
    bboxSR: "4326",
    imageSR: "4326",
    size: `${width},${height}`,
    format: "tiff",
    pixelType: "F32",
    interpolation: "RSP_BilinearInterpolation",
    f: "image",
  });
  return `${QLD_DEM}?${params}`;
}

export function qldImageryUrl(lonlat, width, height) {
  const params = new URLSearchParams({
    bbox: `${lonlat.west},${lonlat.south},${lonlat.east},${lonlat.north}`,
    bboxSR: "4326",
    imageSR: "4326",
    size: `${width},${height}`,
    format: "jpg",
    f: "image",
  });
  return `${QLD_IMAGERY}?${params}`;
}

export function esriTileUrl(z, y, x) {
  return `${ESRI_IMAGERY}/${z}/${y}/${x}`;
}

export function terrariumTileUrl(z, x, y) {
  return `${TERRARIUM}/${z}/${x}/${y}.png`;
}

export async function fetchElevation(box, origin, opts = {}) {
  const lonlat = box.lonlat || boxLonLat(box, origin);
  const nextBox = { ...box, lonlat };
  if (inQueensland(origin.lat, origin.lon)) {
    const width = Math.max(8, box.cols + 1);
    const height = Math.max(8, box.rows + 1);
    const bytes = await get(qldDemUrl(lonlat, width, height), opts, "bytes");
    const dem = decodeFloat32GeoTiff(bytes);
    return { ...resampleGeoTiffToTerrain(dem, nextBox, origin), source: "qld-dem", attribution: QLD_ATTRIBUTION };
  }
  const tiles = new Map();
  for (const tile of terrariumTilesForBox(lonlat, 15)) {
    const bytes = await get(terrariumTileUrl(tile.z, tile.x, tile.y), opts, "bytes");
    tiles.set(`${tile.z}/${tile.x}/${tile.y}`, await decodeTerrariumPng(bytes));
  }
  return {
    ...resampleTerrariumToTerrain(tiles, nextBox, origin, 15),
    source: "terrarium",
    attribution: GLOBAL_ATTRIBUTION,
  };
}

function featureName(props, kind) {
  if (!props) return "";
  if (kind === "road") return String(props.road_name_full || props.ROAD_NAME || props.name || "").slice(0, 48);
  return String(props.lotplan || props.LOTPLAN || props.name || "").slice(0, 48);
}

export function featuresFromGeojson(geojson, origin, box, kind) {
  const out = [];
  for (const feature of geojson?.features || []) {
    const name = featureName(feature.properties, kind);
    if (kind === "boundary") {
      for (const ring of geojsonRings(feature.geometry)) {
        const local = projectRing(ring, origin);
        const clipped = clipPolygon(local, box);
        if (clipped.length >= 3) {
          const row = { kind: "boundary", pts: clipped, closed: true };
          if (name) row.name = name;
          out.push(row);
        }
      }
    } else {
      for (const line of geojsonLines(feature.geometry)) {
        const local = projectRing(line, origin);
        for (const part of clipPolyline(local, box)) {
          const row = { kind: "road", pts: part, width: 4 };
          if (name) row.name = name;
          out.push(row);
        }
      }
    }
  }
  return out;
}

export async function fetchCadastre(box, origin, opts = {}) {
  if (!inQueensland(origin.lat, origin.lon)) return [];
  const lonlat = box.lonlat || boxLonLat(box, origin);
  const geojson = await get(envelopeQuery(QLD_CADASTRE, lonlat), opts);
  return featuresFromGeojson(geojson, origin, box, "boundary");
}

export async function fetchRoads(box, origin, opts = {}) {
  if (!inQueensland(origin.lat, origin.lon)) return [];
  const lonlat = box.lonlat || boxLonLat(box, origin);
  const geojson = await get(envelopeQuery(QLD_ROADS, lonlat), opts);
  return featuresFromGeojson(geojson, origin, box, "road");
}

export async function fetchCadastreAt(lat, lon, opts = {}) {
  if (!inQueensland(lat, lon)) return null;
  const params = new URLSearchParams({
    geometry: `${lon},${lat}`,
    geometryType: "esriGeometryPoint",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "*",
    returnGeometry: "true",
    outSR: "4326",
    f: "geojson",
  });
  const geojson = await get(`${QLD_CADASTRE}?${params}`, opts);
  return geojson?.features?.[0] || null;
}

export async function fetchAerialBytes(box, origin, opts = {}) {
  const lonlat = box.lonlat || boxLonLat(box, origin);
  if (inQueensland(origin.lat, origin.lon)) {
    const size = Math.min(1024, Math.max(256, Math.round(Math.max(box.w, box.d) * 8)));
    return { bytes: await get(qldImageryUrl(lonlat, size, size), opts, "bytes"), mime: "image/jpeg", lonlat };
  }
  return { lonlat, tiles: true };
}

export function overlayFromBox(box, image, opacity = 0.72) {
  return {
    image,
    x: box.x,
    z: box.z,
    w: box.w,
    d: box.d,
    opacity,
  };
}

export function lotRingLocal(feature, origin) {
  const ring = geojsonRings(feature?.geometry)[0];
  return ring ? projectRing(ring, origin) : [];
}

export { localToLonLat, lonLatToLocal };
