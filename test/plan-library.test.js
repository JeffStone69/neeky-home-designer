import assert from "node:assert/strict";
import test from "node:test";
import {
  BEDROOM_MIN_AREA,
  PLAN_LIBRARY,
  generateBuilding,
  optionCombinations,
  planFingerprint,
  validateGeneratedPlan,
} from "../js/generate.js";

const SEEDS = Array.from({ length: 20 }, (_, i) => 1000 + i * 17);
const MATRIX_SEEDS = Array.from({ length: 50 }, (_, i) => 2000 + i * 13);

function canonicalPlan(plan) {
  return {
    walls: plan.walls,
    openings: plan.openings,
    labels: plan.labels,
    rects: plan.rects,
    seed: plan.seed,
    planId: plan.planId,
    wetGrouped: plan.wetGrouped,
    title: plan.title,
  };
}

function rectBounds(rects) {
  return {
    minX: Math.min(...rects.map((rect) => rect.x)),
    minZ: Math.min(...rects.map((rect) => rect.z)),
    maxX: Math.max(...rects.map((rect) => rect.x + rect.w)),
    maxZ: Math.max(...rects.map((rect) => rect.z + rect.h)),
  };
}

function rectsOverlap(a, b) {
  return a.x < b.x + b.w - 1e-6 && a.x + a.w > b.x + 1e-6 && a.z < b.z + b.h - 1e-6 && a.z + a.h > b.z + 1e-6;
}

test("the plan library has at least six original base plans", () => {
  assert.ok(PLAN_LIBRARY.length >= 6);
  const ids = new Set(PLAN_LIBRARY.map((plan) => plan.id));
  assert.equal(ids.size, PLAN_LIBRARY.length);
  for (const plan of PLAN_LIBRARY) {
    assert.equal(typeof plan.id, "string");
    assert.equal(typeof plan.name, "string");
    assert.equal(typeof plan.build, "function");
  }
});

test("every option combination has a matching library plan", () => {
  for (const spec of optionCombinations()) {
    const matches = PLAN_LIBRARY.filter((plan) => plan.matches(spec));
    assert.ok(matches.length >= 1, `no library plan for ${JSON.stringify(spec)}`);
  }
});

test("the validator rejects overlapping rooms, a missing door path, a small bedroom, and split wet rooms", () => {
  const overlap = {
    walls: [
      { id: "a", a: [0, 0], b: [4, 0] },
      { id: "b", a: [4, 0], b: [4, 3] },
      { id: "c", a: [4, 3], b: [0, 3] },
      { id: "d", a: [0, 3], b: [0, 0] },
      { id: "e", a: [1, 0], b: [1, 3] },
      { id: "f", a: [3, 0], b: [3, 3] },
    ],
    openings: [{ id: "d1", type: "door", wallId: "a", t: 0.5, width: 0.9, height: 2.1, sill: 0 }],
    labels: [
      { name: "Living", at: [0.5, 1.5] },
      { name: "Bedroom 1", at: [2, 1.5] },
      { name: "Kitchen", at: [3.5, 1.5] },
    ],
    rects: [
      { name: "Living", x: 0, z: 0, w: 3, h: 3 },
      { name: "Bedroom 1", x: 1, z: 0, w: 3, h: 3 },
    ],
  };
  const overlapResult = validateGeneratedPlan(overlap, { bedrooms: 1, bathrooms: 1 });
  assert.equal(overlapResult.ok, false);
  assert.ok(overlapResult.errors.some((err) => /overlap/i.test(err)));

  const isolated = generateBuilding({
    bedrooms: 1,
    bathrooms: 1,
    shower: true,
    combinedLaundry: true,
    openKitchen: true,
    seed: 7,
  });
  isolated.openings = isolated.openings.filter((opening) => opening.type !== "door");
  const isolatedResult = validateGeneratedPlan(isolated, { bedrooms: 1, bathrooms: 1, wetGrouped: true });
  assert.equal(isolatedResult.ok, false);
  assert.ok(isolatedResult.errors.some((err) => /reach/i.test(err)));

  const small = generateBuilding({
    bedrooms: 1,
    bathrooms: 1,
    shower: false,
    combinedLaundry: false,
    openKitchen: false,
    seed: 11,
  });
  small.rects = (small.rects || []).map((rect) =>
    rect.name.startsWith("Bedroom") ? { ...rect, w: 2, h: 2 } : rect,
  );
  const smallResult = validateGeneratedPlan(small, { bedrooms: 1, bathrooms: 1 });
  assert.equal(smallResult.ok, false);
  assert.ok(smallResult.errors.some((err) => /bedroom/i.test(err) && /size|minimum|area/i.test(err)));

  const splitWet = generateBuilding({
    bedrooms: 2,
    bathrooms: 2,
    shower: true,
    combinedLaundry: false,
    openKitchen: true,
    seed: 13,
  });
  splitWet.wetGrouped = true;
  splitWet.rects = (splitWet.rects || []).map((rect) =>
    rect.name === "Ensuite" ? { ...rect, x: rect.x + 40 } : rect,
  );
  const wetResult = validateGeneratedPlan(splitWet, { bedrooms: 2, bathrooms: 2, wetGrouped: true });
  assert.equal(wetResult.ok, false);
  assert.ok(wetResult.errors.some((err) => /wet/i.test(err)));
});

