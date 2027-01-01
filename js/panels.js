import { basementModel, basementQuantities } from "./basement.js";
import { FOUNDATION_LABELS, GALLERY_STYLES, filterGallery } from "./gallery.js";
import { APP_VERSION_LABEL } from "./constants.js";
import { AU_DISCLAIMER, SMART_LAYERS, auChecks } from "./au-standards.js";
import { CABLE, CABLE_TYPES, ELECTRICAL_NOTE, FITTING, FITTING_KINDS, electricalOrderLines, loadCounts } from "./electrical.js";
import { FIXTURE, FIXTURE_KINDS, PIPE, PIPE_TYPES, PLUMBING_NOTE, plumbingOrderLines } from "./plumbing.js";
import { FURN, FURN_CATS, furnDimText, furnLabel } from "./furniture.js";
import { fmtArea, internalArea } from "./geom.js";
import { BARRIER_NOTE } from "./barriers.js";
import { COVERINGS, COVER_INFO, FINISH_NOTE } from "./finish.js";
import { INSULATION_NOTE } from "./insulation.js";
import { PAINT_NOTE } from "./paint.js";
import { TRIM_NOTE } from "./trim.js";
import { MATERIALS_LIMIT, MATERIALS_NOTE, cutLabel, footingName } from "./materials.js";
import {
  QUOTE_REF,
  EQUIP,
  LOW_MONTH_PSH,
  POWER_NOTE,
  DEFAULT_SITE_PSH,
  formatHour,
  formatNum,
  peakSummary,
} from "./power.js";
import { ROOF_LIMIT, SOLAR_SETBACK, defaultRoof } from "./roof.js";
import { normalizeSite } from "./site.js";
import {
  compassName,
  formatOffset,
  formatSunWhen,
  normalizeSun,
  sunPosition,
  SUN_LIMIT,
} from "./sun.js";
import { LAYER_IDS, LAYER_INFO, LAYER_PRESETS, PRESET_INFO } from "./layers3d.js";
import { availablePlanes } from "./planes.js";
import {
  LENS_INFO,
  LENSES,
  MEP_NOTE,
  NODE,
  STAMP_INFO,
  STAMPS,
  advisors,
  capacity,
  normalizeLens,
  roomMep,
} from "./mep.js";
import { TEMPLATE_ORDER, TEMPLATES } from "./templates.js";
import { hasTerrain } from "./terrain.js";
import { WIZARD_PRESETS } from "./wizard.js";
import { TERRAIN_IMPORT_ACCEPT } from "./terrain-import.js";

export const ICONS = {
  select: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 4 l14 8 -8 2 -2 8 z"/></svg>`,
  wall: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 18 V6 h4 v12 H4zm6 0 V10 h4 v8 h-4zm6 0 V8 h4 v10 h-4z"/></svg>`,
  door: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M6 20 V5 h10 v15"/><path d="M14.5 12.5 h.01"/><path d="M8 20 h10"/></svg>`,
  window: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="5" y="5" width="14" height="14" rx="1"/><path d="M12 5 v14 M5 12 h14"/></svg>`,
  room: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 16 V8 l7-3 7 3 v8"/><path d="M9 16 v-4 h6 v4"/></svg>`,
  del: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M6 8 h12 l-1 12 H7z"/><path d="M9 8 V6 h6 v2"/><path d="M10 11 v6 M14 11 v6"/></svg>`,
  deck: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 15 h16"/><path d="M6 15 v4 M10 15 v4 M14 15 v4 M18 15 v4"/><path d="M4 11 h16"/></svg>`,
  steps: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 18 h5 v-4 h5 V10 h6"/></svg>`,
  stumps: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="7" cy="8" r="1.4"/><circle cx="12" cy="8" r="1.4"/><circle cx="17" cy="8" r="1.4"/><circle cx="7" cy="13" r="1.4"/><circle cx="12" cy="13" r="1.4"/><circle cx="17" cy="13" r="1.4"/><circle cx="7" cy="18" r="1.4"/><circle cx="12" cy="18" r="1.4"/><circle cx="17" cy="18" r="1.4"/></svg>`,
  floor: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="4" y="7" width="16" height="10" rx="1"/><path d="M4 17 h16 v2 H4z"/></svg>`,
  flooring: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="4" y="5" width="7" height="7" rx="1"/><rect x="13" y="5" width="7" height="7" rx="1"/><rect x="4" y="14" width="7" height="5" rx="1"/><rect x="13" y="14" width="7" height="5" rx="1"/></svg>`,
  ground: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 16 L8 11 L13 14 L21 7"/><path d="M3 19 h18"/></svg>`,
  terrain: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 17c3-6 6-2 9-7 2-3 5-4 9-2"/><path d="M3 20 h18"/></svg>`,
  gen: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 4 v3 M12 17 v3 M4 12 h3 M17 12 h3"/><circle cx="12" cy="12" r="4.5"/></svg>`,
  solar: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="8" cy="7" r="2.1"/><path d="M8 2.6 v1.5 M8 9.8 v1.4 M3.4 7 H4.9 M11.1 7 h1.5 M4.6 3.6 l1 1 M11.4 3.6 l-1 1"/><path d="M3 15.2 h18 l-1.4 4 H4.4 z"/></svg>`,
  materials: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="4" y="4" width="16" height="16" rx="1"/><path d="M4 10 h16 M4 15 h16 M10 4 v16"/></svg>`,
  basement: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 8 h16 v11 H4 z"/><path d="M4 14 h7 l3 4 h6"/><path d="M15 8 v4"/></svg>`,
  roof: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 13 L12 5 L21 13"/><path d="M6 13 V19 H18 V13"/></svg>`,
  sun: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="9" r="3"/><path d="M12 2.8 v2 M12 13.2 v2 M5.4 9 H7.4 M16.6 9 h2 M7.2 4.2 l1.4 1.4 M16.8 4.2 l-1.4 1.4"/><path d="M4 19.2 h16"/></svg>`,
  electrical: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="7"/><path d="M9.2 9.4 v5.2 M14.8 9.4 v5.2"/></svg>`,
  plumbing: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 8 h6 v8 H5z"/><path d="M11 12 h5 a3 3 0 0 1 0 6 H8"/><path d="M8 6 v2"/></svg>`,
  undo: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M8 8 H5 v3"/><path d="M6 10 c2-4 12-4 14 3"/></svg>`,
  redo: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M16 8 h3 v3"/><path d="M18 10 c-2-4 -12-4 -14 3"/></svg>`,
  furnish: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 13 h14 v6 H5z"/><path d="M7 13 V8 h10 v5"/><path d="M8 19 v2 M16 19 v2"/></svg>`,
  plant: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M9 20 h6 l-1.1-6 H10.1z"/><path d="M12 14 c0-6 4-8 4-8 s0 5-4 8"/><path d="M12 14 c0-6 -4-8 -4-8 s0 5 4 8"/><path d="M12 14 c-1.5-5 2-8 2-8"/></svg>`,
  sofa: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="4" y="11" width="16" height="6" rx="1.4"/><path d="M6 11 V8 h12 v3"/><path d="M7 17 v2 M17 17 v2"/></svg>`,
  bed: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 16 V10 h16 v6"/><path d="M4 10 V7 h6 v3"/><path d="M3 16 h18"/></svg>`,
  table: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="4" y="8" width="16" height="3" rx="0.4"/><path d="M6 11 v8 M18 11 v8"/></svg>`,
  bench: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 10 h18"/><path d="M5 10 v7 M19 10 v7"/><path d="M4 17 h16"/></svg>`,
  robe: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="5" y="4" width="14" height="16" rx="1"/><path d="M12 4 v16"/></svg>`,
  wc: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><ellipse cx="12" cy="14" rx="4" ry="5"/><rect x="8" y="4" width="8" height="4" rx="1"/></svg>`,
  lizard: `<svg viewBox="0 0 24 24" fill="currentColor"><ellipse cx="12" cy="13.5" rx="3" ry="6.2"/><circle cx="12" cy="6.2" r="2.1"/><ellipse cx="6.8" cy="10.5" rx="2.4" ry="1"/><ellipse cx="17.2" cy="10.5" rx="2.4" ry="1"/><ellipse cx="7.2" cy="16.5" rx="2.2" ry="0.9"/><ellipse cx="16.8" cy="16.5" rx="2.2" ry="0.9"/><rect x="11.2" y="3.2" width="1.6" height="1.4" rx="0.4" fill="#2f6aa0"/></svg>`,
  planeAll: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 8.2 12 4.5 20 8.2 12 11.9 Z"/><path d="M4 12.2 12 15.9 20 12.2"/><path d="M4 16.2 12 19.9 20 16.2"/></svg>`,
  planeMain: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="4.5" y="5" width="15" height="14" rx="1"/><path d="M12 5 v14 M4.5 12 h15"/></svg>`,
  railClose: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M14.5 6 9 12 l5.5 6"/></svg>`,
  railOpen: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M9.5 6 15 12 l-5.5 6"/></svg>`,
  lensAll: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="7.2"/><path d="M12 4.8 v14.4 M4.8 12 h14.4"/></svg>`,
  lensPower: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M13 3.5 7.5 13 h4.2 L11 20.5 16.8 11 h-4.2 z"/></svg>`,
  lensData: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="2.1"/><path d="M12 5.2 v2.2 M12 16.6 v2.2 M5.2 12 h2.2 M16.6 12 h2.2"/><path d="M7.4 7.4 l1.6 1.6 M15 15 l1.6 1.6 M16.6 7.4 15 9 M9 15 l-1.6 1.6"/></svg>`,
  lensWater: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 3.8 C12 3.8 6.8 10 6.8 13.6 a5.2 5.2 0 0 0 10.4 0 C17.2 10 12 3.8 12 3.8z"/></svg>`,
  lensAir: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 9.5 h11 a2.4 2.4 0 1 0-2.2-3.3"/><path d="M4 14.5 h13.2 a2.2 2.2 0 1 1-2 3.1"/><path d="M4 12 h8"/></svg>`,
  mep: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 7 h16 M4 12 h16 M4 17 h10"/><circle cx="18" cy="17" r="2.1"/></svg>`,
  layerInterior: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 19 V6 h14 v13"/><path d="M12 6 v13"/></svg>`,
};

const LENS_ICON = {
  all: "lensAll",
  electrical: "lensPower",
  network: "lensData",
  plumbing: "lensWater",
  hvac: "lensAir",
};

const PLANE_ICON = {
  all: "planeAll",
  subfloor: "basement",
  main: "planeMain",
  roof: "roof",
};

const LAYER_ICON = {
  ground: "ground",
  exterior: "wall",
  interior: "layerInterior",
  roof: "roof",
  services: "mep",
};

export function planRailHtml() {
  const buttons = availablePlanes()
    .map((plane) => {
      const icon = ICONS[PLANE_ICON[plane.id]] || ICONS.planeAll;
      return `<button type="button" class="plan-rail-btn" data-plane="${plane.id}" title="${plane.hint}" aria-label="${plane.hint}" aria-pressed="${plane.id === "all" ? "true" : "false"}">${icon}<span>${plane.label}</span></button>`;
    })
    .join("");
  const lensButtons = LENSES.map((id) => {
    const info = LENS_INFO[id];
    const icon = ICONS[LENS_ICON[id]] || ICONS.lensAll;
    return `<button type="button" class="plan-rail-btn" data-lens="${id}" title="${info.hint}" aria-label="${info.hint}" aria-pressed="${id === "all" ? "true" : "false"}">${icon}<span>${info.label}</span></button>`;
  }).join("");
  return `<div class="plan-rail" id="plan-rail" data-open="true">
        <button type="button" class="plan-rail-toggle" id="plan-rail-toggle" title="Hide plane tools" aria-label="Hide plane tools" aria-expanded="true" aria-controls="plan-rail-body">${ICONS.railClose}</button>
        <div class="plan-rail-body" id="plan-rail-body" role="toolbar" aria-label="Plan planes">${buttons}</div>
      </div>
      <div class="plan-lenses" id="plan-lenses" role="toolbar" aria-label="Utility lenses">${lensButtons}<button type="button" class="plan-rail-btn" id="mep-btn" title="MEP" aria-label="MEP">${ICONS.mep}<span>MEP</span></button></div>`;
}

