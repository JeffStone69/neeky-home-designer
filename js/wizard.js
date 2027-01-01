// Setup wizard draft. Terrain is chosen first, then the questionnaire, then
// a preview. Nothing replaces the workspace until commit.

import { PRESETS, generateBuilding, generateFromSpec, validateGeneratedPlan } from "./generate.js";
import { bounds, uid } from "./geom.js";
import { cloneSite, defaultSite, normalizeSite, seatTerrainUnderPlan, stampStumpHeights, uphillSide } from "./site.js";
import { cloneTerrain, hasTerrain, terrainPreset } from "./terrain.js";
import { applySiteToPlan, applyWizard, siteFromWizard, TEMPLATE_ORDER } from "./templates.js";

export const WIZARD_PRESETS = {
  studio: { id: "studio", label: "Studio 45 m²", ...PRESETS.studio },
  twoBed: { id: "twoBed", label: "Two-bed 85 m²", ...PRESETS.twoBed },
  family: { id: "family", label: "Family 160 m²", ...PRESETS.family },
};

export function defaultWizardDraft(site) {
  const current = site ? normalizeSite(site) : defaultSite();
  const keep = hasTerrain(current);
  const sloped = !keep && Number(current.grade) > 0;
  return {
    step: 1,
    hadTerrain: keep,
    source: keep ? "keep" : "generate",
    preset: keep ? "keep" : sloped ? "slope" : "flat",
    grade: current.grade || 0,
    fall: current.fall || "south",
    upAxis: "y",
    scale: "m",
    customScale: 1,
    center: true,
    crop: "fit",
    importName: "",
    importWarning: "",
    importError: "",
    mapAttribution: "",
    parsed: null,
    site: keep
      ? cloneSite(current)
      : siteFromGenerate({
          preset: sloped ? "slope" : "flat",
          grade: current.grade || 0,
          fall: current.fall || "south",
          current,
        }),
    sizePreset: "family",
    bedrooms: 3,
    bathrooms: 2,
    targetArea: 160,
    openKitchen: true,
    shower: true,
    combinedLaundry: false,
    seed: 1001,
    stories: 1,
    foundation: current.foundation || "stumps",
    clearance: current.clearance ?? 0.45,
    access: current.access || "north",
    views: current.fall || "south",
    deck: true,
    garage: false,
    services: false,
    layout: "generate",
    template: "baseline",
    nudgeX: 0,
    nudgeZ: 0,
    turns: 0,
    previewMode: "3d",
  };
}

export function siteFromGenerate({ preset, grade, fall, current }) {
  const base = current ? normalizeSite(current) : defaultSite();
  if (preset === "keep" && hasTerrain(base)) return cloneSite(base);
  if (preset === "flat") {
    const next = { ...base, grade: 0, fall: fall || base.fall, terrain: undefined, water: undefined };
    delete next.terrain;
    delete next.water;
    delete next.geo;
    delete next.features;
    delete next.overlay;
    return normalizeSite(next);
  }
  const built = terrainPreset(preset === "slope" ? "slope" : preset, { grade, fall });
  const site = normalizeSite({
    ...base,
    grade: preset === "slope" ? grade : built.grade,
    fall,
    terrain: built.terrain,
    water: built.water,
  });
  if (built.water == null) delete site.water;
  delete site.geo;
  delete site.features;
  delete site.overlay;
  return site;
}

export function applyImportToDraft(draft, result) {
  const site = normalizeSite({
    ...(draft.site || defaultSite()),
    grade: 0,
    terrain: result.terrain,
  });
  return {
    ...draft,
    source: "import",
    preset: "import",
    site,
    importWarning: result.warning || "",
    importError: "",
  };
}

export function questionnaireSite(draft) {
  const site = normalizeSite({
    ...(draft.site || defaultSite()),
    grade: draft.preset === "slope" ? draft.grade : draft.site?.grade,
    fall: draft.fall,
    clearance: draft.clearance,
    foundation: draft.foundation,
    access: draft.access || uphillSide(draft.fall),
  });
  if (draft.site?.terrain) site.terrain = cloneTerrain(draft.site.terrain);
  if (draft.site?.water != null) site.water = draft.site.water;
  if (draft.site?.geo) site.geo = { ...draft.site.geo };
  if (draft.site?.features) site.features = draft.site.features.map((feature) => ({ ...feature, pts: feature.pts.map((p) => [...p]) }));
  if (draft.site?.overlay) site.overlay = { ...draft.site.overlay };
  site.access = draft.access || uphillSide(site.fall);
  return site;
}

export function applyMapImportToDraft(draft, result) {
  const site = normalizeSite({
    ...(draft.site || defaultSite()),
    grade: 0,
    terrain: result.terrain,
    geo: result.geo,
    features: result.features,
    overlay: result.overlay,
  });
  return {
    ...draft,
    source: "map",
    preset: "map",
    site,
    importWarning: result.warning || "",
    importError: "",
    mapAttribution: result.geo?.attribution || result.attribution || "",
  };
}

function shiftPlan(plan, dx, dz) {
  const move = (p) => {
    if (!p) return;
    p[0] = Math.round((p[0] + dx) * 1000) / 1000;
    p[1] = Math.round((p[1] + dz) * 1000) / 1000;
  };
  for (const w of plan.walls || []) {
    move(w.a);
    move(w.b);
  }
  for (const l of plan.labels || []) if (l.at) move(l.at);
  for (const key of ["furniture", "decks", "floors", "steps", "stumps", "fittings", "fixtures", "equipment"]) {
    for (const item of plan[key] || []) {
      if (Number.isFinite(item.x)) item.x += dx;
      if (Number.isFinite(item.z)) item.z += dz;
    }
  }
  for (const c of [...(plan.cables || []), ...(plan.pipes || [])]) {
    move(c.a);
    move(c.b);
  }
}

