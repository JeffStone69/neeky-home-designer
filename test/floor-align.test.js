import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { basementForPlan, basementModel, stairCorners } from "../js/basement.js";
import { wetRooms } from "../js/barriers.js";
import { normalizePlan, pointInPoly } from "../js/geom.js";
import { buildHouse } from "../js/house3d.js";
import { importPlanData } from "../js/schema.js";

function load(name) {
  const file = JSON.parse(readFileSync(new URL(`../plans/${name}`, import.meta.url), "utf8"));
  return normalizePlan(importPlanData(file));
}

function wallsOf(w, d) {
  return [
    { id: "s", a: [0, 0], b: [w, 0] },
    { id: "e", a: [w, 0], b: [w, d] },
    { id: "n", a: [w, d], b: [0, d] },
    { id: "w", a: [0, d], b: [0, 0] },
  ];
}

function meshes(group, name) {
  const out = [];
  group.traverse((obj) => {
    if (obj.isMesh && obj.name === name) out.push(obj);
  });
  return out;
}

function worldPoints(mesh) {
  mesh.updateMatrixWorld(true);
  const pos = mesh.geometry.getAttribute("position");
  const pts = [];
  for (let i = 0; i < pos.count; i++) {
    pts.push(mesh.localToWorld(mesh.position.clone().set(pos.getX(i), pos.getY(i), pos.getZ(i))));
  }
  return pts;
}

function boundsZ(pts) {
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of pts) {
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  return { minZ, maxZ };
}

function roomBounds(room) {
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of room.points) {
    minZ = Math.min(minZ, p[1]);
    maxZ = Math.max(maxZ, p[1]);
  }
  return { minZ, maxZ };
}

function normalY(mesh) {
  const pts = worldPoints(mesh);
  const index = mesh.geometry.getIndex();
  const count = index ? index.count : pts.length;
  for (let i = 0; i + 2 < count; i += 3) {
    const a = pts[index ? index.getX(i) : i];
    const b = pts[index ? index.getX(i + 1) : i + 1];
    const c = pts[index ? index.getX(i + 2) : i + 2];
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const abz = b.z - a.z;
    const acx = c.x - a.x;
    const acy = c.y - a.y;
    const acz = c.z - a.z;
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-8) continue;
    return ny / len;
  }
  return 0;
}

function covers(mesh, x, z) {
  const pts = worldPoints(mesh);
  const index = mesh.geometry.getIndex();
  const count = index ? index.count : pts.length;
  for (let i = 0; i + 2 < count; i += 3) {
    const a = pts[index ? index.getX(i) : i];
    const b = pts[index ? index.getX(i + 1) : i + 1];
    const c = pts[index ? index.getX(i + 2) : i + 2];
    if (pointInPoly([x, z], [[a.x, a.z], [b.x, b.z], [c.x, c.z]])) return true;
  }
  return false;
}

function assertAligned(mesh, room, label) {
  const got = boundsZ(worldPoints(mesh));
  const want = roomBounds(room);
  assert.ok(Math.abs(got.minZ - want.minZ) < 1e-4, `${label} minZ ${got.minZ} != ${want.minZ}`);
  assert.ok(Math.abs(got.maxZ - want.maxZ) < 1e-4, `${label} maxZ ${got.maxZ} != ${want.maxZ}`);
  assert.ok(normalY(mesh) > 0.99, `${label} normal y ${normalY(mesh)}`);
}

test("3D room floors sit on the room footprint and face up", () => {
  const plan = load("belli-park-6x9-plan.json");
  const house = buildHouse(plan);
  const floors = meshes(house, "floor");
  assert.equal(floors.length, plan.rooms.length);
  for (const room of plan.rooms) {
    const mesh = floors.find((item) => item.userData.roomId === room.id);
    assert.ok(mesh, `missing floor for ${room.name}`);
    assertAligned(mesh, room, room.name);
  }
});

test("a basement stair shaft cuts the floor at the stair footprint", () => {
  const walls = wallsOf(8, 6);
  const basement = basementForPlan(walls, null);
  const plan = normalizePlan({
    walls,
    labels: [{ name: "Living", at: [4, 3] }],
    basement,
  });
  const model = basementModel(plan);
  const shaft = stairCorners(model.stair);
  const room = plan.rooms.find((item) => shaft.every((p) => pointInPoly(p, item.points)));
  assert.ok(room, "stair shaft should sit inside a room");
  const house = buildHouse(plan);
  const mesh = meshes(house, "floor").find((item) => item.userData.roomId === room.id);
  assert.ok(mesh);
  assertAligned(mesh, room, "stair room");
  const cx = shaft.reduce((sum, p) => sum + p[0], 0) / shaft.length;
  const cz = shaft.reduce((sum, p) => sum + p[1], 0) / shaft.length;
  assert.equal(covers(mesh, cx, cz), false);
  assert.equal(covers(mesh, room.centroid[0], room.centroid[1]), true);
});

test("wet-room barrier overlays match the wet room and face up", () => {
  const plan = { ...load("belli-park-6x9-plan.json"), showBarriers: true };
  const wet = wetRooms(plan);
  assert.ok(wet.length >= 1);
  const house = buildHouse(plan);
  const barriers = meshes(house, "barrier").filter((mesh) => Math.abs(mesh.position.y - 0.02) < 1e-6);
  assert.equal(barriers.length, wet.length);
  for (const room of wet) {
    const want = roomBounds(room);
    const mesh = barriers.find((item) => {
      const got = boundsZ(worldPoints(item));
      return Math.abs(got.minZ - want.minZ) < 1e-4 && Math.abs(got.maxZ - want.maxZ) < 1e-4;
    });
    assert.ok(mesh, `missing wet barrier for ${room.name}`);
    assertAligned(mesh, room, room.name);
  }
});