export function layerRailHtml() {
  const presets = LAYER_PRESETS.map((id) => {
    const info = PRESET_INFO[id];
    return `<button type="button" class="layer-rail-btn layer-preset" data-layer-preset="${id}" title="${info.hint}" aria-label="${info.hint}" aria-pressed="${id === "solid" ? "true" : "false"}"><span>${info.label}</span></button>`;
  }).join("");
  const layers = LAYER_IDS.map((id) => {
    const info = LAYER_INFO[id];
    const icon = ICONS[LAYER_ICON[id]] || ICONS.wall;
    return `<button type="button" class="layer-rail-btn" data-layer="${id}" data-mode="solid" title="${info.hint}: solid" aria-label="${info.hint}" aria-pressed="true">${icon}<span>${info.label}</span><em>Solid</em></button>`;
  }).join("");
  return `<div class="layer-rail" id="layer-rail" data-open="true">
        <button type="button" class="layer-rail-toggle" id="layer-rail-toggle" title="Hide layer tools" aria-label="Hide layer tools" aria-expanded="true" aria-controls="layer-rail-body">${ICONS.railClose}</button>
        <div class="layer-rail-body" id="layer-rail-body" role="toolbar" aria-label="3D layers">
          <div class="layer-presets" role="group" aria-label="Layer presets">${presets}</div>
          ${layers}
        </div>
      </div>`;
}

function toolBtn(id, label, icon) {
  return `<button type="button" class="tool" data-tool="${id}" title="${label}" aria-label="${label}">${icon}</button>`;
}

function menuBtn(id, menuId, label) {
  return `<button type="button" class="menu-btn" id="${id}" role="menuitem" aria-haspopup="menu" aria-expanded="false" aria-controls="${menuId}">${label}</button>`;
}

function menuAction(id, label, extra = "") {
  return `<button type="button" role="menuitem" id="${id}" ${extra}>${label}</button>`;
}

export function shellHtml() {
  return `
  <div class="app">
    <header class="toolbar">
      <div class="brand">
        <span class="mark" aria-hidden="true"><svg viewBox="0 0 16 18"><circle cx="5.7" cy="8.7" r="3.15" fill="#62c47a"/><circle cx="10.6" cy="9.05" r="2.9" fill="#3e8f5a"/><circle cx="8.15" cy="6.15" r="2.35" fill="#b7ebbb"/><path fill="#f0d2b0" d="M2.1 11.2h11.8v1.65H2.1z"/><path fill="#c47b45" d="M3.3 12.65h9.4l-1.25 4.2H4.55z"/></svg></span>
        <div class="titles">
          <strong>Neeky</strong>
          <span>Home Designer ${APP_VERSION_LABEL}</span>
          <span class="tagline">...a plant in every corner</span>
        </div>
      </div>
      <nav class="menubar" role="menubar" aria-label="Application">
        ${menuBtn("file-btn", "file-menu", "File")}
        ${menuBtn("export-btn", "export-menu", "Export")}
        ${menuBtn("design-btn", "design-menu", "Design")}
        ${menuBtn("view-btn", "view-menu", "View")}
      </nav>
      <div class="cluster tools-cluster">
        <div class="group" role="toolbar" aria-label="Drawing tools">
          ${toolBtn("select", "Select", ICONS.select)}
          ${toolBtn("wall", "Wall", ICONS.wall)}
          ${toolBtn("door", "Door", ICONS.door)}
          ${toolBtn("window", "Window", ICONS.window)}
          ${toolBtn("room", "Room name", ICONS.room)}
          ${toolBtn("delete", "Delete", ICONS.del)}
          ${toolBtn("deck", "Deck", ICONS.deck)}
          ${toolBtn("floor", "Floor", ICONS.floor)}
          ${toolBtn("flooring", "Flooring", ICONS.flooring)}
          ${toolBtn("steps", "Steps", ICONS.steps)}
          ${toolBtn("stumps", "Stumps", ICONS.stumps)}
        </div>
        <button type="button" class="tool" id="furnish-btn" title="Furnish" aria-label="Furnish">${ICONS.furnish}<span>Furnish</span></button>
      </div>
      <div class="cluster view-cluster">
        <div class="group view-group" role="toolbar" aria-label="View modes">
          <button type="button" class="tool" data-view="split" aria-pressed="true">Split</button>
          <button type="button" class="tool" data-view="plan" aria-pressed="false">Plan</button>
          <button type="button" class="tool" data-view="model" aria-pressed="false">3D</button>
          <button type="button" class="tool" data-view="top" aria-pressed="false">Top</button>
          <button type="button" class="tool" id="plan-tilt-btn" aria-pressed="false" title="Extrude the plan into a 3D cutaway">3D Plan</button>
        </div>
        <div class="group" id="bunker-levels" hidden>
          <button type="button" class="tool" data-bunker-level="L0" aria-pressed="true">L0 Ground</button>
          <button type="button" class="tool" data-bunker-level="L-1" aria-pressed="false">L-1 Bunker</button>
        </div>
        <div class="group">
          <button type="button" class="tool" id="undo-btn" title="Undo" aria-label="Undo">${ICONS.undo}</button>
          <button type="button" class="tool" id="redo-btn" title="Redo" aria-label="Redo">${ICONS.redo}</button>
        </div>
      </div>
    </header>
    <aside class="palette" id="palette">
      <p class="pop-title">Furnish</p>
      <div class="furn-browse" id="furn-browse"></div>
      <button type="button" class="plants-toggle" id="plants-toggle">Hide plants</button>
      <p class="dim-note">Drag onto the plan. Select anything to edit it. Right-click, or Tools, for more.</p>
    </aside>
    <div id="bunker-tools" class="bunker-tools" hidden>
      <button type="button" class="tool" data-tool="bunker-retaining">Retaining</button>
      <button type="button" class="tool" data-tool="bunker-partition">Partition</button>
      <button type="button" class="tool" data-tool="bunker-blast">Blast door</button>
      <button type="button" class="tool" data-tool="bunker-hatch">Stair hatch</button>
      <button type="button" class="tool" data-tool="bunker-escape">Escape shaft</button>
      <button type="button" class="tool" data-tool="bunker-column">Column</button>
      <button type="button" class="tool" data-tool="bunker-sump">Sump</button>
      <button type="button" class="tool" data-tool="bunker-intake">Vent intake</button>
      <button type="button" class="tool" data-tool="bunker-exhaust">Vent exhaust</button>
    </div>
    <div id="bunker-inspect" class="bunker-inspect" hidden>
      <button type="button" class="tool" id="bunker-ghost-btn" aria-pressed="false">Ghost House</button>
      <button type="button" class="tool" id="bunker-lift-btn" aria-pressed="false">Lift House</button>
      <button type="button" class="tool" id="bunker-roof-btn" aria-pressed="false">Open Roof</button>
      <label class="bunker-section">Section Cut <input id="bunker-section" type="range" min="-8" max="16" step="0.1" value="4" /></label>
    </div>
    <div id="flooring-palette" class="flooring-palette" hidden>
      <p class="pop-title">Flooring</p>
      <div class="flooring-swatches" role="listbox" aria-label="Floor finishes">
        ${COVERINGS.map((id) => `<button type="button" class="floor-swatch" data-cover="${id}" title="${COVER_INFO[id].label}" aria-label="${COVER_INFO[id].label}"><i style="background:${COVER_INFO[id].colour}"></i><span>${COVER_INFO[id].label}</span></button>`).join("")}
      </div>
    </div>
    <div id="terrain-panel" class="terrain-panel" hidden></div>
    <div id="place-panel" class="terrain-panel place-panel" hidden></div>
    <div class="stage">
      <div class="pane plan-pane">
        <canvas id="plan-canvas"></canvas>
        <canvas id="plan-extrude-canvas" class="plan-extrude-canvas" hidden aria-label="3D plan"></canvas>
        <div class="plan-extrude-bar" id="plan-extrude-bar" hidden>
          <button type="button" class="tool" id="plan-reset-2d" title="Reset to top-down 2D">Reset to Top-Down 2D</button>
        </div>
        ${planRailHtml()}
      </div>
      <div class="pane view-pane"><canvas id="view-canvas"></canvas>${layerRailHtml()}</div>
    </div>
    <footer class="status" id="status"></footer>
    <div id="toast" class="toast" hidden></div>
    <div id="templates-gallery" class="templates-gallery" hidden></div>
    <div id="inspector" class="inspector" hidden></div>
    <div id="ctx-menu" class="ctx-menu" hidden role="menu"></div>
    <div id="file-menu" class="app-menu file-menu" role="menu" aria-labelledby="file-btn" hidden>
      <button type="button" role="menuitem" data-f="new">New</button>
      <button type="button" role="menuitem" data-f="open">Load</button>
      <button type="button" role="menuitem" data-f="import-plans">Import Plans</button>
      <button type="button" role="menuitem" data-f="save">Save</button>
      <div class="file-sep" role="separator"></div>
      <button type="button" role="menuitem" data-f="wizard">Setup wizard</button>
      <button type="button" role="menuitem" data-f="templates">Templates…</button>
      <button type="button" role="menuitem" data-f="intro">Replay intro</button>
      <button type="button" role="menuitem" data-f="services">Services demonstration</button>
      <button type="button" role="menuitem" data-f="hilltop">Hilltop Off-Grid Retreat</button>
      <div class="file-sep" role="separator"></div>
      <button type="button" role="menuitem" data-f="stumps">Stump grid under house</button>
      <button type="button" role="menuitem" data-f="ground">Ground section</button>
    </div>
    <div id="export-menu" class="app-menu" role="menu" aria-labelledby="export-btn" hidden>
      <button type="button" role="menuitem" data-f="glb">Download .glb</button>
      <p class="file-label">Sheet</p>
      <button type="button" role="menuitem" data-f="svg" data-scale="50">Plan SVG 1:50</button>
      <button type="button" role="menuitem" data-f="svg" data-scale="100">Plan SVG 1:100</button>
      <button type="button" role="menuitem" data-f="pdf" data-scale="50">Plan PDF 1:50</button>
      <button type="button" role="menuitem" data-f="pdf" data-scale="100">Plan PDF 1:100</button>
      <button type="button" role="menuitem" data-f="dxf">DXF</button>
      <p class="file-label">Materials</p>
      <button type="button" role="menuitem" data-f="materials-json">Export JSON</button>
      <button type="button" role="menuitem" data-f="materials-csv">Export CSV</button>
    </div>
    <div id="design-menu" class="app-menu" role="menu" aria-labelledby="design-btn" hidden>
      <button type="button" role="menuitem" id="furnish-menu-btn">Furnish</button>
      <button type="button" role="menuitem" id="floor-menu-btn" data-tool="floor">Floor</button>
      <button type="button" role="menuitem" id="flooring-menu-btn" data-tool="flooring">Flooring</button>
      ${menuAction("gen-btn", "Generate")}
      ${menuAction("solar-btn", "Solar")}
      ${menuAction("materials-btn", "Materials")}
      ${menuAction("roof-btn", "Roof")}
      ${menuAction("sun-btn", "Sun")}
      ${menuAction("basement-btn", "Basement")}
      ${menuAction("bunker-btn", "BunkerBuilder")}
      <div class="file-sep" role="separator"></div>
      ${menuAction("electrical-btn", "Electrical")}
      ${menuAction("plumbing-btn", "Plumbing")}
      <div class="file-sep" role="separator"></div>
      ${menuAction("terrain-btn", "Terrain")}
      ${menuAction("place-btn", "Move / Place House")}
    </div>
    <div id="view-menu" class="app-menu" role="menu" aria-labelledby="view-btn" hidden>
      <button type="button" role="menuitem" data-view-menu="split">Split</button>
      <button type="button" role="menuitem" data-view-menu="plan">Plan</button>
      <button type="button" role="menuitem" data-view-menu="model">3D</button>
      <button type="button" role="menuitem" data-view-menu="top">Top</button>
      <button type="button" role="menuitem" id="plan-tilt-menu">3D Plan</button>
      <div class="file-sep" role="separator"></div>
      ${menuAction("framing-btn", "Framing view", `title="Framing view" aria-pressed="false"`)}
      ${menuAction("insulation-btn", "Insulation layer", `title="Insulation layer" aria-pressed="false"`)}
      ${menuAction("barrier-btn", "Weather and moisture barriers", `title="Weather and moisture barriers" aria-pressed="false"`)}
      ${menuAction("basement-view-btn", "Basement overlay", `title="Basement overlay" aria-pressed="true"`)}
    </div>
    <div id="popover" class="popover" hidden></div>
    <div id="setup-wizard" class="setup-wizard" role="dialog" aria-modal="true" aria-labelledby="setup-title" hidden></div>
    <div id="map-import" class="setup-wizard map-import" role="dialog" aria-modal="true" aria-labelledby="map-import-title" hidden></div>
    <input id="file-in" type="file" accept="application/json,.json" hidden />
    <input id="terrain-in" type="file" accept=".glb,.obj,.ply,.stl,.las,.png,.jpg,.jpeg" hidden />
  </div>`;
}

