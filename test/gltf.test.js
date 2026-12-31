import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { WALL_HEIGHT } from "../js/constants.js";
import { houseGlb } from "../js/export-gltf.js";
import { normalizePlan } from "../js/geom.js";
import { roofModel } from "../js/roof.js";
import { importPlanData, serializePlan } from "../js/schema.js";

if (typeof globalThis.FileReader !== "function") {
  globalThis.FileReader = class {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then(
        (buf) => {
          this.result = buf;
          this.onloadend?.();
        },
        (err) => {
          this.error = err;
          this.onloadend?.();
        },
      );
    }
  };
}

function baseline() {
  const file = JSON.parse(readFileSync(new URL("../plans/baseline-6x9-plan.json", import.meta.url), "utf8"));
  return normalizePlan(importPlanData(file));
}

function parseGlb(buf) {
  assert.ok(buf instanceof ArrayBuffer);
  assert.ok(buf.byteLength > 20);
  const u8 = new Uint8Array(buf);
  const dv = new DataView(buf);
  assert.equal(String.fromCharCode(u8[0], u8[1], u8[2], u8[3]), "glTF");
  assert.equal(dv.getUint32(4, true), 2);
  assert.equal(dv.getUint32(8, true), buf.byteLength);
  const jsonLen = dv.getUint32(12, true);
  assert.equal(dv.getUint32(16, true), 0x4e4f534a);
  const json = JSON.parse(new TextDecoder().decode(u8.subarray(20, 20 + jsonLen)));
  const binAt = 20 + jsonLen;
  assert.ok(binAt + 8 <= buf.byteLength);
  const binLen = dv.getUint32(binAt, true);
  assert.equal(dv.getUint32(binAt + 4, true), 0x004e4942);
  assert.equal(binAt + 8 + binLen, buf.byteLength);
  assert.equal(json.asset.version, "2.0");
  return json;
}

function named(json, name) {
  return (json.nodes || []).filter((node) => node.name === name && node.mesh != null);
}

function extents(json, name) {
  let count = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const node of named(json, name)) {
    const mesh = json.meshes[node.mesh];
    assert.ok(mesh);
    for (const prim of mesh.primitives) {
      assert.equal(prim.mode ?? 4, 4);
      const acc = json.accessors[prim.attributes.POSITION];
      assert.ok(acc.count > 0);
      assert.equal(acc.type, "VEC3");
      count += acc.count;
      minX = Math.min(minX, acc.min[0]);
      maxX = Math.max(maxX, acc.max[0]);
      minY = Math.min(minY, acc.min[1]);
      maxY = Math.max(maxY, acc.max[1]);
    }
  }
  return { count, minX, maxX, minY, maxY };
}

async function glbOf(plan) {
  const warn = console.warn;
  console.warn = () => {};
  try {
    return await houseGlb(plan);
  } finally {
    console.warn = warn;
  }
}

test("Baseline exports a glTF binary of the 3D house", async () => {
  const plan = baseline();
  const before = JSON.stringify(serializePlan(plan));
  const json = parseGlb(await glbOf(plan));
  assert.equal(JSON.stringify(serializePlan(plan)), before);
  assert.equal(serializePlan(plan).version, 7);
  assert.ok(serializePlan(plan).sun);
  assert.ok(serializePlan(plan).electrical);
  assert.throws(() => importPlanData({ app: "neeky-home-designer", version: 8, walls: [] }), /schema 8/);

  const text = JSON.stringify(json);
  assert.equal(text.includes("price"), false);
  assert.equal(text.includes("$"), false);

  const walls = extents(json, "wall");
  assert.ok(walls.count > 12);
  assert.ok(Math.abs(walls.minY) < 1e-3);
  assert.ok(Math.abs(walls.maxY - WALL_HEIGHT) < 1e-3);

  const floors = extents(json, "floor");
  assert.ok(floors.count > 3);
  assert.ok(floors.maxX - floors.minX > 1);

  const roof = extents(json, "roof");
  assert.ok(roof.count > 3);
  assert.ok(roof.maxY > WALL_HEIGHT);
  assert.ok(roof.maxX - roof.minX > 8);

  assert.ok(named(json, "deck").length >= 1);
  assert.ok(named(json, "stump").length >= 1);
  assert.ok((json.nodes || []).some((node) => node.name === "furniture"));
  const step = json.nodes.find((node) => node.name === "steps");
  assert.equal(step.children.length, 3);
  for (const index of step.children) {
    const child = json.nodes[index];
    const prim = json.meshes[child.mesh].primitives[0];
    assert.ok(json.accessors[prim.attributes.POSITION].count > 0);
  }
  for (const mesh of json.meshes) {
    for (const prim of mesh.primitives) assert.equal(prim.mode ?? 4, 4);
  }
});

test("the framing view exports studs, plates, and rafters", async () => {
  const plan = baseline();
  const json = parseGlb(await glbOf({ ...plan, framing: true }));
  const names = (json.nodes || []).map((node) => node.name);
  assert.ok(names.includes("stud"));
  assert.ok(names.includes("plate"));
  assert.ok(names.includes("noggin"));
  assert.ok(names.includes("rafter"));
  assert.equal(names.includes("wall"), false);
  assert.equal(names.includes("roof"), false);
  assert.equal(names.includes("floor"), false);
  const studs = extents(json, "stud");
  assert.ok(studs.count > 8);
  let top = -Infinity;
  for (const node of named(json, "stud")) {
    const ty = node.matrix ? node.matrix[13] : node.translation?.[1] || 0;
    for (const prim of json.meshes[node.mesh].primitives) {
      const acc = json.accessors[prim.attributes.POSITION];
      top = Math.max(top, ty + acc.max[1]);
    }
  }
  const model = roofModel(plan.walls, plan.roof);
  const { box } = model;
  const roofHigh = Math.max(
    model.height(box.minX, box.minZ),
    model.height(box.maxX, box.minZ),
    model.height(box.minX, box.maxZ),
    model.height(box.maxX, box.maxZ),
  );
  assert.ok(roofHigh > WALL_HEIGHT + 0.2);
  assert.ok(Math.abs(top - roofHigh) < 0.05, `stud top ${top} should meet the roof at ${roofHigh}`);
});

test("an empty plan exports a valid glTF with no house solids", async () => {
  const plan = normalizePlan(importPlanData({ app: "neeky-home-designer", version: 7, walls: [] }));
  const json = parseGlb(await glbOf(plan));
  const names = (json.nodes || []).map((node) => node.name);
  assert.equal(names.includes("wall"), false);
  assert.equal(names.includes("floor"), false);
  assert.equal(names.includes("roof"), false);
});
