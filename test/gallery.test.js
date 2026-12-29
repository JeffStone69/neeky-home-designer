import assert from "node:assert/strict";
import test from "node:test";
import {
  applyGalleryPlacement,
  buildGalleryPlan,
  filterGallery,
  galleryArea,
  GALLERY,
  roomsOverlap,
  rotateGalleryPlan,
  syncGalleryPick,
  unreachableRooms,
} from "../js/gallery.js";
import { bounds, normalizePlan } from "../js/geom.js";
import { buildHouse } from "../js/house3d.js";
import { makeTerrain } from "../js/terrain.js";
import { wizardHtml, shellHtml } from "../js/panels.js";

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

test("the twelve house templates are reachable, non-overlapping, and close to the stated area", () => {
  assert.equal(HOUSE_IDS.length, 12);
  for (const id of HOUSE_IDS) {
    const item = GALLERY.find((entry) => entry.id === id);
    const plan = normalizePlan(buildGalleryPlan(id));
    assert.ok(plan.walls.length >= 4, id);
    assert.ok(plan.rooms.length >= 3, id);
    assert.equal(roomsOverlap(plan), false, id);
    assert.deepEqual(unreachableRooms(plan), [], id);
    assert.ok(!plan.rooms.some((room) => /verandah|porch|courtyard/i.test(room.name)), id);
    assert.ok(plan.openings.some((op) => op.type === "door"), id);
    assert.ok(plan.openings.some((op) => op.type === "window"), id);
    assert.ok(plan.roof?.fillWalls !== false, id);
    const area = galleryArea(plan);
    assert.ok(Math.abs(area - item.area) / item.area <= 0.08, `${id} area ${area.toFixed(1)} vs ${item.area}`);
    const beds = plan.rooms.filter((room) => /bed/i.test(room.name));
    assert.equal(beds.length, item.beds, id);
    for (const bed of beds) {
      const xs = bed.points.map((p) => p[0]);
      const zs = bed.points.map((p) => p[1]);
      assert.ok(Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) >= 2.7, `${id} ${bed.name}`);
    }
    const house = buildHouse(plan);
    let meshes = 0;
    house.traverse((obj) => {
      if (obj.isMesh) meshes += 1;
    });
    assert.ok(meshes > 4, id);
  }
  const classic = GALLERY.find((item) => item.id === "classic-baseline");
  assert.equal(classic.beds, 2);
  assert.equal(classic.baths, 1);
  assert.ok(classic.area > 50);
});

test("gallery filters, search, and selection stay aligned", () => {
  const coastal = filterGallery({ search: "coastal" });
  assert.equal(coastal.length, 1);
  assert.equal(syncGalleryPick("queenslander", { search: "cabin" }), "cabin");
  const fourBed = filterGallery({ beds: 4 });
  assert.ok(fourBed.every((item) => item.beds === 4));
  assert.ok(filterGallery({ style: "classic" }).every((item) => item.classic));
  assert.ok(filterGallery({ beds: 2, style: "classic" }).some((item) => item.id === "classic-baseline"));
});

test("a quarter turn swaps the footprint and carries furniture", () => {
  const plan = buildGalleryPlan("classic-baseline");
  const before = bounds(plan.walls);
  const furn = (plan.furniture || []).length;
  rotateGalleryPlan(plan, 1);
  const after = bounds(plan.walls);
  assert.ok(Math.abs(after.w - before.h) < 0.05);
  assert.ok(Math.abs(after.h - before.w) < 0.05);
  assert.equal((plan.furniture || []).length, furn);
});

test("placing on current terrain keeps the site, centres the house, and keeps classic contents", () => {
  const terrain = makeTerrain({ x: -4, z: -4, cell: 2, cols: 8, rows: 8 }, () => 0.4);
  const current = {
    walls: [
      { id: "s", a: [10, 4], b: [16, 4] },
      { id: "n", a: [10, 8], b: [16, 8] },
    ],
    furniture: [{ id: "f", type: "sofa", x: 11, z: 5 }],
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
  const prev = bounds(current.walls);
  const next = bounds(placed.walls);
  assert.ok(Math.abs((prev.minX + prev.maxX) / 2 - (next.minX + next.maxX) / 2) < 0.05);
  assert.ok(Math.abs((prev.minZ + prev.maxZ) / 2 - (next.minZ + next.maxZ) / 2) < 0.05);
  assert.equal(placed.site.overlay?.w, 10);
  assert.equal(placed.site.features?.[0]?.kind, "boundary");
  assert.equal(placed.furniture.length, 0);
  const classic = applyGalleryPlacement(current, "classic-baseline", { siteMode: "terrain", foundation: "stumps", clearance: 0.45 });
  assert.ok(classic.furniture.length > 0);
  const blank = applyGalleryPlacement(current, "adu", { foundation: "slab", clearance: 0, siteMode: "blank" });
  assert.equal(blank.site.terrain, undefined);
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
