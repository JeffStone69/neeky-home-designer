import assert from "node:assert/strict";
import test from "node:test";
import { applyGalleryPlacement, buildGalleryPlan, filterGallery, galleryArea, rotateGalleryPlan, GALLERY } from "../js/gallery.js";
import { bounds, normalizePlan } from "../js/geom.js";
import { buildHouse } from "../js/house3d.js";
import { makeTerrain } from "../js/terrain.js";
import { wizardHtml } from "../js/panels.js";
import { shellHtml } from "../js/panels.js";

const HOUSE_IDS = [
  "queenslander",
  "farmhouse",
  "barndominium",
  "ranch",
  "craftsman",
  "pavilion",
  "coastal",
  "homestead",
  "cabin",
  "adu",
  "split-level",
  "courtyard",
];

test("the twelve house templates are valid plans with rooms, openings, and a roof", () => {
  assert.equal(HOUSE_IDS.length, 12);
  for (const id of HOUSE_IDS) {
    const plan = normalizePlan(buildGalleryPlan(id));
    assert.ok(plan.walls.length >= 4, id);
    assert.ok(plan.rooms.length >= 3, id);
    assert.ok(plan.openings.some((op) => op.type === "door"), id);
    assert.ok(plan.openings.some((op) => op.type === "window"), id);
    assert.ok(plan.labels.every((label) => label.cover), id);
    assert.ok(plan.roof?.shape === "gable" || plan.roof?.shape === "skillion", id);
    assert.ok(galleryArea(plan) > 20, id);
    const house = buildHouse(plan);
    let meshes = 0;
    house.traverse((obj) => {
      if (obj.isMesh) meshes += 1;
    });
    assert.ok(meshes > 4, id);
  }
  assert.ok(GALLERY.some((item) => item.style === "classic"));
});

test("gallery filters and search narrow the catalog", () => {
  const coastal = filterGallery({ search: "coastal" });
  assert.equal(coastal.length, 1);
  assert.equal(coastal[0].id, "coastal");
  const fourBed = filterGallery({ beds: 4 });
  assert.ok(fourBed.every((item) => item.beds === 4));
  assert.ok(fourBed.some((item) => item.id === "farmhouse"));
  const small = filterGallery({ area: "small" });
  assert.ok(small.every((item) => item.area <= 90));
  assert.ok(filterGallery({ style: "classic" }).every((item) => item.classic));
});

test("a quarter turn swaps the template footprint", () => {
  const plan = buildGalleryPlan("ranch");
  const before = bounds(plan.walls);
  rotateGalleryPlan(plan, 1);
  const after = bounds(plan.walls);
  assert.ok(Math.abs(after.w - before.h) < 0.05);
  assert.ok(Math.abs(after.h - before.w) < 0.05);
});

test("placing on current terrain keeps the heightmap and drops old house leftovers", () => {
  const terrain = makeTerrain({ x: -4, z: -4, cell: 2, cols: 8, rows: 8 }, () => 0.4);
  const current = {
    walls: [{ id: "w", a: [0, 0], b: [4, 0] }],
    furniture: [{ id: "f", type: "sofa", x: 1, z: 1 }],
    fittings: [{ id: "fit", kind: "light", x: 1, z: 1 }],
    basement: { w: 4, d: 4, x: 0, z: 0 },
    site: {
      grade: 0,
      fall: "south",
      clearance: 0.45,
      foundation: "stumps",
      terrain,
      overlay: { image: "data:image/jpeg;base64,xx", x: 0, z: 0, w: 10, d: 10, opacity: 0.7 },
      features: [{ kind: "boundary", pts: [[0, 0], [10, 0], [10, 10]], closed: true }],
    },
  };
  const placed = applyGalleryPlacement(current, "cabin", {
    foundation: "piers",
    clearance: 0.6,
    turns: 1,
    siteMode: "terrain",
  });
  assert.equal(placed.site.foundation, "piers");
  assert.equal(placed.site.clearance, 0.6);
  assert.ok(placed.site.terrain?.heights?.length > 4);
  assert.equal(placed.site.overlay?.w, 10);
  assert.equal(placed.site.features?.[0]?.kind, "boundary");
  assert.equal(placed.site.geo, current.site.geo);
  assert.equal(placed.furniture.length, 0);
  assert.equal(placed.fittings.length, 0);
  assert.equal(placed.basement, null);
  const blank = applyGalleryPlacement(current, "adu", { foundation: "slab", clearance: 0, siteMode: "blank" });
  assert.equal(blank.site.foundation, "slab");
  assert.equal(blank.site.terrain, undefined);
  assert.equal(blank.site.overlay, undefined);
});

test("the file menu and wizard step 2 expose the templates gallery", () => {
  assert.match(shellHtml(), /data-f="templates"/);
  const design = wizardHtml({
    step: 2,
    bedrooms: 3,
    bathrooms: 2,
    targetArea: 160,
    foundation: "stumps",
    clearance: 0.45,
    layout: "generate",
  });
  assert.match(design, /data-setup="templates"/);
  assert.match(design, /Open Templates/);
});
