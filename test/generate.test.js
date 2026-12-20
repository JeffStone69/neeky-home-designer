import assert from "node:assert/strict";
import test from "node:test";
import { PRESETS, generateFromSpec } from "../js/generate.js";

test("generate presets describe studio, two-bed, and family specs", () => {
  assert.deepEqual(PRESETS.studio, { bedrooms: 0, bathrooms: 1, openKitchen: true, targetArea: 45 });
  assert.deepEqual(PRESETS.twoBed, { bedrooms: 2, bathrooms: 1, openKitchen: true, targetArea: 85 });
  assert.deepEqual(PRESETS.family, { bedrooms: 3, bathrooms: 2, openKitchen: true, targetArea: 160 });
});

test("generateFromSpec builds the rooms each preset asks for", () => {
  const studio = generateFromSpec(PRESETS.studio).labels.map((label) => label.name);
  assert.deepEqual(studio, ["Kitchen", "Bath", "Living"]);

  const twoBed = generateFromSpec(PRESETS.twoBed).labels.map((label) => label.name);
  assert.ok(twoBed.includes("Bedroom 1"));
  assert.ok(twoBed.includes("Bedroom 2"));
  assert.equal(twoBed.includes("Bedroom 3"), false);
  assert.equal(twoBed.includes("Ensuite"), false);

  const twoBedTwoBaths = generateFromSpec({ ...PRESETS.twoBed, bathrooms: 2 }).labels.map((label) => label.name);
  assert.ok(twoBedTwoBaths.includes("Bedroom 1"));
  assert.ok(twoBedTwoBaths.includes("Bedroom 2"));
  assert.ok(twoBedTwoBaths.includes("Ensuite"));
  assert.equal(twoBedTwoBaths.includes("Bedroom 3"), false);

  const family = generateFromSpec(PRESETS.family).labels.map((label) => label.name);
  assert.ok(family.includes("Bedroom 1"));
  assert.ok(family.includes("Bedroom 2"));
  assert.ok(family.includes("Bedroom 3"));
  assert.ok(family.includes("Ensuite"));
});
