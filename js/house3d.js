// Solids the 3D view draws. The glTF download exports this same group.
import * as THREE from "./vendor/three.module.js";
import { basementModel, stairCorners } from "./basement.js";
import { STUD_DEPTH, STUD_THICK, WALL_HEIGHT, WALL_THICK } from "./constants.js";
import { deckCorners, normalizeDeck, normalizeFloor } from "./elements.js";
import { addFurniture3d } from "./furniture.js";
import { bearerRuns, framingMembers } from "./framing.js";
import { fittingMountH } from "./au-standards.js";
import { CABLE, FITTING_KINDS, cableType, loadConnected, loadSpec, wiredPieces } from "./electrical.js";
import { DUCT, NODE, cableOverlayColor, cloneMep, normalizeLens, pipeOverlayColor } from "./mep.js";
import { pointInPoly } from "./geom.js";
import { wrapRuns, wetRooms } from "./barriers.js";
import { roomCover } from "./finish.js";
import { bunkerFootprint, normalizeBunker } from "./bunker.js";
import { INSULATION_THICK, fillCavityFaces, roofCavityQuads } from "./insulation.js";
import { faceSigns, wallFacePaint } from "./paint.js";
import { FIXTURE_KINDS, PIPE, pipeType } from "./plumbing.js";
import { EQUIP } from "./power.js";
import { roofModel } from "./roof.js";
import { groundHeight, stepFlight } from "./site.js";
import {
  COVER_MAT,
  arrayMat,
  arraySelMat,
  basementFloorMat,
  bayMat,
  bearerMat,
  doorMat,
  equipMats,
  floorMat,
  floorSel,
  frameMat,
  glassMat,
  hwsMat,
  insulationMat,
  paintMat,
  pipeWrapMat,
  plasterMat,
  postMat,
  rafterMat,
  rampMat,
  retainMat,
  roofMat,
  serviceMat,
  sarkingMat,
  stepMat,
  studMat,
  stumpMat,
  timber,
  wallMat,
  wallSel,
  wetMat,
  wrapMat,
} from "./look3d.js";

const FITTING_3D = {
  point: { color: 0xfbbf24, y: 0.4, box: [0.14, 0.14, 0.08] },
  light: { color: 0xfbbf24, y: 2.48, sphere: 0.1 },
  switch: { color: 0xf4f1ea, y: 1.15, box: [0.08, 0.14, 0.05] },
  board: { color: 0xf59e0b, y: 1.4, box: [0.36, 0.55, 0.1] },
  data: { color: 0x3b82f6, y: 0.42, box: [0.14, 0.12, 0.08] },
  smoke: { color: 0xd64545, y: 2.58, sphere: 0.09 },
  ev: { color: 0xd97706, y: 1.15, box: [0.28, 0.42, 0.14] },
};

const FIXTURE_3D = {
  sink: { color: 0x8aa0a8, y: 0.9, box: [0.6, 0.16, 0.45] },
  basin: { color: 0xb7c4c8, y: 0.85, box: [0.42, 0.14, 0.34] },
  shower: { color: 0x7eb8c9, y: 0.9, box: [0.8, 1.7, 0.8] },
  wc: { color: 0xf7f4ec, y: 0.42, box: [0.46, 0.72, 0.68] },
  laundry: { color: 0x8a8175, y: 0.55, box: [0.55, 0.32, 0.42] },
  hwu: { color: 0xb5654a, y: 0.7, box: [0.48, 1.3, 0.48] },
  tank: { color: 0x3d6b8a, y: 0.75, cylinder: [0.65, 1.5] },
};
export function stumpDrop(plan) {
  const stumps = plan.stumps || [];
  return stumps.length ? Math.max(...stumps.map((s) => s.height || 0.45)) : 0;
}

