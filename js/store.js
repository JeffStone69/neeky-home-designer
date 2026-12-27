import { SNAP, STORAGE_BACKUP_KEY, STORAGE_KEY } from "./constants.js";
import { cloneCables, cloneFittings } from "./electrical.js";
import { cloneMep, defaultMep } from "./mep.js";
import { cloneFixtures, clonePipes } from "./plumbing.js";
import { cloneFurn } from "./furniture.js";
import { cloneInsulation, defaultInsulation } from "./insulation.js";
import { cloneMaterials, defaultMaterials } from "./materials.js";
import { cloneWall } from "./paint.js";
import { clonePower, defaultPower } from "./power.js";
import { cloneRoof, defaultRoof } from "./roof.js";
import { cloneBasement } from "./basement.js";
import { cloneBunker } from "./bunker.js";
import { cloneSite } from "./site.js";
import { cloneSun, defaultSun } from "./sun.js";
import { importPlanData, serializePlan } from "./schema.js";

export function createState() {
  return {
    walls: [],
    openings: [],
    labels: [],
    rooms: [],
    furniture: [],
    decks: [],
    floors: [],
    steps: [],
    stumps: [],
    equipment: [],
    fittings: [],
    cables: [],
    fixtures: [],
    pipes: [],
    mep: defaultMep(),
    power: defaultPower(),
    materials: defaultMaterials(),
    insulation: defaultInsulation(),
    roof: defaultRoof(),
    sun: defaultSun(),
    site: null,
    terrainMode: false,
    placeMode: false,
    terrainBrush: { radius: 1.5, step: 0.25, target: null },
    terrainHover: null,
    terrainWand: [],
    terrainRamp: null,
    basement: null,
    bunker: null,
    bunkerLevel: "L0",
    bunkerGhost: false,
    bunkerLift: false,
    bunkerOpenRoof: false,
    bunkerSection: 4,
    bunkerSectionOn: false,
    showBasement: true,
    title: "",
    dimMode: "centreline",
    tool: "wall",
    furnish: "plant",
    view: "split",
    planExtrude: false,
    framing: false,
    showInsulation: false,
    showBarriers: false,
    showElectrical: true,
    showPlumbing: true,
    showSiteElevation: true,
    showSiteOverlay: true,
    showSiteBoundaries: true,
    showSiteRoads: true,
    planPlane: "all",
    planRailOpen: true,
    layers3d: { ground: "solid", exterior: "solid", interior: "solid", roof: "solid", services: "solid" },
    layerRailOpen: true,
    utilityLens: "all",
    showFlowLabels: true,
    mepStamp: "kitchen",
    cableType: "power",
    pipeType: "cold",
    flooring: "timber",
    snap: SNAP,
    space: false,
    alt: false,
    selection: null,
    chain: null,
    preview: null,
    ghost: null,
    draft: null,
    camera2d: { x: 8, z: 6, zoom: 36 },
    past: [],
    future: [],
    pins: [],
    note: "",
    menuAt: null,
    focusField: null,
  };
}

export function snapshot(state) {
  return {
    walls: state.walls.map(cloneWall),
    openings: state.openings.map((o) => ({ ...o })),
    labels: state.labels.map((l) => ({ ...l, at: [...l.at] })),
    furniture: state.furniture.map(cloneFurn),
    pins: (state.pins || []).map((p) => [...p]),
    decks: (state.decks || []).map((d) => ({ ...d })),
    floors: (state.floors || []).map((f) => ({ ...f })),
    steps: (state.steps || []).map((s) => ({ ...s })),
    stumps: (state.stumps || []).map((s) => ({ ...s })),
    equipment: (state.equipment || []).map((e) => ({ ...e })),
    fittings: cloneFittings(state.fittings),
    cables: cloneCables(state.cables),
    fixtures: cloneFixtures(state.fixtures),
    pipes: clonePipes(state.pipes),
    mep: cloneMep(state.mep),
    power: clonePower(state.power),
    materials: cloneMaterials(state.materials),
    insulation: cloneInsulation(state.insulation),
    roof: cloneRoof(state.roof),
    sun: cloneSun(state.sun),
    site: cloneSite(state.site),
    basement: cloneBasement(state.basement),
    bunker: cloneBunker(state.bunker),
    title: state.title || "",
  };
}

export function applySnapshot(state, s) {
  state.walls = s.walls;
  state.openings = s.openings;
  state.labels = s.labels;
  state.furniture = s.furniture || [];
  state.pins = (s.pins || []).map((p) => [...p]);
  state.decks = (s.decks || []).map((d) => ({ ...d }));
  state.floors = (s.floors || []).map((f) => ({ ...f }));
  state.steps = (s.steps || []).map((d) => ({ ...d }));
  state.stumps = (s.stumps || []).map((d) => ({ ...d }));
  state.equipment = (s.equipment || []).map((e) => ({ ...e }));
  state.fittings = cloneFittings(s.fittings);
  state.cables = cloneCables(s.cables);
  state.fixtures = cloneFixtures(s.fixtures);
  state.pipes = clonePipes(s.pipes);
  state.mep = cloneMep(s.mep);
  state.power = clonePower(s.power);
  state.materials = cloneMaterials(s.materials);
  state.insulation = cloneInsulation(s.insulation);
  state.roof = cloneRoof(s.roof);
  state.sun = cloneSun(s.sun);
  state.site = cloneSite(s.site);
  state.basement = cloneBasement(s.basement);
  state.bunker = cloneBunker(s.bunker);
  state.title = s.title || "";
}

export function checkpoint(state) {
  state.past.push(snapshot(state));
  if (state.past.length > 60) state.past.shift();
  state.future = [];
}

export function readAutosave(raw) {
  if (raw == null || raw === "") return { ok: true, plan: null, raw: raw ?? null };
  try {
    return { ok: true, plan: importPlanData(raw), raw };
  } catch (err) {
    return {
      ok: false,
      plan: null,
      raw,
      error: err instanceof Error ? err.message : "Could not open the saved plan.",
    };
  }
}

export function keepUnreadableAutosave(raw, storage) {
  if (raw == null) return;
  const box = storage || globalThis.localStorage;
  try {
    box.setItem(STORAGE_BACKUP_KEY, raw);
  } catch {
    /* ignore quota and private-mode failures */
  }
}

export function createPersist(getState, storage) {
  const box = storage || globalThis.localStorage;
  let armed = true;
  let timer = 0;
  function write() {
    if (!armed) return;
    try {
      box.setItem(STORAGE_KEY, JSON.stringify(serializePlan(getState())));
    } catch {
      /* ignore quota and private-mode failures */
    }
  }
  return {
    persist() {
      if (!armed) return;
      clearTimeout(timer);
      timer = setTimeout(write, 280);
    },
    persistNow() {
      if (!armed) return;
      clearTimeout(timer);
      timer = 0;
      write();
    },
    hold() {
      armed = false;
      clearTimeout(timer);
      timer = 0;
    },
    release() {
      armed = true;
    },
    cancel() {
      clearTimeout(timer);
      timer = 0;
    },
  };
}