function spinPlan(plan, turns) {
  const n = ((turns % 4) + 4) % 4;
  if (!n) return;
  const spin = (x, z) => {
    let px = x;
    let pz = z;
    for (let i = 0; i < n; i++) {
      const nx = pz;
      const nz = -px;
      px = nx;
      pz = nz;
    }
    return [Math.round(px * 1000) / 1000, Math.round(pz * 1000) / 1000];
  };
  for (const w of plan.walls || []) {
    w.a = spin(w.a[0], w.a[1]);
    w.b = spin(w.b[0], w.b[1]);
  }
  for (const l of plan.labels || []) if (l.at) l.at = spin(l.at[0], l.at[1]);
  for (const item of [...(plan.furniture || []), ...(plan.steps || []), ...(plan.stumps || []), ...(plan.fittings || []), ...(plan.fixtures || [])]) {
    const p = spin(item.x, item.z);
    item.x = p[0];
    item.z = p[1];
  }
  for (const d of plan.decks || []) {
    const corners = [spin(d.x, d.z), spin(d.x + d.w, d.z), spin(d.x + d.w, d.z + d.d), spin(d.x, d.z + d.d)];
    d.x = Math.min(...corners.map((p) => p[0]));
    d.z = Math.min(...corners.map((p) => p[1]));
    d.w = Math.max(...corners.map((p) => p[0])) - d.x;
    d.d = Math.max(...corners.map((p) => p[1])) - d.z;
  }
}

function addDeck(plan, fall) {
  const box = bounds(plan.walls || []);
  if (!box) return;
  const deck = { id: uid("deck"), kind: "deck", name: "Outlook deck", x: box.minX, z: box.maxZ, w: box.w, d: 2.4 };
  if (fall === "south") deck.z = box.minZ - 2.4;
  if (fall === "east") {
    deck.x = box.maxX;
    deck.z = box.minZ;
    deck.w = 2.4;
    deck.d = box.h;
  }
  if (fall === "west") {
    deck.x = box.minX - 2.4;
    deck.z = box.minZ;
    deck.w = 2.4;
    deck.d = box.h;
  }
  plan.decks = [...(plan.decks || []), deck];
}

function addGarage(plan, access) {
  const box = bounds(plan.walls || []);
  if (!box) return;
  const pad = { id: uid("deck"), kind: "deck", name: "Carport", x: box.minX, z: box.minZ - 6, w: 6, d: 6 };
  if (access === "north") pad.z = box.maxZ;
  if (access === "east") {
    pad.x = box.maxX;
    pad.z = box.minZ;
  }
  if (access === "west") {
    pad.x = box.minX - 6;
    pad.z = box.minZ;
  }
  plan.decks = [...(plan.decks || []), pad];
}

export function buildWizardPlan(draft) {
  const site = questionnaireSite(draft);
  let plan;
  if (draft.layout === "template" && TEMPLATE_ORDER.includes(draft.template)) {
    plan = applyWizard({
      template: draft.services ? "services" : draft.template,
      grade: site.grade,
      fall: site.fall,
      clearance: site.clearance,
      foundation: site.foundation,
      site,
    });
  } else if (draft.stories >= 2) {
    plan = applyWizard({
      template: "castello",
      grade: site.grade,
      fall: site.fall,
      clearance: site.clearance,
      foundation: site.foundation,
      site,
    });
  } else {
    const spec = {
      bedrooms: Number(draft.bedrooms) || 0,
      bathrooms: Number(draft.bathrooms) || 1,
      targetArea: Number(draft.targetArea) || 85,
      openKitchen: draft.openKitchen !== false,
      shower: draft.shower !== false,
      combinedLaundry: !!draft.combinedLaundry,
      seed: draft.seed ?? 1001,
    };
    const generated =
      spec.bedrooms >= 1 && spec.bedrooms <= 3 && spec.bathrooms <= 2 ? generateBuilding(spec) : generateFromSpec(spec);
    if (generated.seed != null) {
      const check = validateGeneratedPlan(generated, spec);
      if (!check.ok) throw new Error(check.errors[0] || "Generated plan is not valid.");
    }
    plan = {
      walls: generated.walls,
      openings: generated.openings,
      labels: generated.labels,
      decks: [],
      title: generated.title || (spec.bedrooms <= 0 ? "Studio" : spec.bedrooms === 2 ? "Two-bed" : spec.bedrooms >= 3 ? "Family" : "Home"),
    };
    applySiteToPlan(plan, siteFromWizard({ ...site, site, grade: site.grade, fall: site.fall, clearance: site.clearance, foundation: site.foundation }));
  }
  if (draft.deck && !(plan.decks || []).length) addDeck(plan, site.fall);
  if (draft.garage) addGarage(plan, site.access);
  spinPlan(plan, draft.turns || 0);
  if (draft.nudgeX || draft.nudgeZ) shiftPlan(plan, Number(draft.nudgeX) || 0, Number(draft.nudgeZ) || 0);
  if (plan.site?.sections?.length) {
    plan.stumps = stampStumpHeights(plan.stumps || [], plan.site, plan);
    return seatTerrainUnderPlan(plan);
  }
  plan.site = cloneSite(site);
  plan.stumps = stampStumpHeights(plan.stumps || [], plan.site, plan);
  return seatTerrainUnderPlan(plan);
}

export function withPreservedSite(plan, site) {
  if (!site) return plan;
  return { ...plan, site: cloneSite(site) };
}
