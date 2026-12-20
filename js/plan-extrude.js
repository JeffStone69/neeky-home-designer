// Interactive 3D cutaway of the current plan. Used by the 2D Plan tilt view
// and the Setup Wizard preview. View only. Dispose the renderer when the
// canvas leaves the page so Chromium does not keep a WebGL context.

import * as THREE from "./vendor/three.module.js";
import { OrbitControls } from "./vendor/OrbitControls.js";
import { COLORS, WALL_HEIGHT } from "./constants.js";
import {
  extrudeFitPose,
  extrudeOrbitLimits,
  planSyncKey,
  roomLabelAnchors,
  shouldRebuildExtrude,
} from "./extrude.js";
import { normalizePlan } from "./geom.js";
import { buildHouse, stumpDrop } from "./house3d.js";
import { groundMat } from "./look3d.js";
import { groundHeight, hasRelief } from "./site.js";
import { hasTerrain, hasWater, waterCells } from "./terrain.js";
import { syncSiteMap } from "./map-scene.js";

function readyPlan(plan) {
  if (!plan) return { walls: [], openings: [], rooms: [], labels: [], decks: [], stumps: [] };
  if (Array.isArray(plan.rooms) && plan.rooms.length) return plan;
  return normalizePlan(plan);
}

function makeLabelSprite(text) {
  const label = String(text || "Room");
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const font = "600 42px IBM Plex Sans, sans-serif";
  ctx.font = font;
  const width = Math.ceil(ctx.measureText(label).width) + 28;
  canvas.width = Math.max(64, width);
  canvas.height = 64;
  ctx.font = font;
  ctx.fillStyle = "rgba(243,239,230,0.92)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#1c1917";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, canvas.width / 2, canvas.height / 2 + 1);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(material);
  const worldW = Math.max(1.1, Math.min(3.4, canvas.width / 70));
  sprite.scale.set(worldW, worldW * (canvas.height / canvas.width), 1);
  sprite.name = "room-label";
  sprite.userData.owned = { texture, material };
  return sprite;
}

