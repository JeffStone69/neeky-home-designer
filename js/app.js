import { basementForPlan, cloneBasement, fitBasement, placeStair } from "./basement.js";
import {
  addBunkerFeature,
  addBunkerOpening,
  addBunkerWall,
  bunkerTakeoff,
  cloneBunker,
  defaultBunker,
} from "./bunker.js";
import { SNAP, SNAP_FINE, STORAGE_BACKUP_KEY, STORAGE_KEY } from "./constants.js";
import { fittingMountH } from "./au-standards.js";
import { FITTING, cableSnapPoint, cableType } from "./electrical.js";
import { FIXTURE, pipeType } from "./plumbing.js";
import {
  LENS_INFO,
  NODE,
  applyRouteToPlan,
  applyStampToPlan,
  cloneMep,
  normalizeLens,
  snapToWetWall,
} from "./mep.js";
import { createCommands } from "./commands.js";
import { normalizeDeck, normalizeFloor, pointInFloor } from "./elements.js";
import { FURN, cloneFurn, ensurePlants, furnLabel, furnMatches, moveFurniture, placeDefaultFurniture, placeFurniture, setFurnitureDim } from "./furniture.js";
import { PRESETS, familyPlan, generateBuilding, generateFromSpec, parseBrief, validateGeneratedPlan } from "./generate.js";
import {
  assignLabels,
  axisAlign,
  bounds,
  clamp,
  clampOpening,
  computeRooms,
  dist,
  fmt,
  fmtArea,
  grossFloorArea,
  internalArea,
  joinPoint,
  labelsFromRooms,
  nearestWall,
  normalizePlan,
  pointInPoly,
  snapPt,
  wallLen,
} from "./geom.js";
import { MATERIALS_CSV_NAME, MATERIALS_JSON_NAME, materialsBillCsv, materialsBillJson } from "./export-materials.js";
import { houseGlb } from "./export-gltf.js";
import { downloadBlob, downloadText, exportSheet, readPlanText } from "./io.js";
import { createPlan2D } from "./plan2d.js";
import { extrudeHint } from "./extrude.js";
import { objectBy, pickHit, selectedObj } from "./pick.js";
import {
  LAYER_INFO,
  cycleLayerMode,
  matchingPreset,
  normalizeLayers,
  presetLayers,
} from "./layers3d.js";
import { PLANE_INFO, normalizePlane, selectionOnPlane, toolPlane } from "./planes.js";
import {
  applianceRowHtml,
  escapeHtml,
  colourField,
  fallField,
  inspField,
  inspectorHtml,
  kickerFor,
  menuHtml,
  mountField,
  coverField,
  nameField,
  paletteHtml,
  roomAreaText,
  popoverChrome,
  ICONS,
  shellHtml,
  electricalFormHtml,
  electricalResultHtml,
  plumbingFormHtml,
  mepFormHtml,
  mepResultHtml,
  roomMepHtml,
  basementFormHtml,
  basementResultHtml,
  bunkerFormHtml,
  bunkerResultHtml,
  materialsFormHtml,
  materialsResultHtml,
  roofFormHtml,
  roofResultHtml,
  solarFormHtml,
  solarResultHtml,
  statusBarHtml,
  terrainPanelHtml,
  placePanelHtml,
  galleryHtml,
  viewHint,
  sunFormHtml,
  sunResultHtml,
  wizardHtml,
} from "./panels.js";
import { cloneInsulation } from "./insulation.js";
import { cloneMaterials, takeoff } from "./materials.js";
import { normalizeCover, roomCover } from "./finish.js";
import { DEFAULT_COATS, faceLabels, normalizeColour, setWallFace, wallFacePaint } from "./paint.js";
import { fitWarnings } from "./warnings.js";
import {
  EQUIP,
  MOUNTS,
  TINY_HOME_APPLIANCES,
  quotePower,
  clonePower,
  formatNum,
  powerInspectorText,
  powerStatusLine,
  sizePower,
  tinyHomePower,
} from "./power.js";
import { cloneRoof, roofFitCount, roofModel } from "./roof.js";
import { cloneSite, defaultSite, ensureTerrain, groundHeight, normalizeSite, postsForFoundation, seatTerrainUnderPlan, stampStumpHeights, uphillSide } from "./site.js";
import { applyGalleryPlacement, buildGalleryPlan, syncGalleryPick } from "./gallery.js";
import { createMapImport, mapImportHtml } from "./map-ui.js";
import {
  applyPlacement,
  assemblyPivot,
  cloneAssembly,
  ensureWorldTerrain,
  placementReadout,
  restoreAssembly,
  rotateHandle,
  seatFoundation,
} from "./place.js";
import { DEFAULT_WATER, floodSelect, hasTerrain, hypoColour, isTerrainTool, terrainRange } from "./terrain.js";
import { importTerrainFile, rasterizeImport } from "./terrain-import.js";
import {
  applyImportToDraft,
  applyMapImportToDraft,
  buildWizardPlan,
  defaultWizardDraft,
  siteFromGenerate,
  withPreservedSite,
  WIZARD_PRESETS,
} from "./wizard.js";
import { cloneSun, sunPosition } from "./sun.js";
import { serializePlan } from "./schema.js";
import { hilltopOffGridPlan, servicesDemoPlan } from "./templates.js";
import { applySnapshot, checkpoint, createPersist, createState, keepUnreadableAutosave, readAutosave, snapshot } from "./store.js";
import { mountSplash, shouldShowSplash, splashAssetUrls } from "./splash.js";

const DIM_ORDER = ["centreline", "inside", "outside"];
const DIM_LABEL = { centreline: "Centreline", inside: "Inside", outside: "Outside" };