export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function viewHint(view, terrainMode = false, placeMode = false) {
  if (placeMode && view === "model") return "Drag to move the house · Right-drag pan · Middle-drag look · Scroll zoom";
  if (placeMode) return "Drag to move the house and services · Handle rotates · ⌘Z undo";
  if (terrainMode && view === "model") return "Drag sculpt · Right-drag pan · Middle-drag look · Scroll zoom";
  if (terrainMode) return "Drag sculpt on the plan · Terrain tools stay in the panel · ⌘Z undo";
  if (view === "model") return "Drag rotate · Middle-drag look · Right/Shift-drag pan · Scroll zoom";
  return "Right-click for tools · Middle-drag 3D look · ⌫ delete · R rotate · ⌘Z undo";
}

export function popoverChrome(inner) {
  return `<div class="pop-head" data-drag-handle><span class="pop-grab"></span><button type="button" class="pop-close" data-pop-close aria-label="Close">×</button></div>${inner}`;
}

export function inspectorHtml(kicker, body) {
  return `<div class="insp-bar" data-drag-handle><span class="insp-kicker">${escapeHtml(kicker)}</span><button type="button" class="pop-close" data-insp-close aria-label="Close">×</button><button type="button" class="insp-more" id="insp-more" aria-haspopup="menu" title="Object tools">Tools</button></div><div class="insp-grid">${body}</div>`;
}

export function statusBarHtml({ snap, dim, tool, action = "", summary, hint }) {
  return `<button type="button" class="snap-btn" data-act="snap">Snap ${escapeHtml(snap)} m</button>
      <button type="button" class="snap-btn" data-act="dim">Dims ${escapeHtml(dim)}</button>
      <span>${escapeHtml(tool)}</span>
      ${action}
      <span class="grow"></span>
      <span class="mono">${escapeHtml(summary)}</span>
      <span class="hint">${escapeHtml(hint || viewHint("plan"))}</span>`;
}

function furnIcon(id, spec) {
  if (id === "tank") return ICONS.lizard;
  if (ICONS[id]) return ICONS[id];
  const form = spec?.form;
  if (form === "seat" || form === "sofa" || form === "sectional") return ICONS.sofa;
  if (form === "bed" || form === "bunk") return ICONS.bed;
  if (form === "table" || form === "bench") return ICONS.table;
  if (form === "cabinet" || form === "robe") return ICONS.robe;
  if (form === "wc" || form === "sanitary" || form === "tub") return ICONS.wc;
  if (form === "plant") return ICONS.plant;
  if (form === "lamp") {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 20 V10"/><path d="M8 10 h8 l-1.4-5 H9.4z"/><path d="M9 20 h6"/></svg>`;
  }
  if (form === "device" || form === "wall" || form === "camera" || form === "screen" || form === "vacuum") {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="6" y="6" width="12" height="12" rx="2"/><circle cx="12" cy="12" r="2"/></svg>`;
  }
  if (form === "appliance") {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="6" y="3.5" width="12" height="17" rx="1"/><path d="M6 9 h12"/><circle cx="12" cy="14.5" r="2.2"/></svg>`;
  }
  return ICONS.table;
}

export function paletteHtml() {
  const cats = [
    `<button type="button" class="furn-cat active" data-furn-cat="all">All</button>`,
    ...FURN_CATS.map(
      (c) => `<button type="button" class="furn-cat" data-furn-cat="${c.id}">${escapeHtml(c.label)}</button>`,
    ),
  ].join("");
  const items = Object.entries(FURN)
    .map(([id, spec]) => {
      const icon = furnIcon(id, spec);
      return `<button type="button" class="furn-item${id === "tank" ? " furn-tank" : ""}" data-furn="${id}" data-cat="${spec.category}" data-label="${escapeHtml(spec.label)}">${icon}<span class="copy"><strong>${escapeHtml(spec.label)}</strong><span class="dim">${escapeHtml(furnDimText(id))}</span></span></button>`;
    })
    .join("");
  return `<div class="furn-tools">
      <input id="furn-search" type="search" placeholder="Search furniture" aria-label="Search furniture" autocomplete="off" />
      <div class="furn-cats" role="tablist" aria-label="Furniture categories">${cats}</div>
    </div>
    <div class="furn-grid" id="furn-grid">${items}</div>`;
}

export function applianceRowHtml(a = {}) {
  const start = a.start == null || a.start === "" ? "" : a.start;
  return `<div class="solar-app">
    <input data-k="name" maxlength="32" autocomplete="off" aria-label="Appliance" value="${escapeHtml(a.name || "")}" />
    <input data-k="watts" inputmode="decimal" autocomplete="off" aria-label="Watts" value="${escapeHtml(a.watts ?? "")}" />
    <input data-k="hours" inputmode="decimal" autocomplete="off" aria-label="Hours per day" value="${escapeHtml(a.hours ?? "")}" />
    <input data-k="start" inputmode="numeric" autocomplete="off" aria-label="Start hour" value="${escapeHtml(start)}" />
    <button type="button" data-act="remove-app" aria-label="Remove appliance">×</button>
  </div>`;
}

function solarInput(name, label, value, span) {
  return `<label class="${span ? "span2" : ""}">${label}<input name="${name}" inputmode="decimal" autocomplete="off" value="${escapeHtml(value)}" /></label>`;
}

function places(n, max) {
  const x = Number(n);
  if (!Number.isFinite(x) || Math.abs(x - Math.round(x)) < 1e-9) return 0;
  return max;
}

function hourBars(result) {
  const profile = Array.isArray(result.profile) ? result.profile : [];
  if (!profile.length) return "";
  const max = Math.max(0.001, ...profile);
  const bars = profile
    .map((kw, h) => {
      const px = Math.max(2, Math.round((Number(kw) / max) * 36));
      const peak = h === result.peakHour ? " is-peak" : "";
      return `<span class="solar-bar${peak}" style="height:${px}px" title="${formatHour(h)} ${formatNum(kw)} kW"></span>`;
    })
    .join("");
  const label = result.peakHour == null ? "24-hour load" : `24-hour load, peak ${formatHour(result.peakHour)}`;
  return `<div class="solar-bars" role="img" aria-label="${escapeHtml(label)}">${bars}</div>`;
}

function hourlyInputs(hours) {
  const list = Array.isArray(hours) ? hours : [];
  let html = "";
  for (let h = 0; h < 24; h++) {
    const kw = Number(list[h]) || 0;
    const value = kw > 0 ? formatNum(kw, 2) : "";
    const label = String(h).padStart(2, "0");
    html += `<label>${label}<input name="h${h}" inputmode="decimal" autocomplete="off" aria-label="${label}:00 kilowatts" value="${escapeHtml(value)}" /></label>`;
  }
  return `<div class="solar-hours">${html}</div>`;
}

export function solarResultHtml(result) {
  const nominal = result.nominalKwh == null ? "-" : `${formatNum(result.nominalKwh)} kWh nominal`;
  const basis = result.sunBasis === "low" ? "Lowest-sun month" : "Annual average";
  const roof =
    result.roofFit == null
      ? ""
      : `<p>Roof fits ${result.roofFit} panels after a ${Math.round(SOLAR_SETBACK * 1000)} mm edge setback.</p>`;
  const short = result.roofCapped
    ? `<p>The roof caps the array at ${result.panelCount} of ${result.neededCount == null ? "-" : result.neededCount} panels.</p>`
    : result.shortfall
      ? `<p>Available area fits ${result.panelCount} of ${result.neededCount == null ? "-" : result.neededCount} panels.</p>`
      : "";
  const ev = result.evKwh > 0 ? ` including ${formatNum(result.evKwh)} kWh for the EV` : "";
  const quote =
    result.preset === "quote"
      ? `<p>Quote reference, not a purchase: ${QUOTE_REF.yearlyKwh} kWh/year, ${QUOTE_REF.panels} × ${QUOTE_REF.panelW} W (${formatNum(QUOTE_REF.arrayKw, 1)} kW), tilt ${QUOTE_REF.tilt}°, azimuth ${QUOTE_REF.azimuth}°. Inverter ${formatNum(QUOTE_REF.inverterKw, 3)} kW. Battery ${formatNum(QUOTE_REF.batteryUsable)} usable / ${formatNum(QUOTE_REF.batteryNominal)} kWh.</p>`
      : "";
  return `<strong>${basis} · ${formatNum(result.peakSunHours, 1)} peak sun hours</strong>
    <p>Required ${formatNum(result.requiredKw)} kW · ${result.panelCount} panels · ${formatNum(result.arrayKw)} kW</p>
    <p>${formatNum(result.expectedDailyKwh)} kWh/day · ${formatNum(result.expectedYearlyKwh, 0)} kWh/year</p>
    <p>Battery ${formatNum(result.usableKwh)} kWh usable · ${nominal} · DoD ${formatNum(result.dod * 100, 0)}%</p>
    <p>${escapeHtml(peakSummary(result))}</p>
    <p>Inverter ${formatNum(result.inverterKw)} kW · generator ${formatNum(result.generatorKva)} kVA</p>
    ${hourBars(result)}
    <p>Daily load ${formatNum(result.dailyKwh)} kWh${ev}</p>
    ${quote}
    ${roof}
    ${short}
    <p class="solar-note">${escapeHtml(POWER_NOTE)}</p>`;
}

export function solarFormHtml(power, resultHtml) {
  const p = power || {};
  const typed = p.source !== "appliances";
  const low = p.sunBasis === "low";
  const rows = (p.appliances || []).map((a) => applianceRowHtml(a)).join("");
  return `<form class="pop-form" id="solar-form" autocomplete="off" data-preset="${p.preset === "quote" ? "quote" : ""}">
    <p class="pop-title">Solar and backup</p>
    <div class="chips">
      <button type="button" class="chip${typed ? " active" : ""}" data-source="typed">Typed kWh</button>
      <button type="button" class="chip${typed ? "" : " active"}" data-source="appliances">Appliances</button>
    </div>
    <div class="chips">
      <button type="button" class="chip${low ? " active" : ""}" data-sun="low">Lowest-sun month</button>
      <button type="button" class="chip${low ? "" : " active"}" data-sun="annual">Annual average</button>
    </div>
    <div class="chips">
      <button type="button" class="chip" data-act="preset-tiny">Tiny home</button>
      <button type="button" class="chip" data-act="preset-quote">Quote reference (planning ref)</button>
    </div>
    <p class="solar-note">Tiny home is the appliance list. The quote reference is an expired planning figure for 20 kWh/day. Not an approved purchase.</p>
    <div id="solar-typed" class="solar-grid"${typed ? "" : " hidden"}>
      ${solarInput("dailyKwh", "Daily use kWh", formatNum(p.dailyKwh, p.dailyKwh % 1 ? 2 : 0), true)}
    </div>
    <div id="solar-apps"${typed ? " hidden" : ""}>
      <div class="solar-app solar-head"><span>Name</span><span>Watts</span><span>Hours</span><span>Start</span><span></span></div>
      <div id="solar-app-list">${rows}</div>
      <button type="button" data-act="add-app">Add appliance</button>
    </div>
    <div class="solar-grid">
      ${solarInput("lowSunHours", "Lowest month h", formatNum(p.lowSunHours ?? LOW_MONTH_PSH, 1))}
      ${solarInput("peakSunHours", "Annual hours", formatNum(p.peakSunHours ?? DEFAULT_SITE_PSH, 1))}
      ${solarInput("autonomyDays", "Autonomy days", formatNum(p.autonomyDays, places(p.autonomyDays, 4)))}
      ${solarInput("lossesPct", "Losses %", formatNum((p.losses ?? 0.2) * 100, 0))}
      ${solarInput("panelW", "Panel W", formatNum(p.panelW, 0))}
      ${solarInput("panelArea", "Panel m²", formatNum(p.panelArea, 2))}
      ${solarInput("availableArea", "Available m²", formatNum(p.availableArea, 2))}
      ${solarInput("dodPct", "Discharge %", formatNum((p.dod ?? 0.8) * 100, places((p.dod ?? 0.8) * 100, 2)), true)}
    </div>
    <p class="solar-note">Lowest month defaults to ${formatNum(LOW_MONTH_PSH, 1)} h for June at the default site (Brisbane CBD). Annual hours default to ${formatNum(DEFAULT_SITE_PSH, 1)}. The highlighted basis sizes the array. Discharge % is the battery depth of discharge.</p>
    <p class="pop-title">Hourly load</p>
    ${hourlyInputs(p.hourlyKw)}
    <p class="solar-note">Kilowatts for hours 00–23. Bars add these to any appliance that has a start hour. The inverter also covers the largest appliance and, when it is included, the EV charger.</p>
    <label class="keep"><input type="checkbox" name="includeEv"${p.includeEv ? " checked" : ""} /> Include an EV charger</label>
    <div class="solar-grid">
      ${solarInput("evKw", "Charger kW", formatNum(p.evKw, 1))}
      ${solarInput("evHours", "Hours / day", formatNum(p.evHours, 1))}
    </div>
    <p class="solar-note">Hours add kilowatt-hours. The charger kilowatts also size the inverter and generator.</p>
    <button type="button" data-act="use-arrays">Use placed array area</button>
    <div id="solar-result" class="solar-result">${resultHtml || ""}</div>
    <p class="pop-title">Place on the plan</p>
    <div class="chips">
      <button type="button" class="chip" data-place="array">Array</button>
      <button type="button" class="chip" data-place="battery">Battery</button>
      <button type="button" class="chip" data-place="inverter">Inverter</button>
      <button type="button" class="chip" data-place="charger">EV charger</button>
      <button type="button" class="chip" data-place="generator">Generator</button>
    </div>
    <p class="solar-note">The roof fit caps how many panels the array can use. An array still sits on the ground, on a deck, or on a flat area. Azimuth 0 faces north.</p>
  </form>`;
}