export function createPlanExtrude(canvas, options = {}) {
  const cutaway = options.cutaway !== false;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  } catch {
    canvas.dataset.extrudeReady = "0";
    return {
      rebuild() {},
      fit() {},
      tilt() {},
      top() {},
      resize() {},
      snapshotCamera() {
        return null;
      },
      restoreCamera() {},
      dispose() {},
      get disposed() {
        return true;
      },
    };
  }

  renderer.setClearColor(COLORS.paper, 1);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.paper);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 220);
  camera.position.set(12, 14, 16);

  const controls = new OrbitControls(camera, canvas);
  const limits = extrudeOrbitLimits();
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minPolarAngle = limits.minPolarAngle;
  controls.maxPolarAngle = limits.maxPolarAngle;
  controls.minDistance = limits.minDistance;
  controls.maxDistance = limits.maxDistance;
  controls.enableRotate = limits.enableRotate;
  controls.enablePan = limits.enablePan;
  controls.enableZoom = limits.enableZoom;
  controls.screenSpacePanning = limits.screenSpacePanning;
  controls.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
  controls.target.set(6, 0, 6);

  const hemi = new THREE.HemisphereLight(0xcfe3f5, 0x8c8474, 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4e0, 1.15);
  sun.position.set(10, 18, 8);
  sun.castShadow = true;
  scene.add(sun);

  const house = new THREE.Group();
  house.name = "house";
  scene.add(house);
  const labels = new THREE.Group();
  labels.name = "labels";
  scene.add(labels);

  let groundMesh = null;
  let waterMesh = null;
  let siteMap = null;
  let lastPlan = null;
  let lastKey = "";
  let raf = 0;
  let running = true;
  let dirty = true;
  let disposed = false;

  controls.addEventListener("change", () => {
    dirty = true;
  });

  function paneSize() {
    const el = canvas.parentElement || canvas;
    return { w: Math.max(1, el.clientWidth), h: Math.max(1, el.clientHeight) };
  }

  function resize() {
    if (disposed) return;
    const { w, h } = paneSize();
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    dirty = true;
  }

  function dropObject(obj) {
    if (!obj) return;
    obj.parent?.remove(obj);
    obj.traverse?.((child) => {
      if (child.geometry) child.geometry.dispose();
      const owned = child.userData?.owned;
      if (owned?.texture) owned.texture.dispose();
      if (owned?.material) owned.material.dispose();
    });
    if (obj.geometry) obj.geometry.dispose();
  }

  function clearHouse() {
    while (house.children.length) dropObject(house.children[0]);
    while (labels.children.length) dropObject(labels.children[0]);
  }

  function groundUv(geo) {
    const pos = geo.getAttribute("position");
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2] = pos.getX(i);
      uv[i * 2 + 1] = pos.getZ(i);
    }
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  }

  function terrainMesh(plan) {
    const terrain = plan.site.terrain;
    const positions = [];
    const y = (x, z) => groundHeight(x, z, plan);
    for (let j = 0; j < terrain.rows; j++) {
      for (let i = 0; i < terrain.cols; i++) {
        const x0 = terrain.x + i * terrain.cell;
        const z0 = terrain.z + j * terrain.cell;
        const x1 = x0 + terrain.cell;
        const z1 = z0 + terrain.cell;
        positions.push(x0, y(x0, z0), z0, x1, y(x1, z0), z0, x1, y(x1, z1), z1, x0, y(x0, z0), z0, x1, y(x1, z1), z1, x0, y(x0, z1), z1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    groundUv(geo);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, groundMat);
    mesh.name = "ground";
    mesh.receiveShadow = true;
    return mesh;
  }

  function slopeMesh(plan) {
    const box = extrudeFitPose(plan);
    const cx = box.target[0];
    const cz = box.target[2];
    const span = Math.max(12, Math.hypot(box.position[0] - cx, box.position[2] - cz) * 1.4);
    const x0 = cx - span;
    const x1 = cx + span;
    const z0 = cz - span;
    const z1 = cz + span;
    const y = (x, z) => groundHeight(x, z, plan);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([x0, y(x0, z0), z0, x1, y(x1, z0), z0, x1, y(x1, z1), z1, x0, y(x0, z1), z1], 3),
    );
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    groundUv(geo);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, groundMat);
    mesh.name = "ground";
    mesh.receiveShadow = true;
    return mesh;
  }

  function flatMesh(plan) {
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(42, 40), groundMat);
    mesh.name = "ground";
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = -stumpDrop(plan) - 0.02;
    mesh.receiveShadow = true;
    return mesh;
  }

  function syncGround(plan) {
    dropObject(groundMesh);
    groundMesh = null;
    if (hasTerrain(plan.site)) groundMesh = terrainMesh(plan);
    else if (hasRelief(plan)) groundMesh = slopeMesh(plan);
    else groundMesh = flatMesh(plan);
    scene.add(groundMesh);
    canvas.dataset.terrain = hasTerrain(plan.site) ? "1" : "0";
  }

  function syncWater(plan) {
    dropObject(waterMesh);
    waterMesh = null;
    canvas.dataset.waterCells = "0";
    if (!hasWater(plan.site)) return;
    const water = Number(plan.site.water);
    const positions = [];
    if (hasTerrain(plan.site)) {
      const terrain = plan.site.terrain;
      for (const cell of waterCells(terrain, water)) {
        const x0 = cell.x;
        const z0 = cell.z;
        const x1 = x0 + terrain.cell;
        const z1 = z0 + terrain.cell;
        positions.push(x0, water, z0, x1, water, z0, x1, water, z1, x0, water, z0, x1, water, z1, x0, water, z1);
      }
    }
    canvas.dataset.waterCells = String(positions.length / 18);
    if (!positions.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: 0x2a78b0,
      transparent: true,
      opacity: 0.62,
      roughness: 0.18,
      metalness: 0.05,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    waterMesh = new THREE.Mesh(geo, mat);
    waterMesh.name = "water";
    waterMesh.userData.owned = { material: mat };
    scene.add(waterMesh);
  }

  function hideRoof(group) {
    if (!cutaway) return;
    group.traverse((obj) => {
      if (obj.name === "roof" || obj.name === "rafter") obj.visible = false;
    });
  }

  function addLabels(plan) {
    for (const row of roomLabelAnchors(plan)) {
      const sprite = makeLabelSprite(row.name);
      sprite.position.set(row.x, Math.min(1.45, WALL_HEIGHT * 0.52), row.z);
      labels.add(sprite);
    }
    canvas.dataset.labels = String(labels.children.length);
  }

  function writeProbe() {
    canvas.dataset.distance = controls.getDistance().toFixed(3);
    canvas.dataset.polar = controls.getPolarAngle().toFixed(4);
    canvas.dataset.yaw = controls.getAzimuthalAngle().toFixed(4);
    canvas.dataset.pitch = (Math.PI / 2 - controls.getPolarAngle()).toFixed(4);
    canvas.dataset.targetX = controls.target.x.toFixed(3);
    canvas.dataset.targetY = controls.target.y.toFixed(3);
    canvas.dataset.targetZ = controls.target.z.toFixed(3);
    canvas.dataset.drawCalls = String(renderer.info.render.calls);
    canvas.dataset.triangles = String(renderer.info.render.triangles);
    canvas.dataset.sync = lastKey;
    canvas.dataset.extrudeReady = "1";
  }

  function applyPose(pose) {
    camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
    controls.target.set(pose.target[0], pose.target[1], pose.target[2]);
    controls.update();
    dirty = true;
  }

  function rebuild(plan) {
    if (disposed) return;
    const next = readyPlan(plan);
    lastPlan = next;
    lastKey = planSyncKey(next);
    clearHouse();
    syncGround(next);
    syncWater(next);
    const mapped = syncSiteMap(scene, next, siteMap?.group, () => {
      dirty = true;
    });
    siteMap = mapped;
    canvas.dataset.mapOverlay = String(mapped.overlayCount);
    canvas.dataset.mapBoundaries = String(mapped.boundCount);
    canvas.dataset.mapRoads = String(mapped.roadCount);
    const built = buildHouse(next);
    hideRoof(built);
    while (built.children.length) house.add(built.children[0]);
    addLabels(next);
    canvas.dataset.walls = String((next.walls || []).length);
    dirty = true;
  }

  function sync(plan) {
    if (disposed) return;
    if (!shouldRebuildExtrude(lastKey, readyPlan(plan))) return;
    rebuild(plan);
  }

  function fit(plan, tilt = true) {
    applyPose(extrudeFitPose(readyPlan(plan || lastPlan), { tilt }));
  }

  function snapshotCamera() {
    return {
      position: [camera.position.x, camera.position.y, camera.position.z],
      target: [controls.target.x, controls.target.y, controls.target.z],
      distance: controls.getDistance(),
      polar: controls.getPolarAngle(),
      yaw: controls.getAzimuthalAngle(),
      targetX: controls.target.x,
      targetZ: controls.target.z,
    };
  }

  function restoreCamera(pose) {
    if (!pose?.position || !pose?.target) return;
    applyPose(pose);
  }

  function tick() {
    if (!running) return;
    raf = requestAnimationFrame(tick);
    const { w, h } = paneSize();
    if (w < 2 || h < 2) return;
    const moved = controls.update();
    if (!moved && !dirty) return;
    dirty = false;
    renderer.render(scene, camera);
    writeProbe();
  }

  canvas.addEventListener("contextmenu", (e) => {
    e.preventDefault();
  });

  const ro = new ResizeObserver(resize);
  ro.observe(canvas.parentElement || canvas);
  resize();
  tick();

  return {
    rebuild,
    sync,
    fit: (plan) => fit(plan, true),
    tilt: (plan) => fit(plan, true),
    top: (plan) => fit(plan, false),
    resize,
    snapshotCamera,
    restoreCamera,
    dispose() {
      if (disposed) return;
      disposed = true;
      running = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      clearHouse();
      dropObject(groundMesh);
      dropObject(waterMesh);
      renderer.dispose();
      try {
        renderer.forceContextLoss?.();
      } catch {
        /* the canvas may already have lost the context */
      }
      canvas.dataset.extrudeReady = "0";
    },
    get disposed() {
      return disposed;
    },
  };
}