test("every option combination and 20 seeds pass the validator and match bedroom and bathroom counts", () => {
  for (const spec of optionCombinations()) {
    for (const seed of SEEDS) {
      const plan = generateBuilding({ ...spec, seed });
      const result = validateGeneratedPlan(plan, { ...spec, wetGrouped: plan.wetGrouped !== false });
      assert.equal(result.ok, true, `${JSON.stringify(spec)} seed ${seed}: ${result.errors.join("; ")}`);
      const names = (plan.labels || []).map((label) => label.name);
      const beds = names.filter((name) => /^Bedroom \d+$/.test(name));
      const baths = names.filter((name) => /^(Bath|Ensuite|Shower)$/.test(name));
      assert.equal(beds.length, spec.bedrooms, `${JSON.stringify(spec)} seed ${seed} bedrooms`);
      assert.equal(baths.length, spec.bathrooms, `${JSON.stringify(spec)} seed ${seed} bathrooms`);
      for (const rect of plan.rects || []) {
        if (!rect.name.startsWith("Bedroom")) continue;
        assert.ok(rect.w * rect.h + 1e-9 >= BEDROOM_MIN_AREA, `${rect.name} area ${rect.w * rect.h}`);
      }
      if (spec.combinedLaundry) assert.equal(names.includes("Laundry"), false);
      else assert.equal(names.includes("Laundry"), true);
      if (spec.shower) assert.ok(names.includes("Shower") || names.includes("Ensuite"));
      else assert.ok(names.includes("Bath") || names.includes("Ensuite"));
      if (spec.openKitchen) assert.ok(names.includes("Living") && names.includes("Kitchen"));
      else assert.ok(names.includes("Living") && names.includes("Kitchen"));
    }
  }
});

test("the same seed gives the same plan and different seeds give different plans", () => {
  const spec = {
    bedrooms: 2,
    bathrooms: 1,
    shower: true,
    combinedLaundry: false,
    openKitchen: true,
  };
  const a = generateBuilding({ ...spec, seed: 4242 });
  const b = generateBuilding({ ...spec, seed: 4242 });
  const c = generateBuilding({ ...spec, seed: 4243 });
  assert.equal(planFingerprint(a), planFingerprint(b));
  assert.notEqual(planFingerprint(a), planFingerprint(c));

  const prints = new Set(SEEDS.map((seed) => planFingerprint(generateBuilding({ ...spec, seed }))));
  assert.ok(prints.size >= 10, `expected varied plans, got ${prints.size} unique fingerprints`);
});

test("the option matrix and 50 seeds stay valid, deterministic, and inside the room bounds", () => {
  for (const spec of optionCombinations()) {
    for (const seed of MATRIX_SEEDS) {
      const first = generateBuilding({ ...spec, seed });
      const second = generateBuilding({ ...spec, seed });
      assert.deepEqual(canonicalPlan(first), canonicalPlan(second), `${JSON.stringify(spec)} seed ${seed} is not deterministic`);
      const result = validateGeneratedPlan(first, { ...spec, wetGrouped: first.wetGrouped !== false });
      assert.equal(result.ok, true, `${JSON.stringify(spec)} seed ${seed}: ${result.errors.join("; ")}`);
      const rects = first.rects || [];
      assert.ok(rects.length > 0, `${JSON.stringify(spec)} seed ${seed} has no rooms`);
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          assert.equal(rectsOverlap(rects[i], rects[j]), false, `${rects[i].name} overlaps ${rects[j].name}`);
        }
      }
      const box = rectBounds(rects);
      for (const wall of first.walls || []) {
        for (const point of [wall.a, wall.b]) {
          assert.ok(point[0] >= box.minX - 1e-6 && point[0] <= box.maxX + 1e-6, `wall x ${point[0]} is outside the rooms`);
          assert.ok(point[1] >= box.minZ - 1e-6 && point[1] <= box.maxZ + 1e-6, `wall z ${point[1]} is outside the rooms`);
        }
      }
    }
  }
});

test("generateBuilding records the seed and a library plan id", () => {
  const plan = generateBuilding({
    bedrooms: 3,
    bathrooms: 2,
    shower: false,
    combinedLaundry: true,
    openKitchen: false,
    seed: 99,
  });
  assert.equal(plan.seed, 99);
  assert.ok(PLAN_LIBRARY.some((item) => item.id === plan.planId));
  assert.equal(plan.wetGrouped, true);
});