function warningsBlock(warnings) {
  return (warnings || []).map((w) => `<p class="fit-warn">${escapeHtml(w.text)}</p>`).join("");
}

function basementParagraphs(q) {
  if (!q) return "";
  return `<p>Basement floor ${formatNum(q.floorM2)} m²</p>
    <p>Basement slab ${formatNum(q.slabM3)} m³</p>
    <p>Basement walls ${formatNum(q.wallM2)} m²</p>
    <p>Basement ramp ${formatNum(q.rampM2)} m²</p>
    <p>Yard extension ${formatNum(q.yardM2)} m²</p>
    <p>Stair opening ${formatNum(q.stairM2)} m²</p>
    <p>Parking bays ${q.bays}</p>
    <p class="solar-note">Basement areas are net.</p>`;
}

function footingParagraphs(footings) {
  if (!footings) return "";
  if (footings.foundation === "slab") return "<p>Slab</p>";
  const name = footingName(footings.foundation);
  const rows = footings.lines
    .map((line) => `<p>${line.count} × ${formatNum(line.height)} m ${name.toLowerCase()}</p>`)
    .join("");
  return `<p>${name} ${footings.count}</p>${rows}<p>${name} height ${formatNum(footings.metres)} m</p>`;
}

export function materialsResultHtml(result, warnings) {
  const cuts = (result.cuts || []).map((cut) => `<p>${escapeHtml(cutLabel(cut))}</p>`).join("");
  const cutBlock = cuts ? `<p>Cut list</p>${cuts}` : "";
  return `${warningsBlock(warnings)}<strong>Studs ${result.studsOrder} × ${formatNum(result.studLength)} m</strong>
    <p>Plates ${formatNum(result.plateMetres)} m</p>
    <p>Noggins ${result.nogginsOrder} · ${formatNum(result.nogginMetres)} m</p>
    <p>Lining ${formatNum(result.liningArea)} m² · ${result.liningSheets} sheets</p>
    <p>Cladding ${formatNum(result.claddingOrder)} m²</p>
    <p>Floor ${formatNum(result.floorArea)} m² · ${result.floorSheets} sheets</p>
    ${insulationParagraphs(result.insulation)}
    ${paintParagraphs(result.paint)}
    ${barrierParagraphs(result.barriers)}
    ${finishParagraphs(result.finish)}
    ${trimParagraphs(result.trim)}
    ${footingParagraphs(result.footings)}
    ${basementParagraphs(result.basement)}
    ${cutBlock}
    ${(result.roof ? roofOrderParagraphs(result.roof) : "")}
    <p class="solar-note">${escapeHtml(MATERIALS_NOTE)}</p>
    <p class="solar-note">${escapeHtml(MATERIALS_LIMIT)}</p>
    ${electricalParagraphs(result.electrical)}
    ${plumbingParagraphs(result.plumbing)}`;
}

const ELECTRICAL_QTY =
  /^(Electrical|Power points|Lights|Switches|Switchboard|Data points|Smoke alarms|EV points|Cable|Power cable|Lighting cable|Data cable|Submain|HVAC|Split-system indoor|Split-system outdoor|Ducted indoor|Exhaust fan)\b/;
const PLUMBING_QTY =
  /^(Plumbing|Kitchen sinks|Basins|Showers|WCs|Laundry tubs|Hot-water units|Tanks|Cold supply|Hot supply|Waste|Stormwater)\b/;

function quantityParagraphs(lines, qty) {
  return (lines || [])
    .map((line) => {
      const note = !qty.test(line);
      return `<p${note ? ' class="solar-note"' : ""}>${escapeHtml(line)}</p>`;
    })
    .join("");
}

function barrierParagraphs(qty) {
  if (!qty) return "";
  return `<p>Wall wrap ${formatNum(qty.wrap)} m²</p>
    <p>Roof sarking ${formatNum(qty.sarking)} m²</p>
    <p>Wet-area membrane ${formatNum(qty.wet)} m²</p>
    <p>Barriers ${formatNum(qty.area)} m²</p>
    <p class="solar-note">${escapeHtml(BARRIER_NOTE)}</p>`;
}

function finishParagraphs(qty) {
  if (!qty) return "";
  const sub =
    qty.subfloor?.foundation === "slab"
      ? "<p>Subfloor slab</p>"
      : `<p>Bearers ${qty.subfloor.bearers} · ${formatNum(qty.subfloor.bearerMetres)} m</p>
    <p>Joists ${qty.subfloor.joists} · ${formatNum(qty.subfloor.joistMetres)} m</p>`;
  return `<p>Ceiling ${formatNum(qty.ceiling.area)} m² · ${qty.ceiling.sheets} sheets</p>
    <p>Ceiling battens ${qty.ceiling.battens} · ${formatNum(qty.ceiling.battenMetres)} m</p>
    ${COVERINGS.map((id) => `<p>${COVER_INFO[id].label} ${formatNum(qty.covering[id])} m²</p>`).join("\n    ")}
    <p>Drawn floor slabs ${qty.covering.slabs?.length || 0}</p>
    ${sub}
    <p class="solar-note">${escapeHtml(FINISH_NOTE)}</p>`;
}

function trimParagraphs(qty) {
  if (!qty) return "";
  return `<p>Lintels ${qty.lintels.count} · ${formatNum(qty.lintels.metres)} m</p>
    <p>Bracing ${qty.bracing.count} · ${formatNum(qty.bracing.metres)} m</p>
    <p>Skirting ${formatNum(qty.trim.skirting)} m</p>
    <p>Architraves ${formatNum(qty.trim.architrave)} m</p>
    <p>Cornices ${formatNum(qty.trim.cornice)} m</p>
    <p class="solar-note">${escapeHtml(TRIM_NOTE)}</p>`;
}

function paintParagraphs(qty) {
  if (!qty?.colours?.length) return "";
  const rows = qty.colours
    .map((row) => {
      const coats = row.coats != null ? ` · ${row.coats} coat${row.coats === 1 ? "" : "s"}` : "";
      return `<p>${escapeHtml(row.colour)} ${formatNum(row.area)} m²${escapeHtml(coats)}</p>`;
    })
    .join("");
  return `<p>Paint</p>${rows}<p>Paint ${formatNum(qty.area)} m²</p><p class="solar-note">${escapeHtml(PAINT_NOTE)}</p>`;
}

function insulationParagraphs(qty) {
  if (!qty) return "";
  const r = formatNum(qty.rValue, qty.rValue % 1 ? 1 : 0);
  return `<p>Insulation ${escapeHtml(qty.type)} R${escapeHtml(r)}</p>
    <p>Walls ${formatNum(qty.wallArea)} m²</p>
    <p>Fill walls ${formatNum(qty.fillArea)} m² insulated</p>
    <p>Roof ${formatNum(qty.roofArea)} m²</p>
    <p>Insulation ${formatNum(qty.area)} m²</p>
    <p class="solar-note">${escapeHtml(INSULATION_NOTE)}</p>`;
}

function electricalParagraphs(lines) {
  return quantityParagraphs(lines, ELECTRICAL_QTY);
}

function plumbingParagraphs(lines) {
  return quantityParagraphs(lines, PLUMBING_QTY);
}

function auChecksHtml(plan) {
  const checks = auChecks(plan);
  const rows = checks
    .map((item) => `<p class="${item.severity === "error" ? "fit-warn" : "au-warn"}">${escapeHtml(item.text)}</p>`)
    .join("");
  const layers = SMART_LAYERS.map((layer) => `${layer.id} ${layer.contents}`).join(" · ");
  return `${rows}<p class="solar-note">${escapeHtml(layers)}</p><p class="solar-note">${escapeHtml(AU_DISCLAIMER)}</p>`;
}

export function electricalResultHtml(plan) {
  const lines = electricalOrderLines(plan);
  const qty = lines.length
    ? electricalParagraphs(lines)
    : `<p>Power points 0</p>
    <p>Lights 0</p>
    <p>Switches 0</p>
    <p>Switchboard 0</p>
    <p>Data points 0</p>
    <p>Smoke alarms 0</p>
    <p>EV points 0</p>
    <p>Cable 0.00 m</p>
    <p>Power cable 0.00 m</p>
    <p>Lighting cable 0.00 m</p>
    <p>Data cable 0.00 m</p>
    <p>Submain 0.00 m</p>
    <p class="solar-note">${escapeHtml(ELECTRICAL_NOTE)}</p>`;
  const loads = loadCounts(plan);
  const wired = `<p>Appliances ${loads.appliances}</p>
    <p>IoT devices ${loads.iot}</p>
    <p>Wired loads ${loads.connected}</p>
    <p>Unwired loads ${loads.open}</p>`;
  return `${qty}${wired}${auChecksHtml(plan)}`;
}

function placeChip(id, label, on) {
  return `<button type="button" class="chip${on ? " active" : ""}" data-place="${id}">${label}</button>`;
}

function swatchChip(attr, id, label, on) {
  return `<button type="button" class="chip${on ? " active" : ""}" ${attr}="${id}"><i class="swatch swatch-${id}"></i>${label}</button>`;
}

const FITTING_CHIP = {
  point: "Power point",
  light: "Light",
  switch: "Switch",
  board: "Board",
  data: "Data",
  smoke: "Smoke",
  ev: "EV",
};

const CABLE_CHIP = { power: "Power", lighting: "Lighting", data: "Data", submain: "Submain" };

export function electricalFormHtml(plan, tool, cableType = "power", shown = true) {
  const type = CABLE_TYPES.includes(cableType) ? cableType : "power";
  return `<form class="pop-form" id="electrical-form" autocomplete="off">
    <p class="pop-title">Electrical</p>
    <label class="keep"><input type="checkbox" name="showLayer"${shown ? " checked" : ""} /> Show cabling on the plan and in 3D</label>
    <div class="chips">
      ${FITTING_KINDS.map((id) => placeChip(id, FITTING_CHIP[id], tool === id)).join("")}
      ${placeChip("cable", "Cable", tool === "cable")}
    </div>
    <div class="chips">
      ${CABLE_TYPES.map((id) => swatchChip("data-cable", id, CABLE_CHIP[id], tool === "cable" && type === id)).join("")}
    </div>
    <p class="solar-note">Click the plan for a fitting. A ${escapeHtml(CABLE[type].label.toLowerCase())} chains from click to click, like a wall, and snaps to fittings, appliances, and IoT devices.</p>
    <button type="button" data-wire="loads">Wire appliances and IoT</button>
    <div id="electrical-result" class="solar-result">${electricalResultHtml(plan)}</div>
  </form>`;
}

export function plumbingResultHtml(plan) {
  const lines = plumbingOrderLines(plan);
  if (lines.length) return plumbingParagraphs(lines);
  return `<p>Kitchen sinks 0</p>
    <p>Basins 0</p>
    <p>Showers 0</p>
    <p>WCs 0</p>
    <p>Laundry tubs 0</p>
    <p>Hot-water units 0</p>
    <p>Tanks 0</p>
    <p>Cold supply 0.00 m</p>
    <p>Hot supply 0.00 m</p>
    <p>Waste 0.00 m</p>
    <p>Stormwater 0.00 m</p>
    <p class="solar-note">${escapeHtml(PLUMBING_NOTE)}</p>`;
}

const FIXTURE_CHIP = {
  sink: "Sink",
  basin: "Basin",
  shower: "Shower",
  wc: "WC",
  laundry: "Laundry",
  hwu: "Hot water",
  tank: "Tank",
};

const PIPE_CHIP = { cold: "Cold", hot: "Hot", waste: "Waste", storm: "Storm" };