export function mount(root) {
  if (!root) return () => {};
  root.innerHTML = shellHtml();
  const mapHost = root.querySelector("#map-import");
  if (mapHost) mapHost.outerHTML = mapImportHtml();
  const $ = (sel) => root.querySelector(sel);
  const canvas2d = $("#plan-canvas");
  const canvas3d = $("#view-canvas");
  const canvasExtrude = $("#plan-extrude-canvas");
  const status = $("#status");
  const pop = $("#popover");
  const appEl = root.querySelector(".app");
  $("#furn-browse").innerHTML = paletteHtml();
  let furnCat = "all";
  const filterFurnPalette = () => {
    const query = $("#furn-search")?.value || "";
    root.querySelectorAll("[data-furn]").forEach((btn) => {
      btn.hidden = !furnMatches(btn.dataset.furn, query, furnCat);
    });
    root.querySelectorAll("[data-furn-cat]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.furnCat === furnCat);
    });
  };

  const state = createState();
  const persist = createPersist(() => state);
  const mapImport = createMapImport(root, {
    onImport(result) {
      if (mapTarget === "wizard" && wizardDraft) {
        wizardDraft = applyMapImportToDraft(wizardDraft, result);
        renderWizard();
        return;
      }
      commands.edit(() => {
        state.site = normalizeSite({
          ...(state.site || defaultSite()),
          grade: 0,
          terrain: result.terrain,
          geo: result.geo,
          features: result.features,
          overlay: result.overlay,
        });
        seatTerrainUnderPlan(state);
        return true;
      });
      const panel = $("#terrain-panel");
      if (panel) panel.dataset.ready = "";
      if (result.warning) flash(result.warning);
      else flash("Map site imported.");
    },
  });
  function openMapImport(target) {
    mapTarget = target;
    mapImport.open();
  }
  let splash = null;
  let wizardDraft = null;
  let galleryFilter = { style: "", beds: "", baths: "", area: "", search: "" };
  let galleryPick = "queenslander";
  let galleryOpts = { foundation: "stumps", clearance: 0.45, turns: 0 };
  let galleryFromWizard = false;
  let view3d = null;
  let topViewWanted = false;
  let planExtrudeView = null;
  let planExtrudeGen = 0;
  let wizardPreview = null;
  let wizardCam = null;
  let wizardPreviewGen = 0;
  let dragging = null;
  let mapTarget = "terrain";
  let inspectorSig = "";
  let flashTimer = 0;
  let toastTimer = 0;
  let alive = true;

  function refreshRooms() {
    state.rooms = assignLabels(computeRooms(state.walls), state.labels);
    state.labels = labelsFromRooms(state.rooms);
  }

  function commit() {
    const norm = normalizePlan(state);
    state.walls = norm.walls;
    state.openings = norm.openings;
    state.pins = norm.pins;
    state.rooms = norm.rooms;
    state.labels = norm.labels;
    if (state.site) {
      if (state.placeMode || state.terrainMode) seatFoundation(state, { anchorTerrain: state.placeMode });
      else state.stumps = stampStumpHeights(state.stumps, state.site, state);
    }
    persist.release();
    persist.persist();
    render();
  }

  function brushOpts(extra = {}) {
    const brush = state.terrainBrush || { radius: 1.5, step: 0.25, target: null };
    const target = brush.target == null || brush.target === "" ? undefined : Number(brush.target);
    return { radius: brush.radius, step: brush.step, target: Number.isFinite(target) ? target : undefined, ...extra };
  }

  function liveTerrain() {
    if (state.site) seatFoundation(state, { anchorTerrain: false });
    render();
  }

  function hoverTerrain(world) {
    const x = world[0];
    const z = world[1];
    state.terrainHover = { x, z, y: groundHeight(x, z, state) };
    const readout = $("#terrain-readout");
    if (readout) readout.textContent = `Ground ${state.terrainHover.y.toFixed(2)} m`;
    plan2d.draw();
    view3d?.setTerrainHover(state);
  }

  function beginTerrainStroke(world) {
    const x = world[0];
    const z = world[1];
    hoverTerrain(world);
    if (state.tool === "wand") {
      if (!hasTerrain(state.site)) {
        checkpoint(state);
        if (!state.site) state.site = defaultSite();
        state.site = { ...state.site, terrain: ensureTerrain(state) };
        commit();
      }
      state.terrainWand = floodSelect(state.site.terrain, x, z);
      const panel = $("#terrain-panel");
      if (panel) panel.dataset.ready = "";
      render();
      return;
    }
    checkpoint(state);
    dragging = { type: "terrain", x, z, moved: false, target: groundHeight(x, z, state) };
    if (state.tool === "ramp") {
      state.terrainRamp = { a: [x, z], b: [x, z], h0: groundHeight(x, z, state) };
      render();
      return;
    }
    const opts = brushOpts();
    if (state.tool === "level" && opts.target == null) opts.target = dragging.target;
    commands.sculptBrush(state.tool, x, z, opts);
    liveTerrain();
  }

  function moveTerrainStroke(world) {
    if (!dragging || dragging.type !== "terrain") return;
    dragging.moved = true;
    const x = world[0];
    const z = world[1];
    if (state.tool === "ramp" && state.terrainRamp) {
      state.terrainRamp = { ...state.terrainRamp, b: [x, z] };
      plan2d.draw();
      return;
    }
    const opts = brushOpts({ step: (state.terrainBrush?.step || 0.25) * 0.45 });
    if (state.tool === "level" && opts.target == null) opts.target = dragging.target;
    commands.sculptBrush(state.tool, x, z, opts);
    liveTerrain();
  }

  function endTerrainStroke() {
    const stroke = dragging;
    dragging = null;
    if (state.tool === "ramp" && state.terrainRamp) {
      const { a, b, h0 } = state.terrainRamp;
      const h1 = groundHeight(b[0], b[1], state);
      commands.sculptRamp(a, b, { ...brushOpts(), h0, h1, width: (state.terrainBrush?.radius || 1.5) * 2 });
      state.terrainRamp = null;
    }
    if (stroke) commit();
    else render();
  }

  function setTerrainMode(on) {
    state.terrainMode = Boolean(on);
    if (state.terrainMode) state.placeMode = false;
    state.terrainWand = [];
    state.terrainRamp = null;
    state.terrainHover = null;
    const panel = $("#terrain-panel");
    if (panel) panel.dataset.ready = "";
    const placePanel = $("#place-panel");
    if (placePanel) placePanel.dataset.ready = "";
    if (state.terrainMode) setTool("raise");
    else setTool("select");
  }

  function setPlaceMode(on) {
    state.placeMode = Boolean(on);
    if (state.placeMode) {
      state.terrainMode = false;
      state.terrainWand = [];
      state.terrainRamp = null;
      state.placeAngleDeg = 0;
      if (!state.site) state.site = defaultSite();
      const before = JSON.stringify({
        site: state.site,
        heights: (state.stumps || []).map((s) => s.height),
        steps: (state.steps || []).map((s) => s.count),
      });
      checkpoint(state);
      ensureWorldTerrain(state);
      seatFoundation(state, { anchorTerrain: true });
      const after = JSON.stringify({
        site: state.site,
        heights: (state.stumps || []).map((s) => s.height),
        steps: (state.steps || []).map((s) => s.count),
      });
      if (before !== after) commit();
      else state.past.pop();
    }
    const panel = $("#place-panel");
    if (panel) panel.dataset.ready = "";
    const terrainPanel = $("#terrain-panel");
    if (terrainPanel) terrainPanel.dataset.ready = "";
    setTool("select");
  }

  function livePlace() {
    if (state.site) seatFoundation(state, { anchorTerrain: true });
    refreshRooms();
    render();
  }

  function beginPlaceDrag(world) {
    const handle = rotateHandle(state);
    const distHandle = Math.hypot(world[0] - handle[0], world[1] - handle[1]);
    checkpoint(state);
    if (!state.site) state.site = defaultSite();
    ensureWorldTerrain(state);
    dragging = {
      type: distHandle <= 0.7 ? "place-rotate" : "place-move",
      x: world[0],
      z: world[1],
      snap: cloneAssembly(state),
      pivot: assemblyPivot(state),
      moved: false,
    };
  }

  function movePlaceDrag(world) {
    if (!dragging || (dragging.type !== "place-move" && dragging.type !== "place-rotate")) return;
    restoreAssembly(state, dragging.snap);
    if (dragging.type === "place-move") {
      applyPlacement(state, { dx: world[0] - dragging.x, dz: world[1] - dragging.z });
    } else {
      const a0 = Math.atan2(dragging.z - dragging.pivot[1], dragging.x - dragging.pivot[0]);
      const a1 = Math.atan2(world[1] - dragging.pivot[1], world[0] - dragging.pivot[0]);
      applyPlacement(state, { angle: a1 - a0, pivot: dragging.pivot });
    }
    dragging.moved = true;
    livePlace();
  }

  function endPlaceDrag() {
    const stroke = dragging;
    dragging = null;
    if (stroke?.moved) commit();
    else {
      state.past.pop();
      render();
    }
  }

  function nudgePlace({ dx = 0, dz = 0, angleDeg = 0, x = null, z = null, floorY = null, autoSeat = null }) {
    checkpoint(state);
    if (!state.site) state.site = defaultSite();
    ensureWorldTerrain(state);
    if (autoSeat != null) {
      if (autoSeat) {
        const next = { ...state.site };
        delete next.autoSeat;
        state.site = next;
      } else {
        state.site = { ...state.site, autoSeat: false };
      }
    }
    if (floorY != null && Number.isFinite(floorY)) {
      state.site = { ...state.site, autoSeat: false, floorY };
    }
    const pivot = assemblyPivot(state);
    const moveX = x != null ? x - pivot[0] : dx;
    const moveZ = z != null ? z - pivot[1] : dz;
    if (moveX || moveZ || angleDeg) {
      applyPlacement(state, { dx: moveX, dz: moveZ, angle: (angleDeg * Math.PI) / 180 });
      if (angleDeg) state.placeAngleDeg = (Number(state.placeAngleDeg) || 0) + angleDeg;
    } else {
      seatFoundation(state, { anchorTerrain: true });
    }
    commit();
  }

  function syncPlacePanel() {
    const panel = $("#place-panel");
    if (!panel) return;
    if (!state.placeMode) {
      panel.hidden = true;
      panel.innerHTML = "";
      panel.dataset.ready = "";
      return;
    }
    panel.hidden = false;
    const readout = placementReadout(state);
    if (panel.dataset.ready !== "1") {
      panel.innerHTML = placePanelHtml(state, readout);
      panel.dataset.ready = "1";
      return;
    }
    const line = panel.querySelector("#place-readout");
    if (line) {
      line.textContent = `X ${readout.x.toFixed(2)} · Z ${readout.z.toFixed(2)} · floor ${readout.floorY.toFixed(2)} m · stumps ${readout.minStump.toFixed(2)}–${readout.maxStump.toFixed(2)} m`;
    }
    const setVal = (id, value) => {
      const input = panel.querySelector(id);
      if (input && document.activeElement !== input) input.value = value;
    };
    setVal("#place-x", readout.x.toFixed(2));
    setVal("#place-z", readout.z.toFixed(2));
    setVal("#place-angle", (Number(state.placeAngleDeg) || 0).toFixed(1));
    setVal("#place-floor", readout.floorY.toFixed(2));
    const auto = panel.querySelector("#place-autoseat");
    if (auto) auto.checked = state.site?.autoSeat !== false;
    const floor = panel.querySelector("#place-floor");
    if (floor) floor.disabled = state.site?.autoSeat !== false;
  }

  function syncTerrainPanel() {
    const panel = $("#terrain-panel");
    if (!panel) return;
    if (!state.terrainMode) {
      panel.hidden = true;
      panel.innerHTML = "";
      panel.dataset.ready = "";
      return;
    }
    panel.hidden = false;
    if (panel.dataset.ready !== "1" || panel.dataset.tool !== state.tool) {
      panel.innerHTML = terrainPanelHtml(state);
      panel.dataset.ready = "1";
      panel.dataset.tool = state.tool;
    } else {
      panel.querySelectorAll("[data-terrain-tool]").forEach((btn) => {
        const on = btn.dataset.terrainTool === state.tool;
        btn.classList.toggle("active", on);
        btn.setAttribute("aria-pressed", on ? "true" : "false");
      });
      const readout = panel.querySelector("#terrain-readout");
      if (readout && state.terrainHover) readout.textContent = `Ground ${state.terrainHover.y.toFixed(2)} m`;
    }
  }

  function flash(msg) {
    state.note = msg;
    updateStatus();
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      state.note = "";
      updateStatus();
    }, 2200);
  }

  function showError(msg, opts = {}) {
    const el = $("#toast");
    el.hidden = false;
    el.textContent = msg;
    clearTimeout(toastTimer);
    if (!opts.sticky) {
      toastTimer = setTimeout(() => {
        el.hidden = true;
      }, 6500);
    }
  }

  function saveNow() {
    persist.release();
    persist.persistNow();
  }

  const commands = createCommands(state, {
    checkpoint: () => checkpoint(state),
    commit,
    render: () => render(),
    refreshRooms,
    flash,
    markInspectorDirty() {
      inspectorSig = "";
    },
  });

  function coarse() {
    return window.matchMedia?.("(pointer: coarse)")?.matches;
  }

  function viewBox() {
    return { width: canvas2d.clientWidth, height: canvas2d.clientHeight, coarse: coarse() };
  }

  function pick(world, screen) {
    return pickHit(state, world, screen, viewBox());
  }

  function loadPlan(plan, pushHistory, opts = {}) {
    if (pushHistory) checkpoint(state);
    const norm = normalizePlan({
      walls: plan.walls || [],
      openings: plan.openings || [],
      labels: plan.labels || [],
      pins: plan.pins || [],
      furniture: plan.furniture || [],
      decks: plan.decks || [],
      floors: plan.floors || [],
      steps: plan.steps || [],
      stumps: plan.stumps || [],
      equipment: plan.equipment || [],
      power: plan.power,
      title: plan.title || "",
    });
    state.walls = norm.walls;
    state.openings = norm.openings;
    state.labels = norm.labels;
    state.rooms = norm.rooms;
    state.pins = norm.pins;
    state.furniture = (norm.furniture || []).map(cloneFurn);
    state.decks = (norm.decks || []).map((d) => ({ ...d }));
    state.floors = (norm.floors || plan.floors || []).map((f) => ({ ...normalizeFloor(f), id: f.id }));
    state.steps = (norm.steps || []).map((s) => ({ ...s }));
    state.stumps = (norm.stumps || []).map((s) => ({ ...s }));
    state.equipment = (norm.equipment || []).map((e) => ({ ...e }));
    state.power = clonePower(norm.power);
    state.materials = cloneMaterials(plan.materials);
    state.insulation = cloneInsulation(plan.insulation);
    state.roof = cloneRoof(plan.roof);
    state.sun = cloneSun(plan.sun);
    state.site = plan.site ? cloneSite(plan.site) : null;
    state.basement = plan.basement ? cloneBasement(plan.basement) : null;
    state.bunker = plan.bunker ? cloneBunker(plan.bunker) : null;
    if (!state.bunker) state.bunkerLevel = "L0";
    state.fittings = (plan.fittings || []).map((f) => ({ ...f }));
    state.cables = (plan.cables || []).map((c) => ({ ...c, a: [...c.a], b: [...c.b], type: cableType(c) }));
    state.fixtures = (plan.fixtures || []).map((f) => ({ ...f }));
    state.pipes = (plan.pipes || []).map((p) => ({ ...p, a: [...p.a], b: [...p.b], type: pipeType(p) }));
    state.mep = cloneMep(plan.mep);
    state.showElectrical = true;
    state.showPlumbing = true;
    state.utilityLens = "all";
    state.title = plan.title || "";
    if (plan.dimMode) state.dimMode = plan.dimMode;
    state.chain = null;
    state.preview = null;
    state.ghost = null;
    state.draft = null;
    state.selection = null;
    state.menuAt = null;
    state.focusField = null;
    state.note = "";
    state.planPlane = "all";
    state.layers3d = presetLayers("solid");
    ensurePlants(state);
    state.tool = "select";
    if (opts.hold) persist.hold();
    else saveNow();
    render();
    requestAnimationFrame(() => {
      plan2d.fit();
      view3d?.fit(state);
    });
    hideWizard();
  }

  function disposeWizardPreview() {
    wizardPreviewGen += 1;
    wizardPreview?.dispose();
    wizardPreview = null;
  }

  function disposePlanExtrude() {
    planExtrudeGen += 1;
    planExtrudeView?.dispose();
    planExtrudeView = null;
    if (canvasExtrude) canvasExtrude.hidden = true;
    const bar = $("#plan-extrude-bar");
    if (bar) bar.hidden = true;
  }

  async function mountPlanExtrude() {
    if (!state.planExtrude || !canvasExtrude || state.view === "model") return;
    canvasExtrude.hidden = false;
    const bar = $("#plan-extrude-bar");
    if (bar) bar.hidden = false;
    if (planExtrudeView && !planExtrudeView.disposed) {
      planExtrudeView.sync(state);
      planExtrudeView.resize();
      return;
    }
    const gen = ++planExtrudeGen;
    try {
      const mod = await import("./plan-extrude.js");
      if (!alive || gen !== planExtrudeGen || !state.planExtrude || state.view === "model") return;
      if (planExtrudeView && !planExtrudeView.disposed) {
        planExtrudeView.sync(state);
        planExtrudeView.resize();
        return;
      }
      planExtrudeView = mod.createPlanExtrude(canvasExtrude, { cutaway: true });
      planExtrudeView.rebuild(state);
      planExtrudeView.tilt(state);
    } catch {
      state.planExtrude = false;
      disposePlanExtrude();
    }
  }

  async function mountWizardPreview(plan) {
    const gen = ++wizardPreviewGen;
    const canvas = $("#wizard-plan-3d");
    if (!canvas || wizardDraft?.previewMode === "2d" || wizardDraft?.step !== 3) return;
    try {
      const mod = await import("./plan-extrude.js");
      if (!alive || gen !== wizardPreviewGen || wizardDraft?.step !== 3 || wizardDraft?.previewMode === "2d") return;
      wizardPreview?.dispose();
      wizardPreview = mod.createPlanExtrude(canvas, { cutaway: true });
      wizardPreview.rebuild(plan);
      if (wizardCam) wizardPreview.restoreCamera(wizardCam);
      else wizardPreview.tilt(plan);
    } catch {
      /* The wizard can stay on the 2D preview if WebGL is unavailable. */
    }
  }

  function hideWizard() {
    disposeWizardPreview();
    wizardCam = null;
    const el = $("#setup-wizard");
    if (el) el.hidden = true;
  }

  function importOptsFromDraft(draft) {
    return {
      upAxis: draft.upAxis,
      scale: draft.scale,
      customScale: draft.customScale,
      center: draft.center !== false,
      crop: draft.crop,
    };
  }

  function drawTerrainPreview(canvas, terrain) {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = "#d7e0d2";
    ctx.fillRect(0, 0, w, h);
    if (!terrain?.heights?.length) {
      ctx.fillStyle = "#5c564c";
      ctx.font = "13px IBM Plex Sans, sans-serif";
      ctx.fillText("Flat lot — no height grid yet", 16, 28);
      return;
    }
    const { min, max } = terrainRange(terrain);
    const cw = w / terrain.cols;
    const ch = h / terrain.rows;
    for (let j = 0; j < terrain.rows; j++) {
      for (let i = 0; i < terrain.cols; i++) {
        const h00 = terrain.heights[j * (terrain.cols + 1) + i];
        ctx.fillStyle = hypoColour(h00, min, max);
        ctx.fillRect(i * cw, h - (j + 1) * ch, cw + 0.5, ch + 0.5);
      }
    }
  }

  function drawPlanPreview(canvas, plan) {
    if (!canvas) return;
    drawTerrainPreview(canvas, plan?.site?.terrain);
    const ctx = canvas.getContext("2d");
    const walls = plan?.walls || [];
    if (!walls.length) return;
    let minX = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxZ = -Infinity;
    for (const wall of walls) {
      minX = Math.min(minX, wall.a[0], wall.b[0]);
      minZ = Math.min(minZ, wall.a[1], wall.b[1]);
      maxX = Math.max(maxX, wall.a[0], wall.b[0]);
      maxZ = Math.max(maxZ, wall.a[1], wall.b[1]);
    }
    const pad = 2;
    const spanX = Math.max(1, maxX - minX + pad * 2);
    const spanZ = Math.max(1, maxZ - minZ + pad * 2);
    const scale = Math.min(canvas.width / spanX, canvas.height / spanZ);
    const ox = (canvas.width - spanX * scale) / 2;
    const oz = (canvas.height - spanZ * scale) / 2;
    const X = (x) => ox + (x - minX + pad) * scale;
    const Z = (z) => canvas.height - (oz + (z - minZ + pad) * scale);
    ctx.strokeStyle = "#1c1917";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const wall of walls) {
      ctx.moveTo(X(wall.a[0]), Z(wall.a[1]));
      ctx.lineTo(X(wall.b[0]), Z(wall.b[1]));
    }
    ctx.stroke();
  }

  function readWizardFields(form) {
    if (!wizardDraft || !form) return;
    if (form.elements.grade) wizardDraft.grade = Number(form.elements.grade.value) || 0;
    if (form.elements.clearance) {
      const clearance = Number(String(form.elements.clearance.value).trim().replace(/,/g, "."));
      if (Number.isFinite(clearance)) wizardDraft.clearance = clearance;
    }
    if (form.elements.customScale) {
      const custom = Number(String(form.elements.customScale.value).trim().replace(/,/g, "."));
      if (Number.isFinite(custom) && custom > 0) wizardDraft.customScale = custom;
    }
    if (form.elements.center) wizardDraft.center = form.elements.center.checked;
  }

  function refreshImportTerrain() {
    if (!wizardDraft?.parsed) return;
    const result = rasterizeImport(wizardDraft.parsed, importOptsFromDraft(wizardDraft));
    wizardDraft = applyImportToDraft(wizardDraft, result);
  }

  function syncGenerateTerrain() {
    if (!wizardDraft || wizardDraft.source === "import" || wizardDraft.source === "map") return;
    wizardDraft.site = siteFromGenerate({
      preset: wizardDraft.preset,
      grade: wizardDraft.grade,
      fall: wizardDraft.fall,
      current: wizardDraft.preset === "keep" ? wizardDraft.site : state.site,
    });
  }

  function renderWizard() {
    const el = $("#setup-wizard");
    if (!el || !wizardDraft) return;
    const plan = wizardDraft.step === 3 ? buildWizardPlan(wizardDraft) : null;
    const keepCam = wizardDraft.step === 3 && wizardDraft.previewMode !== "2d";
    if (wizardPreview && keepCam) wizardCam = wizardPreview.snapshotCamera();
    if (!keepCam) wizardCam = null;
    disposeWizardPreview();
    el.innerHTML = wizardHtml(wizardDraft, plan);
    el.hidden = false;
    bindWizard(el);
    if (wizardDraft.step === 1) drawTerrainPreview(el.querySelector("#wizard-terrain-preview"), wizardDraft.site?.terrain);
    if (wizardDraft.step === 3 && wizardDraft.previewMode === "2d") drawPlanPreview(el.querySelector("#wizard-plan-preview"), plan);
    if (wizardDraft.step === 3 && wizardDraft.previewMode !== "2d") mountWizardPreview(plan);
  }

  function bindWizard(el) {
    const form = el.querySelector("#setup-form");
    form?.addEventListener("submit", (e) => e.preventDefault());
    const grade = form?.elements.grade;
    const out = form?.querySelector("#setup-grade");
    grade?.addEventListener("input", () => {
      if (out) out.textContent = `${Math.round(Number(grade.value))}°`;
      wizardDraft.grade = Number(grade.value) || 0;
      syncGenerateTerrain();
      drawTerrainPreview(el.querySelector("#wizard-terrain-preview"), wizardDraft.site?.terrain);
    });
    form?.elements.center?.addEventListener("change", () => {
      wizardDraft.center = form.elements.center.checked;
      refreshImportTerrain();
      renderWizard();
    });
    el.querySelector("[data-setup=skip]")?.addEventListener("click", () => {
      hideWizard();
      saveNow();
    });
    el.querySelector("[data-setup=back]")?.addEventListener("click", () => {
      readWizardFields(form);
      wizardDraft.step = Math.max(1, wizardDraft.step - 1);
      renderWizard();
    });
    el.querySelector("[data-setup=next]")?.addEventListener("click", () => {
      readWizardFields(form);
        if (wizardDraft.step === 1) {
        if (wizardDraft.source === "import" && !wizardDraft.parsed) {
          wizardDraft.importError = "Import a terrain file, or switch to Generate.";
          renderWizard();
          return;
        }
        if (wizardDraft.source === "map" && !wizardDraft.site?.geo) {
          wizardDraft.importError = "Import a map site, or switch to Generate.";
          renderWizard();
          return;
        }
        syncGenerateTerrain();
      }
      wizardDraft.step = Math.min(3, wizardDraft.step + 1);
      renderWizard();
    });
    el.querySelector("[data-setup=commit]")?.addEventListener("click", () => {
      readWizardFields(form);
      loadPlan(buildWizardPlan(wizardDraft), true);
    });
    el.querySelector("[data-setup=templates]")?.addEventListener("click", () => {
      openGallery();
    });
    el.querySelector("[data-setup=sculpt]")?.addEventListener("click", () => {
      readWizardFields(form);
      syncGenerateTerrain();
      checkpoint(state);
      state.site = wizardDraft.site ? { ...wizardDraft.site } : defaultSite();
      if (!hasTerrain(state.site)) state.site = { ...state.site, terrain: ensureTerrain(state) };
      commit();
      hideWizard();
      setTerrainMode(true);
    });
    el.querySelector("[data-setup=pick-terrain]")?.addEventListener("click", () => $("#terrain-in").click());
    el.querySelector("[data-setup=open-map]")?.addEventListener("click", () => openMapImport("wizard"));
    el.querySelectorAll("[data-source]").forEach((btn) => {
      btn.addEventListener("click", () => {
        wizardDraft.source = btn.dataset.source;
        if (wizardDraft.source === "generate" && (wizardDraft.preset === "import" || wizardDraft.preset === "map")) wizardDraft.preset = "flat";
        renderWizard();
      });
    });
    el.querySelectorAll("[data-terrain-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        wizardDraft.preset = btn.dataset.terrainPreset;
        wizardDraft.source = wizardDraft.preset === "keep" ? "keep" : "generate";
        syncGenerateTerrain();
        renderWizard();
      });
    });
    el.querySelectorAll("[data-up-axis]").forEach((btn) => {
      btn.addEventListener("click", () => {
        wizardDraft.upAxis = btn.dataset.upAxis;
        refreshImportTerrain();
        renderWizard();
      });
    });
    el.querySelectorAll("[data-scale]").forEach((btn) => {
      btn.addEventListener("click", () => {
        wizardDraft.scale = btn.dataset.scale;
        refreshImportTerrain();
        renderWizard();
      });
    });
    el.querySelectorAll("[data-crop]").forEach((btn) => {
      btn.addEventListener("click", () => {
        wizardDraft.crop = btn.dataset.crop;
        refreshImportTerrain();
        renderWizard();
      });
    });
    el.querySelectorAll("[data-fall]").forEach((btn) => {
      btn.addEventListener("click", () => {
        wizardDraft.fall = btn.dataset.fall;
        wizardDraft.views = btn.dataset.fall;
        wizardDraft.access = uphillSide(btn.dataset.fall);
        if (wizardDraft.step === 1) syncGenerateTerrain();
        renderWizard();
      });
    });
    el.querySelectorAll("[data-size-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const preset = WIZARD_PRESETS[btn.dataset.sizePreset];
        if (!preset) return;
        wizardDraft.sizePreset = preset.id;
        wizardDraft.bedrooms = preset.bedrooms;
        wizardDraft.bathrooms = preset.bathrooms;
        wizardDraft.targetArea = preset.targetArea;
        wizardDraft.openKitchen = preset.openKitchen;
        wizardDraft.layout = "generate";
        renderWizard();
      });
    });
    const setDraft = (key, value) => {
      wizardDraft[key] = value;
      renderWizard();
    };
    el.querySelectorAll("[data-beds]").forEach((btn) => btn.addEventListener("click", () => setDraft("bedrooms", Number(btn.dataset.beds))));
    el.querySelectorAll("[data-baths]").forEach((btn) => btn.addEventListener("click", () => setDraft("bathrooms", Number(btn.dataset.baths))));
    el.querySelectorAll("[data-area]").forEach((btn) => btn.addEventListener("click", () => setDraft("targetArea", Number(btn.dataset.area))));
    el.querySelectorAll("[data-kit]").forEach((btn) => btn.addEventListener("click", () => setDraft("openKitchen", btn.dataset.kit !== "separate")));
    el.querySelectorAll("[data-wet]").forEach((btn) => btn.addEventListener("click", () => setDraft("shower", btn.dataset.wet !== "bath")));
    el.querySelectorAll("[data-laundry]").forEach((btn) => btn.addEventListener("click", () => setDraft("combinedLaundry", btn.dataset.laundry === "combined")));
    el.querySelectorAll("[data-stories]").forEach((btn) => btn.addEventListener("click", () => setDraft("stories", Number(btn.dataset.stories))));
    el.querySelectorAll("[data-foundation]").forEach((btn) => btn.addEventListener("click", () => setDraft("foundation", btn.dataset.foundation)));
    el.querySelectorAll("[data-access]").forEach((btn) => btn.addEventListener("click", () => setDraft("access", btn.dataset.access)));
    el.querySelectorAll("[data-views]").forEach((btn) => {
      btn.addEventListener("click", () => {
        wizardDraft.views = btn.dataset.views;
        wizardDraft.fall = btn.dataset.views;
        renderWizard();
      });
    });
    el.querySelectorAll("[data-extra]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.extra;
        wizardDraft[key] = !wizardDraft[key];
        if (key === "services" && wizardDraft.services) {
          wizardDraft.layout = "template";
          wizardDraft.template = "services";
        }
        renderWizard();
      });
    });
    el.querySelectorAll("[data-preview-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        wizardDraft.previewMode = btn.dataset.previewMode === "2d" ? "2d" : "3d";
        if (wizardDraft.previewMode === "2d") wizardCam = null;
        renderWizard();
      });
    });
    el.querySelectorAll("[data-layout]").forEach((btn) => btn.addEventListener("click", () => setDraft("layout", btn.dataset.layout)));
    el.querySelectorAll("[data-template]").forEach((btn) => {
      btn.addEventListener("click", () => {
        wizardDraft.layout = "template";
        wizardDraft.template = btn.dataset.template;
        renderWizard();
      });
    });
    el.querySelectorAll("[data-nudge]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const act = btn.dataset.nudge;
        if (act === "x-") wizardDraft.nudgeX -= 1;
        if (act === "x+") wizardDraft.nudgeX += 1;
        if (act === "z-") wizardDraft.nudgeZ -= 1;
        if (act === "z+") wizardDraft.nudgeZ += 1;
        if (act === "rot") wizardDraft.turns = (wizardDraft.turns + 1) % 4;
        renderWizard();
      });
    });
  }

  function openWizard() {
    wizardDraft = defaultWizardDraft(state.site);
    renderWizard();
  }

  function drawTemplateThumb(canvas, plan) {
    if (!canvas || !plan) return;
    const ctx = canvas.getContext("2d");
    const box = bounds(plan.walls || []);
    if (!ctx || !box) return;
    const pad = 10;
    const sx = (canvas.width - pad * 2) / Math.max(box.w, 0.1);
    const sz = (canvas.height - pad * 2) / Math.max(box.h, 0.1);
    const scale = Math.min(sx, sz);
    const ox = (canvas.width - box.w * scale) / 2;
    const oz = (canvas.height - box.h * scale) / 2;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#efeae0";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#1f2421";
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = "#8a8175";
    for (const deck of plan.decks || []) {
      ctx.strokeRect(ox + (deck.x - box.minX) * scale, canvas.height - (oz + (deck.z + deck.d - box.minZ) * scale), deck.w * scale, deck.d * scale);
    }
    ctx.strokeStyle = "#1f2421";
    for (const wall of plan.walls || []) {
      ctx.beginPath();
      ctx.moveTo(ox + (wall.a[0] - box.minX) * scale, canvas.height - (oz + (wall.a[1] - box.minZ) * scale));
      ctx.lineTo(ox + (wall.b[0] - box.minX) * scale, canvas.height - (oz + (wall.b[1] - box.minZ) * scale));
      ctx.stroke();
    }
  }

  function paintGalleryThumbs(rootEl) {
    rootEl.querySelectorAll("[data-thumb]").forEach((canvas) => {
      drawTemplateThumb(canvas, buildGalleryPlan(canvas.dataset.thumb));
    });
  }

  function renderGallery() {
    const el = $("#templates-gallery");
    if (!el || el.hidden) return;
    galleryPick = syncGalleryPick(galleryPick, galleryFilter);
    el.hidden = false;
    el.innerHTML = galleryHtml(galleryFilter, galleryPick, galleryOpts);
    paintGalleryThumbs(el);
  }

  function openGallery() {
    galleryFromWizard = Boolean(wizardDraft && !$("#setup-wizard")?.hidden);
    if (galleryFromWizard) {
      galleryOpts.foundation = wizardDraft.foundation || galleryOpts.foundation;
      galleryOpts.clearance = wizardDraft.clearance ?? galleryOpts.clearance;
      const wiz = $("#setup-wizard");
      if (wiz) wiz.hidden = true;
    } else {
      hideWizard();
    }
    galleryFilter = { style: "", beds: "", baths: "", area: "", search: "" };
    galleryOpts.turns = 0;
    const gallery = $("#templates-gallery");
    if (gallery) gallery.hidden = false;
    renderGallery();
  }

  function closeGallery() {
    const el = $("#templates-gallery");
    if (el) {
      el.hidden = true;
      el.innerHTML = "";
    }
    if (galleryFromWizard && wizardDraft) {
      galleryFromWizard = false;
      renderWizard();
    }
  }

  function placeGalleryTemplate(siteMode) {
    const foundation = $("#template-foundation")?.value || galleryOpts.foundation;
    const clearance = Number($("#template-clearance")?.value ?? galleryOpts.clearance);
    galleryOpts = { ...galleryOpts, foundation, clearance };
    const next = applyGalleryPlacement(state, galleryPick, { ...galleryOpts, siteMode });
    if (!next) return;
    checkpoint(state);
    loadPlan(next, false);
    galleryFromWizard = false;
    closeGallery();
    hideWizard();
    if (siteMode === "terrain") {
      state.placeMode = true;
      state.terrainMode = false;
      if (!state.site) state.site = defaultSite();
      ensureWorldTerrain(state);
      seatFoundation(state, { anchorTerrain: true });
      commit();
    }
  }

  function applyPlaceFoundation(foundation, clearance) {
    if (!state.site) state.site = defaultSite();
    checkpoint(state);
    state.site = { ...state.site, foundation, clearance: Math.min(3, Math.max(0, Number(clearance) || 0)) };
    state.stumps = stampStumpHeights(postsForFoundation(bounds(state.walls), state.site), state.site, state);
    seatFoundation(state, { anchorTerrain: true });
    const panel = $("#place-panel");
    if (panel) panel.dataset.ready = "";
    commit();
  }

  const actions = {
    setCamera2d(c) {
      state.camera2d = c;
      plan2d.draw();
    },
    mouseLook(dx, dy) {
      if (state.view === "plan") setView("split");
      view3d?.mouseLook(dx, dy);
    },
    pointerDown(world, screen) {
      hideMenu();
      const g = state.alt ? SNAP_FINE : state.snap;
      if (state.bunker && state.bunkerLevel === "L-1" && handleBunkerDown(world, g)) return;
      if (state.placeMode) {
        beginPlaceDrag(world);
        return;
      }
      if (state.terrainMode && isTerrainTool(state.tool)) {
        beginTerrainStroke(world);
        return;
      }
      if (state.tool === "furnish") {
        const placed = placeFurniture(state.furnish, world, state, state.ghost?.rot || 0);
        state.ghost = placed;
        dragging = { type: "place", rot: placed?.rot || 0 };
        render();
        return;
      }
      if (state.tool === "deck") {
        const p = snapPt(world, g);
        state.draft = { type: "deck", kind: "deck", name: "Deck", x: p[0], z: p[1], w: 0, d: 0 };
        dragging = { type: "deck" };
        render();
        return;
      }
      if (state.tool === "floor") {
        const p = snapPt(world, g);
        state.draft = {
          type: "floor",
          name: "Floor",
          x: p[0],
          z: p[1],
          w: 0,
          d: 0,
          thickness: 0.12,
          elevation: 0,
          cover: normalizeCover(state.flooring) || "timber",
        };
        dragging = { type: "floor" };
        render();
        return;
      }
      if (state.tool === "flooring") {
        const floor = (state.floors || []).find((f) => pointInFloor(world, f));
        if (floor) {
          commands.edit(() => commands.paintCover("floor", floor.id, state.flooring));
          return;
        }
        const room = state.rooms.find((r) => pointInPoly(world, r.points));
        if (room) commands.edit(() => commands.paintCover("room", room.id, state.flooring));
        return;
      }
      if (state.tool === "ground") {
        const p = snapPt(world, g);
        state.draft = { type: "ground", name: "Pad", x: p[0], z: p[1], w: 0, d: 0, elevation: 0, grade: 0, fall: "south" };
        dragging = { type: "ground" };
        render();
        return;
      }
      if (state.tool === "steps") {
        commands.edit(() => {
          commands.placeSteps(world, Math.PI / 2);
        });
        return;
      }
      if (state.tool === "stumps") {
        commands.edit(() => commands.placeStump(world));
        return;
      }
      if (FITTING[state.tool]) {
        state.showElectrical = true;
        commands.edit(() => commands.placeFitting(state.tool, world));
        return;
      }
      if (FIXTURE[state.tool]) {
        state.showPlumbing = true;
        commands.edit(() => commands.placeFixture(state.tool, world));
        return;
      }
      if (state.tool === "cable" || state.tool === "pipe") {
        if (state.tool === "cable") state.showElectrical = true;
        else state.showPlumbing = true;
        const snapped = state.tool === "cable" ? cableSnapPoint(world, state, Math.max(0.35, g)) : null;
        const p = snapped || snapPt(world, g);
        if (!state.chain) {
          state.chain = [p];
          state.preview = p;
        } else {
          const last = state.chain[state.chain.length - 1];
          const end = snapped || snapPt(axisAlign(last, p), g);
          if (dist(last, end) >= g) {
            checkpoint(state);
            if (state.tool === "pipe") commands.addPipe(last, end, state.pipeType);
            else commands.addCable(last, end, state.cableType);
            state.chain.push(end);
            commit();
          }
        }
        render();
        return;
      }
      if (state.tool === "array") {
        const p = snapPt(world, g);
        state.draft = { type: "array", kind: "array", x: p[0], z: p[1], w: 0, d: 0, azimuth: 0 };
        dragging = { type: "array" };
        render();
        return;
      }
      if (EQUIP[state.tool] && state.tool !== "array") {
        commands.edit(() => commands.placeEquip(state.tool, world));
        return;
      }
      if (state.tool === "wall") {
        const p = joinPoint(snapPt(world, g), state.walls, g);
        if (!state.chain) {
          state.chain = [p];
          state.preview = p;
        } else {
          const last = state.chain[state.chain.length - 1];
          const aligned = axisAlign(last, p);
          const end = joinPoint(snapPt(aligned, g), state.walls, g);
          if (dist(end, state.chain[0]) < g && state.chain.length >= 3) {
            checkpoint(state);
            commands.addWall(last, state.chain[0]);
            state.chain = null;
            state.preview = null;
            commit();
            return;
          }
          if (dist(last, end) >= g) {
            checkpoint(state);
            commands.addWall(last, end);
            state.chain.push(end);
            commit();
          }
        }
        render();
        return;
      }
      if (state.tool === "door" || state.tool === "window") {
        commands.placeOpening(world, state.tool);
        return;
      }
      if (state.tool === "room") {
        const room = state.rooms.find((r) => pointInPoly(world, r.points));
        if (room) namePopover(room, screen);
        return;
      }
      if (state.tool === "delete") {
        commands.deleteHit(pick(world, screen));
        return;
      }
      const hit = pick(world, screen);
      if (hit?.kind === "handle") {
        checkpoint(state);
        dragging = { type: "handle", wallId: hit.wallId, which: hit.which };
        state.selection = { kind: "wall", id: hit.wallId };
        return;
      }
      if (hit?.kind === "furniture") {
        const item = state.furniture.find((f) => f.id === hit.id);
        state.selection = { kind: "furniture", id: hit.id };
        if (item?.locked) {
          render();
          return;
        }
        checkpoint(state);
        dragging = { type: "furniture", id: hit.id };
        render();
        return;
      }
      if (hit?.kind === "opening") {
        checkpoint(state);
        dragging = { type: "opening", id: hit.id };
        state.selection = { kind: "opening", id: hit.id };
        render();
        return;
      }
      if (hit?.kind === "equipment") {
        const eq = state.equipment.find((e) => e.id === hit.id);
        state.selection = { kind: "equipment", id: hit.id };
        checkpoint(state);
        dragging = { type: "move-equip", id: hit.id, dx: world[0] - eq.x, dz: world[1] - eq.z };
        render();
        return;
      }
      if (hit?.kind === "deck") {
        const deck = state.decks.find((d) => d.id === hit.id);
        state.selection = { kind: "deck", id: hit.id };
        checkpoint(state);
        dragging = { type: "move-deck", id: hit.id, dx: world[0] - deck.x, dz: world[1] - deck.z };
        render();
        return;
      }
      if (hit?.kind === "floor") {
        const floor = (state.floors || []).find((d) => d.id === hit.id);
        state.selection = { kind: "floor", id: hit.id };
        checkpoint(state);
        dragging = { type: "move-floor", id: hit.id, dx: world[0] - floor.x, dz: world[1] - floor.z };
        render();
        return;
      }
      if (hit?.kind === "ground") {
        const section = (state.site?.sections || []).find((s) => s.id === hit.id);
        state.selection = { kind: "ground", id: hit.id };
        checkpoint(state);
        dragging = { type: "move-ground", id: hit.id, dx: world[0] - section.x, dz: world[1] - section.z };
        render();
        return;
      }
      if (hit?.kind === "steps") {
        const step = state.steps.find((s) => s.id === hit.id);
        state.selection = { kind: "steps", id: hit.id };
        checkpoint(state);
        dragging = { type: "move-steps", id: hit.id, dx: world[0] - step.x, dz: world[1] - step.z };
        render();
        return;
      }
      if (hit?.kind === "stump") {
        state.selection = { kind: "stump", id: hit.id };
        checkpoint(state);
        dragging = { type: "move-stump", id: hit.id };
        render();
        return;
      }
      if (hit?.kind === "fitting") {
        state.selection = { kind: "fitting", id: hit.id };
        checkpoint(state);
        dragging = { type: "move-fitting", id: hit.id };
        render();
        return;
      }
      if (hit?.kind === "cable") {
        const cable = state.cables.find((c) => c.id === hit.id);
        state.selection = { kind: "cable", id: hit.id };
        checkpoint(state);
        dragging = {
          type: "move-cable",
          id: hit.id,
          dx: world[0] - cable.a[0],
          dz: world[1] - cable.a[1],
          ox: cable.b[0] - cable.a[0],
          oz: cable.b[1] - cable.a[1],
        };
        render();
        return;
      }
      if (hit?.kind === "fixture") {
        state.selection = { kind: "fixture", id: hit.id };
        checkpoint(state);
        dragging = { type: "move-fixture", id: hit.id };
        render();
        return;
      }
      if (hit?.kind === "pipe") {
        const pipe = state.pipes.find((p) => p.id === hit.id);
        state.selection = { kind: "pipe", id: hit.id };
        checkpoint(state);
        dragging = {
          type: "move-pipe",
          id: hit.id,
          dx: world[0] - pipe.a[0],
          dz: world[1] - pipe.a[1],
          ox: pipe.b[0] - pipe.a[0],
          oz: pipe.b[1] - pipe.a[1],
        };
        render();
        return;
      }
      if (hit?.kind === "wall") {
        state.selection = { kind: "wall", id: hit.id };
        render();
        return;
      }
      if (hit?.kind === "room") {
        state.selection = { kind: "room", id: hit.id };
        render();
        return;
      }
      state.selection = null;
      render();
    },
    pointerMove(world) {
      const g = state.alt ? SNAP_FINE : state.snap;
      if (state.placeMode && (dragging?.type === "place-move" || dragging?.type === "place-rotate")) {
        movePlaceDrag(world);
        return;
      }
      if (state.terrainMode) {
        hoverTerrain(world);
        if (dragging?.type === "terrain") {
          moveTerrainStroke(world);
          return;
        }
      }
      if (state.tool === "furnish" && (!dragging || dragging.type === "place")) {
        state.ghost = placeFurniture(state.furnish, world, state, state.ghost?.rot || dragging?.rot || 0);
        plan2d.draw();
        updateStatus();
        return;
      }
      if (dragging?.type === "bunker-wall" && state.draft) {
        const p = snapBunker(world, g);
        state.draft.w = p[0] - state.draft.x;
        state.draft.d = p[1] - state.draft.z;
        plan2d.draw();
        return;
      }
      if ((dragging?.type === "deck" || dragging?.type === "floor" || dragging?.type === "ground") && state.draft) {
        const p = snapPt(world, g);
        state.draft.w = p[0] - state.draft.x;
        state.draft.d = p[1] - state.draft.z;
        plan2d.draw();
        return;
      }
      if (dragging?.type === "array" && state.draft) {
        const p = snapPt(world, g);
        state.draft.w = p[0] - state.draft.x;
        state.draft.d = p[1] - state.draft.z;
        plan2d.draw();
        return;
      }
      if (dragging?.type === "move-equip") {
        const eq = state.equipment.find((e) => e.id === dragging.id);
        if (!eq) return;
        const p = snapPt([world[0] - dragging.dx, world[1] - dragging.dz], g);
        eq.x = p[0];
        eq.z = p[1];
        render();
        return;
      }
      if (state.chain) {
        const last = state.chain[state.chain.length - 1];
        const snapped = state.tool === "cable" ? cableSnapPoint(world, state, Math.max(0.35, g)) : null;
        const aligned = snapped || snapPt(axisAlign(last, world), g);
        state.preview = state.tool === "cable" || state.tool === "pipe" ? aligned : joinPoint(aligned, state.walls, g);
        plan2d.draw();
        updateStatus();
        return;
      }
      if (dragging?.type === "move-fitting") {
        const fitting = state.fittings.find((f) => f.id === dragging.id);
        if (!fitting) return;
        const p = snapPt(world, g);
        fitting.x = p[0];
        fitting.z = p[1];
        render();
        return;
      }
      if (dragging?.type === "move-cable") {
        const cable = state.cables.find((c) => c.id === dragging.id);
        if (!cable) return;
        const p = snapPt([world[0] - dragging.dx, world[1] - dragging.dz], g);
        cable.a = p;
        cable.b = [p[0] + dragging.ox, p[1] + dragging.oz];
        render();
        return;
      }
      if (dragging?.type === "move-fixture") {
        const fixture = state.fixtures.find((f) => f.id === dragging.id);
        if (!fixture) return;
        const snapped = snapToWetWall(world, state, fixture.kind);
        const p = snapped.snapped ? [snapped.x, snapped.z] : snapPt(world, g);
        fixture.x = p[0];
        fixture.z = p[1];
        render();
        return;
      }
      if (dragging?.type === "move-pipe") {
        const pipe = state.pipes.find((p) => p.id === dragging.id);
        if (!pipe) return;
        const p = snapPt([world[0] - dragging.dx, world[1] - dragging.dz], g);
        pipe.a = p;
        pipe.b = [p[0] + dragging.ox, p[1] + dragging.oz];
        render();
        return;
      }
      if (dragging?.type === "handle") {
        const wall = state.walls.find((w) => w.id === dragging.wallId);
        if (!wall) return;
        const p = joinPoint(snapPt(world, g), state.walls.filter((w) => w.id !== wall.id), g);
        wall[dragging.which] = p;
        refreshRooms();
        render();
        return;
      }
      if (dragging?.type === "furniture") {
        const item = state.furniture.find((f) => f.id === dragging.id);
        if (!item) return;
        const placed = moveFurniture(item, world, state);
        if (placed?.valid) {
          item.x = placed.x;
          item.z = placed.z;
          item.rot = placed.rot;
          item.w = placed.w;
          item.d = placed.d;
          item.h = placed.h;
        }
        state.ghost = placed?.valid ? null : placed;
        render();
        return;
      }
      if (dragging?.type === "opening") {
        const op = state.openings.find((o) => o.id === dragging.id);
        const wall = state.walls.find((w) => w.id === op?.wallId);
        if (!op || !wall) return;
        const pr = nearestWall(world, [wall], 99);
        if (pr) {
          op.t = clampOpening(wall, pr.t, op.width);
          render();
        }
        return;
      }
      if (dragging?.type === "move-deck") {
        const deck = state.decks.find((d) => d.id === dragging.id);
        if (!deck) return;
        const p = snapPt([world[0] - dragging.dx, world[1] - dragging.dz], g);
        deck.x = p[0];
        deck.z = p[1];
        render();
        return;
      }
      if (dragging?.type === "move-floor") {
        const floor = (state.floors || []).find((d) => d.id === dragging.id);
        if (!floor) return;
        const p = snapPt([world[0] - dragging.dx, world[1] - dragging.dz], g);
        floor.x = p[0];
        floor.z = p[1];
        render();
        return;
      }
      if (dragging?.type === "move-ground") {
        const section = (state.site?.sections || []).find((s) => s.id === dragging.id);
        if (!section) return;
        const p = snapPt([world[0] - dragging.dx, world[1] - dragging.dz], g);
        section.x = p[0];
        section.z = p[1];
        render();
        return;
      }
      if (dragging?.type === "move-steps") {
        const step = state.steps.find((s) => s.id === dragging.id);
        if (!step) return;
        const p = snapPt([world[0] - dragging.dx, world[1] - dragging.dz], g);
        step.x = p[0];
        step.z = p[1];
        render();
        return;
      }
      if (dragging?.type === "move-stump") {
        const stump = state.stumps.find((s) => s.id === dragging.id);
        if (!stump) return;
        const p = snapPt(world, g);
        stump.x = p[0];
        stump.z = p[1];
        render();
      }
    },
    pointerUp() {
      if (dragging?.type === "terrain") {
        endTerrainStroke();
        return;
      }
      if (dragging?.type === "place-move" || dragging?.type === "place-rotate") {
        endPlaceDrag();
        return;
      }
      if (dragging?.type === "deck") {
        const draft = state.draft;
        state.draft = null;
        dragging = null;
        if (draft && Math.abs(draft.w) >= 0.4 && Math.abs(draft.d) >= 0.4) {
          checkpoint(state);
          commands.placeDeck(draft);
          commit();
        } else render();
        return;
      }
      if (dragging?.type === "bunker-wall") {
        const draft = state.draft;
        state.draft = null;
        dragging = null;
        if (draft && Math.hypot(draft.w, draft.d) >= 0.4) {
          checkpoint(state);
          state.bunker = addBunkerWall(state.bunker, [draft.x, draft.z], [draft.x + draft.w, draft.z + draft.d], draft.kind);
          commit();
        } else render();
        return;
      }
      if (dragging?.type === "floor") {
        const draft = state.draft;
        state.draft = null;
        dragging = null;
        if (draft && Math.abs(draft.w) >= 0.4 && Math.abs(draft.d) >= 0.4) {
          checkpoint(state);
          commands.placeFloor(draft);
          commit();
        } else render();
        return;
      }
      if (dragging?.type === "ground") {
        const draft = state.draft;
        state.draft = null;
        dragging = null;
        if (draft && Math.abs(draft.w) >= 0.4 && Math.abs(draft.d) >= 0.4) {
          checkpoint(state);
          commands.placeSection(draft);
          commit();
        } else render();
        return;
      }
      if (dragging?.type === "array") {
        const draft = state.draft;
        state.draft = null;
        dragging = null;
        if (draft && Math.abs(draft.w) >= 0.6 && Math.abs(draft.d) >= 0.6) {
          checkpoint(state);
          commands.placeArray(draft);
          commit();
        } else render();
        return;
      }
      if (dragging?.type === "place") {
        if (state.ghost?.valid) {
          checkpoint(state);
          commands.addFurniture(state.ghost);
          commit();
        }
        state.ghost = null;
        dragging = null;
        render();
        return;
      }
      if (dragging?.type === "furniture") {
        state.ghost = null;
        dragging = null;
        commit();
        return;
      }
      if (dragging) {
        dragging = null;
        commit();
      }
    },
    contextMenu(world, screen, client) {
      const hit = pick(world, screen);
      if (!hit) {
        hideMenu();
        return;
      }
      state.chain = null;
      state.preview = null;
      state.ghost = null;
      state.draft = null;
      dragging = null;
      state.selection = { kind: hit.kind === "handle" ? "wall" : hit.kind, id: hit.kind === "handle" ? hit.wallId : hit.id };
      state.menuAt = [...world];
      hidePop();
      render();
      openMenu(client.x, client.y);
    },
    doubleClick(world, screen) {
      if (["wall", "door", "window", "delete", "furnish", "deck", "floor", "flooring", "steps", "stumps", "array", "battery", "inverter", "charger", "generator", "cable", "pipe", ...Object.keys(FITTING), ...Object.keys(FIXTURE)].includes(state.tool)) return false;
      const hit = pick(world, screen);
      if (!hit || hit.kind === "handle") return false;
      state.selection = { kind: hit.kind, id: hit.id };
      state.focusField = hit.kind === "wall" ? "len" : hit.kind === "opening" ? "width" : hit.kind === "equipment" ? "w" : "name";
      state.tool = "select";
      hideMenu();
      render();
      return true;
    },
  };

  function render() {
    plan2d.draw();
    view3d?.setSelectedRoom(state.selection?.kind === "room" ? state.selection.id : null);
    if (state.view !== "plan") view3d?.rebuild(state);
    if (state.planExtrude) mountPlanExtrude();
    updateStatus();
    syncTools();
    syncInspector();
    const electrical = pop.hidden ? null : pop.querySelector("#electrical-result");
    if (electrical) electrical.innerHTML = electricalResultHtml(state);
    const mepResult = pop.hidden ? null : pop.querySelector("#mep-result");
    if (mepResult) mepResult.innerHTML = mepResultHtml(state);
  }

  function updateStatus() {
    const net = state.rooms.reduce((s, r) => s + internalArea(r), 0);
    const gfa = state.walls.length ? grossFloorArea(state.walls) : 0;
    let extra = "";
    let action = "";
    if (state.ghost && state.ghost.valid === false) {
      extra =
        state.ghost.reason === "door"
          ? " · cannot sit in a doorway"
          : state.ghost.reason === "wall"
            ? " · snap the tank to a wall"
            : " · drop inside a room";
    } else if (state.selection?.kind === "wall") {
      const w = state.walls.find((x) => x.id === state.selection.id);
      if (w) extra = ` · wall ${fmt(wallLen(w))}`;
    } else if (state.selection?.kind === "room") {
      const r = state.rooms.find((x) => x.id === state.selection.id);
      if (r) extra = ` · ${r.name} ${roomAreaText(r)}`;
    } else if (state.selection?.kind === "furniture") {
      const f = state.furniture.find((x) => x.id === state.selection.id);
      if (f) {
        extra = ` · ${furnLabel(f)}${f.locked ? " · locked" : ""}${f.type === "tank" ? " 1.80 × 0.60 m" : ""}`;
        if (f.type === "plant" && !f.hidden) action = `<button type="button" class="snap-btn" data-act="hide-plant">Hide plant</button>`;
      }
    } else if (state.preview && state.chain?.length) {
      extra = ` · ${fmt(dist(state.chain.at(-1), state.preview))}`;
    } else if (state.tool === "furnish") {
      extra = ` · ${FURN[state.furnish]?.label || "Furnish"} — drag to place`;
    } else if (state.tool === "deck") extra = " · drag a deck rectangle";
    else if (state.tool === "floor") extra = " · drag a floor slab";
    else if (state.tool === "flooring") extra = " · click a room or floor slab";
    else if (state.tool === "ground") extra = " · drag a ground section";
    else if (state.tool === "steps") extra = " · click to place steps";
    else if (state.tool === "stumps") extra = " · click to place a stump";
    else if (FITTING[state.tool]) extra = ` · click to place a ${FITTING[state.tool].label.toLowerCase()}`;
    else if (FIXTURE[state.tool]) extra = ` · click to place a ${FIXTURE[state.tool].label.toLowerCase()}`;
    else if (state.tool === "cable") extra = " · click to run a cable";
    else if (state.tool === "pipe") extra = " · click to run a pipe";
    else if (state.tool === "array") extra = " · drag the array rectangle";
    else if (EQUIP[state.tool]) extra = ` · click to place the ${EQUIP[state.tool].label.toLowerCase()}`;
    const solar = powerStatusLine(state.power, state.equipment, powerOpts());
    if (solar) extra += ` · ${solar}`;
    const sunNow = sunPosition(state.sun);
    extra += sunNow.altitude > 0 ? ` · sun ${Math.round(sunNow.altitude)}°` : " · sun down";
    if (state.framing) extra += " · framing";
    if (state.showInsulation) extra += " · insulation";
    if (state.showBarriers) extra += " · barriers";
    if (normalizePlane(state.planPlane) !== "all") extra += ` · ${PLANE_INFO[normalizePlane(state.planPlane)].label.toLowerCase()}`;
    if (normalizeLens(state.utilityLens) !== "all") extra += ` · ${LENS_INFO[normalizeLens(state.utilityLens)].hint.toLowerCase()}`;
    if (state.note) extra += ` · ${state.note}`;
    const summary = `${state.title ? `${state.title} · ` : ""}${state.rooms.length} rooms · net ${fmtArea(net)} · GFA ${fmtArea(gfa)}${extra}`;
    const toolName = {
      select: "Select",
      wall: "Wall",
      door: "Door",
      window: "Window",
      room: "Room name",
      delete: "Delete",
      furnish: "Furnish",
      deck: "Deck",
      floor: "Floor",
      flooring: "Flooring",
      steps: "Steps",
      stumps: "Stumps",
      ground: "Ground",
      raise: "Raise",
      lower: "Lower",
      level: "Level",
      smooth: "Smooth",
      ramp: "Ramp",
      wand: "Wand",
      point: "Power point",
      light: "Light",
      switch: "Switch",
      board: "Switchboard",
      cable: "Cable",
      pipe: "Pipe",
      array: "Solar array",
      battery: "Battery",
      inverter: "Inverter",
      charger: "EV charger",
      generator: "Generator",
    }[state.tool] || FITTING[state.tool]?.label || FIXTURE[state.tool]?.label;
    status.innerHTML = statusBarHtml({
      snap: state.snap.toFixed(2),
      dim: DIM_LABEL[state.dimMode] || "Centreline",
      tool: toolName,
      action,
      summary,
      hint: state.planExtrude ? extrudeHint() : viewHint(state.view, state.terrainMode, state.placeMode),
    });
    status.querySelector("[data-act=snap]")?.addEventListener("click", () => {
      state.snap = state.snap === SNAP ? SNAP_FINE : SNAP;
      updateStatus();
    });
    status.querySelector("[data-act=dim]")?.addEventListener("click", () => {
      const i = DIM_ORDER.indexOf(state.dimMode);
      state.dimMode = DIM_ORDER[(i + 1) % DIM_ORDER.length];
      saveNow();
      render();
    });
    status.querySelector("[data-act=hide-plant]")?.addEventListener("click", () => {
      const f = state.furniture.find((x) => x.id === state.selection?.id);
      if (f) {
        checkpoint(state);
        f.hidden = true;
        state.selection = null;
        commit();
      }
    });
  }

  function syncTools() {
    if (appEl) {
      appEl.dataset.view = state.view;
      appEl.dataset.tool = state.tool;
      appEl.dataset.terrain = state.terrainMode ? "on" : "off";
      appEl.dataset.placeMode = state.placeMode ? "on" : "off";
      appEl.dataset.planExtrude = state.planExtrude ? "on" : "off";
      appEl.dataset.bunker = state.bunker ? "on" : "off";
      appEl.dataset.bunkerLevel = state.bunkerLevel || "L0";
    }
    view3d?.setTerrainMode(state.terrainMode);
    view3d?.setPlaceMode(state.placeMode);
    view3d?.setPaintMode(state.tool === "flooring");
    syncTerrainPanel();
    syncPlacePanel();
    root.querySelectorAll("[data-tool]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tool === state.tool);
    });
    const bunkerLevels = $("#bunker-levels");
    if (bunkerLevels) bunkerLevels.hidden = !state.bunker;
    const bunkerTools = $("#bunker-tools");
    if (bunkerTools) bunkerTools.hidden = !(state.bunker && state.bunkerLevel === "L-1");
    const bunkerInspect = $("#bunker-inspect");
    if (bunkerInspect) bunkerInspect.hidden = !state.bunker;
    root.querySelectorAll("[data-bunker-level]").forEach((btn) => {
      const on = btn.dataset.bunkerLevel === state.bunkerLevel;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    $("#bunker-ghost-btn")?.setAttribute("aria-pressed", state.bunkerGhost ? "true" : "false");
    $("#bunker-lift-btn")?.setAttribute("aria-pressed", state.bunkerLift ? "true" : "false");
    $("#bunker-roof-btn")?.setAttribute("aria-pressed", state.bunkerOpenRoof ? "true" : "false");
    $("#bunker-ghost-btn")?.classList.toggle("active", !!state.bunkerGhost);
    $("#bunker-lift-btn")?.classList.toggle("active", !!state.bunkerLift);
    $("#bunker-roof-btn")?.classList.toggle("active", !!state.bunkerOpenRoof);
    const flooringPalette = $("#flooring-palette");
    if (flooringPalette) {
      flooringPalette.hidden = state.tool !== "flooring";
      flooringPalette.querySelectorAll("[data-cover]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.cover === state.flooring);
      });
    }
    root.querySelectorAll("button[data-view]").forEach((btn) => {
      const on = btn.dataset.view === state.view;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    root.querySelectorAll("[data-view-menu]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.viewMenu === state.view);
    });
    const tiltBtn = $("#plan-tilt-btn");
    if (tiltBtn) {
      tiltBtn.classList.toggle("active", !!state.planExtrude);
      tiltBtn.setAttribute("aria-pressed", state.planExtrude ? "true" : "false");
    }
    $("#furnish-btn")?.classList.toggle("active", state.tool === "furnish");
    $("#furnish-menu-btn")?.classList.toggle("active", state.tool === "furnish");
    const solarOn =
      ["array", "battery", "inverter", "charger", "generator"].includes(state.tool) || (!pop.hidden && !!pop.querySelector("#solar-form"));
    const materialsOn = !pop.hidden && !!pop.querySelector("#materials-form");
    const basementOn = !pop.hidden && !!pop.querySelector("#basement-form");
    const roofOn = !pop.hidden && !!pop.querySelector("#roof-form");
    const sunOn = !pop.hidden && !!pop.querySelector("#sun-form");
    const electricalOn =
      !!FITTING[state.tool] || state.tool === "cable" || (!pop.hidden && !!pop.querySelector("#electrical-form"));
    const plumbingOn = !!FIXTURE[state.tool] || state.tool === "pipe" || (!pop.hidden && !!pop.querySelector("#plumbing-form"));
    const genOn = !pop.hidden && !!pop.querySelector("#gen-form");
    $("#solar-btn")?.classList.toggle("active", solarOn);
    $("#materials-btn")?.classList.toggle("active", materialsOn);
    $("#basement-btn")?.classList.toggle("active", basementOn);
    $("#roof-btn")?.classList.toggle("active", roofOn);
    $("#sun-btn")?.classList.toggle("active", sunOn);
    $("#electrical-btn")?.classList.toggle("active", electricalOn);
    $("#plumbing-btn")?.classList.toggle("active", plumbingOn);
    $("#gen-btn")?.classList.toggle("active", genOn);
    $("#terrain-btn")?.classList.toggle("active", !!state.terrainMode);
    $("#place-btn")?.classList.toggle("active", !!state.placeMode);
    $("#design-btn")?.classList.toggle("active", solarOn || materialsOn || basementOn || roofOn || sunOn || electricalOn || plumbingOn || genOn || state.terrainMode || state.placeMode);
    root.querySelectorAll("[data-furn]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.furn === state.furnish);
    });
    const framingBtn = $("#framing-btn");
    if (framingBtn) {
      framingBtn.classList.toggle("active", !!state.framing);
      framingBtn.setAttribute("aria-pressed", state.framing ? "true" : "false");
    }
    const insulationBtn = $("#insulation-btn");
    if (insulationBtn) {
      insulationBtn.classList.toggle("active", !!state.showInsulation);
      insulationBtn.setAttribute("aria-pressed", state.showInsulation ? "true" : "false");
    }
    const barrierBtn = $("#barrier-btn");
    if (barrierBtn) {
      barrierBtn.classList.toggle("active", !!state.showBarriers);
      barrierBtn.setAttribute("aria-pressed", state.showBarriers ? "true" : "false");
    }
    const belowBtn = $("#basement-view-btn");
    if (belowBtn) {
      const on = state.showBasement !== false;
      belowBtn.classList.toggle("active", on);
      belowBtn.setAttribute("aria-pressed", on ? "true" : "false");
    }
    const toggle = $("#plants-toggle");
    if (toggle) {
      const visible = state.furniture.some((f) => f.type === "plant" && !f.hidden);
      toggle.textContent = visible ? "Hide plants" : "Show plants";
    }
    $("#undo-btn").disabled = state.past.length === 0;
    $("#redo-btn").disabled = state.future.length === 0;
    const plane = normalizePlane(state.planPlane);
    const rail = $("#plan-rail");
    if (rail) {
      const open = state.planRailOpen !== false;
      rail.dataset.open = open ? "true" : "false";
      const railToggle = $("#plan-rail-toggle");
      if (railToggle) {
        railToggle.setAttribute("aria-expanded", open ? "true" : "false");
        railToggle.title = open ? "Hide plane tools" : "Show plane tools";
        railToggle.setAttribute("aria-label", railToggle.title);
        railToggle.innerHTML = open ? ICONS.railClose : ICONS.railOpen;
      }
      rail.querySelectorAll("[data-plane]").forEach((btn) => {
        const on = btn.dataset.plane === plane;
        btn.classList.toggle("active", on);
        btn.setAttribute("aria-pressed", on ? "true" : "false");
      });
    }
    const lens = normalizeLens(state.utilityLens);
    root.querySelectorAll("#plan-lenses [data-lens]").forEach((btn) => {
      const on = btn.dataset.lens === lens;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    $("#mep-btn")?.classList.toggle("active", !pop.hidden && !!pop.querySelector("#mep-form"));
    const layers = normalizeLayers(state.layers3d);
    const layerRail = $("#layer-rail");
    if (layerRail) {
      const open = state.layerRailOpen !== false;
      layerRail.dataset.open = open ? "true" : "false";
      const layerToggle = $("#layer-rail-toggle");
      if (layerToggle) {
        layerToggle.setAttribute("aria-expanded", open ? "true" : "false");
        layerToggle.title = open ? "Hide layer tools" : "Show layer tools";
        layerToggle.setAttribute("aria-label", layerToggle.title);
        layerToggle.innerHTML = open ? ICONS.railClose : ICONS.railOpen;
      }
      const preset = matchingPreset(layers);
      layerRail.querySelectorAll("[data-layer-preset]").forEach((btn) => {
        const on = btn.dataset.layerPreset === preset;
        btn.classList.toggle("active", on);
        btn.setAttribute("aria-pressed", on ? "true" : "false");
      });
      layerRail.querySelectorAll("[data-layer]").forEach((btn) => {
        const mode = layers[btn.dataset.layer] || "solid";
        const label = mode === "ghost" ? "Ghost" : mode === "hidden" ? "Hidden" : "Solid";
        btn.dataset.mode = mode;
        btn.classList.toggle("active", mode !== "solid");
        btn.setAttribute("aria-pressed", mode === "solid" ? "true" : "false");
        btn.title = `${LAYER_INFO[btn.dataset.layer]?.hint || "Layer"}: ${label.toLowerCase()}`;
        const mark = btn.querySelector("em");
        if (mark) mark.textContent = label;
      });
    }
  }

  function setUtilityLens(lens) {
    state.utilityLens = normalizeLens(lens);
    render();
  }

  function applyLayerView() {
    state.layers3d = normalizeLayers(state.layers3d);
    if (state.view !== "plan") view3d?.applyLayers(state);
    syncTools();
  }

  function setPlanPlane(plane) {
    state.planPlane = normalizePlane(plane);
    if (!selectionOnPlane(state.planPlane, state.selection)) state.selection = null;
    state.chain = null;
    state.preview = null;
    state.ghost = null;
    state.draft = null;
    hideMenu();
    render();
  }

  function setTool(t) {
    if (state.terrainMode && !isTerrainTool(t)) {
      state.terrainMode = false;
      state.terrainWand = [];
      state.terrainRamp = null;
      const panel = $("#terrain-panel");
      if (panel) panel.dataset.ready = "";
    }
    if (state.placeMode && t !== "select") {
      state.placeMode = false;
      const panel = $("#place-panel");
      if (panel) panel.dataset.ready = "";
    }
    state.tool = t;
    state.chain = null;
    state.preview = null;
    state.draft = null;
    if (t !== "furnish") state.ghost = null;
    const need = toolPlane(t);
    if (need && normalizePlane(state.planPlane) !== "all" && normalizePlane(state.planPlane) !== need) {
      state.planPlane = need;
      if (!selectionOnPlane(state.planPlane, state.selection)) state.selection = null;
    }
    hidePop();
    hideMenu();
    render();
  }

  function setPlanExtrude(on) {
    const next = Boolean(on);
    if (next && state.view === "model") state.view = "plan";
    if (!next) {
      state.planExtrude = false;
      disposePlanExtrude();
      plan2d.resize();
      render();
      return;
    }
    state.planExtrude = true;
    render();
    requestAnimationFrame(() => {
      plan2d.resize();
      planExtrudeView?.resize();
    });
  }

  function setView(v) {
    topViewWanted = v === "top";
    if (v === "top") {
      state.view = "model";
      view3d?.topView(state);
    } else state.view = v;
    if (state.view === "model" && state.planExtrude) {
      state.planExtrude = false;
      disposePlanExtrude();
    }
    syncTools();
    updateStatus();
    requestAnimationFrame(() => {
      plan2d.resize();
      view3d?.resize();
      if (state.view !== "plan") view3d?.rebuild(state);
      if (state.planExtrude) mountPlanExtrude();
    });
  }

  function undo() {
    const prev = state.past.pop();
    if (!prev) return;
    state.future.push(snapshot(state));
    applySnapshot(state, prev);
    state.placeAngleDeg = 0;
    refreshRooms();
    saveNow();
    render();
  }
  function redo() {
    const nxt = state.future.pop();
    if (!nxt) return;
    state.past.push(snapshot(state));
    applySnapshot(state, nxt);
    state.placeAngleDeg = 0;
    refreshRooms();
    saveNow();
    render();
  }

  function hidePop() {
    pop.hidden = true;
    pop.innerHTML = "";
    pop.classList.remove("solar-open", "materials-open", "roof-open", "sun-open", "electrical-open", "plumbing-open", "basement-open", "mep-open", "bunker-open");
    syncTools();
  }

  function showPop(anchor, html, width = 320) {
    const fromMenu = !!anchor?.closest?.(".app-menu");
    const r = anchor.getBoundingClientRect();
    closeMenus();
    hideMenu();
    delete pop.dataset.userPos;
    pop.innerHTML = popoverChrome(html);
    pop.hidden = false;
    pop.querySelector("[data-pop-close]")?.addEventListener("click", (e) => {
      e.stopPropagation();
      hidePop();
    });
    const rootR = root.getBoundingClientRect();
    const maxW = Math.min(width, rootR.width - 16);
    pop.style.width = `${maxW}px`;
    const left = fromMenu
      ? Math.max(8, rootR.width - maxW - 16)
      : Math.max(8, Math.min(r.left - rootR.left, rootR.width - maxW - 8));
    const barBottom = ($(".toolbar")?.getBoundingClientRect().bottom || r.bottom) - rootR.top;
    pop.style.left = `${left}px`;
    pop.style.top = `${Math.max(barBottom + 8, r.bottom - rootR.top + 8)}px`;
    requestAnimationFrame(() => {
      if (pop.hidden || pop.dataset.userPos) return;
      const ph = pop.offsetHeight;
      let top = Math.max(barBottom + 8, r.bottom - rootR.top + 8);
      if (top + ph > rootR.height - 8) top = Math.max(barBottom + 8, rootR.height - ph - 8);
      pop.style.top = `${top}px`;
    });
  }

  function namePopover(room) {
    showPop(
      $('[data-tool="room"]'),
      `<form class="pop-form" id="name-form">
      <label>Room name<input name="n" value="${escapeHtml(room.name)}" maxlength="32" /></label>
      <div class="chips">${["Living", "Kitchen", "Dining", "Bedroom", "Bath", "Hall", "Laundry"].map((n) => `<button type="button" class="chip" data-n="${n}">${n}</button>`).join("")}</div>
      <button type="submit" class="primary">Label</button>
    </form>`,
    );
    const input = pop.querySelector("input");
    input.focus();
    input.select();
    pop.querySelectorAll("[data-n]").forEach((b) =>
      b.addEventListener("click", () => {
        checkpoint(state);
        room.name = b.dataset.n;
        state.labels = labelsFromRooms(state.rooms);
        hidePop();
        commit();
      }),
    );
    pop.querySelector("#name-form").addEventListener("submit", (e) => {
      e.preventDefault();
      checkpoint(state);
      room.name = input.value.trim() || "Room";
      state.labels = labelsFromRooms(state.rooms);
      hidePop();
      commit();
    });
  }

  function genPopover(anchor) {
    const hasType = (t) => state.furniture.some((f) => f.type === t && !f.hidden);
    const on = (t, fallback) => (hasType(t) || fallback ? "active" : "");
    const pressed = (t, fallback) => (hasType(t) || fallback ? "true" : "false");
    showPop(
      anchor,
      `<form class="pop-form gen-form" id="gen-form" autocomplete="off">
        <p class="pop-title">Generate a home</p>
        <label class="brief-label">Type a brief
          <textarea name="brief" id="gen-brief" rows="3" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="2 bedroom apartment, 75 m², open living kitchen"></textarea>
        </label>
        <p class="pop-title">Include from the palette</p>
        <p class="dim-note">Tick pieces you also place by hand — they are laid into the new plan.</p>
        <div class="chips keep-list">
          <button type="button" class="chip ${on("plant", true)}" data-inc="plants" aria-pressed="${pressed("plant", true)}">Plants</button>
          <button type="button" class="chip ${on("sofa")}" data-inc="sofa" aria-pressed="${pressed("sofa")}">Sofa</button>
          <button type="button" class="chip ${on("bed")}" data-inc="bed" aria-pressed="${pressed("bed")}">Bed</button>
          <button type="button" class="chip ${on("table")}" data-inc="table" aria-pressed="${pressed("table")}">Table</button>
          <button type="button" class="chip ${on("tank")}" data-inc="tank" aria-pressed="${pressed("tank")}">Blue-tongue</button>
        </div>
        <div class="chips">
          <button type="button" class="chip" data-preset="studio" aria-pressed="false">Studio 45 m²</button>
          <button type="button" class="chip" data-preset="twoBed" aria-pressed="false">Two-bed 85 m²</button>
          <button type="button" class="chip" data-preset="family" aria-pressed="false">Family 160 m²</button>
        </div>
        <div class="gen-row"><span class="gen-label">Bedrooms</span><div class="chips">
          <button type="button" class="chip" data-beds="0">Studio</button>
          <button type="button" class="chip" data-beds="1">1</button>
          <button type="button" class="chip" data-beds="2">2</button>
          <button type="button" class="chip active" data-beds="3">3</button>
          <button type="button" class="chip" data-beds="4">4</button>
        </div></div>
        <div class="gen-row"><span class="gen-label">Baths</span><div class="chips">
          <button type="button" class="chip" data-baths="1">1</button>
          <button type="button" class="chip active" data-baths="2">2</button>
        </div></div>
        <div class="gen-row"><span class="gen-label">About</span><div class="chips">
          <button type="button" class="chip" data-area="45">45 m²</button>
          <button type="button" class="chip" data-area="85">85 m²</button>
          <button type="button" class="chip active" data-area="160">160 m²</button>
        </div></div>
        <div class="gen-row"><span class="gen-label">Kitchen</span><div class="chips">
          <button type="button" class="chip active" data-kit="open">Open</button>
          <button type="button" class="chip" data-kit="separate">Separate</button>
        </div></div>
        <div class="gen-row"><span class="gen-label">Wet room</span><div class="chips">
          <button type="button" class="chip active" data-wet="shower">Shower</button>
          <button type="button" class="chip" data-wet="bath">Bath</button>
        </div></div>
        <div class="gen-row"><span class="gen-label">Laundry</span><div class="chips">
          <button type="button" class="chip" data-laundry="combined">Combined</button>
          <button type="button" class="chip active" data-laundry="separate">Separate</button>
        </div></div>
        <label class="brief-label">Seed
          <input name="seed" id="gen-seed" inputmode="numeric" autocomplete="off" value="${Math.floor(Math.random() * 900000) + 100000}" />
        </label>
        <div class="mode-row">
          <label class="radio"><input type="radio" name="mode" value="replace" checked /> Replace current</label>
          <label class="radio"><input type="radio" name="mode" value="new" /> New from this</label>
        </div>
        <button type="submit" class="primary">Generate plan</button>
        <button type="button" class="chip" id="gen-again">Generate again</button>
      </form>`,
      400,
    );
    const form = pop.querySelector("#gen-form");
    const setGroup = (key, value) => {
      form.querySelectorAll(`[data-${key}]`).forEach((b) => b.classList.toggle("active", b.dataset[key] === String(value)));
    };
    form.querySelectorAll("[data-beds], [data-baths], [data-area], [data-kit], [data-wet], [data-laundry]").forEach((b) => {
      b.addEventListener("click", () => {
        const key = ["beds", "baths", "area", "kit", "wet", "laundry"].find((k) => k in b.dataset);
        setGroup(key, b.dataset[key]);
      });
    });
    form.querySelectorAll("[data-inc]").forEach((b) => {
      b.addEventListener("click", () => {
        const next = !b.classList.contains("active");
        b.classList.toggle("active", next);
        b.setAttribute("aria-pressed", next ? "true" : "false");
      });
    });
    const includeOf = () => {
      const onChip = (v) => form.querySelector(`[data-inc="${v}"]`)?.classList.contains("active");
      return { plants: onChip("plants"), sofa: onChip("sofa"), bed: onChip("bed"), table: onChip("table"), tank: onChip("tank") };
    };
    const specOf = () => {
      const spec = {
        bedrooms: Number(form.querySelector("[data-beds].active")?.dataset.beds ?? 3),
        bathrooms: Number(form.querySelector("[data-baths].active")?.dataset.baths ?? 2),
        targetArea: Number(form.querySelector("[data-area].active")?.dataset.area ?? 160),
        openKitchen: form.querySelector("[data-kit].active")?.dataset.kit !== "separate",
        shower: form.querySelector("[data-wet].active")?.dataset.wet !== "bath",
        combinedLaundry: form.querySelector("[data-laundry].active")?.dataset.laundry === "combined",
        seed: String(form.querySelector("#gen-seed")?.value || "").trim() || String(Date.now()),
      };
      const brief = String(form.querySelector("#gen-brief")?.value || "").trim();
      if (brief) return { ...spec, ...parseBrief(brief) };
      return spec;
    };
    const planFromSpec = (spec) => {
      if (spec.bedrooms >= 1 && spec.bedrooms <= 3 && spec.bathrooms <= 2) {
        const plan = generateBuilding(spec);
        const check = validateGeneratedPlan(plan, spec);
        if (!check.ok) throw new Error(check.errors[0] || "Generated plan is not valid.");
        return plan;
      }
      return generateFromSpec(spec);
    };
    const run = (plan) => {
      const mode = form.querySelector('input[name="mode"]:checked')?.value || "replace";
      const include = includeOf();
      if (mode === "new") {
        state.past = [];
        state.future = [];
      }
      loadPlan({ ...withPreservedSite(plan, state.site), furniture: [] }, mode === "replace");
      placeDefaultFurniture(state, include);
      if (plan.seed != null) state.note = `seed ${plan.seed}`;
      persist.persistNow();
      render();
      hidePop();
    };
    pop.querySelectorAll("[data-preset]").forEach((b) =>
      b.addEventListener("click", () => {
        const id = b.dataset.preset;
        const preset = PRESETS[id] || PRESETS.family;
        setGroup("beds", preset.bedrooms);
        setGroup("baths", preset.bathrooms);
        setGroup("area", preset.targetArea);
        setGroup("kit", preset.openKitchen ? "open" : "separate");
        form.querySelectorAll("[data-preset]").forEach((other) => {
          const on = other === b;
          other.classList.toggle("active", on);
          other.setAttribute("aria-pressed", on ? "true" : "false");
        });
      }),
    );
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      run(planFromSpec(specOf()));
    });
    form.querySelector("#gen-again")?.addEventListener("click", () => {
      const seed = String(Math.floor(Math.random() * 900000) + 100000);
      const input = form.querySelector("#gen-seed");
      if (input) input.value = seed;
      run(planFromSpec({ ...specOf(), seed }));
    });
    const area = form.querySelector("#gen-brief");
    const stopKeys = (e) => e.stopPropagation();
    area.addEventListener("keydown", stopKeys);
    area.addEventListener("keyup", stopKeys);
    area.addEventListener("keypress", stopKeys);
    requestAnimationFrame(() => area.focus({ preventScroll: false }));
  }

  function readNum(form, name, fallback) {
    const raw = form.elements[name]?.value;
    if (raw == null || String(raw).trim() === "") return fallback;
    const n = Number(String(raw).trim().replace(/,/g, "."));
    return Number.isFinite(n) ? n : fallback;
  }

  function readHour(form, hour) {
    const raw = form.elements[`h${hour}`]?.value;
    if (raw == null || String(raw).trim() === "") return 0;
    const n = Number(String(raw).trim().replace(/,/g, "."));
    return Number.isFinite(n) ? Math.max(0, n) : 0;
  }

  function readSolar(form, prev) {
    const source = form.querySelector("[data-source].active")?.dataset.source === "appliances" ? "appliances" : "typed";
    const sunBasis = form.querySelector("[data-sun].active")?.dataset.sun === "low" ? "low" : "annual";
    const appliances = [...form.querySelectorAll("#solar-app-list .solar-app")]
      .map((row) => {
        const name = row.querySelector("[data-k=name]")?.value.trim() || "";
        const wattsRaw = row.querySelector("[data-k=watts]")?.value.trim() || "";
        const hoursRaw = row.querySelector("[data-k=hours]")?.value.trim() || "";
        const startRaw = row.querySelector("[data-k=start]")?.value.trim() || "";
        return { name, wattsRaw, hoursRaw, startRaw };
      })
      .filter((a) => a.name || a.wattsRaw || a.hoursRaw || a.startRaw)
      .map((a) => ({
        name: a.name,
        watts: Number(a.wattsRaw.replace(/,/g, ".")) || 0,
        hours: Number(a.hoursRaw.replace(/,/g, ".")) || 0,
        start: a.startRaw === "" ? null : Number(a.startRaw.replace(/,/g, ".")),
      }));
    return clonePower({
      ...prev,
      configured: true,
      source,
      sunBasis,
      dailyKwh: Math.max(0, readNum(form, "dailyKwh", 0)),
      appliances,
      peakSunHours: Math.max(0, readNum(form, "peakSunHours", prev.peakSunHours)),
      lowSunHours: Math.max(0, readNum(form, "lowSunHours", prev.lowSunHours)),
      hourlyKw: Array.from({ length: 24 }, (_, hour) => readHour(form, hour)),
      preset: form.dataset.preset === "quote" ? "quote" : "",
      autonomyDays: Math.max(0, readNum(form, "autonomyDays", prev.autonomyDays)),
      losses: clamp(readNum(form, "lossesPct", prev.losses * 100), 0, 100) / 100,
      panelW: Math.max(0, readNum(form, "panelW", prev.panelW)),
      panelArea: Math.max(0, readNum(form, "panelArea", prev.panelArea)),
      availableArea: Math.max(0, readNum(form, "availableArea", prev.availableArea)),
      dod: clamp(readNum(form, "dodPct", prev.dod * 100), 0, 100) / 100,
      includeEv: !!form.elements.includeEv?.checked,
      evKw: Math.max(0, readNum(form, "evKw", prev.evKw)),
      evHours: clamp(readNum(form, "evHours", prev.evHours), 0, 24),
    });
  }

  function powerOpts() {
    return { roofFit: roofFitCount(state.walls, state.roof, state.power?.panelArea) };
  }

  function solarPopover(anchor) {
    if (!state.power?.configured) {
      checkpoint(state);
      state.power = clonePower({ ...state.power, configured: true });
      persist.persist();
    }
    const refreshResult = () => {
      const el = pop.querySelector("#solar-result");
      if (el) el.innerHTML = solarResultHtml(sizePower(state.power, powerOpts()));
    };
    showPop(anchor, solarFormHtml(state.power, solarResultHtml(sizePower(state.power, powerOpts()))), 420);
    pop.classList.add("solar-open");
    const form = pop.querySelector("#solar-form");
    const apply = () => {
      state.power = readSolar(form, state.power);
      refreshResult();
      updateStatus();
      persist.persist();
    };
    form.addEventListener("submit", (e) => e.preventDefault());
    form.addEventListener("input", apply);
    form.addEventListener("change", apply);
    form.querySelectorAll("[data-source]").forEach((b) => {
      b.addEventListener("click", () => {
        form.querySelectorAll("[data-source]").forEach((x) => x.classList.toggle("active", x === b));
        const mode = b.dataset.source;
        const apps = form.querySelector("#solar-apps");
        const typed = form.querySelector("#solar-typed");
        if (apps) apps.hidden = mode !== "appliances";
        if (typed) typed.hidden = mode !== "typed";
        if (mode === "appliances" && !form.querySelector("#solar-app-list .solar-app")) {
          const list = form.querySelector("#solar-app-list");
          list.innerHTML = TINY_HOME_APPLIANCES.map((a) => applianceRowHtml(a)).join("");
        }
        apply();
      });
    });
    form.querySelectorAll("[data-sun]").forEach((b) => {
      b.addEventListener("click", () => {
        form.querySelectorAll("[data-sun]").forEach((x) => x.classList.toggle("active", x === b));
        apply();
      });
    });
    form.addEventListener("click", (e) => {
      const preset = e.target.closest("[data-act=preset-quote], [data-act=preset-tiny]");
      if (preset) {
        e.preventDefault();
        state.power = preset.dataset.act === "preset-quote" ? quotePower(state.power) : tinyHomePower(state.power);
        persist.persist();
        updateStatus();
        solarPopover(anchor);
        return;
      }
      if (e.target.closest("[data-act=add-app]")) {
        e.preventDefault();
        form.querySelector("#solar-app-list").insertAdjacentHTML("beforeend", applianceRowHtml());
        return;
      }
      const rm = e.target.closest("[data-act=remove-app]");
      if (rm) {
        rm.closest(".solar-app")?.remove();
        apply();
        return;
      }
      if (e.target.closest("[data-act=use-arrays]")) {
        const area = (state.equipment || [])
          .filter((eq) => eq.kind === "array")
          .reduce((sum, eq) => sum + Math.abs(eq.w) * Math.abs(eq.d), 0);
        if (area < 0.1) {
          flash("Draw an array first");
          return;
        }
        form.elements.availableArea.value = (Math.round(area * 100) / 100).toFixed(2);
        apply();
        return;
      }
      const place = e.target.closest("[data-place]");
      if (!place) return;
      apply();
      setTool(place.dataset.place);
    });
    updateStatus();
  }

  function paintBasement(form, b) {
    if (!b) return;
    const set = (name, value) => {
      const el = form.elements[name];
      if (!el || document.activeElement === el) return;
      el.value = value;
    };
    set("w", formatNum(b.w));
    set("d", formatNum(b.d));
    set("x", formatNum(b.x));
    set("z", formatNum(b.z));
    set("height", formatNum(b.height));
    set("rampWidth", formatNum(b.rampWidth));
    set("bays", String(b.bays));
    set("stairWidth", formatNum(b.stairWidth));
    set("stairX", formatNum(b.stairX));
    set("stairZ", formatNum(b.stairZ));
    const deg = (b.stairRot * 180) / Math.PI;
    set("stairDeg", formatNum(deg, Math.abs(deg % 1) < 1e-6 ? 0 : 1));
    form.querySelectorAll("[data-extend]").forEach((el) => el.classList.toggle("active", el.dataset.extend === b.extend));
    form.querySelectorAll("[data-ramp]").forEach((el) => el.classList.toggle("active", el.dataset.ramp === b.ramp));
  }

  function readBasement(form, prev, field) {
    if (!form.elements.on?.checked) return null;
    if (!prev && field === "on") return basementForPlan(state.walls, state.site);
    const base = prev || basementForPlan(state.walls, state.site);
    const extend = form.querySelector("[data-extend].active")?.dataset.extend || base.extend;
    const ramp = form.querySelector("[data-ramp].active")?.dataset.ramp || base.ramp;
    let next = {
      w: readNum(form, "w", base.w),
      d: readNum(form, "d", base.d),
      x: readNum(form, "x", base.x),
      z: readNum(form, "z", base.z),
      height: readNum(form, "height", base.height),
      extend,
      ramp,
      rampWidth: readNum(form, "rampWidth", base.rampWidth),
      bays: Math.round(readNum(form, "bays", base.bays)),
      stairX: readNum(form, "stairX", base.stairX),
      stairZ: readNum(form, "stairZ", base.stairZ),
      stairRot: (readNum(form, "stairDeg", (base.stairRot * 180) / Math.PI) * Math.PI) / 180,
      stairWidth: readNum(form, "stairWidth", base.stairWidth),
    };
    if (field === "x" || field === "z") next.extend = "none";
    if (field === "extend" && next.extend !== "none") {
      next.ramp = next.extend;
      next = fitBasement(next, state.walls);
      next = placeStair(next, state);
    } else if ((field === "w" || field === "d") && next.extend !== "none") {
      next = fitBasement(next, state.walls);
    } else if (field === "ramp" || field === "height") {
      next = placeStair(next, state);
    }
    return cloneBasement(next);
  }

  function snapBunker(world, g) {
    const p = snapPt(world, g);
    let best = p;
    let bestD = 0.35;
    for (const wall of state.walls || []) {
      for (const end of [wall.a, wall.b]) {
        const d = Math.hypot(end[0] - p[0], end[1] - p[1]);
        if (d < bestD) {
          bestD = d;
          best = [end[0], end[1]];
        }
      }
    }
    for (const stump of state.stumps || []) {
      const d = Math.hypot(stump.x - p[0], stump.z - p[1]);
      if (d < bestD) {
        bestD = d;
        best = [stump.x, stump.z];
      }
    }
    return best;
  }

  function nearestBunkerWall(world) {
    let best = null;
    let bestD = 0.45;
    for (const wall of state.bunker?.walls || []) {
      const dx = wall.b[0] - wall.a[0];
      const dz = wall.b[1] - wall.a[1];
      const len2 = dx * dx + dz * dz;
      if (len2 < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((world[0] - wall.a[0]) * dx + (world[1] - wall.a[1]) * dz) / len2));
      const d = Math.hypot(world[0] - (wall.a[0] + dx * t), world[1] - (wall.a[1] + dz * t));
      if (d < bestD) {
        bestD = d;
        best = { wall, t };
      }
    }
    return best;
  }

  function handleBunkerDown(world, g) {
    const tool = state.tool;
    if (tool === "bunker-retaining" || tool === "bunker-partition") {
      const p = snapBunker(world, g);
      state.draft = { type: "bunker-wall", kind: tool === "bunker-partition" ? "partition" : "retaining", x: p[0], z: p[1], w: 0, d: 0 };
      dragging = { type: "bunker-wall" };
      render();
      return true;
    }
    if (tool === "bunker-blast") {
      const hit = nearestBunkerWall(world);
      if (hit) {
        checkpoint(state);
        state.bunker = addBunkerOpening(state.bunker, hit.wall.id, hit.t, "blast-door");
        commit();
      }
      return true;
    }
    const feature = {
      "bunker-hatch": "stair-hatch",
      "bunker-escape": "escape-shaft",
      "bunker-column": "column",
      "bunker-sump": "sump",
      "bunker-intake": "vent-intake",
      "bunker-exhaust": "vent-exhaust",
    }[tool];
    if (feature) {
      const p = snapBunker(world, g);
      checkpoint(state);
      state.bunker = addBunkerFeature(state.bunker, feature, p[0], p[1]);
      commit();
      return true;
    }
    if (tool === "delete") {
      const hit = nearestBunkerWall(world);
      const featureHit = (state.bunker.features || []).find((item) => Math.hypot(item.x - world[0], item.z - world[1]) < 0.4);
      if (featureHit || hit) {
        checkpoint(state);
        if (featureHit) state.bunker = { ...cloneBunker(state.bunker), features: state.bunker.features.filter((item) => item.id !== featureHit.id) };
        else state.bunker = { ...cloneBunker(state.bunker), walls: state.bunker.walls.filter((wall) => wall.id !== hit.wall.id) };
        commit();
      }
      return true;
    }
    return false;
  }

  function enableBunker() {
    if (!state.bunker) {
      checkpoint(state);
      state.bunker = defaultBunker(state);
      commit();
    }
    state.bunkerLevel = "L-1";
    render();
  }

  function dockBunkerPop() {
    const pane = $(".plan-pane") || root;
    const rootR = root.getBoundingClientRect();
    const paneR = pane.getBoundingClientRect();
    const maxW = Math.min(440, Math.max(280, paneR.width - 24));
    pop.style.width = `${maxW}px`;
    pop.style.left = `${Math.max(8, paneR.right - rootR.left - maxW - 12)}px`;
    pop.style.top = `${Math.max(8, paneR.top - rootR.top + 12)}px`;
  }

  function bunkerPopover(anchor) {
    const qty = () => bunkerTakeoff(state);
    showPop(anchor, bunkerFormHtml(state.bunker, bunkerResultHtml(qty())), 440);
    pop.classList.add("bunker-open");
    const head = pop.querySelector(".pop-head");
    if (head && !head.querySelector(".pop-title")) {
      const title = document.createElement("strong");
      title.className = "pop-title";
      title.textContent = "BunkerBuilder · Structure & Quantities";
      head.insertBefore(title, head.querySelector(".pop-close"));
    }
    dockBunkerPop();
    requestAnimationFrame(() => {
      if (!pop.hidden && pop.classList.contains("bunker-open") && !pop.dataset.userPos) dockBunkerPop();
    });
    const form = pop.querySelector("#bunker-form");
    if (!form) return;
    const apply = () => {
      if (!state.bunker) return;
      checkpoint(state);
      state.bunker = cloneBunker({
        ...state.bunker,
        wallSystem: form.elements.wallSystem.value,
        soilType: form.elements.soilType.value,
        surchargePreset: form.elements.surchargePreset.value,
        foundationType: form.elements.foundationType.value,
        floorElevationM: Number(form.elements.floorElevationM.value),
        clearHeightM: Number(form.elements.clearHeightM.value),
        counterfortSpacingM: Number(form.elements.counterfortSpacingM.value),
        waterproofing: { ...state.bunker.waterproofing, tanking: form.elements.tanking.checked, agPipe: form.elements.agPipe.checked },
        ventilation: { ...state.bunker.ventilation, occupants: Number(form.elements.occupants.value) },
      });
      commit();
      const result = pop.querySelector("#bunker-result");
      if (result) result.outerHTML = bunkerResultHtml(bunkerTakeoff(state));
    };
    form.addEventListener("submit", (e) => e.preventDefault());
    form.addEventListener("change", apply);
  }

  function basementPopover(anchor) {
    const refreshResult = () => {
      const el = pop.querySelector("#basement-result");
      if (el) el.innerHTML = basementResultHtml(state);
    };
    showPop(anchor, basementFormHtml(state.basement, basementResultHtml(state)), 420);
    pop.classList.add("basement-open");
    const form = pop.querySelector("#basement-form");
    let drafted = false;
    const apply = (e) => {
      const field = e?.target?.name || e?.target?.dataset?.extend || e?.target?.dataset?.ramp || "";
      const prev = state.basement ? cloneBasement(state.basement) : null;
      const next = readBasement(form, prev, field);
      if (JSON.stringify(next) === JSON.stringify(prev)) {
        refreshResult();
        return;
      }
      if (!drafted) {
        checkpoint(state);
        drafted = true;
      }
      state.basement = next;
      if (field === "on" || field === "extend" || field === "w" || field === "d" || field === "ramp" || field === "height") {
        paintBasement(form, next);
      }
      refreshResult();
      render();
      if (field === "on" || field === "extend" || field === "ramp") {
        plan2d.fit();
        view3d?.fit(state);
      }
      persist.persist();
    };
    form.addEventListener("submit", (e) => e.preventDefault());
    form.addEventListener("input", apply);
    form.addEventListener("change", apply);
    form.querySelectorAll("[data-extend], [data-ramp]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.extend ? "extend" : "ramp";
        form.querySelectorAll(`[data-${key}]`).forEach((other) => other.classList.toggle("active", other === btn));
        apply({ target: btn });
      });
    });
    syncTools();
  }

  function materialsPopover(anchor) {
    const refreshResult = () => {
      const el = pop.querySelector("#materials-result");
      if (el) el.innerHTML = materialsResultHtml(takeoff(state), fitWarnings(state));
    };
    showPop(
      anchor,
      materialsFormHtml(state.materials, materialsResultHtml(takeoff(state), fitWarnings(state)), state.insulation),
      420,
    );
    pop.classList.add("materials-open");
    const form = pop.querySelector("#materials-form");
    let drafted = false;
    const apply = () => {
      const nextWaste = readWastage(form, state.materials.wastage);
      const nextInsul = cloneInsulation({
        type: form.elements.insulType?.value,
        rValue: readNum(form, "rValue", state.insulation?.rValue ?? 2.5),
      });
      const sameWaste = nextWaste === state.materials.wastage;
      const sameInsul =
        nextInsul.type === (state.insulation?.type || "") && nextInsul.rValue === (state.insulation?.rValue ?? 2.5);
      if (sameWaste && sameInsul) return;
      if (!drafted) {
        checkpoint(state);
        drafted = true;
      }
      if (!sameWaste) state.materials = cloneMaterials({ wastage: nextWaste });
      if (!sameInsul) state.insulation = nextInsul;
      refreshResult();
      persist.persist();
    };
    form.addEventListener("submit", (e) => e.preventDefault());
    form.addEventListener("input", apply);
    form.addEventListener("change", apply);
    form.querySelectorAll("[data-export]").forEach((btn) => {
      btn.addEventListener("click", () => {
        apply();
        exportMaterials(btn.dataset.export === "csv" ? "csv" : "json");
      });
    });
    syncTools();
  }

  function exportMaterials(kind) {
    const csv = kind === "csv";
    downloadText(
      csv ? MATERIALS_CSV_NAME : MATERIALS_JSON_NAME,
      csv ? materialsBillCsv(state) : materialsBillJson(state),
      csv ? "text/csv" : "application/json",
    );
  }

  function electricalPopover(anchor) {
    showPop(anchor, electricalFormHtml(state, state.tool, state.cableType, state.showElectrical !== false), 440);
    pop.classList.add("electrical-open");
    const form = pop.querySelector("#electrical-form");
    form.addEventListener("submit", (e) => e.preventDefault());
    form.elements.showLayer?.addEventListener("change", (e) => {
      state.showElectrical = !!e.target.checked;
      render();
    });
    form.addEventListener("click", (e) => {
      const cable = e.target.closest("[data-cable]");
      if (cable) {
        state.cableType = cable.dataset.cable;
        state.showElectrical = true;
        setTool("cable");
        return;
      }
      if (e.target.closest("[data-wire]")) {
        checkpoint(state);
        if (!commands.wireLoads()) {
          state.past.pop();
          flash("Place an appliance or IoT device to wire");
          return;
        }
        state.showElectrical = true;
        commit();
        flash("Appliances wired");
        return;
      }
      const place = e.target.closest("[data-place]");
      if (!place) return;
      state.showElectrical = true;
      setTool(place.dataset.place);
    });
    syncTools();
  }

  function plumbingPopover(anchor) {
    const plan = { fixtures: state.fixtures, pipes: state.pipes };
    showPop(anchor, plumbingFormHtml(plan, state.tool, state.pipeType, state.showPlumbing !== false), 440);
    pop.classList.add("plumbing-open");
    const form = pop.querySelector("#plumbing-form");
    form.addEventListener("submit", (e) => e.preventDefault());
    form.elements.showLayer?.addEventListener("change", (e) => {
      state.showPlumbing = !!e.target.checked;
      render();
    });
    form.addEventListener("click", (e) => {
      const pipe = e.target.closest("[data-pipe]");
      if (pipe) {
        state.pipeType = pipe.dataset.pipe;
        state.showPlumbing = true;
        setTool("pipe");
        return;
      }
      const place = e.target.closest("[data-place]");
      if (!place) return;
      state.showPlumbing = true;
      setTool(place.dataset.place);
    });
    syncTools();
  }

  function selectedRoom() {
    if (state.selection?.kind === "room") return state.rooms.find((room) => room.id === state.selection.id) || null;
    return null;
  }

  function stampRoomNow(stampId) {
    const room = selectedRoom();
    if (!room) {
      flash("Select a room to stamp");
      return false;
    }
    checkpoint(state);
    if (!applyStampToPlan(state, room, stampId || state.mepStamp)) {
      state.past.pop();
      flash("That room cannot take this stamp");
      return false;
    }
    state.showElectrical = true;
    state.showPlumbing = true;
    commit();
    flash(`${room.name} stamped`);
    return true;
  }

  function routeMepNow() {
    checkpoint(state);
    applyRouteToPlan(state);
    state.showElectrical = true;
    state.showPlumbing = true;
    commit();
    flash("Services routed");
  }

  function markWetWall() {
    if (state.selection?.kind !== "wall") {
      flash("Select a wall to mark as wet");
      return;
    }
    const wall = state.walls.find((w) => w.id === state.selection.id);
    if (!wall) return;
    checkpoint(state);
    state.mep = cloneMep(state.mep);
    state.mep.wetWalls.push({ a: [...wall.a], b: [...wall.b] });
    commit();
  }

  function mepPopover(anchor) {
    showPop(anchor, mepFormHtml(state, state.utilityLens, state.showFlowLabels !== false), 460);
    pop.classList.add("mep-open");
    const form = pop.querySelector("#mep-form");
    form.addEventListener("submit", (e) => e.preventDefault());
    form.elements.showLabels?.addEventListener("change", (e) => {
      state.showFlowLabels = !!e.target.checked;
      render();
    });
    form.addEventListener("click", (e) => {
      const lens = e.target.closest("[data-lens]");
      if (lens) {
        setUtilityLens(lens.dataset.lens);
        return;
      }
      const stamp = e.target.closest("[data-stamp]");
      if (stamp) {
        state.mepStamp = stamp.dataset.stamp;
        stampRoomNow(stamp.dataset.stamp);
        return;
      }
      const act = e.target.closest("[data-mep]");
      if (!act) return;
      if (act.dataset.mep === "stamp") stampRoomNow(state.mepStamp);
      else if (act.dataset.mep === "route") routeMepNow();
      else if (act.dataset.mep === "wet") markWetWall();
    });
    pop.querySelector("#mep-advisors")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-advisor]");
      if (btn) flash(btn.textContent);
    });
    syncTools();
  }

  function readRoof(form, prev) {
    const shape = form.querySelector("[data-shape].active")?.dataset.shape === "gable" ? "gable" : "skillion";
    const high = form.querySelector("[data-high].active")?.dataset.high || prev.high;
    return cloneRoof({
      shape,
      high,
      pitch: readNum(form, "pitch", prev.pitch),
      eave: readNum(form, "eaveMm", prev.eave * 1000) / 1000,
      gable: readNum(form, "gableMm", prev.gable * 1000) / 1000,
      rainfall: readNum(form, "rainfall", prev.rainfall),
      fillWalls: !!form.elements.fillWalls?.checked,
    });
  }

  function roofPopover(anchor) {
    const view = () =>
      roofResultHtml(
        roofModel(state.walls, state.roof),
        roofFitCount(state.walls, state.roof, state.power?.panelArea),
        fitWarnings(state),
      );
    const refreshResult = () => {
      const el = pop.querySelector("#roof-result");
      if (el) el.innerHTML = view();
    };
    showPop(anchor, roofFormHtml(state.roof, view()), 420);
    pop.classList.add("roof-open");
    const form = pop.querySelector("#roof-form");
    let drafted = false;
    const apply = () => {
      const next = readRoof(form, state.roof);
      const highRow = form.querySelector("#roof-high");
      if (highRow) highRow.hidden = next.shape !== "skillion";
      if (JSON.stringify(next) === JSON.stringify(cloneRoof(state.roof))) {
        refreshResult();
        return;
      }
      if (!drafted) {
        checkpoint(state);
        drafted = true;
      }
      state.roof = next;
      refreshResult();
      render();
      persist.persist();
    };
    form.addEventListener("submit", (e) => e.preventDefault());
    form.addEventListener("input", apply);
    form.addEventListener("change", apply);
    form.querySelectorAll("[data-shape], [data-high]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.shape ? "shape" : "high";
        form.querySelectorAll(`[data-${key}]`).forEach((other) => other.classList.toggle("active", other === btn));
        apply();
      });
    });
    syncTools();
  }

  function readSun(form, prev) {
    const date = String(form.elements.date?.value || "").trim();
    const time = String(form.elements.time?.value || "").trim();
    return cloneSun({
      date: date || prev.date,
      time: time || prev.time,
      lat: readNum(form, "lat", prev.lat),
      lon: readNum(form, "lon", prev.lon),
      tz: readNum(form, "tz", prev.tz),
    });
  }

  function sunPopover(anchor) {
    const view = () => sunResultHtml(state.sun, state.walls);
    const refreshResult = () => {
      const el = pop.querySelector("#sun-result");
      if (el) el.innerHTML = view();
    };
    showPop(anchor, sunFormHtml(state.sun, view()), 420);
    pop.classList.add("sun-open");
    const form = pop.querySelector("#sun-form");
    let drafted = false;
    const apply = () => {
      const next = readSun(form, state.sun);
      if (JSON.stringify(next) === JSON.stringify(cloneSun(state.sun))) {
        refreshResult();
        return;
      }
      if (!drafted) {
        checkpoint(state);
        drafted = true;
      }
      state.sun = next;
      refreshResult();
      render();
      persist.persist();
    };
    form.addEventListener("submit", (e) => e.preventDefault());
    form.addEventListener("input", apply);
    form.addEventListener("change", apply);
    syncTools();
  }

  function readWastage(form, prev) {
    const raw = form.elements.wastagePct?.value;
    if (raw == null || String(raw).trim() === "") return prev;
    const n = Number(String(raw).trim().replace(/,/g, "."));
    if (!Number.isFinite(n)) return prev;
    return clamp(n, 0, 100) / 100;
  }

  const menus = [
    { btn: $("#file-btn"), menu: $("#file-menu") },
    { btn: $("#export-btn"), menu: $("#export-menu") },
    { btn: $("#design-btn"), menu: $("#design-menu") },
    { btn: $("#view-btn"), menu: $("#view-menu") },
  ].filter((entry) => entry.btn && entry.menu);
  const fileMenu = $("#file-menu");
  const exportMenu = $("#export-menu");

  function menuItems(menu) {
    return [...menu.querySelectorAll("[role=menuitem]")];
  }

  function openMenuEntry() {
    return menus.find((entry) => !entry.menu.hidden) || null;
  }

  function closeMenus(restoreFocus = false) {
    const open = openMenuEntry();
    for (const entry of menus) {
      entry.menu.hidden = true;
      entry.btn.setAttribute("aria-expanded", "false");
    }
    if (restoreFocus) open?.btn.focus();
  }

  function placeMenu(btn, menu) {
    const r = btn.getBoundingClientRect();
    const width = menu.offsetWidth || 220;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    menu.style.left = `${left}px`;
    menu.style.top = `${r.bottom + 6}px`;
  }

  function openAppMenu(entry, focusItem = true) {
    hidePop();
    hideMenu();
    closeMenus();
    entry.menu.hidden = false;
    entry.btn.setAttribute("aria-expanded", "true");
    placeMenu(entry.btn, entry.menu);
    if (focusItem) menuItems(entry.menu)[0]?.focus();
  }

  function toggleAppMenu(entry) {
    if (entry.menu.hidden) openAppMenu(entry);
    else closeMenus();
  }

  function visibleAnchor(el, fallbackSel) {
    if (el && el.getClientRects().length) return el;
    return $(fallbackSel) || el;
  }

  fileMenu.querySelector("[data-f=new]").onclick = () => {
    closeMenus();
    loadPlan({ walls: [], openings: [], labels: [], furniture: [], decks: [], floors: [], steps: [], stumps: [] }, true);
  };
  fileMenu.querySelector("[data-f=wizard]").onclick = () => {
    closeMenus();
    openWizard();
  };
  fileMenu.querySelector("[data-f=templates]").onclick = () => {
    closeMenus();
    openGallery();
  };
  fileMenu.querySelector("[data-f=intro]").onclick = () => {
    closeMenus();
    showSplash({ replay: true });
  };
  fileMenu.querySelector("[data-f=services]").onclick = () => {
    closeMenus();
    try {
      loadPlan(servicesDemoPlan(), true);
    } catch (err) {
      showError(err.message || "Could not open the services demonstration");
    }
  };
  fileMenu.querySelector("[data-f=hilltop]").onclick = () => {
    closeMenus();
    try {
      loadPlan(hilltopOffGridPlan(), true);
    } catch (err) {
      showError(err.message || "Could not open the hilltop retreat");
    }
  };
  fileMenu.querySelector("[data-f=open]").onclick = () => {
    closeMenus();
    $("#file-in").click();
  };
  fileMenu.querySelector("[data-f=import-plans]").onclick = () => {
    closeMenus();
    $("#file-in").click();
  };
  fileMenu.querySelector("[data-f=save]").onclick = () => {
    closeMenus();
    downloadText("neeky-plan.json", JSON.stringify(serializePlan(state), null, 2), "application/json");
  };
  exportMenu.querySelector("[data-f=glb]").onclick = async () => {
    closeMenus();
    try {
      const bin = await houseGlb(state);
      downloadBlob("neeky-house.glb", new Blob([bin], { type: "model/gltf-binary" }));
    } catch {
      showError("The 3D model could not be exported.");
    }
  };
  exportMenu.querySelectorAll("[data-f=svg], [data-f=pdf], [data-f=dxf]").forEach((btn) => {
    btn.onclick = () => {
      closeMenus();
      const kind = btn.dataset.f;
      const file = exportSheet(state, kind === "dxf" ? "dxf" : kind, Number(btn.dataset.scale || 50));
      downloadBlob(file.name, file.blob);
    };
  });
  fileMenu.querySelector("[data-f=stumps]").onclick = () => {
    closeMenus();
    commands.edit(() => commands.fillStumps());
  };
  fileMenu.querySelector("[data-f=ground]").onclick = () => {
    closeMenus();
    setTool("ground");
  };
  exportMenu.querySelector("[data-f=materials-json]").onclick = () => {
    closeMenus();
    exportMaterials("json");
  };
  exportMenu.querySelector("[data-f=materials-csv]").onclick = () => {
    closeMenus();
    exportMaterials("csv");
  };

  function fmtNum(n) {
    if (!Number.isFinite(n)) return "";
    return (Math.round(n * 100) / 100).toFixed(2);
  }
  function parseLen(v) {
    const n = Number(String(v).trim().replace(/m$/i, "").replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  function rotDeg(rot) {
    const d = Math.round((((rot || 0) * 180) / Math.PI) % 360);
    return (d + 360) % 360;
  }

  function anchorWorld() {
    const sel = state.selection;
    const obj = selectedObj(state);
    if (!sel || !obj) return null;
    if (sel.kind === "furniture") return [obj.x, obj.z];
    if (sel.kind === "stump" || sel.kind === "steps" || sel.kind === "fitting" || sel.kind === "fixture") return [obj.x, obj.z];
    if (sel.kind === "cable" || sel.kind === "pipe") return [(obj.a[0] + obj.b[0]) / 2, (obj.a[1] + obj.b[1]) / 2];
    if (sel.kind === "deck" || sel.kind === "floor" || sel.kind === "equipment" || sel.kind === "ground") {
      const d = sel.kind === "deck" ? normalizeDeck(obj) : sel.kind === "floor" ? normalizeFloor(obj) : obj;
      return [d.x + Math.abs(d.w) / 2, d.z + Math.abs(d.d) / 2];
    }
    if (sel.kind === "wall") return [(obj.a[0] + obj.b[0]) / 2, (obj.a[1] + obj.b[1]) / 2];
    if (sel.kind === "room") return obj.centroid;
    const wall = state.walls.find((w) => w.id === obj.wallId);
    if (!wall) return null;
    return [wall.a[0] + (wall.b[0] - wall.a[0]) * obj.t, wall.a[1] + (wall.b[1] - wall.a[1]) * obj.t];
  }

  function inspectorSignature() {
    const sel = state.selection;
    const obj = selectedObj(state);
    if (!sel || !obj || state.chain) return "";
    if (sel.kind === "furniture") return `f:${obj.id}:${obj.type}:${obj.locked ? 1 : 0}`;
    if (sel.kind === "opening") return `o:${obj.id}:${obj.type}`;
    if (sel.kind === "wall") return `w:${obj.id}`;
    if (sel.kind === "room") return `r:${obj.id}:${roomCover(obj)}:${(state.fittings || []).length}:${(state.fixtures || []).length}:${(state.mep?.nodes || []).length}`;
    if (sel.kind === "deck") return `deck:${obj.id}:${obj.kind}`;
    if (sel.kind === "floor") return `floor:${obj.id}:${obj.cover}:${obj.thickness}:${obj.elevation}`;
    if (sel.kind === "steps") return `steps:${obj.id}`;
    if (sel.kind === "stump") return `stump:${obj.id}`;
    if (sel.kind === "ground") return `ground:${obj.id}:${obj.grade}:${obj.fall}`;
    if (sel.kind === "fitting") return `fit:${obj.id}:${obj.kind}:${fittingMountH(obj)}`;
    if (sel.kind === "cable") return `cable:${obj.id}:${obj.type}:${dist(obj.a, obj.b).toFixed(2)}`;
    if (sel.kind === "fixture") return `fix:${obj.id}:${obj.kind}`;
    if (sel.kind === "pipe") return `pipe:${obj.id}:${obj.type}:${dist(obj.a, obj.b).toFixed(2)}`;
    if (sel.kind === "mep") return `mep:${obj.id || obj.kind}:${obj.x}:${obj.z}`;
    if (sel.kind === "equipment") return `eq:${obj.id}:${obj.kind}:${obj.mount}`;
    return "";
  }

  function fieldValue(obj, field) {
    const sel = state.selection;
    if (field === "name") {
      if (sel?.kind === "room" || sel?.kind === "deck" || sel?.kind === "floor" || sel?.kind === "equipment" || sel?.kind === "ground") return obj.name || "";
      return obj.name || (obj.type === "tank" ? "Blue-tongue" : FURN[obj.type]?.label || "");
    }
    if (field === "len") return fmtNum(wallLen(obj));
    if (field === "inColour") return wallFacePaint(obj.inside)?.colour || "";
    if (field === "outColour") return wallFacePaint(obj.outside)?.colour || "";
    if (field === "inCoats") return wallFacePaint(obj.inside) ? String(wallFacePaint(obj.inside).coats) : "";
    if (field === "outCoats") return wallFacePaint(obj.outside) ? String(wallFacePaint(obj.outside).coats) : "";
    if (field === "width") return fmtNum(obj.width);
    if (field === "height") return fmtNum(obj.height);
    if (field === "sill") return fmtNum(obj.sill || 0);
    if (field === "h") return fmtNum(obj.h ?? FURN[obj.type]?.h);
    if (field === "w" || field === "dia") return fmtNum(obj.w);
    if (field === "d") return fmtNum(obj.d);
    if (field === "rot") return String(rotDeg(obj.rot));
    if (field === "count") return String(obj.count || 0);
    if (field === "going") return fmtNum(obj.going);
    if (field === "size") return fmtNum(obj.size);
    if (field === "elevation") return fmtNum(obj.elevation || 0);
    if (field === "thickness") return fmtNum(obj.thickness ?? 0.12);
    if (field === "cover") return sel?.kind === "room" ? roomCover(obj) : normalizeCover(obj.cover) || "timber";
    if (field === "grade") return String(Math.round((Number(obj.grade) || 0) * 10) / 10);
    if (field === "fall") return obj.fall || "south";
    if (field === "mountH") return fmtNum(fittingMountH(obj));
    if (field === "tilt" || field === "azimuth") return String(Math.round(Number(obj[field]) || 0));
    if (field === "mount") return obj.mount || "ground";
    return "";
  }

  function writeField(obj, field, raw, kind = state.selection?.kind) {
    if (field === "name") {
      const text = String(raw).trim().slice(0, 32);
      if (kind === "room") {
        obj.name = text || "Room";
        state.labels = labelsFromRooms(state.rooms);
        return;
      }
      if (kind === "deck") {
        obj.name = text || (obj.kind === "veranda" ? "Veranda" : "Deck");
        return;
      }
      if (kind === "floor") {
        obj.name = text || "Floor";
        return;
      }
      if (kind === "ground") {
        obj.name = text || "Pad";
        return;
      }
      if (kind === "equipment") {
        obj.name = text || EQUIP[obj.kind]?.label || "Equipment";
        return;
      }
      const fallback = obj.type === "tank" ? "Blue-tongue" : FURN[obj.type]?.label || "";
      obj.name = !text || text === fallback ? "" : text;
      return;
    }
    if (kind === "equipment" && field === "mount") {
      if (MOUNTS.includes(raw)) obj.mount = raw;
      return;
    }
    if (kind === "ground" && field === "fall") {
      if (["north", "south", "east", "west"].includes(raw)) obj.fall = raw;
      return;
    }
    if ((kind === "room" || kind === "floor") && field === "cover") {
      const next = normalizeCover(raw);
      if (next) {
        obj.cover = next;
        if (kind === "room") state.labels = labelsFromRooms(state.rooms);
      }
      return;
    }
    if (kind === "wall" && (field === "inColour" || field === "outColour" || field === "inCoats" || field === "outCoats")) {
      const face = field.startsWith("in") ? "inside" : "outside";
      const current = wallFacePaint(obj[face]);
      if (field === "inColour" || field === "outColour") {
        const text = String(raw).trim();
        if (!text) {
          setWallFace(obj, face, "", 0);
          return;
        }
        const colour = normalizeColour(text);
        if (!colour) return;
        setWallFace(obj, face, colour, current?.coats ?? DEFAULT_COATS);
        return;
      }
      const coats = Math.round(Number(raw));
      if (!Number.isFinite(coats)) return;
      if (!current) return;
      setWallFace(obj, face, current.colour, coats);
      return;
    }
    const n = typeof raw === "number" ? raw : parseLen(raw);
    if (n == null) return;
    if (kind === "wall" && field === "len") {
      commands.setWallLength(obj, n);
      return;
    }
    if (kind === "opening") {
      const wall = state.walls.find((w) => w.id === obj.wallId);
      if (field === "width") {
        const max = wall ? Math.max(0.4, wallLen(wall) - 0.2) : 3;
        obj.width = clamp(n, 0.4, max);
        if (wall) obj.t = clampOpening(wall, obj.t, obj.width);
      } else if (field === "height") obj.height = clamp(n, 0.3, 2.6);
      else if (field === "sill") obj.sill = clamp(n, 0, 2.2);
      const sill = obj.sill || 0;
      if (sill + obj.height > 2.65) {
        if (field === "sill") obj.sill = Math.max(0, 2.65 - obj.height);
        else obj.height = Math.max(0.3, 2.65 - sill);
      }
      return;
    }
    if (kind === "deck" && (field === "w" || field === "d")) {
      obj[field] = clamp(n, 0.4, 40);
      return;
    }
    if (kind === "floor") {
      if (field === "w" || field === "d") obj[field] = clamp(n, 0.4, 40);
      else if (field === "thickness") obj.thickness = clamp(n, 0.04, 0.4);
      else if (field === "elevation") obj.elevation = clamp(n, -2, 4);
      else if (field === "rot") obj.rot = (n * Math.PI) / 180;
      return;
    }
    if (kind === "steps") {
      if (field === "width") obj.width = clamp(n, 0.6, 4);
      else if (field === "count") obj.count = clamp(Math.round(n), 1, 20);
      else if (field === "going") obj.going = clamp(n, 0.15, 0.5);
      return;
    }
    if (kind === "stump" && field === "size") {
      obj.size = clamp(n, 0.08, 0.45);
      return;
    }
    if (kind === "ground") {
      if (field === "w" || field === "d") obj[field] = clamp(n, 0.4, 80);
      else if (field === "elevation") obj.elevation = clamp(n, -8, 8);
      else if (field === "grade") obj.grade = clamp(n, 0, 25);
      return;
    }
    if (kind === "fitting" && field === "mountH") {
      obj.mountH = clamp(n, 0, 2.7);
      return;
    }
    if (kind === "equipment") {
      if (field === "w" || field === "d") obj[field] = clamp(n, obj.kind === "array" ? 0.6 : 0.15, obj.kind === "array" ? 40 : 4);
      else if (field === "tilt") obj.tilt = clamp(n, 0, 90);
      else if (field === "azimuth") obj.azimuth = ((n % 360) + 360) % 360;
      return;
    }
    if (kind !== "furniture") return;
    setFurnitureDim(obj, field, n);
  }

  function inspectorBody() {
    const sel = state.selection;
    const obj = selectedObj(state);
    if (!sel || !obj) return "";
    if (sel.kind === "wall") {
      const labels = faceLabels(obj, state.walls);
      return [
        inspField("len", "Length m", fieldValue(obj, "len"), true),
        colourField("inColour", `${labels.inside} colour`, fieldValue(obj, "inColour")),
        inspField("inCoats", `${labels.inside} coats`, fieldValue(obj, "inCoats")),
        colourField("outColour", `${labels.outside} colour`, fieldValue(obj, "outColour")),
        inspField("outCoats", `${labels.outside} coats`, fieldValue(obj, "outCoats")),
      ].join("");
    }
    if (sel.kind === "opening") {
      const bits = [inspField("width", "Width m", fieldValue(obj, "width")), inspField("height", "Height m", fieldValue(obj, "height"))];
      if (obj.type === "window") bits.push(inspField("sill", "Sill m", fieldValue(obj, "sill"), true));
      return bits.join("");
    }
    if (sel.kind === "room") {
      return `${nameField(obj.name || "")}${coverField(roomCover(obj))}<p class="insp-read">${escapeHtml(roomAreaText(obj))}</p>${roomMepHtml(state, obj)}${mepResultHtml(state)}`;
    }
    if (sel.kind === "deck") {
      return [nameField(obj.name || ""), inspField("w", "Width m", fieldValue(obj, "w")), inspField("d", "Depth m", fieldValue(obj, "d"))].join("");
    }
    if (sel.kind === "floor") {
      return [
        nameField(obj.name || "Floor"),
        coverField(normalizeCover(obj.cover) || "timber"),
        inspField("w", "Width m", fieldValue(obj, "w")),
        inspField("d", "Depth m", fieldValue(obj, "d")),
        inspField("rot", "Angle °", fieldValue(obj, "rot"), true),
        inspField("elevation", "Elevation (m)", fieldValue(obj, "elevation"), true),
        inspField("thickness", "Thickness m", fieldValue(obj, "thickness"), true),
      ].join("");
    }
    if (sel.kind === "steps") {
      return [inspField("width", "Width m", fieldValue(obj, "width")), inspField("count", "Risers", fieldValue(obj, "count")), inspField("going", "Going m", fieldValue(obj, "going"), true)].join("");
    }
    if (sel.kind === "stump") return inspField("size", "Size m", fieldValue(obj, "size"), true);
    if (sel.kind === "ground") {
      return [
        nameField(obj.name || "Pad"),
        inspField("elevation", "Elevation (m)", fieldValue(obj, "elevation"), true),
        inspField("grade", "Grade °", fieldValue(obj, "grade")),
        fallField(obj.fall || "south"),
        inspField("w", "Width m", fieldValue(obj, "w")),
        inspField("d", "Depth m", fieldValue(obj, "d")),
      ].join("");
    }
    if (sel.kind === "fitting") {
      return `<p class="insp-read">${escapeHtml(FITTING[obj.kind]?.label || "Fitting")}</p>${inspField("mountH", "Height m AFFL", fieldValue(obj, "mountH"), true)}`;
    }
    if (sel.kind === "cable") return `<p class="insp-read">${escapeHtml(fmt(dist(obj.a, obj.b)))}</p>`;
    if (sel.kind === "fixture") return `<p class="insp-read">${escapeHtml(FIXTURE[obj.kind]?.label || "Fixture")}</p>`;
    if (sel.kind === "pipe") return `<p class="insp-read">${escapeHtml(fmt(dist(obj.a, obj.b)))}</p>`;
    if (sel.kind === "mep") return `<p class="insp-read">${escapeHtml(NODE[obj.kind]?.label || "MEP node")}</p>`;
    if (sel.kind === "equipment") {
      const bits = [nameField(obj.name || ""), inspField("w", "Width m", fieldValue(obj, "w")), inspField("d", "Depth m", fieldValue(obj, "d"))];
      if (obj.kind === "array") {
        bits.push(mountField(obj.mount || "ground"));
        bits.push(inspField("tilt", "Tilt °", fieldValue(obj, "tilt")));
        bits.push(inspField("azimuth", "Azimuth °", fieldValue(obj, "azimuth"), true));
      }
      bits.push(`<p class="insp-read">${escapeHtml(powerInspectorText(state.power, powerOpts()))}</p>`);
      return bits.join("");
    }
    if (obj.type === "tank") {
      return `${nameField(fieldValue(obj, "name"))}<p class="insp-read">1.80 × 0.60 m · snaps to a wall</p>${inspField("h", "Height m", fieldValue(obj, "h"), true)}`;
    }
    if (obj.type === "plant") {
      return `${nameField(fieldValue(obj, "name"))}${inspField("dia", "Diameter m", fieldValue(obj, "dia"))}${inspField("h", "Height m", fieldValue(obj, "h"))}`;
    }
    return [
      nameField(fieldValue(obj, "name")),
      inspField("w", "Width m", fieldValue(obj, "w")),
      inspField("d", "Depth m", fieldValue(obj, "d")),
      inspField("h", "Height m", fieldValue(obj, "h")),
      inspField("rot", "Angle °", fieldValue(obj, "rot"), true),
    ].join("");
  }

  function bindInspectorFields(el) {
    el.querySelectorAll("[data-field]").forEach((input) => {
      let base = null;
      input.addEventListener("focus", () => {
        base = snapshot(state);
        input.dataset.kind = state.selection?.kind || "";
        input.dataset.sid = state.selection?.id || "";
        if (input.dataset.field !== "name") requestAnimationFrame(() => input.select());
      });
      const commitField = () => {
        if (!base) return;
        const obj = objectBy(state, input.dataset.kind, input.dataset.sid);
        if (obj) writeField(obj, input.dataset.field, input.value, input.dataset.kind);
        const prev = base;
        base = null;
        if (JSON.stringify(snapshot(state)) === JSON.stringify(prev)) {
          refreshInspectorValues();
          return;
        }
        state.past.push(prev);
        if (state.past.length > 60) state.past.shift();
        state.future = [];
        commit();
      };
      input.addEventListener("input", () => {
        const obj = objectBy(state, input.dataset.kind, input.dataset.sid) || selectedObj(state);
        if (!obj) return;
        writeField(obj, input.dataset.field, input.value, input.dataset.kind || state.selection?.kind);
        paintLive();
      });
      input.addEventListener("change", commitField);
      input.addEventListener("blur", commitField);
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          input.blur();
        }
      });
    });
    el.querySelector("[data-insp-close]")?.addEventListener("click", (e) => {
      e.stopPropagation();
      hideMenu();
      state.selection = null;
      render();
    });
    el.querySelector("#insp-more")?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!$("#ctx-menu").hidden) {
        hideMenu();
        return;
      }
      state.menuAt = anchorWorld();
      const r = e.currentTarget.getBoundingClientRect();
      openMenu(r.left, r.bottom + 6);
    });
  }

  function refreshInspectorValues() {
    const el = $("#inspector");
    const obj = selectedObj(state);
    if (!obj) return;
    const kicker = el.querySelector(".insp-kicker");
    if (kicker) kicker.textContent = kickerFor(state.selection, obj);
    el.querySelectorAll("[data-field]").forEach((input) => {
      if (input === document.activeElement) return;
      const next = fieldValue(obj, input.dataset.field);
      if (input.value !== next) input.value = next;
    });
    const read = el.querySelector(".insp-read");
    if (read && state.selection?.kind === "room") read.textContent = roomAreaText(obj);
  }

  function placeInspector() {
    const el = $("#inspector");
    if (el.hidden || el.dataset.userPos) return;
    el.classList.add("docked");
    el.style.left = "";
    el.style.top = "";
    el.style.bottom = "";
  }

  let liveQueued = false;
  function paintLive() {
    if (liveQueued) return;
    liveQueued = true;
    requestAnimationFrame(() => {
      liveQueued = false;
      plan2d.draw();
      view3d?.setSelectedRoom(state.selection?.kind === "room" ? state.selection.id : null);
      if (state.view !== "plan") view3d?.rebuild(state);
      updateStatus();
      refreshInspectorValues();
      placeInspector();
    });
  }

  function syncInspector() {
    const el = $("#inspector");
    const sig = inspectorSignature();
    if (!sig) {
      inspectorSig = "";
      el.hidden = true;
      delete el.dataset.userPos;
      return;
    }
    if (sig !== inspectorSig) {
      inspectorSig = sig;
      el.hidden = false;
      el.innerHTML = inspectorHtml(kickerFor(state.selection, selectedObj(state)), inspectorBody());
      bindInspectorFields(el);
    } else {
      el.hidden = false;
      refreshInspectorValues();
    }
    if (state.focusField) {
      const field = state.focusField;
      state.focusField = null;
      const input = el.querySelector(`[data-field="${field}"]`);
      input?.focus();
      input?.select?.();
    }
    placeInspector();
  }

  function hideMenu() {
    const menu = $("#ctx-menu");
    menu.hidden = true;
    menu.innerHTML = "";
  }

  function openMenu(clientX, clientY) {
    const menu = $("#ctx-menu");
    const obj = selectedObj(state);
    const splitT = state.selection?.kind === "wall" && obj ? commands.splitParam(obj) : null;
    const html = menuHtml(state, obj, splitT);
    if (!html) {
      hideMenu();
      return;
    }
    menu.innerHTML = html;
    menu.hidden = false;
    const rootR = root.getBoundingClientRect();
    const pad = 8;
    const topMin = 60;
    const bottomMax = rootR.height - 44;
    menu.style.maxHeight = `${Math.max(180, bottomMax - topMin)}px`;
    const w = menu.offsetWidth || 210;
    const h = menu.offsetHeight || 180;
    let x = clientX - rootR.left;
    let y = clientY - rootR.top;
    if (x + w > rootR.width - pad) x = rootR.width - w - pad;
    if (y + h > bottomMax) y = bottomMax - h;
    if (y < topMin) y = topMin;
    menu.style.left = `${Math.max(pad, Math.round(x))}px`;
    menu.style.top = `${Math.round(y)}px`;
  }

  const plan2d = createPlan2D(canvas2d, () => state, actions);
  import("./view3d.js")
    .then((mod) => {
      if (!alive) return null;
      view3d = mod.createView3D(canvas3d);
      view3d.setOnRoomClick((id) => {
        hideMenu();
        if (state.tool === "flooring") {
          commands.edit(() => commands.paintCover("room", id, state.flooring));
          return;
        }
        state.selection = { kind: "room", id };
        render();
      });
      view3d.setOnFloorClick((id) => {
        hideMenu();
        if (state.tool === "flooring") {
          commands.edit(() => commands.paintCover("floor", id, state.flooring));
          return;
        }
        state.selection = { kind: "floor", id };
        render();
      });
      view3d.setOnFurnClick((id) => {
        hideMenu();
        state.selection = { kind: "furniture", id };
        render();
      });
      view3d.setOnEquipClick((id) => {
        hideMenu();
        state.selection = { kind: "equipment", id };
        render();
      });
      view3d.setOnEmptyClick(() => {
        hideMenu();
        hidePop();
        if (!state.selection) return;
        state.selection = null;
        render();
      });
      view3d.setOnContext((hit, x, y) => {
        if (!hit) {
          hideMenu();
          return;
        }
        state.chain = null;
        state.preview = null;
        state.ghost = null;
        state.draft = null;
        dragging = null;
        state.selection = { kind: hit.kind, id: hit.id };
        state.menuAt = anchorWorld();
        hidePop();
        render();
        openMenu(x, y);
      });
      view3d.setTerrainHandlers({
        hover(hit) {
          if (!state.terrainMode) return;
          hoverTerrain([hit.x, hit.z]);
        },
        down(hit) {
          if (!state.terrainMode) return;
          beginTerrainStroke([hit.x, hit.z]);
        },
        move(hit) {
          if (!state.terrainMode) return;
          hoverTerrain([hit.x, hit.z]);
          if (dragging?.type === "terrain") moveTerrainStroke([hit.x, hit.z]);
        },
        up(hit) {
          if (!state.terrainMode) return;
          if (hit) hoverTerrain([hit.x, hit.z]);
          if (dragging?.type === "terrain") endTerrainStroke();
        },
      });
      view3d.setTerrainMode(state.terrainMode);
      view3d.setPlaceHandlers({
        down(hit) {
          if (!state.placeMode) return;
          beginPlaceDrag([hit.x, hit.z]);
        },
        move(hit) {
          if (!state.placeMode) return;
          movePlaceDrag([hit.x, hit.z]);
        },
        up() {
          if (!state.placeMode) return;
          if (dragging?.type === "place-move" || dragging?.type === "place-rotate") endPlaceDrag();
        },
      });
      view3d.setPlaceMode(state.placeMode);
      view3d.rebuild(state);
      if (state.view !== "plan") view3d.resize();
      if (topViewWanted) view3d.topView(state);
      else view3d.fit(state);
      return view3d;
    })
    .catch((err) => {
      console.error(err);
      return null;
    });

  root.addEventListener("input", (e) => {
    if (e.target.id === "template-search") {
      galleryFilter = { ...galleryFilter, search: e.target.value || "" };
      galleryPick = syncGalleryPick(galleryPick, galleryFilter);
      const grid = $("#templates-grid");
      if (grid) {
        const html = galleryHtml(galleryFilter, galleryPick, galleryOpts);
        const wrap = document.createElement("div");
        wrap.innerHTML = html;
        grid.innerHTML = wrap.querySelector("#templates-grid")?.innerHTML || "";
        paintGalleryThumbs(grid);
      }
      const search = $("#template-search");
      if (search) {
        const end = search.value.length;
        search.focus();
        search.setSelectionRange(end, end);
      }
      return;
    }
    if (e.target.id === "bunker-section") {
      state.bunkerSection = Number(e.target.value);
      state.bunkerSectionOn = true;
      render();
      return;
    }
    if (e.target.id === "terrain-radius") {
      state.terrainBrush = { ...state.terrainBrush, radius: Number(e.target.value) };
      const label = $("#terrain-radius-val");
      if (label) label.textContent = `${Number(e.target.value).toFixed(2)} m`;
      plan2d.draw();
      view3d?.setTerrainHover(state);
    }
  });
  root.addEventListener("change", (e) => {
    if (e.target.id === "terrain-target") {
      const raw = String(e.target.value).trim();
      const n = raw === "" ? null : Number(raw.replace(",", "."));
      state.terrainBrush = { ...state.terrainBrush, target: Number.isFinite(n) ? n : null };
    }
    if (e.target.id === "terrain-water") {
      commands.edit(() => commands.setWater(e.target.checked ? DEFAULT_WATER : null));
      const panel = $("#terrain-panel");
      if (panel) panel.dataset.ready = "";
      render();
    }
    if (e.target.id === "place-x" || e.target.id === "place-z" || e.target.id === "place-angle" || e.target.id === "place-floor") {
      const n = Number(String(e.target.value).trim().replace(/,/g, "."));
      if (!Number.isFinite(n)) return;
      if (e.target.id === "place-x") nudgePlace({ x: n });
      if (e.target.id === "place-z") nudgePlace({ z: n });
      if (e.target.id === "place-angle") nudgePlace({ angleDeg: n - (Number(state.placeAngleDeg) || 0) });
      if (e.target.id === "place-floor") nudgePlace({ floorY: n });
      const panel = $("#place-panel");
      if (panel) panel.dataset.ready = "";
      render();
      return;
    }
    if (e.target.id === "place-autoseat") {
      nudgePlace({ autoSeat: e.target.checked });
      return;
    }
    if (e.target.id === "place-clearance") {
      const n = Number(String(e.target.value).trim().replace(",", "."));
      if (Number.isFinite(n)) applyPlaceFoundation(state.site?.foundation || "stumps", n);
      return;
    }
    if (e.target.id === "template-style" || e.target.id === "template-beds" || e.target.id === "template-baths" || e.target.id === "template-area") {
      galleryFilter = {
        search: $("#template-search")?.value || "",
        style: $("#template-style")?.value || "",
        beds: $("#template-beds")?.value || "",
        baths: $("#template-baths")?.value || "",
        area: $("#template-area")?.value || "",
      };
      requestAnimationFrame(() => renderGallery());
      return;
    }
    if (e.target.id === "template-foundation") galleryOpts.foundation = e.target.value;
    if (e.target.id === "template-clearance") galleryOpts.clearance = Number(e.target.value);
    if (e.target.id === "terrain-water-h") {
      const n = Number(String(e.target.value).trim().replace(",", "."));
      if (Number.isFinite(n)) commands.edit(() => commands.setWater(n));
    }
    if (e.target.id === "place-x" || e.target.id === "place-z" || e.target.id === "place-angle" || e.target.id === "place-floor") {
      const n = Number(String(e.target.value).trim().replace(/,/g, "."));
      if (!Number.isFinite(n)) return;
      if (e.target.id === "place-x") nudgePlace({ x: n });
      if (e.target.id === "place-z") nudgePlace({ z: n });
      if (e.target.id === "place-angle") nudgePlace({ angleDeg: n - (Number(state.placeAngleDeg) || 0) });
      if (e.target.id === "place-floor") nudgePlace({ floorY: n });
      const panel = $("#place-panel");
      if (panel) panel.dataset.ready = "";
      render();
      return;
    }
    if (e.target.id === "place-autoseat") {
      nudgePlace({ autoSeat: e.target.checked });
    }
  });

  root.addEventListener("click", (e) => {
    const tool = e.target.closest("button[data-tool]");
    if (tool) {
      closeMenus();
      setTool(tool.dataset.tool);
    }
    const coverBtn = e.target.closest("#flooring-palette [data-cover]");
    if (coverBtn && normalizeCover(coverBtn.dataset.cover)) {
      state.flooring = coverBtn.dataset.cover;
      render();
    }
    const view = e.target.closest("button[data-view]");
    if (view) setView(view.dataset.view);
    const viewMenu = e.target.closest("button[data-view-menu]");
    if (viewMenu) {
      closeMenus();
      setView(viewMenu.dataset.viewMenu);
    }
    if (e.target.closest("#plan-tilt-btn") || e.target.closest("#plan-tilt-menu")) {
      closeMenus();
      setPlanExtrude(!state.planExtrude);
    }
    if (e.target.closest("#plan-reset-2d")) setPlanExtrude(false);
    if (e.target.closest("#framing-btn")) {
      state.framing = !state.framing;
      closeMenus();
      render();
    }
    if (e.target.closest("#insulation-btn")) {
      state.showInsulation = !state.showInsulation;
      closeMenus();
      render();
    }
    if (e.target.closest("#barrier-btn")) {
      state.showBarriers = !state.showBarriers;
      closeMenus();
      render();
    }
    if (e.target.closest("#basement-view-btn")) {
      state.showBasement = state.showBasement === false;
      closeMenus();
      render();
    }
    if (e.target.closest("#plan-rail-toggle")) {
      state.planRailOpen = state.planRailOpen === false;
      render();
    }
    if (e.target.closest("#layer-rail-toggle")) {
      state.layerRailOpen = state.layerRailOpen === false;
      syncTools();
      return;
    }
    const presetBtn = e.target.closest("[data-layer-preset]");
    if (presetBtn) {
      state.layers3d = presetLayers(presetBtn.dataset.layerPreset);
      applyLayerView();
      return;
    }
    const layerBtn = e.target.closest("[data-layer]");
    if (layerBtn) {
      const id = layerBtn.dataset.layer;
      const layers = normalizeLayers(state.layers3d);
      layers[id] = cycleLayerMode(id, layers[id]);
      state.layers3d = layers;
      applyLayerView();
      return;
    }
    const planeBtn = e.target.closest("[data-plane]");
    if (planeBtn) setPlanPlane(planeBtn.dataset.plane);
    const lensBtn = e.target.closest("[data-lens]");
    if (lensBtn) setUtilityLens(lensBtn.dataset.lens);
    const stampBtn = e.target.closest("#inspector [data-stamp]");
    if (stampBtn) stampRoomNow(stampBtn.dataset.stamp);
    const advisorBtn = e.target.closest("#inspector [data-advisor]");
    if (advisorBtn) flash(advisorBtn.textContent);
    if (e.target.closest("#gen-btn")) genPopover(visibleAnchor(e.target.closest("#gen-btn"), "#design-btn"));
    if (e.target.closest("#solar-btn")) solarPopover(visibleAnchor(e.target.closest("#solar-btn"), "#design-btn"));
    if (e.target.closest("#materials-btn")) materialsPopover(visibleAnchor(e.target.closest("#materials-btn"), "#design-btn"));
    if (e.target.closest("#basement-btn")) basementPopover(visibleAnchor(e.target.closest("#basement-btn"), "#design-btn"));
    if (e.target.closest("#bunker-btn")) {
      closeMenus();
      enableBunker();
      bunkerPopover(visibleAnchor(e.target.closest("#bunker-btn"), "#design-btn"));
    }
    const levelBtn = e.target.closest("[data-bunker-level]");
    if (levelBtn && state.bunker) {
      state.bunkerLevel = levelBtn.dataset.bunkerLevel;
      if (state.bunkerLevel === "L-1") state.tool = "select";
      render();
      if (state.bunkerLevel === "L-1") view3d?.fit(state);
    }
    if (e.target.closest("#bunker-ghost-btn")) {
      state.bunkerGhost = !state.bunkerGhost;
      render();
    }
    if (e.target.closest("#bunker-lift-btn")) {
      state.bunkerLift = !state.bunkerLift;
      render();
    }
    if (e.target.closest("#bunker-roof-btn")) {
      state.bunkerOpenRoof = !state.bunkerOpenRoof;
      render();
    }
    if (e.target.closest("#roof-btn")) roofPopover(visibleAnchor(e.target.closest("#roof-btn"), "#design-btn"));
    if (e.target.closest("#sun-btn")) sunPopover(visibleAnchor(e.target.closest("#sun-btn"), "#design-btn"));
    if (e.target.closest("#electrical-btn")) electricalPopover(visibleAnchor(e.target.closest("#electrical-btn"), "#design-btn"));
    if (e.target.closest("#plumbing-btn")) plumbingPopover(visibleAnchor(e.target.closest("#plumbing-btn"), "#design-btn"));
    if (e.target.closest("#place-btn") || e.target.closest("#terrain-place")) {
      closeMenus();
      setPlaceMode(!state.placeMode);
      return;
    }
    if (e.target.closest("#place-close")) {
      setPlaceMode(false);
      return;
    }
    const placeRot = e.target.closest("[data-place-rot]");
    if (placeRot) {
      nudgePlace({ angleDeg: Number(placeRot.dataset.placeRot) });
      const panel = $("#place-panel");
      if (panel) panel.dataset.ready = "";
      render();
      return;
    }
    if (e.target.closest("#place-seat")) {
      nudgePlace({ autoSeat: true });
      return;
    }
    const placeFoundation = e.target.closest("[data-place-foundation]");
    if (placeFoundation && state.placeMode) {
      applyPlaceFoundation(placeFoundation.dataset.placeFoundation, state.site?.clearance);
      return;
    }
    if (e.target.closest("#templates-close")) {
      closeGallery();
      return;
    }
    const templateCard = e.target.closest("[data-template-id]");
    if (templateCard) {
      galleryPick = templateCard.dataset.templateId;
      renderGallery();
      return;
    }
    if (e.target.closest("#template-rotate")) {
      galleryOpts.turns = ((galleryOpts.turns || 0) + 1) % 4;
      renderGallery();
      return;
    }
    if (e.target.closest("#template-place-terrain")) {
      placeGalleryTemplate("terrain");
      return;
    }
    if (e.target.closest("#template-place-blank")) {
      placeGalleryTemplate("blank");
      return;
    }
    if (e.target.closest("#terrain-btn")) {
      closeMenus();
      setTerrainMode(!state.terrainMode);
    }
    const terrainTool = e.target.closest("[data-terrain-tool]");
    if (terrainTool) {
      setTool(terrainTool.dataset.terrainTool);
      return;
    }
    const terrainStep = e.target.closest("[data-terrain-step]");
    if (terrainStep) {
      state.terrainBrush = { ...state.terrainBrush, step: Number(terrainStep.dataset.terrainStep) };
      const panel = $("#terrain-panel");
      if (panel) panel.dataset.ready = "";
      render();
      return;
    }
    const wandAct = e.target.closest("[data-wand-act]");
    if (wandAct) {
      const act = wandAct.dataset.wandAct;
      if (act === "clear") {
        state.terrainWand = [];
        render();
        return;
      }
      if (!(state.terrainWand || []).length) return;
      commands.edit(() => commands.sculptSelection(state.terrainWand, act, brushOpts()));
      return;
    }
    if (e.target.closest("#terrain-close")) {
      setTerrainMode(false);
      return;
    }
    if (e.target.closest("#terrain-reset")) {
      commands.edit(() => commands.resetTerrain());
      state.terrainWand = [];
      return;
    }
    if (e.target.closest("#terrain-map")) {
      openMapImport("terrain");
      return;
    }
    const siteLayer = e.target.closest("#site-elev, #site-overlay, #site-bounds, #site-roads");
    if (siteLayer) {
      if (siteLayer.id === "site-elev") state.showSiteElevation = siteLayer.checked;
      if (siteLayer.id === "site-overlay") state.showSiteOverlay = siteLayer.checked;
      if (siteLayer.id === "site-bounds") state.showSiteBoundaries = siteLayer.checked;
      if (siteLayer.id === "site-roads") state.showSiteRoads = siteLayer.checked;
      render();
      return;
    }
    if (e.target.closest("#mep-btn")) mepPopover(e.target.closest("#mep-btn"));
    if (e.target.closest("#furnish-btn, #furnish-menu-btn")) {
      closeMenus();
      setTool(state.tool === "furnish" ? "select" : "furnish");
    }
    const furnCatBtn = e.target.closest("[data-furn-cat]");
    if (furnCatBtn) {
      furnCat = furnCatBtn.dataset.furnCat;
      filterFurnPalette();
    }
    const furn = e.target.closest("[data-furn]");
    if (furn) {
      state.furnish = furn.dataset.furn;
      state.tool = "furnish";
      state.ghost = null;
      render();
    }
    if (e.target.closest("#plants-toggle")) {
      const visible = state.furniture.some((f) => f.type === "plant" && !f.hidden);
      checkpoint(state);
      for (const f of state.furniture) if (f.type === "plant") f.hidden = visible;
      commit();
    }
    const menuBtn = e.target.closest(".menubar .menu-btn");
    if (menuBtn) {
      const entry = menus.find((item) => item.btn === menuBtn);
      if (entry) toggleAppMenu(entry);
    }
    if (e.target.closest("#undo-btn")) undo();
    if (e.target.closest("#redo-btn")) redo();
  });

  $("#toast").addEventListener("click", () => {
    $("#toast").hidden = true;
    clearTimeout(toastTimer);
  });

  $("#file-in").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      loadPlan(readPlanText(await file.text()), true);
      if (splash?.isOpen()) splash.close();
      hideWizard();
    } catch (err) {
      const message = err.message || "Could not open that file";
      if (splash?.isOpen()) splash.setStatus(message);
      else showError(message);
    }
  });

  $("#terrain-in").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !wizardDraft) return;
    try {
      const result = await importTerrainFile(file.name, new Uint8Array(await file.arrayBuffer()), importOptsFromDraft(wizardDraft));
      wizardDraft.parsed = result.parsed;
      wizardDraft.importName = file.name;
      wizardDraft = applyImportToDraft(wizardDraft, result);
      renderWizard();
    } catch (err) {
      wizardDraft.importError = err.message || "Could not read that terrain file.";
      wizardDraft.importName = file.name;
      renderWizard();
    }
  });

  root.addEventListener("change", (e) => {
    if (e.target?.id !== "site-overlay-opacity" || !state.site?.overlay) return;
    const opacity = Number(e.target.value);
    if (!Number.isFinite(opacity)) return;
    commands.edit(() => {
      state.site = { ...state.site, overlay: { ...state.site.overlay, opacity } };
      return true;
    });
    const panel = $("#terrain-panel");
    if (panel) panel.dataset.ready = "";
  });

  $("#furn-search")?.addEventListener("input", filterFurnPalette);
  filterFurnPalette();
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("keyup", onKey, true);
  window.addEventListener("pagehide", () => persist.persistNow());
  pop.addEventListener("keydown", (e) => e.stopPropagation());
  pop.addEventListener("keyup", (e) => e.stopPropagation());
  pop.addEventListener("keypress", (e) => e.stopPropagation());
  pop.addEventListener("click", (e) => e.stopPropagation());
  pop.addEventListener("pointerdown", (e) => e.stopPropagation());
  function bindDrag(el) {
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const handle = e.target.closest("[data-drag-handle], .pop-title");
      if (!handle || !el.contains(handle)) return;
      if (e.target.closest("button, input, select, textarea, a")) return;
      e.preventDefault();
      const parent = root.getBoundingClientRect();
      const rect = el.getBoundingClientRect();
      const start = {
        x: e.clientX,
        y: e.clientY,
        left: rect.left - parent.left,
        top: rect.top - parent.top,
      };
      el.classList.remove("docked");
      const move = (ev) => {
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        const left = Math.max(8, Math.min(start.left + ev.clientX - start.x, parent.width - w - 8));
        const top = Math.max(8, Math.min(start.top + ev.clientY - start.y, parent.height - h - 8));
        el.style.left = `${Math.round(left)}px`;
        el.style.top = `${Math.round(top)}px`;
        el.style.bottom = "auto";
      };
      const up = (ev) => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        el.dataset.userPos = "1";
        if (ev?.pointerId != null && el.hasPointerCapture?.(ev.pointerId)) el.releasePointerCapture(ev.pointerId);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* the pointer is already gone */
      }
    });
  }
  bindDrag(pop);
  bindDrag($("#inspector"));
  $("#inspector").addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    if (!e.target.closest("#insp-more")) hideMenu();
  });
  $("#ctx-menu").addEventListener("pointerdown", (e) => e.stopPropagation());
  $("#ctx-menu").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    e.stopPropagation();
    if (btn.dataset.act !== "nudge") hideMenu();
    commands.runAction(btn.dataset.act, btn.dataset);
  });

  function isTypingTarget(el) {
    if (!(el instanceof Element)) return false;
    return !!el.closest("input, textarea, select, [contenteditable='true']");
  }

  function onKey(e) {
    if (splash?.isOpen()) {
      splash.onKey(e);
      return;
    }
    const openMenu = openMenuEntry();
    const menuBarBtn = e.target instanceof Element ? e.target.closest(".menubar .menu-btn") : null;
    if (openMenu || menuBarBtn) {
      if (e.type !== "keydown") return;
      const barIndex = menus.findIndex((entry) => entry.btn === (menuBarBtn || openMenu?.btn));
      if (e.key === "Escape" && openMenu) {
        e.preventDefault();
        closeMenus(true);
        return;
      }
      if (openMenu) {
        const items = menuItems(openMenu.menu);
        const index = items.indexOf(document.activeElement);
        if (e.key === "ArrowDown") {
          e.preventDefault();
          items[(index + 1) % items.length]?.focus();
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          items[(index <= 0 ? items.length - 1 : index - 1)]?.focus();
          return;
        }
        if (e.key === "Home") {
          e.preventDefault();
          items[0]?.focus();
          return;
        }
        if (e.key === "End") {
          e.preventDefault();
          items.at(-1)?.focus();
          return;
        }
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          const next = e.key === "ArrowRight" ? (barIndex + 1) % menus.length : (barIndex <= 0 ? menus.length - 1 : barIndex - 1);
          openAppMenu(menus[next]);
          return;
        }
      } else if (menuBarBtn) {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          const next = e.key === "ArrowRight" ? (barIndex + 1) % menus.length : (barIndex <= 0 ? menus.length - 1 : barIndex - 1);
          menus[next].btn.focus();
          return;
        }
        if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openAppMenu(menus[barIndex]);
          return;
        }
        if (e.key === "Home") {
          e.preventDefault();
          menus[0].btn.focus();
          return;
        }
        if (e.key === "End") {
          e.preventDefault();
          menus.at(-1).btn.focus();
          return;
        }
      }
      if (openMenu) return;
    }
    if (!$("#templates-gallery")?.hidden) {
      if (e.type === "keydown" && e.key === "Escape") {
        e.preventDefault();
        closeGallery();
      } else if (e.type === "keydown" && e.key === "Enter" && e.target instanceof HTMLElement && e.target.closest("#templates-gallery")) {
        e.preventDefault();
      }
      return;
    }
    if (!$("#setup-wizard").hidden) {
      if (e.type === "keydown" && e.key === "Escape") {
        e.preventDefault();
        hideWizard();
        saveNow();
      }
      return;
    }
    const typing = isTypingTarget(e.target);
    const popOpen = !pop.hidden;
    if (typing || (popOpen && e.key !== "Escape")) {
      if (e.key === "Escape" && e.type === "keydown") {
        const inInspector = e.target instanceof Element && !!e.target.closest("#inspector");
        hidePop();
        hideMenu();
        if (e.target instanceof HTMLElement) e.target.blur();
        if (inInspector) state.selection = null;
        render();
      }
      return;
    }
    if (e.code === "Space") {
      state.space = e.type === "keydown";
      if (e.type === "keydown") e.preventDefault();
    }
    state.alt = e.altKey;
    if (e.type !== "keydown") return;
    if (e.key === "Escape") {
      const menuOpen = !$("#ctx-menu").hidden;
      state.chain = null;
      state.preview = null;
      state.ghost = null;
      state.draft = null;
      dragging = null;
      hidePop();
      hideMenu();
      if (menuOpen) {
        render();
        return;
      }
      state.selection = null;
      render();
      return;
    }
    if ((e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) && state.selection) {
      e.preventDefault();
      const btn = $("#insp-more");
      if (!btn) return;
      state.menuAt = anchorWorld();
      const r = btn.getBoundingClientRect();
      openMenu(r.left, r.bottom + 6);
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    }
    if (e.key.toLowerCase() === "r" && !e.metaKey && !e.ctrlKey) {
      if (state.tool === "furnish" && state.furnish !== "tank" && state.ghost) {
        state.ghost.rot = (state.ghost.rot || 0) + Math.PI / 2;
        plan2d.draw();
      } else if (state.selection?.kind === "furniture") {
        const f = state.furniture.find((x) => x.id === state.selection.id);
        if (f && f.type !== "tank") {
          checkpoint(state);
          f.rot = (f.rot || 0) + Math.PI / 2;
          commit();
        }
      } else if (state.selection?.kind === "steps") {
        const step = state.steps.find((s) => s.id === state.selection.id);
        if (step) {
          checkpoint(state);
          step.rot = (step.rot || 0) + Math.PI / 2;
          commit();
        }
      }
    }
    if (e.key === "Delete" || e.key === "Backspace") {
      if (state.selection?.kind === "wall") {
        const id = state.selection.id;
        checkpoint(state);
        state.openings = state.openings.filter((o) => o.wallId !== id);
        state.walls = state.walls.filter((w) => w.id !== id);
        state.selection = null;
        refreshRooms();
        commit();
      } else if (state.selection?.kind === "opening") {
        checkpoint(state);
        state.openings = state.openings.filter((o) => o.id !== state.selection.id);
        state.selection = null;
        commit();
      } else if (state.selection?.kind === "furniture") {
        checkpoint(state);
        commands.removeFurniture(state.selection.id);
        commit();
      } else if (["deck", "floor", "steps", "stump", "ground", "equipment", "fitting", "cable", "fixture", "pipe"].includes(state.selection?.kind)) {
        commands.deleteHit(state.selection);
      }
    }
    const map = { v: "select", w: "wall", d: "door", n: "window" };
    if (map[e.key.toLowerCase()] && !e.metaKey && !e.ctrlKey) setTool(map[e.key.toLowerCase()]);
    const lensKeys = { 1: "all", 2: "electrical", 3: "network", 4: "plumbing", 5: "hvac" };
    if (lensKeys[e.key] && !e.metaKey && !e.ctrlKey && !e.altKey) setUtilityLens(lensKeys[e.key]);
    if (e.key.toLowerCase() === "l" && !e.metaKey && !e.ctrlKey) {
      state.showFlowLabels = state.showFlowLabels === false;
      render();
    }
  }

  document.addEventListener("pointerdown", (e) => {
    const open = openMenuEntry();
    if (open && !open.menu.contains(e.target) && !e.target.closest(".menubar .menu-btn")) closeMenus();
    if (!pop.hidden && !pop.contains(e.target) && !e.target.closest("#gen-btn, #solar-btn, #materials-btn, #basement-btn, #roof-btn, #sun-btn, #electrical-btn, #plumbing-btn, #terrain-btn, #mep-btn, #design-btn, #file-btn, #export-btn, #view-btn, [data-tool=room]")) hidePop();
    const menu = $("#ctx-menu");
    if (menu && !menu.hidden && !menu.contains(e.target) && !e.target.closest("#insp-more")) hideMenu();
  });

  let saved = null;
  let rawSaved = null;
  let startupError = null;
  try {
    rawSaved = localStorage.getItem(STORAGE_KEY);
  } catch {
    rawSaved = null;
  }
  if (rawSaved) {
    const read = readAutosave(rawSaved);
    if (read.ok) saved = read.plan;
    else startupError = read.error || "Could not open the saved plan.";
  }
  if (startupError) keepUnreadableAutosave(rawSaved);
  if (saved?.walls?.length) loadPlan(saved, false);
  else loadPlan(familyPlan(), false, { hold: !!startupError });
  const firstLaunch = !saved?.walls?.length && !startupError;
  const splashWanted = shouldShowSplash({
    search: globalThis.location?.search || "",
    storage: globalThis.localStorage,
    webdriver: !!globalThis.navigator?.webdriver,
  });

  function currentSavedPlan() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const read = readAutosave(raw);
      return read.ok ? read.plan : null;
    } catch {
      return saved;
    }
  }

  function showSplash() {
    splash?.close();
    splash = mountSplash(root, {
      storage: globalThis.localStorage,
      assets: splashAssetUrls({ posterDataUri: globalThis.__NEEKY_SPLASH_POSTER__ }),
      onClose() {
        splash = null;
      },
      onAction(action, api) {
        if (action === "start-wizard") {
          api.close();
          openWizard();
          return;
        }
        if (action === "continue") {
          api.close();
          return;
        }
        if (action === "settings") {
          api.close();
          openAppMenu(menus.find((entry) => entry.btn.id === "design-btn"));
          return;
        }
        if (action === "import-plans") {
          api.setStatus("Choose a Neeky plan JSON file to import.");
          $("#file-in").click();
          return;
        }
        if (action === "import-recent") {
          const recent = currentSavedPlan();
          if (recent?.walls?.length) {
            loadPlan(recent, false);
            api.close();
            flash("Opened the project saved in this browser");
            return;
          }
          api.setStatus("Choose a project JSON file to import.");
          $("#file-in").click();
          return;
        }
        if (action === "reset") {
          const ok = globalThis.confirm?.(
            "Reset to the Family starter plan? The project saved in this browser will be replaced.",
          );
          if (!ok) {
            api.setStatus("Reset cancelled.");
            return;
          }
          persist.release();
          loadPlan(familyPlan(), true);
          api.close();
        }
      },
    });
  }

  if (splashWanted) showSplash();
  else if (firstLaunch) openWizard();
  if (startupError) {
    showError(
      `Could not open the plan saved in this browser (${startupError}). That copy is kept under ${STORAGE_BACKUP_KEY} and will not be replaced until you edit or open another file.`,
      { sticky: true },
    );
  }

  return () => {
    alive = false;
    clearTimeout(flashTimer);
    clearTimeout(toastTimer);
    persist.persistNow();
    splash?.close();
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("keyup", onKey, true);
    plan2d.dispose();
    view3d?.dispose();
    disposePlanExtrude();
    disposeWizardPreview();
    root.innerHTML = "";
  };
}
