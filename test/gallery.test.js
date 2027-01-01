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
  shiftPlan,
  syncGalleryPick,
  unreachableRooms,
} from "../js/gallery.js";
import { bounds, normalizePlan, pointInPoly } from "../js/geom.js";
import { buildHouse } from "../js/house3d.js";
import { makeTerrain } from "../js/terrain.js";
import { wizardHtml, shellHtml } from "../js/panels.js";

function roomsOnWall(plan, wall) {
  const len = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
  if (len < 0.2) return [];
  const mx = (wall.a[0] + wall.b[0]) / 2;
  const mz = (wall.a[1] + wall.b[1]) / 2;
  const nx = -(wall.b[1] - wall.a[1]) / len;
  const nz = (wall.b[0] - wall.a[0]) / len;
  return (plan.rooms || []).filter(
    (room) => pointInPoly([mx + nx * 0.25, mz + nz * 0.25], room.points || []) || pointInPoly([mx - nx * 0.25, mz - nz * 0.25], room.points || []),
  );
}

function doorLinks(plan) {
  const links = [];
  for (const op of plan.openings || []) {
    if (op.type !== "door") continue;
    const wall = (plan.walls || []).find((item) => item.id === op.wallId);
    if (!wall) continue;
    links.push(roomsOnWall(plan, wall));
  }
  return links;
}

function bedroomsBehindServices(plan) {
  const rooms = plan.rooms || [];
  const blocked = (name) => /kitchen|bath|ensuite|laundry/i.test(name || "");
  const links = new Map(rooms.map((room) => [room.id, []]));
  for (const touching of doorLinks(plan)) {
    if (touching.length !== 2) continue;
    links.get(touching[0].id)?.push(touching[1]);
    links.get(touching[1].id)?.push(touching[0]);
  }
  const start = rooms.filter((room) => /living|studio|entry|hall/i.test(room.name));
  const seen = new Set(start.map((room) => room.id));
  const queue = [...start];
  while (queue.length) {
    const room = queue.pop();
    if (blocked(room.name) && !/living|studio|entry|hall/i.test(room.name)) continue;
    for (const next of links.get(room.id) || []) {
      if (seen.has(next.id) || blocked(next.name)) continue;
      seen.add(next.id);
      queue.push(next);
    }
  }
  return rooms.filter((room) => /bed/i.test(room.name) && !seen.has(room.id)).map((room) => room.name);
}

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
    for (const room of plan.rooms) assert.equal(pointInPoly(room.centroid, room.points), true, `${id} ${room.name} label`);
    assert.deepEqual(bedroomsBehindServices(plan), [], id);
    for (const ensuite of plan.rooms.filter((room) => /ensuite/i.test(room.name))) {
      const doors = doorLinks(plan).filter((rooms) => rooms.some((room) => room.id === ensuite.id));
      assert.equal(doors.length, 1, `${id} ${ensuite.name} doors`);
      const other = doors[0].find((room) => room.id !== ensuite.id);
      assert.ok(other && /bed/i.test(other.name), `${id} ensuite opens to ${other?.name}`);
      if (plan.rooms.some((room) => room.name === "Bedroom 1")) assert.equal(other.name, "Bedroom 1", id);
    }
    if (id === "courtyard" || id === "split-level" || id === "queenslander") {
      assert.equal(plan.rooms.filter((room) => room.name === "Hall").length, 1, id);
    }
    if (id === "homestead") {
      const hallLiving = doorLinks(plan).some((rooms) => rooms.some((room) => room.name === "Hall") && rooms.some((room) => room.name === "Living"));
      assert.equal(hallLiving, true);
    }
    if (["queenslander", "craftsman", "coastal"].includes(id)) {
      const box = bounds(plan.walls);
      const deck = plan.decks[0];
      assert.ok(deck.z >= box.maxZ - 0.05, `${id} deck`);
      const front = doorLinks(plan).find((rooms) => rooms.length === 1);
      assert.ok(front, `${id} front door`);
    }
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

test("McCarrs Creek bath opens from Living", () => {
  const plan = normalizePlan(buildGalleryPlan("classic-mccarrs"));
  assert.deepEqual(unreachableRooms(plan), []);
  const bathDoors = doorLinks(plan).filter((rooms) => rooms.some((room) => room.name === "Bath"));
  assert.equal(bathDoors.length, 1);
  assert.ok(bathDoors[0].some((room) => room.name === "Living"));
});

test("Fabshack bedroom and bath open from the hall", () => {
  const plan = normalizePlan(buildGalleryPlan("classic-fabshack"));
  assert.deepEqual(unreachableRooms(plan), []);
  assert.deepEqual(bedroomsBehindServices(plan), []);
  const bathDoors = doorLinks(plan).filter((rooms) => rooms.some((room) => room.name === "Bath"));
  assert.ok(bathDoors.some((rooms) => rooms.some((room) => room.name === "Hall" || room.name === "Living")));
});