export function plumbingFormHtml(plan, tool, pipeType = "cold", shown = true) {
  const type = PIPE_TYPES.includes(pipeType) ? pipeType : "cold";
  return `<form class="pop-form" id="plumbing-form" autocomplete="off">
    <p class="pop-title">Plumbing</p>
    <label class="keep"><input type="checkbox" name="showLayer"${shown ? " checked" : ""} /> Show plumbing on the plan and in 3D</label>
    <div class="chips">
      ${FIXTURE_KINDS.map((id) => placeChip(id, FIXTURE_CHIP[id], tool === id)).join("")}
      ${placeChip("pipe", "Pipe", tool === "pipe")}
    </div>
    <div class="chips">
      ${PIPE_TYPES.map((id) => swatchChip("data-pipe", id, PIPE_CHIP[id], tool === "pipe" && type === id)).join("")}
    </div>
    <p class="solar-note">Click the plan for a fixture. A ${escapeHtml(PIPE[type].label.toLowerCase())} chains from click to click, like a cable.</p>
    <div id="plumbing-result" class="solar-result">${plumbingResultHtml(plan)}</div>
  </form>`;
}

function roofOrderParagraphs(roof) {
  const shape = roof.shape === "gable" ? "Gable" : "Skillion";
  const pitch = formatNum(roof.pitch, roof.pitch % 1 ? 1 : 0);
  const planes = roof.planes.map((plane) => `<p>Plane ${formatNum(plane.area)} m² ${escapeHtml(plane.face)}</p>`).join("");
  const fill = `<p>Fill walls ${formatNum(roof.fillWallArea || 0)} m² in lining and cladding</p>`;
  const flash =
    roof.ridgeLength > 0
      ? `<p>Ridge flashing ${formatNum(roof.ridgeLength)} m</p>`
      : `<p>Apron flashing ${formatNum(roof.flashingLength)} m</p>`;
  const gutters = roof.gutters
    .map((gutter) => `<p>Gutter ${escapeHtml(gutter.face)} ${formatNum(gutter.length)} m</p>`)
    .join("");
  return `<p>Roof ${shape} ${pitch}°</p>
    ${planes}
    <p>Rafters ${roof.raftersOrder} × ${formatNum(roof.rafterLength)} m</p>
    <p>Battens ${roof.battensOrder} × ${formatNum(roof.battenLength)} m</p>
    <p>Sheets ${roof.sheetsOrder} × ${formatNum(roof.sheetLength)} m</p>
    ${fill}
    ${flash}
    ${gutters}
    <p>Downpipes ${roof.downpipes}</p>
    <p>Rain ${formatNum(roof.litres, 0)} L/year</p>`;
}

export function roofResultHtml(model, fitCount, warnings) {
  const flagged = warningsBlock(warnings);
  if (!model) {
    return `${flagged}<p>Draw walls to size a roof.</p>
      <p class="solar-note">${escapeHtml(ROOF_LIMIT)}</p>
      <p class="solar-note">${escapeHtml(POWER_NOTE)}</p>`;
  }
  const shape = model.shape === "gable" ? "Gable" : "Skillion";
  const pitch = formatNum(model.pitch, model.pitch % 1 ? 1 : 0);
  const planes = model.planes
    .map((plane) => `<p>${formatNum(plane.area)} m² faces ${escapeHtml(plane.face)}</p>`)
    .join("");
  const fill = `<p>Fill walls ${formatNum(model.fillWallArea)} m²</p>`;
  const gutters = model.gutters
    .map((gutter) => `<p>Gutter ${escapeHtml(gutter.face)} ${formatNum(gutter.length)} m</p>`)
    .join("");
  const fit =
    fitCount == null
      ? ""
      : `<p>Solar roof fit ${fitCount} panels, ${Math.round(SOLAR_SETBACK * 1000)} mm from each edge.</p>`;
  return `${flagged}<strong>${shape} · ${pitch}°</strong>
    ${planes}
    ${fill}
    <p>Flat catchment ${formatNum(model.catchment)} m²</p>
    ${gutters}
    <p>Downpipes ${model.downpipes}</p>
    <p>Rain ${formatNum(model.litres, 0)} L/year at ${formatNum(model.rainfall, 0)} mm</p>
    ${fit}
    <p class="solar-note">${escapeHtml(ROOF_LIMIT)}</p>
    <p class="solar-note">${escapeHtml(POWER_NOTE)}</p>`;
}

function roofChip(attr, value, label, on) {
  return `<button type="button" class="chip${on ? " active" : ""}" data-${attr}="${value}">${label}</button>`;
}

export function roofFormHtml(roof, resultHtml) {
  const r = roof || defaultRoof();
  const skillion = r.shape !== "gable";
  const highs = ["north", "south", "east", "west"]
    .map((side) => roofChip("high", side, side[0].toUpperCase() + side.slice(1), r.high === side))
    .join("");
  return `<form class="pop-form" id="roof-form" autocomplete="off">
    <p class="pop-title">Roof</p>
    <div class="chips">
      ${roofChip("shape", "skillion", "Skillion", skillion)}
      ${roofChip("shape", "gable", "Gable", !skillion)}
    </div>
    <div class="solar-grid">
      ${solarInput("pitch", "Pitch °", formatNum(r.pitch, r.pitch % 1 ? 1 : 0), true)}
      ${solarInput("eaveMm", "Eave mm", String(Math.round(r.eave * 1000)))}
      ${solarInput("gableMm", "Gable mm", String(Math.round(r.gable * 1000)))}
      ${solarInput("rainfall", "Rain mm/year", formatNum(r.rainfall, 0), true)}
    </div>
    <div id="roof-high"${skillion ? "" : " hidden"}>
      <p class="solar-note">High side. The plane faces the opposite way.</p>
      <div class="chips">${highs}</div>
    </div>
    <label class="keep"><input type="checkbox" name="fillWalls"${r.fillWalls === false ? "" : " checked"} /> Fill walls</label>
    <div id="roof-result" class="solar-result">${resultHtml || ""}</div>
  </form>`;
}

export function sunResultHtml(sun, walls) {
  const s = normalizeSun(sun);
  const pos = sunPosition(s);
  const when = `${formatSunWhen(s)} · ${s.time} · ${formatOffset(s.tz)}`;
  const body =
    pos.altitude <= 0
      ? `<strong>Sun is down</strong><p>No shadow at this time.</p>`
      : `<strong>Altitude ${formatNum(pos.altitude, 0)}° · azimuth ${formatNum(pos.azimuth, 0)}° · ${escapeHtml(compassName(pos.azimuth))}</strong>
    <p>Shadow falls ${escapeHtml(compassName(pos.azimuth + 180))}.</p>`;
  const place = walls?.length ? "" : `<p>Draw walls to cast a shadow.</p>`;
  return `${body}
    <p>${escapeHtml(when)}</p>
    ${place}
    <p class="solar-note">${escapeHtml(SUN_LIMIT)}</p>
    <p class="solar-note">${escapeHtml(POWER_NOTE)}</p>`;
}

export function sunFormHtml(sun, resultHtml) {
  const s = normalizeSun(sun);
  const offset = formatNum(s.tz, Number.isInteger(s.tz) ? 0 : 2);
  return `<form class="pop-form" id="sun-form" autocomplete="off">
    <p class="pop-title">Sun</p>
    <div class="solar-grid">
      <label class="span2">Date<input type="date" name="date" value="${escapeHtml(s.date)}" /></label>
      <label class="span2">Time<input type="time" name="time" value="${escapeHtml(s.time)}" /></label>
      ${solarInput("lat", "Latitude", formatNum(s.lat, 4))}
      ${solarInput("lon", "Longitude", formatNum(s.lon, 4))}
      ${solarInput("tz", "UTC offset", offset, true)}
    </div>
    <p class="solar-note">Default is the default site (Brisbane CBD). Latitude and longitude are degrees. The time is the clock at the UTC offset. Brisbane is +10.</p>
    <div id="sun-result" class="solar-result">${resultHtml || ""}</div>
  </form>`;
}

function wizardChip(group, id, label, on) {
  return `<button type="button" class="chip${on ? " active" : ""}" data-${group}="${id}">${label}</button>`;
}

function wizardSide(group, value) {
  return ["north", "south", "east", "west"]
    .map((id) => wizardChip(group, id, id[0].toUpperCase() + id.slice(1), value === id))
    .join("");
}

function wizardSteps(step) {
  return `<ol class="wizard-steps" aria-label="Setup steps">
    <li class="${step === 1 ? "active" : ""}">1 Terrain</li>
    <li class="${step === 2 ? "active" : ""}">2 Design</li>
    <li class="${step === 3 ? "active" : ""}">3 Preview</li>
  </ol>`;
}

function wizardTerrainStep(draft) {
  const presets = [
    ["flat", "Flat lot", "Level ground"],
    ["slope", "Slope", "Grade and fall"],
    ["hills", "Rolling hills", "Gentle rises"],
    ["ridge", "Ridge", "High spine"],
    ["valley", "Valley", "Low centre"],
    ["coastal", "Coastal slope", "Fall to water"],
  ];
  if (draft.hadTerrain) {
    presets.unshift(["keep", "Keep current", "Use the terrain already on this plan"]);
  }
  const cards = presets
    .map(
      ([id, name, detail]) =>
        `<button type="button" class="wizard-card${draft.preset === id ? " active" : ""}" data-terrain-preset="${id}"><strong>${name}</strong><span>${detail}</span></button>`,
    )
    .join("");
  const grade = Math.round(Number(draft.grade) || 0);
  const importOn = draft.source === "import";
  const mapOn = draft.source === "map";
  return `
    <p class="wizard-lede">Choose or import the ground first. The plan is not replaced until you commit.</p>
    <div class="chips">
      ${wizardChip("source", "generate", "Generate", !importOn && !mapOn)}
      ${wizardChip("source", "import", "Import", importOn)}
      ${wizardChip("source", "map", "From map", mapOn)}
    </div>
    ${
      mapOn
        ? `<p class="wizard-label">Public map</p>
    <p class="wizard-note">Search an address, paste coordinates, or paste a full Google Maps URL. The fetch runs only when you import. The saved plan stays offline.</p>
    <div class="wizard-import-row">
      <button type="button" data-setup="open-map">Import from map</button>
      <span id="wizard-map-status">${escapeHtml(draft.site?.geo ? `${draft.site.geo.lat.toFixed(5)}, ${draft.site.geo.lon.toFixed(5)}` : "No map site yet")}</span>
    </div>
    ${draft.mapAttribution || draft.site?.geo?.attribution ? `<p class="wizard-note">${escapeHtml(draft.mapAttribution || draft.site.geo.attribution)}</p>` : ""}`
        : importOn
        ? `<p class="wizard-label">Scan or heightmap</p>
    <p class="wizard-note">Accepts .glb, .obj, .ply, .stl, .las, and PNG or JPG heightmaps. Export uncompressed .glb or .obj from Scaniverse or Blender.</p>
    <div class="wizard-import-row">
      <button type="button" data-setup="pick-terrain">Choose terrain file</button>
      <span id="wizard-import-name">${escapeHtml(draft.importName || "No file chosen")}</span>
    </div>
    <p class="wizard-label">Up axis</p>
    <div class="chips">${wizardChip("up-axis", "y", "Y-up", draft.upAxis !== "z")}${wizardChip("up-axis", "z", "Z-up", draft.upAxis === "z")}</div>
    <p class="wizard-label">Scale</p>
    <div class="chips">${wizardChip("scale", "m", "Metres", draft.scale === "m")}${wizardChip("scale", "cm", "Centimetres", draft.scale === "cm")}${wizardChip("scale", "ft", "Feet", draft.scale === "ft")}${wizardChip("scale", "custom", "Custom", draft.scale === "custom")}</div>
    <label class="wizard-clear">Custom scale
      <input name="customScale" inputmode="decimal" autocomplete="off" value="${escapeHtml(formatNum(draft.customScale || 1))}" />
      <span>× m</span>
    </label>
    <p class="wizard-label">Fit</p>
    <div class="chips">${wizardChip("crop", "fit", "Fit to data", draft.crop !== "crop")}${wizardChip("crop", "crop", "Crop centre", draft.crop === "crop")}</div>
    <label class="wizard-check"><input type="checkbox" name="center" ${draft.center !== false ? "checked" : ""} /> Centre elevation around 0 m</label>`
        : `<p class="wizard-label">Terrain preset</p>
    <div class="wizard-cards">${cards}</div>
    ${
      draft.preset === "slope" || draft.preset === "coastal"
        ? `<label class="wizard-grade">Slope grade
      <input name="grade" type="range" min="0" max="25" step="1" value="${grade}" />
      <output id="setup-grade">${grade}°</output>
    </label>
    <p class="wizard-label">Fall direction</p>
    <div class="chips">${wizardSide("fall", draft.fall)}</div>`
        : ""
    }
    <p class="wizard-note"><button type="button" class="wizard-link" data-setup="sculpt">Sculpt in Design → Terrain</button> keeps this plan and opens the terrain tools.</p>`
    }
    <canvas id="wizard-terrain-preview" class="wizard-preview" width="480" height="220" aria-label="Terrain preview"></canvas>
    <p class="wizard-warn" id="wizard-import-warn" ${draft.importWarning || draft.importError ? "" : "hidden"}>${escapeHtml(draft.importError || draft.importWarning || "")}</p>
    <input id="wizard-terrain-in" type="file" accept="${TERRAIN_IMPORT_ACCEPT}" hidden />`;
}

