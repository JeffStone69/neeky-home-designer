// Native canvas map picker for Import from map. No Leaflet, Mapbox, or CDN.
// Network runs only after the user searches or imports.

import {
  boxLonLat,
  chooseMapGrid,
  inQueensland,
  localToLonLat,
  lonLatToLocal,
  lonLatToTile,
  parseLocationInput,
  siteBoxFromSize,
  tileToLonLat,
} from "./map-geo.js";
import {
  GLOBAL_ATTRIBUTION,
  QLD_ATTRIBUTION,
  esriTileUrl,
  fetchAerialBytes,
  fetchCadastre,
  fetchCadastreAt,
  fetchElevation,
  fetchRoads,
  lotRingLocal,
  overlayFromBox,
  qldImageryUrl,
  resolveLocation,
} from "./map-fetch.js";

const TILE = 256;

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("The aerial imagery could not be loaded."));
    img.src = url;
  });
}

async function blobToImage(blob) {
  const url = URL.createObjectURL(blob);
  try {
    return await loadImage(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function jpegDataUrl(canvas, quality) {
  return canvas.toDataURL("image/jpeg", quality);
}

async function compactJpeg(source, maxPx = 1024) {
  const scale = Math.min(1, maxPx / Math.max(source.width, source.height));
  const w = Math.max(1, Math.round(source.width * scale));
  const h = Math.max(1, Math.round(source.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(source, 0, 0, w, h);
  let quality = 0.72;
  let url = jpegDataUrl(canvas, quality);
  while (url.length > 700000 && quality > 0.42) {
    quality -= 0.08;
    url = jpegDataUrl(canvas, quality);
  }
  return url;
}

export function mapImportHtml() {
  return `<div id="map-import" class="setup-wizard map-import" role="dialog" aria-modal="true" aria-labelledby="map-import-title" hidden>
    <form class="setup-card wizard-wide map-card" id="map-import-form" autocomplete="off">
      <h2 id="map-import-title">Import from map</h2>
      <p class="wizard-lede">Search once, then the site stays in the saved plan. Imagery, elevation, lot lines, and roads are stored locally.</p>
      <label class="wizard-clear">Address, coordinates, or Google Maps URL
        <input id="map-location" name="location" autocomplete="off" placeholder="Belli Park QLD or -26.4811, 152.8710" />
      </label>
      <div class="wizard-import-row">
        <button type="button" data-map="search">Search</button>
        <span id="map-place">No location yet</span>
      </div>
      <p class="wizard-warn" id="map-error" hidden></p>
      <div class="map-stage">
        <canvas id="map-canvas" class="map-canvas" width="720" height="360" aria-label="Map area picker"></canvas>
      </div>
      <p class="wizard-note">Drag to pan, scroll to zoom, drag the box or its corners. North is up. In Queensland, click a lot to fit the box.</p>
      <div class="map-size-row">
        <label class="wizard-clear">Width (m)
          <input id="map-width" inputmode="decimal" value="80" />
        </label>
        <label class="wizard-clear">Depth (m)
          <input id="map-depth" inputmode="decimal" value="80" />
        </label>
      </div>
      <p class="wizard-label">Layers</p>
      <div class="chips">
        <label class="wizard-check"><input type="checkbox" id="map-layer-elev" checked /> Elevation</label>
        <label class="wizard-check"><input type="checkbox" id="map-layer-aerial" checked /> Aerial ground overlay</label>
        <label class="wizard-check"><input type="checkbox" id="map-layer-lots" checked /> Lot boundaries</label>
        <label class="wizard-check"><input type="checkbox" id="map-layer-roads" checked /> Roadways</label>
      </div>
      <p class="wizard-note" id="map-attribution"></p>
      <div class="wizard-actions">
        <button type="button" data-map="cancel">Cancel</button>
        <button type="button" data-map="import">Import site</button>
      </div>
    </form>
  </div>`;
}

export function createMapImport(root, options = {}) {
  const host = root.querySelector("#map-import") || root;
  let session = null;

  function els() {
    return {
      host: root.querySelector("#map-import"),
      form: root.querySelector("#map-import-form"),
      canvas: root.querySelector("#map-canvas"),
      error: root.querySelector("#map-error"),
      place: root.querySelector("#map-place"),
      attr: root.querySelector("#map-attribution"),
      location: root.querySelector("#map-location"),
      width: root.querySelector("#map-width"),
      depth: root.querySelector("#map-depth"),
    };
  }

  function setError(message) {
    const { error } = els();
    if (!error) return;
    error.hidden = !message;
    error.textContent = message || "";
  }

  function currentBox() {
    const { width, depth } = els();
    const w = Number(width?.value) || session.box.w;
    const d = Number(depth?.value) || session.box.d;
    const grid = chooseMapGrid(w, d);
    session.box.w = grid.w;
    session.box.d = grid.d;
    session.box.cell = grid.cell;
    session.box.cols = grid.cols;
    session.box.rows = grid.rows;
    session.box.x = -grid.w / 2 + (session.boxShift?.x || 0);
    session.box.z = -grid.d / 2 + (session.boxShift?.z || 0);
    return session.box;
  }

  function worldToScreen(x, z) {
    const canvas = els().canvas;
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    return {
      x: cx + (x - session.cam.x) * session.cam.zoom,
      y: cy - (z - session.cam.z) * session.cam.zoom,
    };
  }

  function screenToWorld(px, py) {
    const canvas = els().canvas;
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    return [session.cam.x + (px - cx) / session.cam.zoom, session.cam.z - (py - cy) / session.cam.zoom];
  }

  function draw() {
    const { canvas } = els();
    if (!canvas || !session) return;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#d7e0d2";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (session.imagery) {
      const a = worldToScreen(session.imagery.x, session.imagery.z + session.imagery.d);
      const b = worldToScreen(session.imagery.x + session.imagery.w, session.imagery.z);
      ctx.drawImage(session.imagery.image, a.x, a.y, b.x - a.x, b.y - a.y);
    }
    if (session.lot?.length) {
      ctx.strokeStyle = "#f4d35e";
      ctx.lineWidth = 2;
      ctx.beginPath();
      session.lot.forEach((p, i) => {
        const q = worldToScreen(p[0], p[1]);
        if (i === 0) ctx.moveTo(q.x, q.y);
        else ctx.lineTo(q.x, q.y);
      });
      ctx.closePath();
      ctx.stroke();
    }
    const box = currentBox();
    const nw = worldToScreen(box.x, box.z + box.d);
    const se = worldToScreen(box.x + box.w, box.z);
    ctx.strokeStyle = "#c45c2a";
    ctx.lineWidth = 2;
    ctx.strokeRect(nw.x, nw.y, se.x - nw.x, se.y - nw.y);
    ctx.fillStyle = "rgba(196, 92, 42, 0.12)";
    ctx.fillRect(nw.x, nw.y, se.x - nw.x, se.y - nw.y);
    for (const [hx, hz] of [
      [box.x, box.z],
      [box.x + box.w, box.z],
      [box.x + box.w, box.z + box.d],
      [box.x, box.z + box.d],
    ]) {
      const p = worldToScreen(hx, hz);
      ctx.fillStyle = "#c45c2a";
      ctx.fillRect(p.x - 4, p.y - 4, 8, 8);
    }
    canvas.dataset.ready = session.origin ? "1" : "0";
    canvas.dataset.lat = session.origin ? String(session.origin.lat) : "";
    canvas.dataset.lon = session.origin ? String(session.origin.lon) : "";
    canvas.dataset.boxW = String(box.w);
    canvas.dataset.boxD = String(box.d);
  }

  async function loadImagery() {
    if (!session?.origin) return;
    const canvas = els().canvas;
    const spanM = (canvas.width / session.cam.zoom) * 1.2;
    const half = spanM / 2;
    const origin = session.origin;
    const sw = localToLonLat(session.cam.x - half, session.cam.z - half, origin);
    const ne = localToLonLat(session.cam.x + half, session.cam.z + half, origin);
    const lonlat = {
      west: Math.min(sw.lon, ne.lon),
      south: Math.min(sw.lat, ne.lat),
      east: Math.max(sw.lon, ne.lon),
      north: Math.max(sw.lat, ne.lat),
    };
    try {
      if (inQueensland(origin.lat, origin.lon)) {
        const url = qldImageryUrl(lonlat, Math.min(1024, canvas.width), Math.min(1024, canvas.height));
        const img = await loadImage(url);
        const a = lonLatToLocal(lonlat.west, lonlat.south, origin);
        const b = lonLatToLocal(lonlat.east, lonlat.north, origin);
        session.imagery = { image: img, x: a[0], z: a[1], w: b[0] - a[0], d: b[1] - a[1] };
      } else {
        const z = clamp(Math.round(Math.log2(session.cam.zoom * 2.2)), 3, 18);
        const nw = lonLatToTile(lonlat.west, lonlat.north, z);
        const se = lonLatToTile(lonlat.east, lonlat.south, z);
        const x0 = Math.floor(Math.min(nw[0], se[0]));
        const x1 = Math.floor(Math.max(nw[0], se[0]));
        const y0 = Math.floor(Math.min(nw[1], se[1]));
        const y1 = Math.floor(Math.max(nw[1], se[1]));
        const mosaic = document.createElement("canvas");
        mosaic.width = (x1 - x0 + 1) * TILE;
        mosaic.height = (y1 - y0 + 1) * TILE;
        const mctx = mosaic.getContext("2d");
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            try {
              const img = await loadImage(esriTileUrl(z, y, x));
              mctx.drawImage(img, (x - x0) * TILE, (y - y0) * TILE);
            } catch {
              // A missing tile leaves a gap. The picker still works.
            }
          }
        }
        const nwLl = tileToLonLat(x0, y0, z);
        const seLl = tileToLonLat(x1 + 1, y1 + 1, z);
        const a = lonLatToLocal(nwLl.lon, seLl.lat, origin);
        const b = lonLatToLocal(seLl.lon, nwLl.lat, origin);
        session.imagery = { image: mosaic, x: a[0], z: a[1], w: b[0] - a[0], d: b[1] - a[1] };
      }
      draw();
    } catch (err) {
      setError(err.message || "The aerial imagery could not be loaded.");
    }
  }

  async function search() {
    const { location, place, attr } = els();
    setError("");
    const parsed = parseLocationInput(location.value);
    if (parsed.kind === "error") {
      setError(parsed.message);
      return;
    }
    try {
      const hit = await resolveLocation(location.value, { fetchImpl: options.fetchImpl });
      session.origin = { lat: hit.lat, lon: hit.lon };
      session.cam = { x: 0, z: 0, zoom: 2.4 };
      session.boxShift = { x: 0, z: 0 };
      session.lot = null;
      place.textContent = hit.label || `${hit.lat.toFixed(5)}, ${hit.lon.toFixed(5)}`;
      attr.textContent = inQueensland(hit.lat, hit.lon) ? QLD_ATTRIBUTION : GLOBAL_ATTRIBUTION;
      const lots = root.querySelector("#map-layer-lots");
      const roads = root.querySelector("#map-layer-roads");
      if (lots) lots.checked = inQueensland(hit.lat, hit.lon);
      if (roads) roads.checked = inQueensland(hit.lat, hit.lon);
      await loadImagery();
    } catch (err) {
      setError(err.message || "The location could not be found.");
    }
  }

  async function importSite() {
    if (!session?.origin) {
      setError("Search for a location first.");
      return;
    }
    setError("");
    const box = currentBox();
    const origin = session.origin;
    box.lonlat = boxLonLat(box, origin);
    const wantElev = root.querySelector("#map-layer-elev")?.checked !== false;
    const wantAerial = root.querySelector("#map-layer-aerial")?.checked !== false;
    const wantLots = root.querySelector("#map-layer-lots")?.checked !== false;
    const wantRoads = root.querySelector("#map-layer-roads")?.checked !== false;
    try {
      let terrain = null;
      let warning = "";
      let source = inQueensland(origin.lat, origin.lon) ? "qld-dem" : "terrarium";
      let attribution = inQueensland(origin.lat, origin.lon) ? QLD_ATTRIBUTION : GLOBAL_ATTRIBUTION;
      if (wantElev) {
        const elev = await fetchElevation(box, origin, { fetchImpl: options.fetchImpl });
        terrain = elev.terrain;
        warning = elev.warning || "";
        source = elev.source;
        attribution = elev.attribution;
      } else {
        const grid = chooseMapGrid(box.w, box.d);
        terrain = {
          x: box.x,
          z: box.z,
          cell: grid.cell,
          cols: grid.cols,
          rows: grid.rows,
          heights: Array.from({ length: (grid.cols + 1) * (grid.rows + 1) }, () => 0),
        };
      }
      const features = [];
      if (wantLots) features.push(...(await fetchCadastre(box, origin, { fetchImpl: options.fetchImpl })));
      if (wantRoads) features.push(...(await fetchRoads(box, origin, { fetchImpl: options.fetchImpl })));
      let overlay = null;
      if (wantAerial) {
        const aerial = await fetchAerialBytes(box, origin, { fetchImpl: options.fetchImpl });
        let image;
        if (aerial.bytes) {
          const blob = new Blob([aerial.bytes], { type: aerial.mime || "image/jpeg" });
          image = await blobToImage(blob);
        } else {
          image = await stitchBox(box, origin);
        }
        overlay = overlayFromBox(box, await compactJpeg(image), 0.72);
      }
      const result = {
        terrain,
        warning,
        features,
        overlay,
        geo: {
          lat: origin.lat,
          lon: origin.lon,
          source,
          attribution,
          importedAt: new Date().toISOString(),
        },
        attribution,
      };
      close();
      options.onImport?.(result);
    } catch (err) {
      setError(err.message || "The site could not be imported.");
    }
  }

  async function stitchBox(box, origin) {
    const lonlat = box.lonlat || boxLonLat(box, origin);
    const z = 18;
    const nw = lonLatToTile(lonlat.west, lonlat.north, z);
    const se = lonLatToTile(lonlat.east, lonlat.south, z);
    const x0 = Math.floor(Math.min(nw[0], se[0]));
    const x1 = Math.floor(Math.max(nw[0], se[0]));
    const y0 = Math.floor(Math.min(nw[1], se[1]));
    const y1 = Math.floor(Math.max(nw[1], se[1]));
    const mosaic = document.createElement("canvas");
    mosaic.width = Math.max(1, (x1 - x0 + 1) * TILE);
    mosaic.height = Math.max(1, (y1 - y0 + 1) * TILE);
    const ctx = mosaic.getContext("2d");
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const img = await loadImage(esriTileUrl(z, y, x));
        ctx.drawImage(img, (x - x0) * TILE, (y - y0) * TILE);
      }
    }
    return mosaic;
  }

  function hitHandle(px, py) {
    const box = currentBox();
    const handles = [
      ["sw", box.x, box.z],
      ["se", box.x + box.w, box.z],
      ["ne", box.x + box.w, box.z + box.d],
      ["nw", box.x, box.z + box.d],
    ];
    for (const [id, x, z] of handles) {
      const p = worldToScreen(x, z);
      if (Math.hypot(p.x - px, p.y - py) <= 10) return id;
    }
    const [wx, wz] = screenToWorld(px, py);
    if (wx >= box.x && wx <= box.x + box.w && wz >= box.z && wz <= box.z + box.d) return "move";
    return "pan";
  }

  function bindCanvas(canvas) {
    let drag = null;
    canvas.addEventListener("pointerdown", (e) => {
      if (!session?.origin) return;
      canvas.setPointerCapture(e.pointerId);
      const rect = canvas.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width) * canvas.width;
      const py = ((e.clientY - rect.top) / rect.height) * canvas.height;
      drag = { mode: hitHandle(px, py), px, py, box: { ...session.box }, shift: { ...(session.boxShift || { x: 0, z: 0 }) }, cam: { ...session.cam } };
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!drag || !session) return;
      const rect = canvas.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width) * canvas.width;
      const py = ((e.clientY - rect.top) / rect.height) * canvas.height;
      const dx = (px - drag.px) / session.cam.zoom;
      const dz = -(py - drag.py) / session.cam.zoom;
      if (drag.mode === "pan") {
        session.cam.x = drag.cam.x - dx;
        session.cam.z = drag.cam.z - dz;
      } else if (drag.mode === "move") {
        session.boxShift = { x: drag.shift.x + dx, z: drag.shift.z + dz };
      } else {
        const { width, depth } = els();
        let w = drag.box.w;
        let d = drag.box.d;
        if (drag.mode.includes("e")) w = drag.box.w + dx;
        if (drag.mode.includes("w")) w = drag.box.w - dx;
        if (drag.mode.includes("n")) d = drag.box.d + dz;
        if (drag.mode.includes("s")) d = drag.box.d - dz;
        width.value = String(Math.round(clamp(w, 8, 160)));
        depth.value = String(Math.round(clamp(d, 8, 160)));
      }
      draw();
    });
    canvas.addEventListener("pointerup", async (e) => {
      if (!drag || !session?.origin) {
        drag = null;
        return;
      }
      const moved = Math.hypot(e.clientX - (drag.clientX || e.clientX), 0);
      const mode = drag.mode;
      drag = null;
      if (mode === "pan") loadImagery();
      if (mode === "pan" || mode === "move") return;
      void moved;
    });
    canvas.addEventListener("click", async (e) => {
      if (!session?.origin || !inQueensland(session.origin.lat, session.origin.lon)) return;
      const rect = canvas.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width) * canvas.width;
      const py = ((e.clientY - rect.top) / rect.height) * canvas.height;
      if (hitHandle(px, py) !== "pan") return;
      const [x, z] = screenToWorld(px, py);
      const ll = localToLonLat(x, z, session.origin);
      try {
        const feature = await fetchCadastreAt(ll.lat, ll.lon, { fetchImpl: options.fetchImpl });
        if (!feature) return;
        session.lot = lotRingLocal(feature, session.origin);
        if (session.lot.length) {
          const xs = session.lot.map((p) => p[0]);
          const zs = session.lot.map((p) => p[1]);
          const w = Math.max(...xs) - Math.min(...xs);
          const d = Math.max(...zs) - Math.min(...zs);
          const { width, depth } = els();
          width.value = String(Math.round(clamp(w + 8, 8, 160)));
          depth.value = String(Math.round(clamp(d + 8, 8, 160)));
          session.boxShift = { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2 };
        }
        draw();
      } catch (err) {
        setError(err.message || "The lot boundary could not be loaded.");
      }
    });
    canvas.addEventListener(
      "wheel",
      (e) => {
        if (!session?.origin) return;
        e.preventDefault();
        session.cam.zoom = clamp(session.cam.zoom * (e.deltaY < 0 ? 1.12 : 0.9), 0.6, 18);
        draw();
        loadImagery();
      },
      { passive: false },
    );
  }

  function open() {
    const ui = els();
    if (!ui.host) return;
    session = {
      origin: null,
      cam: { x: 0, z: 0, zoom: 2.4 },
      box: siteBoxFromSize(80, 80),
      boxShift: { x: 0, z: 0 },
      imagery: null,
      lot: null,
    };
    ui.host.hidden = false;
    setError("");
    if (ui.place) ui.place.textContent = "No location yet";
    if (ui.attr) ui.attr.textContent = "";
    draw();
    if (ui.canvas && !ui.canvas.dataset.bound) {
      bindCanvas(ui.canvas);
      ui.canvas.dataset.bound = "1";
    }
    ui.form?.addEventListener("submit", (e) => e.preventDefault());
  }

  function close() {
    const ui = els();
    if (ui.host) ui.host.hidden = true;
    session = null;
  }

  root.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-map]");
    if (!btn || !root.querySelector("#map-import")?.contains(btn)) return;
    if (btn.dataset.map === "search") search();
    if (btn.dataset.map === "cancel") close();
    if (btn.dataset.map === "import") importSite();
  });
  root.querySelector("#map-width")?.addEventListener("change", () => {
    if (session) draw();
  });
  root.querySelector("#map-depth")?.addEventListener("change", () => {
    if (session) draw();
  });

  return { open, close, draw, search };
}
