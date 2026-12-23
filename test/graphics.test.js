import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { basementCuts } from "../js/basement.js";
import { buildHouse } from "../js/house3d.js";
import {
  LOOK,
  glassMat,
  lookMap,
  paintMat,
  roofMat,
  serviceMat,
  wallMat,
} from "../js/look3d.js";
import { normalizePlan } from "../js/geom.js";
import { importPlanData, serializePlan } from "../js/schema.js";
import { VIEW3D_LOOK, flatGroundWanted, orbitLimits } from "../js/view3d.js";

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

test("the flat ground disc is only wanted when the site has no terrain or relief", () => {
  const flat = load("belli-park-6x9-plan.json");
  assert.equal(flatGroundWanted(flat), true);
  assert.equal(basementCuts(flat).length, 0);

  const terrain = {
    ...flat,
    site: {
      grade: 0,
      fall: "south",
      clearance: 0.45,
      access: "north",
      foundation: "stumps",
      terrain: { x: 0, z: 0, cell: 1, cols: 1, rows: 1, heights: [-0.4, -0.5, -0.6, -0.7] },
    },
  };
  assert.equal(flatGroundWanted(terrain), false);

  const slope = { ...flat, site: { grade: 8, fall: "south", clearance: 0.45, access: "north", foundation: "stumps" } };
  assert.equal(flatGroundWanted(slope), false);
});

test("3D daylight look uses ACES tone mapping and a fitted shadow rig", () => {
  assert.equal(VIEW3D_LOOK.toneMapping, "ACESFilmic");
  assert.equal(VIEW3D_LOOK.exposure, 1.05);
  assert.equal(VIEW3D_LOOK.outputColorSpace, "srgb");
  assert.equal(VIEW3D_LOOK.shadowBias, -0.0003);
  assert.ok(VIEW3D_LOOK.shadowNormalBias >= 0.02 && VIEW3D_LOOK.shadowNormalBias <= 0.04);
  assert.equal(VIEW3D_LOOK.sun, 0xfff4e0);
  assert.equal(VIEW3D_LOOK.sky, 0xcfe3f5);
  assert.equal(VIEW3D_LOOK.bounce, 0x8c8474);
  const src = readFileSync(new URL("../js/view3d.js", import.meta.url), "utf8");
  assert.match(src, /ACESFilmicToneMapping/);
  assert.match(src, /SRGBColorSpace/);
  assert.match(src, /PCFSoftShadowMap/);
  assert.match(src, /devicePixelRatio \|\| 1, 2/);
  assert.match(src, /toneMapped: false/);
  assert.match(src, /paneVisible/);
  assert.match(src, /if \(!moved && !dirty\) return/);
  assert.match(src, /controls.addEventListener\("change"/);
  assert.equal(orbitLimits().minDistance, 0.6);
});

test("architectural surfaces use cached PBR materials and small procedural maps", () => {
  assert.equal(LOOK.texSize, 256);
  assert.equal(roofMat.isMeshStandardMaterial, true);
  assert.equal(roofMat.roughness, 0.5);
  assert.equal(roofMat.metalness, 0.3);
  const roofMap = lookMap("roof");
  assert.equal(roofMap.image.width, 256);
  if (typeof document !== "undefined") assert.equal(roofMat.bumpMap, roofMap);
  assert.equal(wallMat.isMeshStandardMaterial, true);
  assert.equal(wallMat.roughness, 0.7);
  assert.equal(wallMat.metalness, 0);
  assert.equal(glassMat.transparent, true);
  assert.equal(glassMat.depthWrite, false);
  assert.ok(glassMat.opacity >= 0.3 && glassMat.opacity <= 0.38);
  assert.equal(glassMat.roughness, 0.05);
  const a = lookMap("roof");
  const b = lookMap("roof");
  assert.equal(a, b);
  const painted = paintMat("#c45c26", false);
  assert.equal(painted.polygonOffset, true);
  assert.equal(paintMat("#c45c26", false), painted);
});

test("Belli Park 3D solids keep schema 7 and reuse roof and wall materials", () => {
  const plan = load("belli-park-6x9-plan.json");
  const before = JSON.stringify(serializePlan(plan));
  const house = buildHouse(plan);
  const again = buildHouse(plan);
  assert.equal(JSON.stringify(serializePlan(plan)), before);
  assert.equal(serializePlan(plan).version, 7);
  const roofs = meshes(house).filter((m) => m.name === "roof" && m.material === roofMat);
  const walls = meshes(house).filter((m) => m.name === "wall");
  const windows = meshes(house).filter((m) => m.name === "window");
  assert.ok(roofs.length >= 1);
  assert.ok(walls.length >= 1);
  assert.ok(windows.length >= 1);
  for (const mesh of roofs) {
    assert.equal(mesh.material, roofMat);
    assert.equal(mesh.castShadow, true);
    assert.ok(mesh.geometry.getAttribute("uv"));
  }
  for (const mesh of walls) assert.equal(mesh.material.isMeshStandardMaterial, true);
  for (const mesh of windows) {
    assert.equal(mesh.material, glassMat);
    assert.equal(mesh.castShadow, false);
  }
  const roofs2 = meshes(again).filter((m) => m.name === "roof" && m.material === roofMat);
  assert.equal(roofs2[0].material, roofs[0].material);
  assert.equal(lookMap("roof"), lookMap("roof"));
});

test("MEP runs stay on the utility palette as shaded cached tubes", () => {
  const plan = load("services-demo.json");
  plan.showElectrical = true;
  plan.showPlumbing = true;
  const house = buildHouse(plan);
  const runs = meshes(house).filter((m) => m.name === "cable" || m.name === "pipe" || m.name === "fitting");
  assert.ok(runs.length >= 4);
  const seen = new Set();
  for (const mesh of runs) {
    assert.equal(mesh.material.isMeshStandardMaterial, true);
    assert.notEqual(mesh.material.type, "MeshBasicMaterial");
    assert.equal(mesh.material.roughness, LOOK.service.roughness);
    assert.equal(mesh.material.metalness, 0);
    assert.equal(mesh.material.emissiveIntensity, 0.25);
    assert.equal(mesh.castShadow, false);
    seen.add(mesh.material);
    assert.equal(serviceMat(mesh.material.color.getHex()), mesh.material);
  }
  assert.ok(seen.size >= 2);
  const walls = meshes(house).filter((m) => m.name === "wall");
  assert.ok(walls.length >= 1);
  for (const mesh of walls) {
    assert.equal(mesh.material.transparent, false);
    assert.equal(mesh.castShadow, true);
  }
});
