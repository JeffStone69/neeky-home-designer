import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import test from "node:test";
import { generateFromSpec, PRESETS } from "../js/generate.js";
import { applyWizard } from "../js/templates.js";
import { makeTerrain, terrainPreset, terrainRange } from "../js/terrain.js";
import {
  importTerrainFile,
  parseTerrainFile,
  rasterizeImport,
  UNSUPPORTED_TERRAIN_MESSAGE,
} from "../js/terrain-import.js";
import { buildWizardPlan, defaultWizardDraft, siteFromGenerate, withPreservedSite } from "../js/wizard.js";

function crc32(buf) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return ~c >>> 0;
}

function pngChunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4);
  data.copy(out, 8);
  const crc = crc32(out.subarray(4, 8 + data.length));
  out.writeUInt32BE(crc, 8 + data.length);
  return out;
}

function grayPng(width, height, sample) {
  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width + 1)] = 0;
    for (let x = 0; x < width; x++) raw[y * (width + 1) + 1 + x] = sample(x, y);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function encodeObj() {
  return `v 0 0 0
v 6 0 0
v 6 2 6
v 0 1 6
f 1 2 3
f 1 3 4
`;
}

function encodeStlAscii() {
  return `solid lot
  facet normal 0 1 0
    outer loop
      vertex 0 0 0
      vertex 4 0 0
      vertex 4 1 4
    endloop
  endfacet
  facet normal 0 1 0
    outer loop
      vertex 0 0 0
      vertex 4 1 4
      vertex 0 0 4
    endloop
  endfacet
endsolid lot
`;
}

function encodeStlBinary() {
  const buf = Buffer.alloc(84 + 50);
  buf.writeUInt32LE(1, 80);
  const verts = [0, 0, 0, 4, 0, 0, 0, 1, 4];
  verts.forEach((n, i) => buf.writeFloatLE(n, 84 + 12 + i * 4));
  return buf;
}

function encodePlyAscii() {
  return `ply
format ascii 1.0
element vertex 4
property float x
property float y
property float z
element face 2
property list uchar int vertex_indices
end_header
0 0 0
5 0 0
5 1.5 5
0 0.5 5
3 0 1 2
3 0 2 3
`;
}

function encodePlyBinary() {
  const header = `ply
format binary_little_endian 1.0
element vertex 3
property float x
property float y
property float z
element face 1
property list uchar int vertex_indices
end_header
`;
  const body = Buffer.alloc(3 * 12 + 1 + 12);
  const verts = [0, 0, 0, 4, 0, 0, 0, 2, 4];
  verts.forEach((n, i) => body.writeFloatLE(n, i * 4));
  body[36] = 3;
  body.writeInt32LE(0, 37);
  body.writeInt32LE(1, 41);
  body.writeInt32LE(2, 45);
  return Buffer.concat([Buffer.from(header), body]);
}

function encodeGlb({ draco = false } = {}) {
  const positions = new Float32Array([0, 0, 0, 4, 0, 0, 4, 1.2, 4, 0, 0.4, 4]);
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);
  const bin = Buffer.concat([Buffer.from(positions.buffer), Buffer.from(indices.buffer)]);
  const json = {
    asset: { version: "2.0" },
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength },
      { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: "VEC3" },
      { bufferView: 1, componentType: 5123, count: 6, type: "SCALAR" },
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    nodes: [{ mesh: 0 }],
    scenes: [{ nodes: [0] }],
    scene: 0,
  };
  if (draco) {
    json.extensionsUsed = ["KHR_draco_mesh_compression"];
    json.meshes[0].primitives[0].extensions = { KHR_draco_mesh_compression: { bufferView: 0, attributes: { POSITION: 0 } } };
  }
  let jsonText = JSON.stringify(json);
  while (jsonText.length % 4) jsonText += " ";
  const jsonBuf = Buffer.from(jsonText);
  const pad = (4 - (bin.length % 4)) % 4;
  const binPad = Buffer.concat([bin, Buffer.alloc(pad)]);
  const total = 12 + 8 + jsonBuf.length + 8 + binPad.length;
  const out = Buffer.alloc(total);
  out.write("glTF", 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonBuf.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  jsonBuf.copy(out, 20);
  const binAt = 20 + jsonBuf.length;
  out.writeUInt32LE(binPad.length, binAt);
  out.writeUInt32LE(0x004e4942, binAt + 4);
  binPad.copy(out, binAt + 8);
  return out;
}

function encodeLas() {
  const count = 9;
  const header = Buffer.alloc(227);
  header.write("LASF", 0);
  header[24] = 1;
  header[25] = 2;
  header.writeUInt16LE(227, 94);
  header.writeUInt32LE(227, 96);
  header.writeUInt32LE(0, 100);
  header[104] = 0;
  header.writeUInt16LE(20, 105);
  header.writeUInt32LE(count, 107);
  header.writeDoubleLE(0.01, 131);
  header.writeDoubleLE(0.01, 139);
  header.writeDoubleLE(0.01, 147);
  header.writeDoubleLE(0, 155);
  header.writeDoubleLE(0, 163);
  header.writeDoubleLE(0, 171);
  const points = Buffer.alloc(count * 20);
  let i = 0;
  for (let z = 0; z < 3; z++) {
    for (let x = 0; x < 3; x++) {
      const o = i * 20;
      points.writeInt32LE(x * 200, o);
      points.writeInt32LE(z * 200, o + 4);
      points.writeInt32LE(x === 1 && z === 1 ? 800 : 50, o + 8);
      i += 1;
    }
  }
  return Buffer.concat([header, points]);
}

