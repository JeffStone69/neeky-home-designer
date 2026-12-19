import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildHouse } from "../js/house3d.js";
import {
  GHOST_OPACITY,
  applyLayers,
  cycleLayerMode,
  defaultLayers,
  exteriorWallIds,
  layerProbe,
  matchingPreset,
  normalizeLayers,
  presetLayers,
  tagHouseLayers,
} from "../js/layers3d.js";
import { glassGhost, glassMat, wallMat } from "../js/look3d.js";
import { normalizePlan } from "../js/geom.js";
import { importPlanData, serializePlan } from "../js/schema.js";
import { createState } from "../js/store.js";

function load(name) {
  const file = JSON.parse(readFileSync(new URL(`../plans/${name}`, import.meta.url), "utf8"));
  return normalizePlan(importPlanData(file));
}

function meshes(group) {
  const out = [];
  group.traverse((o) => {
    if (o.isMesh) out.push(o);
  });
  return out;
}

function prepared(name) {
  const plan = load(name);
  plan.showElectrical = true;
  plan.showPlumbing = true;
  const house = buildHouse(plan);
  tagHouseLayers(house, plan);
  return { plan, house };
}

test("layer modes cycle solid to ghost to hidden and services only hide", () => {
  assert.deepEqual(defaultLayers(), {
    ground: "solid",
    exterior: "solid",
    interior: "solid",
    roof: "solid",
    services: "solid",
  });
  assert.equal(cycleLayerMode("exterior", "solid"), "ghost");
  assert.equal(cycleLayerMode("exterior", "ghost"), "hidden");
  assert.equal(cycleLayerMode("exterior", "hidden"), "solid");
  assert.equal(cycleLayerMode("services", "solid"), "hidden");
  assert.equal(cycleLayerMode("services", "hidden"), "solid");
  assert.equal(normalizeLayers({ exterior: "ghost", services: "ghost" }).services, "solid");
  assert.equal(matchingPreset(presetLayers("cutaway")), "cutaway");
  assert.equal(matchingPreset(presetLayers("xray")), "xray");
  assert.equal(presetLayers("cutaway").roof, "hidden");
  assert.equal(presetLayers("cutaway").exterior, "ghost");
  assert.equal(presetLayers("xray").interior, "ghost");
});

test("Belli Park classifies exterior walls apart from interior partitions", () => {
  const plan = load("belli-park-6x9-plan.json");
  const exterior = exteriorWallIds(plan);
  assert.ok(exterior.size >= 4);
  assert.ok(plan.walls.some((wall) => !exterior.has(wall.id)));
  const { house } = prepared("belli-park-6x9-plan.json");
  const walls = meshes(house).filter((m) => m.name === "wall");
  assert.ok(walls.some((m) => m.userData.layer === "exterior"));
  assert.ok(walls.some((m) => m.userData.layer === "interior"));
  assert.ok(meshes(house).some((m) => m.name === "roof" && m.userData.layer === "roof"));
});

test("ghost and hidden layers swap cached materials without rebuilding geometry", () => {
  const { house } = prepared("services-demo.json");
  const walls = meshes(house).filter((m) => m.name === "wall");
  const roofs = meshes(house).filter((m) => m.name === "roof");
  const glass = meshes(house).filter((m) => m.name === "window");
  const runs = meshes(house).filter((m) => m.name === "cable" || m.name === "pipe");
  assert.ok(walls.length >= 1);
  assert.ok(roofs.length >= 1);
  assert.ok(glass.length >= 1);
  assert.ok(runs.length >= 1);
  const geo = walls[0].geometry;
  const solidWall = walls[0].material;
  assert.equal(solidWall, wallMat);
  assert.equal(walls[0].castShadow, true);

  applyLayers(house, presetLayers("xray"));
  const ghostExt = walls.find((m) => m.userData.layer === "exterior");
  const ghostInt = walls.find((m) => m.userData.layer === "interior");
  assert.ok(ghostExt);
  assert.equal(ghostExt.geometry, geo);
  assert.equal(ghostExt.material.transparent, true);
  assert.equal(ghostExt.material.depthWrite, false);
  assert.equal(ghostExt.material.opacity, GHOST_OPACITY.exterior);
  assert.equal(ghostExt.castShadow, false);
  assert.equal(ghostExt.renderOrder, 1);
  if (ghostInt) {
    assert.equal(ghostInt.material.opacity, GHOST_OPACITY.interior);
    assert.equal(ghostInt.material.transparent, true);
    assert.equal(ghostInt.castShadow, false);
  }
  for (const mesh of roofs) {
    assert.equal(mesh.material.opacity, GHOST_OPACITY.roof);
    assert.equal(mesh.material.depthWrite, false);
    assert.equal(mesh.castShadow, false);
    assert.equal(mesh.renderOrder, 1);
  }
  for (const mesh of glass) {
    assert.equal(mesh.material, glassGhost);
    assert.equal(mesh.material.opacity, 0.1);
    assert.equal(mesh.material.depthWrite, false);
  }
  for (const mesh of runs) {
    assert.equal(mesh.visible, true);
    assert.equal(mesh.material.transparent, false);
    assert.equal(mesh.material.opacity, 1);
    assert.equal(mesh.material.depthWrite, true);
  }
  const again = ghostExt.material;
  applyLayers(house, presetLayers("xray"));
  assert.equal(ghostExt.material, again);

  applyLayers(house, { ...presetLayers("solid"), roof: "hidden", services: "hidden" });
  for (const mesh of roofs) {
    assert.equal(mesh.visible, false);
    assert.equal(mesh.castShadow, false);
  }
  for (const mesh of runs) assert.equal(mesh.visible, false);
  assert.equal(ghostExt.material, wallMat);
  assert.equal(ghostExt.castShadow, true);
  assert.equal(ghostExt.visible, true);

  applyLayers(house, presetLayers("solid"));
  for (const mesh of glass) assert.equal(mesh.material, glassMat);
  const probe = layerProbe(house, presetLayers("cutaway"));
  applyLayers(house, presetLayers("cutaway"));
  const cut = layerProbe(house, presetLayers("cutaway"));
  assert.equal(cut.exterior.mode, "ghost");
  assert.equal(cut.exterior.opacity, 0.22);
  assert.equal(cut.roof.visible, false);
  assert.equal(cut.services.transparent, false);
  assert.equal(probe.exterior.mode, "ghost");
});

test("serializePlan stays on schema 7 and omits 3D layer view state", () => {
  const state = createState();
  state.layers3d = presetLayers("cutaway");
  state.layerRailOpen = false;
  const saved = serializePlan(state);
  assert.equal(saved.version, 7);
  assert.equal(saved.layers3d, undefined);
  assert.equal(saved.layerRailOpen, undefined);
});