function wizardDesignStep(draft) {
  const sizeCards = Object.values(WIZARD_PRESETS)
    .map(
      (preset) =>
        `<button type="button" class="wizard-card${draft.sizePreset === preset.id ? " active" : ""}" data-size-preset="${preset.id}"><strong>${escapeHtml(preset.label)}</strong><span>${preset.bedrooms || "Studio"} · ${preset.targetArea} m²</span></button>`,
    )
    .join("");
  const foundations = [
    ["stumps", "Stumps"],
    ["piers", "Piers"],
    ["slab", "Slab"],
    ["skids", "Skids"],
  ]
    .map(([id, label]) => wizardChip("foundation", id, label, draft.foundation === id))
    .join("");
  const templates = TEMPLATE_ORDER.map((id) => {
    const template = TEMPLATES[id];
    const on = draft.layout === "template" && draft.template === id;
    return `<button type="button" class="wizard-card${on ? " active" : ""}" data-template="${template.id}"><strong>${escapeHtml(template.name)}</strong><span>${escapeHtml(template.detail)}</span></button>`;
  }).join("");
  return `
    <p class="wizard-lede">Pick a size, then adjust the rooms. Preset chips only fill the choices. Nothing is generated until Preview.</p>
    <p class="wizard-label">Size and rooms</p>
    <div class="wizard-cards">${sizeCards}</div>
    <p class="wizard-label">Bedrooms</p>
    <div class="chips">${[0, 1, 2, 3, 4].map((n) => wizardChip("beds", String(n), n === 0 ? "Studio" : String(n), Number(draft.bedrooms) === n)).join("")}</div>
    <p class="wizard-label">Bathrooms</p>
    <div class="chips">${[1, 2, 3].map((n) => wizardChip("baths", String(n), String(n), Number(draft.bathrooms) === n)).join("")}</div>
    <p class="wizard-label">Floor area</p>
    <div class="chips">${[45, 85, 120, 160].map((n) => wizardChip("area", String(n), `${n} m²`, Number(draft.targetArea) === n)).join("")}</div>
    <p class="wizard-label">Kitchen</p>
    <div class="chips">${wizardChip("kit", "open", "Open", draft.openKitchen !== false)}${wizardChip("kit", "separate", "Separate", draft.openKitchen === false)}</div>
    <p class="wizard-label">Wet room</p>
    <div class="chips">${wizardChip("wet", "shower", "Shower", draft.shower !== false)}${wizardChip("wet", "bath", "Bath", draft.shower === false)}</div>
    <p class="wizard-label">Laundry</p>
    <div class="chips">${wizardChip("laundry", "combined", "Combined", !!draft.combinedLaundry)}${wizardChip("laundry", "separate", "Separate", !draft.combinedLaundry)}</div>
    <p class="wizard-label">Stories</p>
    <div class="chips">${wizardChip("stories", "1", "1 storey", Number(draft.stories) !== 2)}${wizardChip("stories", "2", "2 storeys", Number(draft.stories) === 2)}</div>
    <p class="wizard-note">Generated homes are single storey. Two storeys starts from the Castello split-level.</p>
    <label class="wizard-clear">Minimum clearance under the floor
      <input name="clearance" inputmode="decimal" autocomplete="off" value="${escapeHtml(formatNum(draft.clearance))}" />
      <span>m</span>
    </label>
    <p class="wizard-label">Foundation</p>
    <div class="chips">${foundations}</div>
    <p class="wizard-label">Entry</p>
    <div class="chips">${wizardSide("access", draft.access)}</div>
    <p class="wizard-label">Outlook / views</p>
    <div class="chips">${wizardSide("views", draft.views || draft.fall)}</div>
    <p class="wizard-label">Fall direction</p>
    <div class="chips">${wizardSide("fall", draft.fall)}</div>
    <p class="wizard-label">Extras</p>
    <div class="chips">
      ${wizardChip("extra", "deck", "Deck", !!draft.deck)}
      ${wizardChip("extra", "garage", "Garage / carport", !!draft.garage)}
      ${wizardChip("extra", "services", "Services", !!draft.services)}
    </div>
    <p class="wizard-label">Templates</p>
    <p class="wizard-note"><button type="button" class="wizard-link" data-setup="templates">Open Templates…</button> to browse the house gallery.</p>
    <p class="wizard-label">Starting layout</p>
    <div class="chips">${wizardChip("layout", "generate", "Generated plan", draft.layout !== "template")}${wizardChip("layout", "template", "Built-in template", draft.layout === "template")}</div>
    <div class="wizard-cards">${templates}</div>`;
}

function wizardPreviewStep(draft, plan) {
  const rooms = (plan?.labels || []).map((label) => label.name).join(", ") || "No rooms yet";
  const terrain = hasTerrain(plan?.site) ? `${plan.site.terrain.cols} × ${plan.site.terrain.rows} cells` : "Flat or slope plane";
  const preview3d = draft.previewMode !== "2d";
  const foundation = plan?.site?.foundation || draft.foundation || "stumps";
  const foundationName = { stumps: "Stumps", piers: "Piers", slab: "Slab", skids: "Skids" }[foundation] || "Stumps";
  const clearance = Number(plan?.site?.clearance ?? draft.clearance);
  const posts = plan?.stumps || [];
  const heights = posts.map((s) => Number(s.height)).filter((h) => Number.isFinite(h));
  const postNote =
    foundation === "slab"
      ? "slab on the high ground"
      : heights.length
        ? `${posts.length} posts, ${Math.min(...heights).toFixed(2)}–${Math.max(...heights).toFixed(2)} m`
        : "no posts";
  return `
    <p class="wizard-lede">Check the home on the chosen terrain. Nudge or rotate, then commit to start designing.</p>
    <p class="wizard-label">Preview</p>
    <div class="chips">
      ${wizardChip("preview-mode", "3d", "3D", preview3d)}
      ${wizardChip("preview-mode", "2d", "2D", !preview3d)}
    </div>
    <div class="wizard-preview-stage">
      <canvas id="wizard-plan-preview" class="wizard-preview tall" width="520" height="280" aria-label="Plan preview" ${preview3d ? "hidden" : ""}></canvas>
      <canvas id="wizard-plan-3d" class="wizard-preview tall wizard-preview-3d" aria-label="3D plan preview" ${preview3d ? "" : "hidden"}></canvas>
    </div>
    <p class="wizard-note">${preview3d ? "Drag rotate · Right/Shift-drag pan · Scroll zoom" : "Flat preview on the terrain. Switch to 3D to orbit."}</p>
    <p class="wizard-note">${escapeHtml(plan?.title || "Plan")} · ${escapeHtml(rooms)}</p>
    <p class="wizard-note">Terrain: ${escapeHtml(terrain)}${plan?.site?.water != null ? ` · water ${Number(plan.site.water).toFixed(2)} m` : ""}</p>
    <p class="wizard-note">${escapeHtml(foundationName)} · clearance ${Number.isFinite(clearance) ? clearance.toFixed(2) : "0.45"} m · ${escapeHtml(postNote)}</p>
    <p class="wizard-label">Placement</p>
    <div class="chips">
      <button type="button" class="chip" data-nudge="x-" >West</button>
      <button type="button" class="chip" data-nudge="x+">East</button>
      <button type="button" class="chip" data-nudge="z-">South</button>
      <button type="button" class="chip" data-nudge="z+">North</button>
      <button type="button" class="chip" data-nudge="rot">Rotate 90°</button>
    </div>
    <p class="wizard-label">Layout</p>
    <div class="chips">${wizardChip("layout", "generate", "Generated plan", draft.layout !== "template")}${wizardChip("layout", "template", "Built-in template", draft.layout === "template")}</div>`;
}

export function wizardHtml(draft, plan = null) {
  const state = draft && draft.step ? draft : { step: 1, source: "generate", preset: "flat", grade: 0, fall: "south", site: normalizeSite(draft) };
  const step = state.step || 1;
  const body = step === 2 ? wizardDesignStep(state) : step === 3 ? wizardPreviewStep(state, plan) : wizardTerrainStep(state);
  const nextLabel = step === 3 ? "Commit / Start Designing" : step === 2 ? "Preview" : "Next";
  const nextAttr = step === 3 ? "commit" : "next";
  return `<form class="setup-card wizard-wide" id="setup-form" autocomplete="off">
    <h2 id="setup-title">Setup Wizard</h2>
    ${wizardSteps(step)}
    ${body}
    <div class="wizard-actions">
      <button type="button" data-setup="skip">Skip</button>
      ${step > 1 ? `<button type="button" data-setup="back">Back</button>` : ""}
      <button type="button" data-setup="${nextAttr}">${nextLabel}</button>
    </div>
  </form>`;
}

function basementSideChips(attr, value, ids) {
  return ids
    .map((id) => {
      const label = id === "none" ? "Offset" : id[0].toUpperCase() + id.slice(1);
      return `<button type="button" class="chip${value === id ? " active" : ""}" data-${attr}="${id}">${label}</button>`;
    })
    .join("");
}

export function basementResultHtml(plan) {
  const model = basementModel(plan);
  const q = basementQuantities(plan);
  if (!model || !q) {
    return `<p>Off. An older plan without a basement is unchanged.</p>`;
  }
  return `<p>Floor ${formatNum(q.floorM2)} m² · walls ${formatNum(q.wallM2)} m²</p>
    <p>Ramp ${formatNum(model.ramp.length)} m at 1:5 · door ${formatNum(model.ramp.doorH)} m</p>
    <p>Yard ${formatNum(q.yardM2)} m² · bays ${q.bays} × 2.40 × 5.40 m</p>
    <p>Stair ${model.stair.count} risers · opening ${formatNum(q.stairM2)} m²</p>
    <p class="solar-note">Net areas. No wastage. The ramp meets the ground on the garage side. Below hides the plan overlay.</p>`;
}

export function bunkerResultHtml(qty) {
  if (!qty) return `<p class="solar-note">Enable BunkerBuilder to see quantities.</p>`;
  const warn = (qty.warnings || []).map((text) => `<p class="solar-note">${escapeHtml(text)}</p>`).join("");
  return `<div id="bunker-result">
    <p>Bulk cut ${formatNum(qty.bulkCutM3)} m³ · spoil ${formatNum(qty.netSpoilM3)} m³</p>
    <p>Concrete ${formatNum(qty.totalConcreteM3)} m³ · mesh ${escapeHtml(qty.meshSpec || "")}</p>
    <p>Retaining walls ${formatNum(qty.retainingWallConcreteM3)} m³ · ${formatNum(qty.lateralPressureKpa)} kPa</p>
    <p>Tanking ${formatNum(qty.tankingM2)} m² · ag-pipe ${formatNum(qty.agPipeM)} m</p>
    <p>Fresh air ${formatNum(qty.freshAirLs)} L/s · vents ${formatNum(qty.ventSeparationM)} m</p>
    <p>Escape clear of house: ${qty.escapeClearOfHouse ? "yes" : "no"}</p>
    ${qty.shoringRequired ? "<p>Shoring required</p>" : ""}
    ${warn}
    <p class="solar-note">${escapeHtml(qty.disclaimer || "")}</p>
  </div>`;
}