const OPTS = { upAxis: "y", scale: "m", center: true, crop: "fit" };

test("OBJ, STL, PLY, GLB, and LAS files rasterize onto a terrain grid", async () => {
  const obj = await importTerrainFile("lot.obj", Buffer.from(encodeObj()), OPTS);
  assert.ok(obj.terrain.cols >= 1 && obj.terrain.cols <= 80);
  assert.equal(obj.terrain.heights.length, (obj.terrain.cols + 1) * (obj.terrain.rows + 1));

  const stlA = await parseTerrainFile("lot.stl", Buffer.from(encodeStlAscii()));
  assert.equal(stlA.kind, "mesh");
  const stlB = await parseTerrainFile("lot.stl", encodeStlBinary());
  assert.equal(stlB.kind, "mesh");
  assert.ok(rasterizeImport(stlB, OPTS).terrain.heights.length > 4);

  const plyA = await parseTerrainFile("lot.ply", Buffer.from(encodePlyAscii()));
  assert.equal(plyA.kind, "mesh");
  const plyB = await parseTerrainFile("lot.ply", encodePlyBinary());
  assert.equal(plyB.kind, "mesh");
  assert.ok(rasterizeImport(plyA, OPTS).terrain.cols <= 80);

  const glb = await importTerrainFile("lot.glb", encodeGlb(), OPTS);
  assert.equal(glb.parsed.kind, "mesh");
  assert.ok(glb.terrain.heights.some((h) => h !== 0) || glb.terrain.heights.length > 4);

  const las = await parseTerrainFile("lot.las", encodeLas());
  assert.equal(las.kind, "points");
  const cloud = rasterizeImport(las, OPTS);
  assert.ok(cloud.terrain.heights.length > 4);
});

test("point clouds keep a low percentile so a roof spike does not lift the cell", async () => {
  const points = [];
  for (let i = 0; i < 20; i++) points.push([1, 0.2, 1]);
  points.push([1, 6.5, 1]);
  const terrain = rasterizeImport({ kind: "points", points }, { ...OPTS, center: false }).terrain;
  const { max } = terrainRange(terrain);
  assert.ok(max < 2, `expected ground height, got ${max}`);
});

test("a PNG heightmap rasterizes and a relief over 16 m warns", async () => {
  const png = grayPng(8, 8, (x, y) => Math.round((x + y) * 12));
  const parsed = await parseTerrainFile("lot.png", png);
  assert.equal(parsed.kind, "heightmap");
  const result = rasterizeImport(parsed, OPTS);
  assert.ok(result.terrain.heights.length > 4);

  const tall = rasterizeImport(
    {
      kind: "points",
      points: [
        [0, 0, 0],
        [4, 20, 0],
        [0, 0, 4],
        [4, 20, 4],
      ],
    },
    OPTS,
  );
  assert.match(tall.warning, /16 m|relief/i);
});

test("unsupported Scaniverse and DCC formats fail with a clear export message", async () => {
  for (const name of ["scan.blend", "scan.fbx", "scan.usdz", "scan.spz"]) {
    await assert.rejects(() => parseTerrainFile(name, Buffer.from("nope")), { message: UNSUPPORTED_TERRAIN_MESSAGE });
  }
  await assert.rejects(() => parseTerrainFile("scan.glb", encodeGlb({ draco: true })), { message: UNSUPPORTED_TERRAIN_MESSAGE });
});

test("plan generation keeps site.terrain and site.water", () => {
  const preset = terrainPreset("hills");
  const site = {
    grade: 0,
    fall: "south",
    clearance: 0.45,
    access: "north",
    foundation: "stumps",
    terrain: preset.terrain,
    water: -0.7,
  };
  const wizard = applyWizard({ template: "mccarrs", grade: 0, fall: "east", clearance: 0.45, foundation: "piers", site });
  assert.equal(wizard.site.terrain.heights.length, preset.terrain.heights.length);
  const waterShift = wizard.site.water - site.water;
  const terrainShift = wizard.site.terrain.heights[0] - preset.terrain.heights[0];
  assert.ok(Math.abs(waterShift - terrainShift) < 0.002);
  assert.ok(wizard.site.water < 0);

  const generated = withPreservedSite(generateFromSpec(PRESETS.twoBed), site);
  assert.equal(generated.site.terrain.cols, preset.terrain.cols);
  assert.equal(generated.site.water, -0.7);

  const draft = defaultWizardDraft(site);
  draft.step = 3;
  draft.preset = "hills";
  draft.site = siteFromGenerate({ preset: "coastal", grade: 8, fall: "south", current: site });
  const preview = buildWizardPlan(draft);
  assert.ok(preview.site.terrain.heights.length > 4);
  assert.equal(typeof preview.site.water, "number");
  assert.ok(preview.site.water < -0.6);
});

test("makeTerrain still clamps imported heights to the schema grid", () => {
  const terrain = makeTerrain({ x: 0, z: 0, cell: 0.5, cols: 2, rows: 2 }, () => 12);
  assert.equal(terrain.heights[0], 8);
});
