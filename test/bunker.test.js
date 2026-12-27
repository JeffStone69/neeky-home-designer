import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  BUNKER_DISCLAIMER,
  bunkerFootprint,
  bunkerTakeoff,
  cloneBunker,
  defaultBunker,
  normalizeBunker,
} from "../js/bunker.js";
import { buildHouse } from "../js/house3d.js";
import { normalizePlan } from "../js/geom.js";
import { importPlanData, serializePlan } from "../js/schema.js";

function wallsOf(w, d) {
  return [
    { id: "s", a: [0, 0], b: [w, 0] },
    { id: "e", a: [w, 0], b: [w, d] },
    { id: "n", a: [w, d], b: [0, d] },
    { id: "w", a: [0, d], b: [0, 0] },
  ];
}

function house(extra = {}) {
  return normalizePlan({
    walls: wallsOf(8, 6),
    labels: [{ name: "Living", at: [4, 3] }],
    stumps: [
      { x: 0, z: 0, size: 0.15, height: 0.45 },
      { x: 8, z: 6, size: 0.15, height: 0.45 },
    ],
    ...extra,
  });
}

test("default bunker seeds a retaining perimeter and normalizes clamps", () => {
  const plan = house();
  const bunker = defaultBunker(plan);
  assert.equal(bunker.floorElevationM, -3);
  assert.equal(bunker.wallSystem, "rc-300");
  assert.equal(bunker.walls.filter((wall) => wall.kind === "retaining").length, 4);
  assert.ok(bunker.walls.some((wall) => wall.kind === "partition"));
  assert.ok(bunker.features.some((feature) => feature.type === "escape-shaft"));
  const tight = normalizeBunker({ floorElevationM: -9, clearHeightM: 1, wallSystem: "nope", soilType: "mud" });
  assert.equal(tight.floorElevationM, -6);
  assert.equal(tight.clearHeightM, 2.1);
  assert.equal(tight.wallSystem, "rc-300");
  assert.equal(tight.soilType, "clay");
  assert.equal(normalizeBunker(null), null);
});

test("schema 7 round-trips an optional bunker and leaves older plans without one", () => {
  const file = JSON.parse(readFileSync(new URL("../plans/belli-park-6x9-plan.json", import.meta.url), "utf8"));
  const plain = importPlanData(file);
  assert.equal(plain.bunker ?? null, null);
  const savedPlain = serializePlan({ ...normalizePlan(plain), rooms: normalizePlan(plain).rooms });
  assert.equal(savedPlain.version, 7);
  assert.equal(savedPlain.bunker, undefined);

  const plan = house();
  plan.bunker = defaultBunker(plan);
  const saved = serializePlan({ ...plan, rooms: plan.rooms });
  assert.equal(saved.version, 7);
  assert.equal(saved.bunker.wallSystem, "rc-300");
  assert.ok(saved.bunker.walls.length >= 5);
  const back = importPlanData(saved);
  assert.equal(back.bunker.floorElevationM, -3);
  assert.equal(back.bunker.features.some((feature) => feature.type === "sump"), true);
  assert.deepEqual(cloneBunker(back.bunker).walls[0].a, back.bunker.walls[0].a);
});

test("bunker takeoff reports excavation, earth loads, drainage, and ventilation", () => {
  const plan = house();
  plan.bunker = defaultBunker(plan);
  const qty = bunkerTakeoff(plan);
  assert.equal(qty.disclaimer, BUNKER_DISCLAIMER);
  assert.ok(qty.bulkCutM3 > 8 * 6 * 3);
  assert.equal(qty.shoringRequired, true);
  assert.ok(qty.baseSlabConcreteM3 > 0);
  assert.ok(qty.roofSlabConcreteM3 > 0);
  assert.ok(qty.retainingWallConcreteM3 > 0);
  assert.ok(qty.partitionConcreteM3 > 0);
  assert.ok(["SL82", "SL92", "SL102"].includes(qty.meshSpec));
  assert.ok(qty.tankingM2 > 0);
  assert.ok(qty.agPipeM > 0);
  assert.equal(qty.escapeClearOfHouse, true);
  assert.equal(qty.ventSeparationOk, true);
  assert.ok(qty.freshAirLs >= 40);
  assert.equal(qty.pumpCount, 2);
  assert.match(qty.disclaimer, /Planning estimate only/);
  assert.equal(JSON.stringify(qty).includes("$"), false);

  const sand = bunkerTakeoff({ ...plan, bunker: { ...plan.bunker, soilType: "sand", surchargePreset: "none" } });
  const clay = bunkerTakeoff({ ...plan, bunker: { ...plan.bunker, soilType: "reactive-clay", surchargePreset: "vehicle" } });
  assert.ok(clay.lateralPressureKpa > sand.lateralPressureKpa);

  const sloped = bunkerTakeoff(plan, (x) => (x < 4 ? 0 : 1.2));
  const buried = sloped.walls.filter((wall) => wall.kind === "retaining").map((wall) => wall.buriedHeightM);
  assert.ok(Math.max(...buried) > Math.min(...buried));

  const closeVents = bunkerTakeoff({
    ...plan,
    bunker: {
      ...plan.bunker,
      features: plan.bunker.features.map((feature) =>
        feature.type === "vent-exhaust" ? { ...feature, x: plan.bunker.features.find((item) => item.type === "vent-intake").x + 1, z: plan.bunker.features.find((item) => item.type === "vent-intake").z } : feature,
      ),
    },
  });
  assert.equal(closeVents.ventSeparationOk, false);
  assert.ok(closeVents.warnings.some((text) => /3 m/.test(text)));

  const trapped = bunkerTakeoff({
    ...plan,
    bunker: {
      ...plan.bunker,
      features: plan.bunker.features.map((feature) => (feature.type === "escape-shaft" ? { ...feature, x: 4, z: 3 } : feature)),
    },
  });
  assert.equal(trapped.escapeClearOfHouse, false);
});

test("3D bunker slabs and walls sit on the plan footprint below grade", () => {
  const plan = house();
  plan.bunker = defaultBunker(plan);
  const box = bunkerFootprint(plan.bunker);
  const empty = buildHouse(house());
  let emptyBunker = 0;
  empty.traverse((obj) => {
    if (obj.name === "bunker") emptyBunker += 1;
  });
  assert.equal(emptyBunker, 0);

  const built = buildHouse(plan);
  const meshes = [];
  built.traverse((obj) => {
    if (obj.isMesh && (obj.name === "bunker" || obj.name === "bunker-wall" || obj.name === "bunker-slab")) meshes.push(obj);
  });
  assert.ok(meshes.length >= 4);
  let minY = Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const mesh of meshes) {
    mesh.updateMatrixWorld(true);
    const pos = mesh.geometry.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      const p = mesh.localToWorld(mesh.position.clone().set(pos.getX(i), pos.getY(i), pos.getZ(i)));
      minY = Math.min(minY, p.y);
      minZ = Math.min(minZ, p.z);
      maxZ = Math.max(maxZ, p.z);
    }
  }
  assert.ok(minY < -1.5, `bunker minY ${minY}`);
  assert.ok(minZ >= box.minZ - 1.2, `minZ ${minZ}`);
  assert.ok(maxZ <= box.maxZ + 1.2, `maxZ ${maxZ}`);
  assert.ok(maxZ > 0);
});