export function buildHouse(plan, selectedRoomId = null) {
  const house = new THREE.Group();
  house.name = "house";

  function addPoly(points, material, name, cast = true) {
    const positions = new Float32Array(points.length * 3);
    const uvs = new Float32Array(points.length * 2);
    points.forEach((p, i) => {
      positions[i * 3] = p[0];
      positions[i * 3 + 1] = p[1];
      positions[i * 3 + 2] = p[2];
      uvs[i * 2] = p[0];
      uvs[i * 2 + 1] = p[2];
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(points.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = name;
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    house.add(mesh);
  }

  function decorateOpening(wall, op, ang, len) {
    const cx = op.t * len;
    const px = wall.a[0] + Math.cos(ang) * cx;
    const pz = wall.a[1] + Math.sin(ang) * cx;
    const y0 = op.sill || 0;
    const y1 = y0 + op.height;
    const midY = (y0 + y1) / 2;
    const nx = -Math.sin(ang);
    const nz = Math.cos(ang);

    const tag = (m) => {
      m.userData.openingId = op.id;
      m.userData.wallId = wall.id;
      return m;
    };

    if (op.type === "door" && op.width <= 1.2) {
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(op.width, op.height, 0.04), doorMat);
      leaf.name = "door";
      leaf.position.set(px + nx * 0.14, op.height / 2, pz + nz * 0.14);
      leaf.rotation.y = -ang + 1.15;
      leaf.castShadow = true;
      tag(leaf);
      house.add(leaf);
      return;
    }

    const ft = 0.045;
    const depth = WALL_THICK + 0.03;
    const alongX = Math.cos(ang);
    const alongZ = Math.sin(ang);
    const put = (bw, bh, bd, along, y, nOff) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), frameMat);
      m.name = "opening";
      m.position.set(px + alongX * along + nx * nOff, y, pz + alongZ * along + nz * nOff);
      m.rotation.y = -ang;
      tag(m);
      house.add(m);
    };
    put(op.width + ft * 2, ft, depth, 0, y1, 0);
    put(op.width + ft * 2, ft, depth, 0, y0, 0);
    put(ft, op.height, depth, -(op.width / 2), midY, 0);
    put(ft, op.height, depth, op.width / 2, midY, 0);

    if (op.type === "window") {
      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(0.1, op.width - 0.04), Math.max(0.1, op.height - 0.04), 0.02),
        glassMat,
      );
      glass.name = "window";
      glass.position.set(px, midY, pz);
      glass.rotation.y = -ang;
      glass.castShadow = false;
      tag(glass);
      house.add(glass);
      put(0.03, op.height - 0.04, 0.03, 0, midY, 0);
    }
  }

  function wallShape(len, openings) {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(len, 0);
    shape.lineTo(len, WALL_HEIGHT);
    shape.lineTo(0, WALL_HEIGHT);
    shape.closePath();
    for (const op of openings) {
      const cx = op.t * len;
      const x0 = cx - op.width / 2;
      const x1 = cx + op.width / 2;
      const y0 = op.sill || 0;
      const y1 = y0 + op.height;
      const hole = new THREE.Path();
      hole.moveTo(x0, y0);
      hole.lineTo(x0, y1);
      hole.lineTo(x1, y1);
      hole.lineTo(x1, y0);
      hole.closePath();
      shape.holes.push(hole);
    }
    return shape;
  }

  function addPaintFace(wall, shape, ang, sign, colour, reveal) {
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), paintMat(colour, reveal));
    mesh.name = "wall";
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.rotation.y = -ang;
    const nx = -Math.sin(ang);
    const nz = Math.cos(ang);
    const off = sign * (WALL_THICK / 2 + 0.002);
    mesh.position.set(wall.a[0] + nx * off, 0, wall.a[1] + nz * off);
    mesh.userData.wallId = wall.id;
    house.add(mesh);
  }

  function wallMesh(wall, openings, selected, walls) {
    const dx = wall.b[0] - wall.a[0];
    const dz = wall.b[1] - wall.a[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.05) return;
    const ang = Math.atan2(dz, dx);
    const shape = wallShape(len, openings);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: WALL_THICK,
      bevelEnabled: false,
      steps: 1,
    });
    geo.translate(0, 0, -WALL_THICK / 2);
    const mesh = new THREE.Mesh(geo, selected ? wallSel : wallMat);
    mesh.name = "wall";
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.rotation.y = -ang;
    mesh.position.set(wall.a[0], 0, wall.a[1]);
    mesh.userData.wallId = wall.id;
    house.add(mesh);

    if (!selected) {
      const signs = faceSigns(wall, walls);
      const inside = wallFacePaint(wall.inside);
      const outside = wallFacePaint(wall.outside);
      if (inside) addPaintFace(wall, shape, ang, signs.inside, inside.colour, false);
      if (outside) addPaintFace(wall, shape, ang, signs.outside, outside.colour, false);
    }

    for (const op of openings) decorateOpening(wall, op, ang, len);
  }

  function floorMesh(room, selected) {
    if (room.points.length < 3) return;
    const shape = new THREE.Shape();
    room.points.forEach((p, i) => {
      if (i === 0) shape.moveTo(p[0], -p[1]);
      else shape.lineTo(p[0], -p[1]);
    });
    shape.closePath();
    const shaft = stairShaft(room);
    if (shaft) {
      const hole = new THREE.Path();
      shaft.forEach((p, i) => (i === 0 ? hole.moveTo(p[0], -p[1]) : hole.lineTo(p[0], -p[1])));
      hole.closePath();
      shape.holes.push(hole);
    }
    const hatch = bunkerHatch(room);
    if (hatch) {
      const hole = new THREE.Path();
      hatch.forEach((p, i) => (i === 0 ? hole.moveTo(p[0], -p[1]) : hole.lineTo(p[0], -p[1])));
      hole.closePath();
      shape.holes.push(hole);
    }
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, selected ? floorSel : COVER_MAT[roomCover(room)] || floorMat);
    mesh.name = "floor";
    mesh.position.y = 0.01;
    mesh.receiveShadow = true;
    mesh.userData.roomId = room.id;
    house.add(mesh);
  }

  function addInsulation(modelPlan) {
    if (modelPlan.showInsulation !== true) return;
    for (const wall of modelPlan.walls || []) {
      const dx = wall.b[0] - wall.a[0];
      const dz = wall.b[1] - wall.a[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.05) continue;
      const ang = Math.atan2(dz, dx);
      const openings = (modelPlan.openings || []).filter((o) => o.wallId === wall.id);
      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      shape.lineTo(len, 0);
      shape.lineTo(len, WALL_HEIGHT);
      shape.lineTo(0, WALL_HEIGHT);
      shape.closePath();
      for (const op of openings) {
        const cx = op.t * len;
        const x0 = cx - op.width / 2;
        const x1 = cx + op.width / 2;
        const y0 = op.sill || 0;
        const y1 = y0 + op.height;
        const hole = new THREE.Path();
        hole.moveTo(x0, y0);
        hole.lineTo(x0, y1);
        hole.lineTo(x1, y1);
        hole.lineTo(x1, y0);
        hole.closePath();
        shape.holes.push(hole);
      }
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: INSULATION_THICK,
        bevelEnabled: false,
        steps: 1,
      });
      geo.translate(0, 0, -INSULATION_THICK / 2);
      const mesh = new THREE.Mesh(geo, insulationMat);
      mesh.name = "insulation";
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.rotation.y = -ang;
      mesh.position.set(wall.a[0], 0, wall.a[1]);
      mesh.userData.wallId = wall.id;
      mesh.raycast = () => {};
      house.add(mesh);
    }
    const fillModel = roofModel(modelPlan.walls, modelPlan.roof);
    const fillBox = fillModel?.box;
    for (const face of fillCavityFaces(modelPlan)) {
      if (!fillBox) {
        addPoly(face, insulationMat, "insulation", false);
        continue;
      }
      const cx = (fillBox.minX + fillBox.maxX) / 2;
      const cz = (fillBox.minZ + fillBox.maxZ) / 2;
      addPoly(
        face.map(([x, y, z]) => {
          const dx = cx - x;
          const dz = cz - z;
          const len = Math.hypot(dx, dz) || 1;
          return [x + (dx / len) * 0.02, y, z + (dz / len) * 0.02];
        }),
        insulationMat,
        "insulation",
        false,
      );
    }
    for (const quad of roofCavityQuads(modelPlan)) {
      addPoly(
        quad.map(([x, y, z]) => [x, y - 0.04, z]),
        insulationMat,
        "insulation",
        false,
      );
    }
  }

  function addBarriers(modelPlan) {
    if (modelPlan.showBarriers !== true) return;
    for (const wall of wrapRuns(modelPlan)) {
      const dx = wall.b[0] - wall.a[0];
      const dz = wall.b[1] - wall.a[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.05) continue;
      const ang = Math.atan2(dz, dx);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, WALL_HEIGHT, 0.012), wrapMat);
      mesh.name = "barrier";
      mesh.rotation.y = -ang;
      const nx = -Math.sin(ang);
      const nz = Math.cos(ang);
      const signs = faceSigns(wall, modelPlan.walls);
      const off = signs.outside * (WALL_THICK / 2 + 0.02);
      mesh.position.set((wall.a[0] + wall.b[0]) / 2 + nx * off, WALL_HEIGHT / 2, (wall.a[1] + wall.b[1]) / 2 + nz * off);
      mesh.userData.wallId = wall.id;
      mesh.raycast = () => {};
      house.add(mesh);
    }
    const model = roofModel(modelPlan.walls, modelPlan.roof);
    if (model) {
      for (const quad of model.quads) {
        addPoly(
          quad.map(([x, z]) => [x, model.height(x, z) - 0.03, z]),
          sarkingMat,
          "barrier",
          false,
        );
      }
    }
    for (const room of wetRooms(modelPlan)) {
      if (room.points.length < 3) continue;
      const shape = new THREE.Shape();
      room.points.forEach((p, i) => {
        if (i === 0) shape.moveTo(p[0], -p[1]);
        else shape.lineTo(p[0], -p[1]);
      });
      shape.closePath();
      const geo = new THREE.ShapeGeometry(shape);
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, wetMat);
      mesh.name = "barrier";
      mesh.position.y = 0.02;
      mesh.raycast = () => {};
      house.add(mesh);
    }
  }

  function addRoof(modelPlan) {
    const model = roofModel(modelPlan.walls, modelPlan.roof);
    if (!model) return;
    const yOf = (x, z) => model.height(x, z);
    for (const quad of model.quads) addPoly(quad.map(([x, z]) => [x, yOf(x, z), z]), roofMat, "roof", true);
    if (!model.fillWalls) return;
    const { box } = model;
    const base = WALL_HEIGHT;
    if (model.shape === "skillion") {
      if (model.high === "south" || model.high === "north") {
        const zHigh = model.high === "south" ? box.minZ : box.maxZ;
        const zLow = model.high === "south" ? box.maxZ : box.minZ;
        addPoly(
          [
            [box.minX, base, zHigh],
            [box.maxX, base, zHigh],
            [box.maxX, yOf(box.maxX, zHigh), zHigh],
            [box.minX, yOf(box.minX, zHigh), zHigh],
          ],
          wallMat,
          "roof",
        );
        for (const x of [box.minX, box.maxX]) {
          addPoly(
            [
              [x, base, zHigh],
              [x, yOf(x, zHigh), zHigh],
              [x, base, zLow],
            ],
            wallMat,
            "roof",
          );
        }
      } else {
        const xHigh = model.high === "west" ? box.minX : box.maxX;
        const xLow = model.high === "west" ? box.maxX : box.minX;
        addPoly(
          [
            [xHigh, base, box.minZ],
            [xHigh, base, box.maxZ],
            [xHigh, yOf(xHigh, box.maxZ), box.maxZ],
            [xHigh, yOf(xHigh, box.minZ), box.minZ],
          ],
          wallMat,
          "roof",
        );
        for (const z of [box.minZ, box.maxZ]) {
          addPoly(
            [
              [xHigh, base, z],
              [xHigh, yOf(xHigh, z), z],
              [xLow, base, z],
            ],
            wallMat,
            "roof",
          );
        }
      }
    } else if (model.slopeAxis === "z") {
      const midZ = (box.minZ + box.maxZ) / 2;
      const ridge = yOf(box.minX, midZ);
      for (const x of [box.minX, box.maxX]) {
        addPoly(
          [
            [x, base, box.minZ],
            [x, ridge, midZ],
            [x, base, box.maxZ],
          ],
          wallMat,
          "roof",
        );
      }
    } else {
      const midX = (box.minX + box.maxX) / 2;
      const ridge = yOf(midX, box.minZ);
      for (const z of [box.minZ, box.maxZ]) {
        addPoly(
          [
            [box.minX, base, z],
            [midX, ridge, z],
            [box.maxX, base, z],
          ],
          wallMat,
          "roof",
        );
      }
    }
  }

  function addDeck(deck, drop) {
    const r = normalizeDeck(deck);
    if (r.w < 0.05 || r.d < 0.05) return;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(r.w, 0.08, r.d), timber);
    slab.name = "deck";
    slab.position.set(r.x + r.w / 2, 0.04, r.z + r.d / 2);
    slab.rotation.y = -(r.rot || 0);
    slab.receiveShadow = true;
    slab.castShadow = true;
    slab.userData.deckId = deck.id;
    house.add(slab);
    if (deck.kind === "veranda") {
      const roof = new THREE.Mesh(new THREE.BoxGeometry(r.w, 0.05, r.d), plasterMat);
      roof.name = "deck";
      roof.position.set(r.x + r.w / 2, 2.35, r.z + r.d / 2);
      roof.rotation.y = -(r.rot || 0);
      house.add(roof);
      for (const p of deckCorners(r)) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.35 + drop, 0.09), postMat);
        post.name = "deck";
        post.position.set(p[0], 2.35 / 2 - drop / 2, p[1]);
        house.add(post);
      }
    }
  }

  function addFloorSlab(floor) {
    const r = normalizeFloor(floor);
    if (r.w < 0.05 || r.d < 0.05) return;
    const selected = plan.selection?.kind === "floor" && plan.selection.id === floor.id;
    const mat = selected ? floorSel : COVER_MAT[r.cover] || floorMat;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(r.w, r.thickness, r.d), mat);
    slab.name = "floor-slab";
    const top = r.elevation + 0.016;
    slab.position.set(r.x + r.w / 2, top - r.thickness / 2, r.z + r.d / 2);
    slab.rotation.y = -(r.rot || 0);
    slab.receiveShadow = true;
    slab.castShadow = true;
    slab.userData.floorId = floor.id;
    house.add(slab);
  }

  function addSteps(step) {
    const g = new THREE.Group();
    g.name = "steps";
    g.position.set(step.x, 0, step.z);
    g.rotation.y = -(step.rot || 0);
    g.userData.stepId = step.id;
    const flight = stepFlight(step, plan);
    const rise = flight.rise;
    const going = flight.going;
    const count = flight.count;
    const width = step.width || 1.2;
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.05, going - 0.01), Math.max(0.04, rise - 0.01), width), stepMat);
      mesh.position.set(going * (i + 0.5), -rise * (i + 0.5), 0);
      mesh.castShadow = true;
      g.add(mesh);
    }
    house.add(g);
  }

  function addStumps(stumps) {
    for (const s of stumps) {
      const drop = s.height || 0.45;
      const post = new THREE.Mesh(new THREE.BoxGeometry(s.size || 0.15, drop, s.size || 0.15), stumpMat);
      post.name = "stump";
      post.position.set(s.x, -drop / 2, s.z);
      post.castShadow = true;
      post.userData.stumpId = s.id;
      house.add(post);
    }
    for (const run of bearerRuns(stumps)) {
      const span = run.b[0] - run.a[0];
      const beam = new THREE.Mesh(new THREE.BoxGeometry(span, 0.09, 0.07), bearerMat);
      beam.name = "bearer";
      beam.position.set((run.a[0] + run.b[0]) / 2, -0.05, run.a[1]);
      house.add(beam);
    }
  }

  function addStick(x0, y0, z0, x1, y1, z1, thick, depth, material, name, minLen, drop) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dy, dz);
    if (len < minLen) return;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, thick, depth), material);
    mesh.name = name;
    const dir = new THREE.Vector3(dx / len, dy / len, dz / len);
    const side = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0));
    if (side.lengthSq() < 1e-8) side.set(0, 0, 1);
    side.normalize();
    const up = new THREE.Vector3().crossVectors(side, dir).normalize();
    mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(dir, up, side));
    const sink = drop || 0;
    mesh.position.set((x0 + x1) / 2 - up.x * sink, (y0 + y1) / 2 - up.y * sink, (z0 + z1) / 2 - up.z * sink);
    mesh.castShadow = true;
    house.add(mesh);
  }

  function addPlate(plate) {
    if (plate.y0 != null || plate.y1 != null) {
      const y0 = plate.y0 ?? WALL_HEIGHT;
      const y1 = plate.y1 ?? y0;
      addStick(plate.a[0], y0, plate.a[1], plate.b[0], y1, plate.b[1], STUD_THICK, STUD_DEPTH, timber, "plate", 0.02, 0.0225);
      return;
    }
    const dx = plate.b[0] - plate.a[0];
    const dz = plate.b[1] - plate.a[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.02) return;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, STUD_THICK, STUD_DEPTH), timber);
    mesh.name = "plate";
    const y = plate.role === "top" ? WALL_HEIGHT - 0.022 : 0.022;
    mesh.position.set((plate.a[0] + plate.b[0]) / 2, y, (plate.a[1] + plate.b[1]) / 2);
    mesh.rotation.y = -plate.rot;
    mesh.castShadow = true;
    house.add(mesh);
  }

  function addStud(stud) {
    const height = stud.height || WALL_HEIGHT;
    const y0 = stud.y0 ?? 0;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(STUD_THICK, height, STUD_DEPTH), studMat);
    mesh.name = "stud";
    mesh.position.set(stud.x, y0 + height / 2, stud.z);
    mesh.rotation.y = -stud.rot;
    mesh.castShadow = true;
    house.add(mesh);
  }

  function addNoggin(noggin) {
    const dx = noggin.b[0] - noggin.a[0];
    const dz = noggin.b[1] - noggin.a[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.02) return;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, STUD_THICK, STUD_DEPTH), studMat);
    mesh.name = "noggin";
    mesh.position.set((noggin.a[0] + noggin.b[0]) / 2, noggin.y, (noggin.a[1] + noggin.b[1]) / 2);
    mesh.rotation.y = -noggin.rot;
    mesh.castShadow = true;
    house.add(mesh);
  }

  function addRafter(rafter) {
    addStick(rafter.a[0], rafter.y0, rafter.a[1], rafter.b[0], rafter.y1, rafter.b[1], 0.1, 0.05, rafterMat, "rafter", 0.05, 0);
  }

  function addFrame(framePlan) {
    const frame = framingMembers(framePlan);
    for (const plate of frame.plates) addPlate(plate);
    for (const stud of frame.studs) addStud(stud);
    for (const noggin of frame.noggins || []) addNoggin(noggin);
    for (const rafter of frame.rafters) addRafter(rafter);
  }

  function addArray(eq, drop, selected) {
    const w = Math.abs(Number(eq.w) || 0);
    const d = Math.abs(Number(eq.d) || 0);
    if (w < 0.05 || d < 0.05) return;
    const tilt = Math.min(Math.PI / 2, Math.max(0, ((Number(eq.tilt) || 0) * Math.PI) / 180));
    const azimuth = ((Number(eq.azimuth) || 0) * Math.PI) / 180;
    const base = eq.mount === "deck" ? 0.16 : eq.mount === "flat" ? -drop + 0.05 : -drop + 0.4;
    const g = new THREE.Group();
    g.name = "equipment";
    g.position.set((Number(eq.x) || 0) + w / 2, base, (Number(eq.z) || 0) + d / 2);
    g.rotation.y = -azimuth - (Number(eq.rot) || 0);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), selected ? arraySelMat : arrayMat);
    panel.rotation.x = tilt;
    panel.position.y = Math.sin(tilt) * (d / 2);
    panel.castShadow = true;
    panel.receiveShadow = true;
    panel.userData.equipId = eq.id;
    g.userData.equipId = eq.id;
    g.add(panel);
    house.add(g);
  }

  function addEquipBox(eq, drop, selected) {
    const spec = EQUIP[eq.kind] || EQUIP.battery;
    const w = Math.max(0.1, Math.abs(Number(eq.w) || spec.w));
    const d = Math.max(0.1, Math.abs(Number(eq.d) || spec.d));
    const h = spec.h;
    const onSoil = eq.kind === "generator";
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      selected ? equipMats.selected : equipMats[eq.kind] || equipMats.battery,
    );
    mesh.name = "equipment";
    mesh.position.set((Number(eq.x) || 0) + w / 2, (onSoil ? -drop : 0) + h / 2, (Number(eq.z) || 0) + d / 2);
    mesh.rotation.y = -(Number(eq.rot) || 0);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.equipId = eq.id;
    house.add(mesh);
  }

  function addEquipment(list, drop, selectedId) {
    for (const eq of list || []) {
      const selected = eq.id === selectedId;
      if (eq.kind === "array") addArray(eq, drop, selected);
      else addEquipBox(eq, drop, selected);
    }
  }

  function ignorePick(mesh) {
    mesh.raycast = () => {};
    return mesh;
  }

  function addRun(a, b, y, size, color, name) {
    addPipe3d(a, b, y, size * 0.5, color, name, false);
  }

  function addPipe3d(a, b, y, radius, color, name, insulated) {
    if (!a || !b) return;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.04) return;
    const mesh = ignorePick(new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 12), serviceMat(color)));
    mesh.name = name;
    mesh.castShadow = false;
    const dir = new THREE.Vector3(dx / len, 0, dz / len);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    mesh.position.set((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2);
    mesh.renderOrder = 3;
    house.add(mesh);
    if (insulated) {
      const wrap = ignorePick(
        new THREE.Mesh(
          new THREE.CylinderGeometry(radius * 1.35, radius * 1.35, len, 12),
          pipeWrapMat,
        ),
      );
      wrap.name = `${name}-insul`;
      wrap.quaternion.copy(mesh.quaternion);
      wrap.position.copy(mesh.position);
      house.add(wrap);
    }
  }

  function addHousing(x, z, w, h, d, color, name, y) {
    const mesh = ignorePick(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), serviceMat(color)));
    mesh.name = name;
    mesh.position.set(x, y ?? h / 2, z);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    house.add(mesh);
    return mesh;
  }

  function addMarker(x, z, spec, name) {
    let mesh;
    if (spec.sphere) {
      mesh = new THREE.Mesh(new THREE.SphereGeometry(spec.sphere, 14, 10), serviceMat(spec.color));
      mesh.position.set(x, spec.y, z);
    } else if (spec.cylinder) {
      mesh = new THREE.Mesh(new THREE.CylinderGeometry(spec.cylinder[0], spec.cylinder[0], spec.cylinder[1], 20), serviceMat(spec.color));
      mesh.position.set(x, spec.cylinder[1] / 2, z);
    } else {
      const [w, h, d] = spec.box;
      mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), serviceMat(spec.color));
      mesh.position.set(x, spec.y, z);
    }
    mesh.name = name;
    mesh.renderOrder = 3;
    ignorePick(mesh);
    house.add(mesh);
  }

  function addServices(modelPlan) {
    const lens = normalizeLens(modelPlan.utilityLens);
    const showPower = modelPlan.showElectrical === true && (lens === "all" || lens === "electrical" || lens === "network");
    const showWater = modelPlan.showPlumbing === true && (lens === "all" || lens === "plumbing");
    const showAir = lens === "all" || lens === "hvac" || (modelPlan.mep?.ducts || []).length > 0;
    if (showPower) {
      for (const cable of modelPlan.cables || []) {
        const type = cableType(cable);
        if (lens === "electrical" && type === "data") continue;
        if (lens === "network" && type !== "data") continue;
        const spec = CABLE[type];
        addPipe3d(cable.a, cable.b, spec.y, Math.max(0.012, spec.size * 0.22), cableOverlayColor(cable, modelPlan), "cable", false);
      }
      for (const fitting of modelPlan.fittings || []) {
        if (!FITTING_KINDS.includes(fitting.kind)) continue;
        if (lens === "electrical" && fitting.kind === "data") continue;
        if (lens === "network" && fitting.kind !== "data") continue;
        if (fitting.kind === "board") {
          addHousing(Number(fitting.x), Number(fitting.z), 0.38, 0.58, 0.12, 0xf59e0b, "msb", 1.35);
        } else {
          addMarker(Number(fitting.x), Number(fitting.z), { ...FITTING_3D[fitting.kind], y: fittingMountH(fitting) }, "fitting");
        }
      }
      for (const piece of wiredPieces(modelPlan.furniture)) {
        const load = loadSpec(piece.type);
        if (lens === "electrical" && load.cable === "data") continue;
        if (lens === "network" && load.cable !== "data") continue;
        if (!loadConnected(piece, modelPlan.cables)) continue;
        const spec = CABLE[load.cable];
        const top = spec.y;
        const bot = Math.max(0.06, Number(piece.h) || 0.4);
        const rise = Math.abs(top - bot);
        if (rise < 0.04) continue;
        const drop = ignorePick(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, rise, 8), serviceMat(spec.color)));
        drop.name = "cable-drop";
        drop.position.set(Number(piece.x), (top + bot) / 2, Number(piece.z));
        drop.castShadow = false;
        house.add(drop);
      }
    }
    if (showWater) {
      for (const pipe of modelPlan.pipes || []) {
        const type = pipeType(pipe);
        const spec = PIPE[type];
        const radius = type === "waste" ? 0.05 : type === "cold" || type === "hot" ? 0.012 : 0.018;
        addPipe3d(pipe.a, pipe.b, spec.y, radius, pipeOverlayColor(pipe, modelPlan), "pipe", false);
      }
      for (const fixture of modelPlan.fixtures || []) {
        if (!FIXTURE_KINDS.includes(fixture.kind)) continue;
        if (fixture.kind === "hwu") {
          const tank = ignorePick(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.35, 18), hwsMat));
          tank.name = "hws";
          tank.position.set(Number(fixture.x), 0.7, Number(fixture.z));
          tank.castShadow = false;
          house.add(tank);
        } else {
          addMarker(Number(fixture.x), Number(fixture.z), FIXTURE_3D[fixture.kind], "fixture");
        }
      }
    }
    if (showAir || (modelPlan.mep?.nodes || []).length) {
      for (const duct of cloneMep(modelPlan.mep).ducts) {
        if (lens !== "all" && lens !== "hvac" && duct.kind !== "refrigerant") continue;
        const spec = DUCT[duct.kind] || DUCT.supply;
        const radius = Math.max(0.04, (duct.size || spec.size) * 0.5);
        addPipe3d(duct.a, duct.b, spec.y, radius, spec.color, "duct", duct.kind !== "refrigerant");
      }
      for (const node of cloneMep(modelPlan.mep).nodes) {
        const util = NODE[node.kind]?.utility;
        if (lens !== "all" && util && util !== lens) continue;
        if (node.kind === "poeswitch" || node.kind === "ont") addHousing(node.x, node.z, 0.48, 0.22, 0.32, 0x2563eb, node.kind, 0.9);
        else if (node.kind === "fcu") addHousing(node.x, node.z, 1.05, 0.32, 0.62, 0x059669, "fcu", 2.42);
        else if (node.kind === "manifold" || node.kind === "prv") addHousing(node.x, node.z, 0.28, 0.22, 0.16, 0x06b6d4, node.kind, 0.55);
        else if (node.kind === "diffuser" || node.kind === "return" || node.kind === "wifiap") {
          const tint = node.kind === "wifiap" ? 0x60a5fa : node.kind === "return" ? 0x34d399 : 0x10b981;
          const disc = ignorePick(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 16), serviceMat(tint)));
          disc.position.set(node.x, 2.62, node.z);
          disc.name = node.kind;
          house.add(disc);
        } else if (node.kind === "camera") addHousing(node.x, node.z, 0.16, 0.16, 0.16, 0x60a5fa, node.kind, 1.1);
        else if (node.kind === "vent") addHousing(node.x, node.z, 0.12, 0.9, 0.12, 0x94a3b8, node.kind, 1.4);
        else addHousing(node.x, node.z, 0.16, 0.16, 0.16, 0x64748b, node.kind, 1.1);
      }
      const condenser = (modelPlan.furniture || []).find((f) => f.type === "condenser" && !f.hidden);
      if (condenser && (lens === "all" || lens === "hvac")) {
        addHousing(condenser.x, condenser.z, 0.86, 0.62, 0.36, 0x059669, "condenser", 0.34);
        const fan = ignorePick(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 16), serviceMat(0x3a403c)));
        fan.rotation.x = Math.PI / 2;
        fan.position.set(condenser.x, 0.38, condenser.z + 0.19);
        house.add(fan);
      }
    }
  }

  function ringArea(pts) {
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % pts.length];
      area += p[0] * q[1] - q[0] * p[1];
    }
    return area;
  }

  function bunkerHatch(room) {
    const bunker = normalizeBunker(plan.bunker);
    const hatch = bunker?.features.find((feature) => feature.type === "stair-hatch");
    if (!hatch || !pointInPoly([hatch.x, hatch.z], room.points)) return null;
    const hw = 0.55;
    const hd = 0.9;
    return [
      [hatch.x - hw, hatch.z - hd],
      [hatch.x + hw, hatch.z - hd],
      [hatch.x + hw, hatch.z + hd],
      [hatch.x - hw, hatch.z + hd],
    ];
  }

  function stairShaft(room) {
    const model = basementModel(plan);
    if (!model) return null;
    let pts = stairCorners(model.stair);
    if (!pts.every((p) => pointInPoly(p, room.points))) return null;
    if (ringArea(room.points) * ringArea(pts) > 0) pts = [...pts].reverse();
    return pts;
  }

  function addBasement() {
    const model = basementModel(plan);
    if (!model) return;
    const { rect, levels, ramp, stair, bays } = model;
    const floorY = levels.floorY;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(rect.w, 0.15, rect.d), basementFloorMat);
    slab.name = "basement";
    slab.position.set(rect.x + rect.w / 2, floorY - 0.075, rect.z + rect.d / 2);
    slab.receiveShadow = true;
    slab.castShadow = true;
    house.add(slab);

    const yAt = (x, z) => Math.max(floorY + 0.08, groundHeight(x, z, plan));
    const addRun = (x0, z0, x1, z1) => {
      if (Math.hypot(x1 - x0, z1 - z0) < 0.05) return;
      addPoly(
        [
          [x0, floorY, z0],
          [x1, floorY, z1],
          [x1, yAt(x1, z1), z1],
          [x0, yAt(x0, z0), z0],
        ],
        retainMat,
        "basement",
      );
    };
    const door = ramp.door;
    const edge = {
      south: [rect.minX, rect.minZ, rect.maxX, rect.minZ],
      north: [rect.minX, rect.maxZ, rect.maxX, rect.maxZ],
      east: [rect.maxX, rect.minZ, rect.maxX, rect.maxZ],
      west: [rect.minX, rect.minZ, rect.minX, rect.maxZ],
    }[ramp.side];
    const [ax, az, bx, bz] = edge;
    const horizontal = ramp.side === "north" || ramp.side === "south";
    const door0 = horizontal ? door[0][0] : door[0][1];
    const door1 = horizontal ? door[1][0] : door[1][1];
    const span0 = horizontal ? ax : az;
    const span1 = horizontal ? bx : bz;
    const lo = Math.min(door0, door1);
    const hi = Math.max(door0, door1);
    const at = (t) => (horizontal ? [t, az] : [ax, t]);
    const cut = (t0, t1) => {
      if (t1 - t0 < 0.05) return;
      const p = at(t0);
      const q = at(t1);
      addRun(p[0], p[1], q[0], q[1]);
    };
    cut(Math.min(span0, span1), lo);
    cut(hi, Math.max(span0, span1));
    const head = floorY + ramp.doorH;
    const gA = groundHeight(door[0][0], door[0][1], plan);
    const gB = groundHeight(door[1][0], door[1][1], plan);
    if (gA > head + 0.05 || gB > head + 0.05) {
      addPoly(
        [
          [door[0][0], head, door[0][1]],
          [door[1][0], head, door[1][1]],
          [door[1][0], Math.max(head, gB), door[1][1]],
          [door[0][0], Math.max(head, gA), door[0][1]],
        ],
        retainMat,
        "basement",
      );
    }
    const wide = Math.hypot(door[1][0] - door[0][0], door[1][1] - door[0][1]);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.2, wide), ramp.doorH, 0.06), doorMat);
    leaf.name = "basement-door";
    leaf.position.set((door[0][0] + door[1][0]) / 2, floorY + ramp.doorH / 2, (door[0][1] + door[1][1]) / 2);
    leaf.rotation.y = -Math.atan2(door[1][1] - door[0][1], door[1][0] - door[0][0]);
    leaf.castShadow = true;
    house.add(leaf);

    const poly = ramp.polygon;
    const groundAt = (p) => groundHeight(p[0], p[1], plan);
    addPoly(
      [
        [poly[0][0], floorY, poly[0][1]],
        [poly[1][0], floorY, poly[1][1]],
        [poly[2][0], groundAt(poly[2]), poly[2][1]],
        [poly[3][0], groundAt(poly[3]), poly[3][1]],
      ],
      rampMat,
      "basement-ramp",
    );
    const kerb = (i, j) => {
      const a = poly[i];
      const b = poly[j];
      const ga = groundAt(a);
      const gb = groundAt(b);
      const bottomA = i < 2 ? floorY : ga;
      const bottomB = j < 2 ? floorY : gb;
      addPoly(
        [
          [a[0], bottomA, a[1]],
          [b[0], bottomB, b[1]],
          [b[0], Math.max(bottomB, gb), b[1]],
          [a[0], Math.max(bottomA, ga), a[1]],
        ],
        retainMat,
        "basement-ramp",
      );
    };
    kerb(0, 3);
    kerb(1, 2);

    for (const bay of bays) {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.2, bay.w - 0.08), 0.02, Math.max(0.2, bay.d - 0.08)), bayMat);
      pad.name = "basement-bay";
      pad.position.set(bay.x + bay.w / 2, floorY + 0.02, bay.z + bay.d / 2);
      pad.receiveShadow = true;
      house.add(pad);
    }

    const flight = new THREE.Group();
    flight.name = "basement-stair";
    flight.position.set(stair.x, 0, stair.z);
    flight.rotation.y = -(stair.rot || 0);
    for (let i = 0; i < stair.count; i++) {
      const tread = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(0.05, stair.going - 0.01), Math.max(0.04, stair.rise - 0.01), stair.width),
        stepMat,
      );
      tread.position.set(stair.going * (i + 0.5), floorY + stair.rise * (i + 0.5), 0);
      tread.castShadow = true;
      flight.add(tread);
    }
    house.add(flight);
  }

  function addBunker() {
    const bunker = normalizeBunker(plan.bunker);
    const box = bunkerFootprint(bunker);
    if (!bunker || !box) return;
    const floorY = bunker.floorElevationM;
    const thick = bunker.wallThicknessM;
    const wallH = bunker.clearHeightM;
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(box.w + thick, bunker.baseSlabThicknessM, box.d + thick),
      basementFloorMat,
    );
    slab.name = "bunker-slab";
    slab.position.set((box.minX + box.maxX) / 2, floorY - bunker.baseSlabThicknessM / 2, (box.minZ + box.maxZ) / 2);
    slab.receiveShadow = true;
    house.add(slab);
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(box.w + thick, bunker.roofSlabThicknessM, box.d + thick),
      basementFloorMat,
    );
    roof.name = "bunker-roof";
    roof.position.set((box.minX + box.maxX) / 2, floorY + wallH + bunker.roofSlabThicknessM / 2, (box.minZ + box.maxZ) / 2);
    house.add(roof);
    for (const wall of bunker.walls) {
      const dx = wall.b[0] - wall.a[0];
      const dz = wall.b[1] - wall.a[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.2) continue;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, wallH, wall.thicknessM || thick), wall.kind === "partition" ? plasterMat : wallMat);
      mesh.name = "bunker-wall";
      mesh.position.set((wall.a[0] + wall.b[0]) / 2, floorY + wallH / 2, (wall.a[1] + wall.b[1]) / 2);
      mesh.rotation.y = -Math.atan2(dz, dx);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.bunkerWallId = wall.id;
      house.add(mesh);
      if (wall.kind === "retaining" && bunker.counterfortSpacingM > 0.5) {
        const count = Math.floor(len / bunker.counterfortSpacingM);
        for (let i = 1; i <= count; i++) {
          const t = i / (count + 1);
          const buttress = new THREE.Mesh(new THREE.BoxGeometry(0.35, wallH, 0.7), wallMat);
          buttress.name = "bunker";
          buttress.position.set(wall.a[0] + dx * t, floorY + wallH / 2, wall.a[1] + dz * t);
          buttress.rotation.y = -Math.atan2(dz, dx);
          house.add(buttress);
        }
      }
    }
    if (bunker.foundationType === "strip-slab") {
      const footing = new THREE.Mesh(
        new THREE.BoxGeometry(box.w + bunker.footingWidthM, bunker.footingDepthM, box.d + bunker.footingWidthM),
        basementFloorMat,
      );
      footing.name = "bunker";
      footing.position.set((box.minX + box.maxX) / 2, floorY - bunker.baseSlabThicknessM - bunker.footingDepthM / 2, (box.minZ + box.maxZ) / 2);
      house.add(footing);
    }
    for (const feature of bunker.features) {
      if (feature.type === "column") {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.3, wallH, 0.3), wallMat);
        col.name = "bunker";
        col.position.set(feature.x, floorY + wallH / 2, feature.z);
        house.add(col);
      } else if (feature.type === "sump") {
        const pit = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.7), basementFloorMat);
        pit.name = "bunker";
        pit.position.set(feature.x, floorY - 0.2, feature.z);
        house.add(pit);
      } else if (feature.type === "escape-shaft" || feature.type === "vent-intake" || feature.type === "vent-exhaust") {
        const top = Math.max(0.4, bunker.overburdenM + 0.4);
        const h = Math.max(0.6, top - floorY);
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(feature.type === "escape-shaft" ? 0.45 : 0.16, feature.type === "escape-shaft" ? 0.45 : 0.16, h, 12), wallMat);
        shaft.name = "bunker";
        shaft.position.set(feature.x, floorY + h / 2, feature.z);
        house.add(shaft);
      } else if (feature.type === "stair-hatch") {
        const hatch = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 1.8), stepMat);
        hatch.name = "bunker";
        hatch.position.set(feature.x, 0.04, feature.z);
        house.add(hatch);
      }
    }
    for (const op of bunker.openings) {
      const wall = bunker.walls.find((item) => item.id === op.wallId);
      if (!wall) continue;
      const door = new THREE.Mesh(new THREE.BoxGeometry(op.width, 2.0, 0.08), doorMat);
      door.name = "bunker";
      door.position.set(wall.a[0] + (wall.b[0] - wall.a[0]) * op.t, floorY + 1.0, wall.a[1] + (wall.b[1] - wall.a[1]) * op.t);
      door.rotation.y = -Math.atan2(wall.b[1] - wall.a[1], wall.b[0] - wall.a[0]);
      house.add(door);
    }
    if (bunker.waterproofing.tanking) {
      const tank = new THREE.Mesh(new THREE.BoxGeometry(box.w + thick + 0.08, wallH, box.d + thick + 0.08), wetMat);
      tank.name = "bunker-tank";
      tank.position.set((box.minX + box.maxX) / 2, floorY + wallH / 2, (box.minZ + box.maxZ) / 2);
      house.add(tank);
    }
  }

  const stumps = plan.stumps || [];
  const drop = stumpDrop(plan);
  addBasement();
  addBunker();
  if (stumps.length) addStumps(stumps);
  for (const deck of plan.decks || []) addDeck(deck, drop);
  for (const floor of plan.floors || []) addFloorSlab(floor);
  if (!plan.framing) addRoof(plan);
  for (const step of plan.steps || []) addSteps(step);
  if (plan.framing) {
    addFrame(plan);
    addInsulation(plan);
    addBarriers(plan);
    return house;
  }
  const selWall = plan.selection?.kind === "wall" ? plan.selection.id : null;
  const selRoom = plan.selection?.kind === "room" ? plan.selection.id : selectedRoomId;
  for (const w of plan.walls) {
    const ops = plan.openings.filter((o) => o.wallId === w.id);
    wallMesh(w, ops, w.id === selWall, plan.walls);
  }
  addInsulation(plan);
  addBarriers(plan);
  for (const r of plan.rooms) floorMesh(r, r.id === selRoom);
  const selEq = plan.selection?.kind === "equipment" ? plan.selection.id : null;
  addEquipment(plan.equipment, drop, selEq);
  const selFurn = plan.selection?.kind === "furniture" ? plan.selection.id : null;
  for (const f of plan.furniture || []) {
    if (f.hidden) continue;
    const piece = addFurniture3d(THREE, house, f, f.id === selFurn);
    if (piece) piece.name = "furniture";
  }
  addServices(plan);
  return house;
}