export function bunkerFormHtml(bunker, resultHtml) {
  const b = bunker || {};
  const water = b.waterproofing || {};
  const vent = b.ventilation || {};
  const opt = (id, label, current) => `<option value="${id}"${current === id ? " selected" : ""}>${label}</option>`;
  return `<form id="bunker-form" class="solar-form">
    <label>Wall system<select name="wallSystem">${opt("rc-250", "RC 250", b.wallSystem)}${opt("rc-300", "RC 300", b.wallSystem)}${opt("rc-350", "RC 350", b.wallSystem)}${opt("block-200", "Block 200", b.wallSystem)}</select></label>
    <label>Soil<select name="soilType">${opt("sand", "Sand", b.soilType)}${opt("clay", "Clay", b.soilType)}${opt("reactive-clay", "Reactive clay", b.soilType)}${opt("rock", "Rock", b.soilType)}</select></label>
    <label>Surcharge<select name="surchargePreset">${opt("none", "None", b.surchargePreset)}${opt("house-load", "House load", b.surchargePreset)}${opt("vehicle", "Vehicle", b.surchargePreset)}</select></label>
    <label>Foundation<select name="foundationType">${opt("raft", "Raft", b.foundationType)}${opt("strip-slab", "Strip slab", b.foundationType)}</select></label>
    <label>Floor elevation m<input name="floorElevationM" type="number" step="0.1" value="${b.floorElevationM ?? -3}" /></label>
    <label>Clear height m<input name="clearHeightM" type="number" step="0.1" value="${b.clearHeightM ?? 2.5}" /></label>
    <label>Counterfort spacing m<input name="counterfortSpacingM" type="number" step="0.1" value="${b.counterfortSpacingM ?? 0}" /></label>
    <label>Occupants<input name="occupants" type="number" step="1" value="${vent.occupants ?? 4}" /></label>
    <label class="bunker-check"><input name="tanking" type="checkbox"${water.tanking !== false ? " checked" : ""} /> Tanking</label>
    <label class="bunker-check"><input name="agPipe" type="checkbox"${water.agPipe !== false ? " checked" : ""} /> Ag-pipe</label>
    ${resultHtml || ""}
  </form>`;
}

export function basementFormHtml(basement, resultHtml) {
  const b = basement || {
    w: 7.2,
    d: 8,
    x: 0,
    z: 0,
    height: 2.4,
    extend: "south",
    ramp: "south",
    rampWidth: 3,
    bays: 1,
    stairX: 0.35,
    stairZ: 0.35,
    stairRot: 0,
    stairWidth: 0.9,
  };
  const deg = (b.stairRot * 180) / Math.PI;
  return `<form class="pop-form" id="basement-form" autocomplete="off">
    <p class="pop-title">Basement</p>
    <label class="keep"><input type="checkbox" name="on"${basement ? " checked" : ""} /> Under-yard basement</label>
    <div class="solar-grid">
      ${solarInput("w", "Width m", formatNum(b.w))}
      ${solarInput("d", "Depth m", formatNum(b.d))}
      ${solarInput("x", "Offset X", formatNum(b.x))}
      ${solarInput("z", "Offset Z", formatNum(b.z))}
      ${solarInput("height", "Height m", formatNum(b.height))}
      ${solarInput("rampWidth", "Door m", formatNum(b.rampWidth))}
      ${solarInput("bays", "Bays", String(b.bays), true)}
      ${solarInput("stairWidth", "Stair m", formatNum(b.stairWidth))}
      ${solarInput("stairX", "Stair X", formatNum(b.stairX))}
      ${solarInput("stairZ", "Stair Z", formatNum(b.stairZ))}
      ${solarInput("stairDeg", "Stair °", formatNum(deg, Math.abs(deg % 1) < 1e-6 ? 0 : 1), true)}
    </div>
    <p class="solar-note">Yard extension. Offset keeps the corner you type.</p>
    <div class="chips">${basementSideChips("extend", b.extend, ["none", "north", "south", "east", "west"])}</div>
    <p class="solar-note">Garage entry.</p>
    <div class="chips">${basementSideChips("ramp", b.ramp, ["north", "south", "east", "west"])}</div>
    <div id="basement-result" class="solar-result">${resultHtml || ""}</div>
  </form>`;
}

export function materialsFormHtml(materials, resultHtml, insulation) {
  const pct = (materials?.wastage ?? 0.1) * 100;
  const shown = formatNum(pct, pct % 1 ? 1 : 0);
  const type = insulation?.type || "Glass wool";
  const rValue = insulation?.rValue ?? 2.5;
  return `<form class="pop-form" id="materials-form" autocomplete="off">
    <p class="pop-title">Materials</p>
    <div class="solar-grid">
      <label class="span2">Wastage %<input name="wastagePct" inputmode="decimal" autocomplete="off" value="${escapeHtml(shown)}" /></label>
      <label>Insulation<input name="insulType" maxlength="32" autocomplete="off" value="${escapeHtml(type)}" /></label>
      <label>R-value<input name="rValue" inputmode="decimal" autocomplete="off" value="${escapeHtml(formatNum(rValue, rValue % 1 ? 1 : 0))}" /></label>
    </div>
    <div class="materials-export">
      <button type="button" data-export="json">Export JSON</button>
      <button type="button" data-export="csv">Export CSV</button>
    </div>
    <div id="materials-result" class="solar-result">${resultHtml || ""}</div>
  </form>`;
}

export function fallField(value) {
  const opt = (id, label) => `<option value="${id}"${value === id ? " selected" : ""}>${label}</option>`;
  return `<label class="insp-field span2">Fall<select data-field="fall">${opt("north", "North")}${opt("south", "South")}${opt("east", "East")}${opt("west", "West")}</select></label>`;
}

export function mountField(value) {
  const opt = (id, label) => `<option value="${id}"${value === id ? " selected" : ""}>${label}</option>`;
  return `<label class="insp-field span2">Mount<select data-field="mount">${opt("ground", "Ground")}${opt("deck", "Deck")}${opt("flat", "Flat area")}</select></label>`;
}

export function inspField(name, label, value, span) {
  return `<label class="insp-field${span ? " span2" : ""}">${label}<input data-field="${name}" inputmode="decimal" autocomplete="off" value="${escapeHtml(value)}" /></label>`;
}

export function nameField(value) {
  return `<label class="insp-field span2">Name<input data-field="name" maxlength="32" autocomplete="off" value="${escapeHtml(value)}" /></label>`;
}

export function colourField(name, label, value) {
  return `<label class="insp-field">${label}<input data-field="${name}" maxlength="7" autocomplete="off" spellcheck="false" placeholder="none" value="${escapeHtml(value)}" /></label>`;
}

export function coverField(value) {
  const current = COVERINGS.includes(value) ? value : "timber";
  const opt = (id, label) => `<option value="${id}"${current === id ? " selected" : ""}>${label}</option>`;
  return `<label class="insp-field span2">Floor<select data-field="cover">${COVERINGS.map((id) => opt(id, COVER_INFO[id].label)).join("")}</select></label>`;
}

export function menuHtml(state, obj, splitT) {
  const sel = state.selection;
  if (!sel || !obj) return "";
  const rows = [];
  const act = (id, label, extra = "") => rows.push(`<button type="button" role="menuitem" data-act="${id}" ${extra}>${label}</button>`);
  const sep = () => rows.push(`<div class="ctx-sep"></div>`);
  const heading = (t) => rows.push(`<div class="ctx-label">${t}</div>`);
  if (sel.kind === "furniture") {
    heading("Nudge 0.10 m");
    rows.push(`<div class="ctx-nudge">
      <button type="button" data-act="nudge" data-x="-1" data-z="0">Left</button>
      <button type="button" data-act="nudge" data-x="1" data-z="0">Right</button>
      <button type="button" data-act="nudge" data-x="0" data-z="1">Up</button>
      <button type="button" data-act="nudge" data-x="0" data-z="-1">Down</button>
    </div>`);
    sep();
    if (obj.type !== "tank" && obj.type !== "plant") {
      act("rot90", "Rotate 90°");
      act("rot45", "Rotate 45°");
      act("turn", "Turn around");
      act("mirror", "Mirror");
      act("swap", "Swap width and depth");
      sep();
      act("align", "Align to nearest wall");
    }
    if (obj.type === "tank") act("realign", "Realign to wall");
    act("dup", "Duplicate");
    if (obj.type !== "tank") act("center", "Center in room");
    if (obj.type !== "tank") act("reset", "Reset size");
    act("lock", obj.locked ? "Unlock" : "Lock position");
    act("hide", "Hide");
    sep();
    heading("Change to");
    for (const cat of FURN_CATS) {
      const ids = Object.keys(FURN).filter((id) => FURN[id].category === cat.id && id !== obj.type);
      if (!ids.length) continue;
      heading(cat.label);
      for (const id of ids) act("retype", FURN[id].label, `data-type="${id}"`);
    }
    sep();
    act("del", "Delete", `class="danger"`);
  } else if (sel.kind === "wall") {
    act("split-half", "Split in half");
    if (splitT != null && Math.abs(splitT - 0.5) > 0.08) act("split-here", "Split here");
    act("straighten", "Straighten to axis");
    sep();
    act("add-door", "Add door");
    act("add-window", "Add window");
    sep();
    act("del", "Delete wall", `class="danger"`);
  } else if (sel.kind === "opening") {
    act("center-op", "Center on wall");
    act("widen", "Fit wall width");
    act(obj.type === "door" ? "to-window" : "to-door", obj.type === "door" ? "Make window" : "Make door");
    sep();
    act("del", "Delete", `class="danger"`);
  } else if (sel.kind === "room") {
    act("plants-hide", "Hide plants in this room");
    act("plants-show", "Show plants in this room");
    act("rename", "Rename");
  } else if (sel.kind === "deck") {
    act("veranda", obj.kind === "veranda" ? "Make deck" : "Make veranda");
    sep();
    act("del", "Delete", `class="danger"`);
  } else if (sel.kind === "floor") {
    act("rot90", "Rotate 90°");
    act("dup", "Duplicate");
    sep();
    act("del", "Delete", `class="danger"`);
  } else if (sel.kind === "steps") {
    act("rot90", "Rotate 90°");
    sep();
    act("del", "Delete", `class="danger"`);
  } else if (sel.kind === "stump") {
    act("del", "Delete stump", `class="danger"`);
  } else if (sel.kind === "ground") {
    act("del", "Delete section", `class="danger"`);
  } else if (sel.kind === "fitting" || sel.kind === "cable" || sel.kind === "fixture" || sel.kind === "pipe") {
    act("del", "Delete", `class="danger"`);
  } else if (sel.kind === "equipment") {
    if (obj.kind === "array") {
      act("mount-ground", "Ground mount");
      act("mount-deck", "Deck mount");
      act("mount-flat", "Flat area");
      sep();
    }
    act("del", "Delete", `class="danger"`);
  }
  return rows.join("");
}

export function kickerFor(sel, obj) {
  if (!sel || !obj) return "";
  if (sel.kind === "wall") return "Wall";
  if (sel.kind === "opening") return obj.type === "window" ? "Window" : "Door";
  if (sel.kind === "room") return "Room";
  if (sel.kind === "deck") return obj.kind === "veranda" ? "Veranda" : "Deck";
  if (sel.kind === "floor") return "Floor slab";
  if (sel.kind === "steps") return "Steps";
  if (sel.kind === "stump") return "Stump";
  if (sel.kind === "ground") return "Ground section";
  if (sel.kind === "equipment") return EQUIP[obj.kind]?.label || "Equipment";
  if (sel.kind === "fitting") return FITTING[obj.kind]?.label || "Fitting";
  if (sel.kind === "cable") return CABLE[obj.type]?.label || "Cable";
  if (sel.kind === "fixture") return FIXTURE[obj.kind]?.label || "Fixture";
  if (sel.kind === "pipe") return PIPE[obj.type]?.label || "Pipe";
  if (sel.kind === "mep") return NODE[obj.kind]?.label || "MEP";
  const type = obj.type === "tank" ? "Blue-tongue" : FURN[obj.type]?.label || furnLabel(obj);
  return obj.locked ? `${type} · Locked` : type;
}

export function roomAreaText(room) {
  return fmtArea(internalArea(room));
}

function gaugeHtml(id, label, gauge) {
  const pct = Math.max(0, Math.min(100, Number(gauge?.pct) || 0));
  const tone = pct > 100 ? "over" : pct > 80 ? "warn" : "ok";
  return `<div class="mep-gauge" data-gauge="${id}">
      <div class="mep-gauge-top"><span>${escapeHtml(label)}</span><strong>${escapeHtml(String(gauge.used))} / ${escapeHtml(String(gauge.max))}</strong></div>
      <div class="mep-gauge-bar" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="${escapeHtml(label)}"><span class="${tone}" style="width:${pct}%"></span></div>
    </div>`;
}

export function mepResultHtml(plan) {
  const caps = capacity(plan);
  const notes = advisors(plan);
  const advisor = notes.length
    ? notes
        .slice(0, 8)
        .map((note) => `<button type="button" class="mep-advisor ${note.severity}" data-advisor="${escapeHtml(note.code)}">${escapeHtml(note.text)}</button>`)
        .join("")
    : `<p class="solar-note">No advisor warnings on this plan.</p>`;
  return `<div id="mep-gauges">
      ${gaugeHtml("msb", "Main switchboard 63 A", caps.msb)}
      ${gaugeHtml("poe", "PoE+ switch 180 W", caps.poe)}
      ${gaugeHtml("water", "Water / DWV fixtures", caps.water)}
      ${gaugeHtml("hvac", "HVAC airflow 420 L/s", caps.hvac)}
    </div>
    <div id="mep-advisors" class="mep-advisors">${advisor}</div>
    <p class="solar-note">${escapeHtml(MEP_NOTE)}</p>`;
}