test("gallery filters, search, and selection stay aligned", () => {
  const coastal = filterGallery({ search: "coastal" });
  assert.equal(coastal.length, 1);
  assert.equal(syncGalleryPick("queenslander", { search: "cabin" }), "cabin");
  const fourBed = filterGallery({ beds: 4 });
  assert.ok(fourBed.every((item) => item.beds === 4));
  assert.ok(filterGallery({ style: "classic" }).every((item) => item.classic));
  assert.ok(filterGallery({ beds: 2, style: "classic" }).some((item) => item.id === "classic-baseline"));
  const mccarrs = GALLERY.find((item) => item.id === "classic-mccarrs");
  assert.equal((mccarrs.detail.match(/m²/g) || []).length, 1);
  assert.equal(mccarrs.detail.includes("·"), false);
});

test("roomsOverlap keeps scanning after a shared edge", () => {
  const plan = {
    rooms: [
      { name: "A", points: [[0, 0], [2, 0], [2, 2], [0, 2]], centroid: [1, 1] },
      { name: "B", points: [[2, 0], [4, 0], [4, 2], [2, 2]], centroid: [3, 1] },
      { name: "C", points: [[3, 0.5], [5, 0.5], [5, 1.5], [3, 1.5]], centroid: [4, 1] },
    ],
  };
  assert.equal(roomsOverlap(plan), true);
});

test("a quarter turn moves furniture and hilltop services with the house", () => {
  const plan = buildGalleryPlan("classic-hilltop");
  const before = bounds(plan.walls);
  const furn = { x: plan.furniture[0].x, z: plan.furniture[0].z };
  const duct = [...plan.mep.ducts[0].a];
  const node = { x: plan.mep.nodes[0].x, z: plan.mep.nodes[0].z };
  const spun = plan.walls.flatMap((wall) => [
    [wall.a[1], -wall.a[0]],
    [wall.b[1], -wall.b[0]],
  ]);
  const minX = Math.min(...spun.map((p) => p[0]));
  const minZ = Math.min(...spun.map((p) => p[1]));
  const expect = (x, z) => [Math.round((z - minX) * 1000) / 1000, Math.round((-x - minZ) * 1000) / 1000];
  rotateGalleryPlan(plan, 1);
  const after = bounds(plan.walls);
  assert.ok(Math.abs(after.w - before.h) < 0.05);
  assert.ok(Math.abs(after.h - before.w) < 0.05);
  assert.deepEqual([plan.furniture[0].x, plan.furniture[0].z], expect(furn.x, furn.z));
  assert.deepEqual(plan.mep.ducts[0].a, expect(duct[0], duct[1]));
  assert.deepEqual([plan.mep.nodes[0].x, plan.mep.nodes[0].z], expect(node.x, node.z));
});

test("shiftPlan moves a shared wall point once and carries MEP", () => {
  const shared = [1, 2];
  const plan = {
    walls: [
      { id: "a", a: shared, b: [4, 2] },
      { id: "b", a: shared, b: [1, 5] },
    ],
    labels: [],
    furniture: [],
    fittings: [],
    fixtures: [],
    equipment: [],
    stumps: [],
    steps: [],
    decks: [],
    floors: [],
    cables: [],
    pipes: [],
    mep: { wetWalls: [{ a: [1, 2], b: [3, 2] }], ducts: [{ a: [2, 2], b: [2, 4], kind: "supply", size: 0.2 }], nodes: [{ kind: "wifi", x: 2, z: 3 }] },
  };
  shiftPlan(plan, 3, 4);
  assert.deepEqual(plan.walls[0].a, [4, 6]);
  assert.deepEqual(plan.walls[1].a, [4, 6]);
  assert.deepEqual(plan.mep.ducts[0].a, [5, 6]);
  assert.equal(plan.mep.nodes[0].x, 5);
  assert.equal(plan.mep.nodes[0].z, 7);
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
  const hilltop = applyGalleryPlacement(current, "classic-hilltop", { siteMode: "terrain", foundation: "stumps", clearance: 0.45, turns: 1 });
  const hillBox = bounds(hilltop.walls);
  assert.ok(hilltop.mep.ducts.length > 0);
  assert.ok(hilltop.mep.ducts[0].a[0] >= hillBox.minX - 3 && hilltop.mep.ducts[0].a[0] <= hillBox.maxX + 3);
  assert.ok(hilltop.furniture[0].x >= hillBox.minX - 2 && hilltop.furniture[0].x <= hillBox.maxX + 2);
  const blank = applyGalleryPlacement(current, "adu", { foundation: "slab", clearance: 0, siteMode: "blank" });
  assert.equal(blank.site.terrain, undefined);
});

test("the file menu and wizard step 2 expose the templates gallery", () => {
  assert.match(shellHtml(), /data-f="templates"/);
  const design = wizardHtml({
    step: 1,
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

test("Bush Cabin bath door sits on a wall long enough to hold it", () => {
  const plan = normalizePlan(buildGalleryPlan("cabin"));
  for (const op of plan.openings || []) {
    const wall = plan.walls.find((item) => item.id === op.wallId);
    assert.ok(wall, op.id);
    const len = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
    assert.ok(op.t >= 0 && op.t <= 1, `${op.type} t ${op.t}`);
    assert.ok(op.width <= len + 1e-6, `${op.type} ${op.width} on ${len}`);
  }
  const bathDoors = doorLinks(plan).filter((rooms) => rooms.some((room) => room.name === "Bath"));
  assert.ok(bathDoors.some((rooms) => rooms.some((room) => room.name === "Living")));
});