export function roomMepHtml(plan, room) {
  const info = roomMep(plan, room);
  if (!info) return "";
  const stamps = STAMPS.map(
    (id) => `<button type="button" class="chip${info.stamp === id ? " active" : ""}" data-stamp="${id}">${escapeHtml(STAMP_INFO[id].label)}</button>`,
  ).join("");
  return `<div class="mep-room">
      <p class="insp-read">Circuits ${escapeHtml(info.circuits.join(", ") || "none")}</p>
      <p class="insp-read">Data drops ${info.data} · Air ${info.airflow} L/s${info.exhaust ? " · exhaust" : ""}</p>
      <p class="insp-read">Plumbing ${escapeHtml(info.plumbing.join(", ") || "none")}</p>
      <div class="chips">${stamps}</div>
    </div>`;
}

export function mepFormHtml(plan, lens, showLabels) {
  const active = normalizeLens(lens);
  const lenses = LENSES.map((id) => {
    const info = LENS_INFO[id];
    return `<button type="button" class="chip${active === id ? " active" : ""}" data-lens="${id}">${escapeHtml(info.hint)}</button>`;
  }).join("");
  const stamps = STAMPS.map((id) => `<button type="button" class="chip" data-stamp="${id}">${escapeHtml(STAMP_INFO[id].label)}</button>`).join("");
  return `<form class="pop-form" id="mep-form" autocomplete="off">
    <p class="pop-title">MEP utilities</p>
    <p class="solar-note">Lenses dim the architecture so flow paths, headends, and room outlets stand out. Keys 1–5 switch lenses when you are not typing.</p>
    <div class="chips">${lenses}</div>
    <label class="keep"><input type="checkbox" name="showLabels"${showLabels === false ? "" : " checked"} /> Flow and sizing labels</label>
    <p class="solar-note">Select a room, then stamp it. Route rebuilds trunk-and-branch runs from the headends.</p>
    <div class="chips">${stamps}</div>
    <div class="solar-actions">
      <button type="button" data-mep="stamp">Stamp selected room</button>
      <button type="button" data-mep="route">Auto-route services</button>
      <button type="button" data-mep="wet">Mark selected wall wet</button>
    </div>
    <div id="mep-result" class="solar-result">${mepResultHtml(plan)}</div>
  </form>`;
}

export function terrainPanelHtml(state) {
  const brush = state.terrainBrush || { radius: 1.5, step: 0.25, target: null };
  const tool = state.tool;
  const waterOn = Number.isFinite(Number(state.site?.water));
  const water = waterOn ? Number(state.site.water) : -0.8;
  const hover = state.terrainHover;
  const elev = hover && Number.isFinite(hover.y) ? `${hover.y.toFixed(2)} m` : "—";
  const wand = (state.terrainWand || []).length;
  const tools = [
    ["raise", "Raise"],
    ["lower", "Lower"],
    ["level", "Level"],
    ["smooth", "Smooth"],
    ["ramp", "Ramp"],
    ["wand", "Wand"],
  ]
    .map(
      ([id, label]) =>
        `<button type="button" class="terrain-tool${tool === id ? " active" : ""}" data-terrain-tool="${id}" aria-pressed="${tool === id ? "true" : "false"}">${label}</button>`,
    )
    .join("");
  const steps = [0.1, 0.25, 0.5, 1]
    .map(
      (n) =>
        `<button type="button" class="terrain-chip${Math.abs(brush.step - n) < 1e-6 ? " active" : ""}" data-terrain-step="${n}">${n.toFixed(2)} m</button>`,
    )
    .join("");
  const target = brush.target == null || brush.target === "" ? "" : Number(brush.target).toFixed(2);
  return `<div class="terrain-head">
      <strong>Terrain</strong>
      <button type="button" class="pop-close" id="terrain-close" aria-label="Close terrain">×</button>
    </div>
    <p class="terrain-readout" id="terrain-readout">Ground ${escapeHtml(elev)}</p>
    <div class="terrain-tools" role="toolbar" aria-label="Terrain tools">${tools}</div>
    <label class="terrain-field">Brush radius
      <input id="terrain-radius" type="range" min="0.5" max="4" step="0.25" value="${brush.radius}" />
      <span id="terrain-radius-val">${Number(brush.radius).toFixed(2)} m</span>
    </label>
    <div class="terrain-steps" role="group" aria-label="Step height">${steps}</div>
    <label class="terrain-field">Level target (m)
      <input id="terrain-target" inputmode="decimal" autocomplete="off" placeholder="Start height" value="${escapeHtml(target)}" />
    </label>
    <label class="terrain-field keep"><input id="terrain-water" type="checkbox"${waterOn ? " checked" : ""} /> Water table</label>
    <label class="terrain-field">Water elevation (m)
      <input id="terrain-water-h" inputmode="decimal" autocomplete="off" value="${water.toFixed(2)}" ${waterOn ? "" : "disabled"} />
    </label>
    <div class="terrain-wand" ${tool === "wand" ? "" : "hidden"}>
      <p class="terrain-note">${wand ? `${wand} cells selected` : "Click a height to select matching ground."}</p>
      <div class="terrain-wand-acts">
        <button type="button" data-wand-act="raise">Raise</button>
        <button type="button" data-wand-act="lower">Lower</button>
        <button type="button" data-wand-act="level">Level</button>
        <button type="button" data-wand-act="smooth">Smooth</button>
        <button type="button" data-wand-act="clear">Clear</button>
      </div>
    </div>
    <div class="terrain-map">
      <button type="button" id="terrain-map">Import from map</button>
      ${
        state.site?.geo
          ? `<p class="terrain-note">${escapeHtml(state.site.geo.attribution || "Imported map site")}</p>
      <label class="terrain-field keep"><input id="site-elev" type="checkbox"${state.showSiteElevation === false ? "" : " checked"} /> Elevation</label>
      <label class="terrain-field keep"><input id="site-overlay" type="checkbox"${state.showSiteOverlay === false ? "" : " checked"} /> Aerial overlay</label>
      <label class="terrain-field keep"><input id="site-bounds" type="checkbox"${state.showSiteBoundaries === false ? "" : " checked"} /> Lot boundaries</label>
      <label class="terrain-field keep"><input id="site-roads" type="checkbox"${state.showSiteRoads === false ? "" : " checked"} /> Roadways</label>
      <label class="terrain-field">Overlay opacity
        <input id="site-overlay-opacity" type="range" min="0" max="1" step="0.05" value="${Number(state.site.overlay?.opacity ?? 0.72)}" ${state.site.overlay ? "" : "disabled"} />
      </label>`
          : ""
      }
    </div>
    <div class="terrain-foot">
      <button type="button" id="terrain-place">Move / Place House</button>
      <button type="button" id="terrain-reset">Reset terrain</button>
    </div>`;
}

export function galleryHtml(filter = {}, pick = "queenslander", opts = {}) {
  const items = filterGallery(filter);
  const styles = [`<option value="">All styles</option>`, ...GALLERY_STYLES.map(([id, label]) => `<option value="${id}"${filter.style === id ? " selected" : ""}>${label}</option>`)].join("");
  const cards = items
    .map((item) => {
      const on = item.id === pick ? " active" : "";
      return `<button type="button" class="template-card${on}" data-template-id="${item.id}">
        <canvas class="template-thumb" data-thumb="${item.id}" width="180" height="120" aria-hidden="true"></canvas>
        <strong>${escapeHtml(item.name)}</strong>
        <span>${escapeHtml(item.detail)}</span>
      </button>`;
    })
    .join("");
  const foundation = opts.foundation || "stumps";
  return `<div class="templates-card">
    <div class="templates-head">
      <strong>House Templates</strong>
      <button type="button" class="pop-close" id="templates-close" aria-label="Close templates">×</button>
    </div>
    <div class="templates-filters">
      <label>Search<input id="template-search" type="search" value="${escapeHtml(filter.search || "")}" /></label>
      <label>Style<select id="template-style">${styles}</select></label>
      <label>Beds<select id="template-beds"><option value="">Any</option>${[0, 1, 2, 3, 4].map((n) => `<option value="${n}"${String(filter.beds) === String(n) ? " selected" : ""}>${n}</option>`).join("")}</select></label>
      <label>Baths<select id="template-baths"><option value="">Any</option>${[1, 2, 3].map((n) => `<option value="${n}"${String(filter.baths) === String(n) ? " selected" : ""}>${n}</option>`).join("")}</select></label>
      <label>Area<select id="template-area"><option value="">Any</option><option value="small"${filter.area === "small" ? " selected" : ""}>Up to 90 m²</option><option value="medium"${filter.area === "medium" ? " selected" : ""}>90–160 m²</option><option value="large"${filter.area === "large" ? " selected" : ""}>Over 160 m²</option></select></label>
    </div>
    <div class="templates-grid" id="templates-grid">${cards || `<p class="wizard-note">No templates match those filters.</p>`}</div>
    <div class="templates-place">
      <label>Foundation<select id="template-foundation">${FOUNDATION_LABELS.map(([id, label]) => `<option value="${id}"${foundation === id ? " selected" : ""}>${label}</option>`).join("")}</select></label>
      <label>Clearance m<input id="template-clearance" type="number" min="0" max="3" step="0.05" value="${Number(opts.clearance ?? 0.45)}" /></label>
      <button type="button" class="chip" id="template-rotate">Rotate 90°</button>
      <span id="template-turns">Rotation ${(Number(opts.turns) || 0) * 90}°</span>
      <button type="button" class="chip" id="template-place-terrain">Place on Current Terrain</button>
      <button type="button" class="chip" id="template-place-blank">New Blank Site</button>
    </div>
  </div>`;
}

export function placePanelHtml(state, readout) {
  const r = readout || { x: 0, z: 0, floorY: 0, minStump: 0, maxStump: 0, stumps: 0, clearance: 0.45 };
  const auto = state.site?.autoSeat !== false;
  const deg = Number(state.placeAngleDeg) || 0;
  return `<div class="terrain-head">
      <strong>Move / Place House</strong>
      <button type="button" class="pop-close" id="place-close" aria-label="Close place house">×</button>
    </div>
    <p class="terrain-readout" id="place-readout">X ${r.x.toFixed(2)} · Z ${r.z.toFixed(2)} · floor ${r.floorY.toFixed(2)} m · stumps ${r.minStump.toFixed(2)}–${r.maxStump.toFixed(2)} m</p>
    <div class="terrain-tools" role="toolbar" aria-label="Rotate house">
      <button type="button" class="terrain-tool" data-place-rot="-90">−90°</button>
      <button type="button" class="terrain-tool" data-place-rot="-15">−15°</button>
      <button type="button" class="terrain-tool" data-place-rot="15">+15°</button>
      <button type="button" class="terrain-tool" data-place-rot="90">+90°</button>
    </div>
    <label class="terrain-field">X (m)
      <input id="place-x" inputmode="decimal" autocomplete="off" value="${r.x.toFixed(2)}" />
    </label>
    <label class="terrain-field">Z (m)
      <input id="place-z" inputmode="decimal" autocomplete="off" value="${r.z.toFixed(2)}" />
    </label>
    <label class="terrain-field">Angle (°)
      <input id="place-angle" inputmode="decimal" autocomplete="off" value="${deg.toFixed(1)}" />
    </label>
    <label class="terrain-field">Floor elevation (m)
      <input id="place-floor" inputmode="decimal" autocomplete="off" value="${r.floorY.toFixed(2)}" ${auto ? "disabled" : ""} />
    </label>
    <label class="terrain-field keep"><input id="place-autoseat" type="checkbox"${auto ? " checked" : ""} /> Auto-seat height</label>
    <p class="wizard-label">Foundation</p>
    <div class="chips" id="place-foundation">
      ${["stumps", "piers", "slab", "skids"].map((id) => `<button type="button" class="chip${(state.site?.foundation || "stumps") === id ? " active" : ""}" data-place-foundation="${id}">${id[0].toUpperCase() + id.slice(1)}</button>`).join("")}
    </div>
    <label class="terrain-field">Clearance (m)
      <input id="place-clearance" inputmode="decimal" autocomplete="off" value="${Number(state.site?.clearance ?? 0.45).toFixed(2)}" />
    </label>
    <div class="terrain-foot">
      <button type="button" id="place-seat">Seat on terrain</button>
    </div>`;
}
