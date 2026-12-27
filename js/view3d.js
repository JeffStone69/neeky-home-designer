import * as THREE from "./vendor/three.module.js";
import { OrbitControls } from "./vendor/OrbitControls.js";
import { basementCuts, basementModel, basementPoints } from "./basement.js";
import { bunkerCuts, bunkerFootprint } from "./bunker.js";
import { COLORS, MAJOR, MINOR, WALL_HEIGHT } from "./constants.js";
import { elementPoints } from "./elements.js";
import { pointInPoly, sceneBounds } from "./geom.js";
import { buildHouse, stumpDrop } from "./house3d.js";
import { applyLayers, layerProbe, normalizeLayers, tagHouseLayers } from "./layers3d.js";
import { groundMat } from "./look3d.js";
import { roofModel } from "./roof.js";
import { floorYOf, groundHeight, hasRelief, hasSections, slopeGridY } from "./site.js";
import { hasTerrain, hasWater, vertexIndex, vertexXZ, waterCells } from "./terrain.js";
import { syncSiteMap } from "./map-scene.js";
import { sunPosition } from "./sun.js";

export const CLICK_PX = 5;

export function pointerDragged(dx, dy, limit = CLICK_PX) {
  return Math.hypot(dx, dy) > limit;
}

export function flatGroundWanted(plan) {
  return !hasRelief(plan) && basementCuts(plan).length === 0 && bunkerCuts(plan).length === 0;
}

export function orbitLimits() {
  return {
    minDistance: 0.6,
    maxDistance: 80,
    minPolarAngle: 0.02,
    maxPolarAngle: Math.PI * 0.56,
    enableRotate: true,
    enablePan: true,
    screenSpacePanning: true,
  };
}

export const VIEW3D_LOOK = {
  toneMapping: "ACESFilmic",
  exposure: 1.05,
  outputColorSpace: "srgb",
  shadowBias: -0.0003,
  shadowNormalBias: 0.03,
  sun: 0xfff4e0,
  sky: 0xcfe3f5,
  bounce: 0x8c8474,
};

export function createView3D(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setClearColor(COLORS.paper, 1);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = VIEW3D_LOOK.exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  canvas.dataset.toneMapping = VIEW3D_LOOK.toneMapping;
  canvas.dataset.exposure = String(VIEW3D_LOOK.exposure);
  canvas.dataset.colorSpace = VIEW3D_LOOK.outputColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.paper);
  scene.fog = new THREE.Fog(COLORS.paper, 40, 90);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 200);
  camera.position.set(12, 14, 16);

  const controls = new OrbitControls(camera, canvas);
  const limits = orbitLimits();
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minPolarAngle = limits.minPolarAngle;
  controls.maxPolarAngle = limits.maxPolarAngle;
  controls.minDistance = limits.minDistance;
  controls.maxDistance = limits.maxDistance;
  controls.enableRotate = limits.enableRotate;
  controls.enablePan = limits.enablePan;
  controls.screenSpacePanning = limits.screenSpacePanning;
  controls.mouseButtons.MIDDLE = -1;
  controls.target.set(6, 0, 6);
  controls.addEventListener("change", () => {
    dirty = true;
  });

  const hemi = new THREE.HemisphereLight(VIEW3D_LOOK.sky, VIEW3D_LOOK.bounce, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(VIEW3D_LOOK.sun, 1.25);
  sun.position.set(12, 22, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = VIEW3D_LOOK.shadowBias;
  sun.shadow.normalBias = VIEW3D_LOOK.shadowNormalBias;
  sun.shadow.camera.near = 0.5;
  sun.shadow.camera.far = 80;
  sun.shadow.camera.left = -20;
  sun.shadow.camera.right = 20;
  sun.shadow.camera.top = 20;
  sun.shadow.camera.bottom = -20;
  scene.add(sun);
  scene.add(sun.target);

  const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 48), groundMat);
  ground.name = "ground";
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  ground.receiveShadow = true;
  scene.add(ground);

  const house = new THREE.Group();
  scene.add(house);
  let slopeGround = null;
  let cutGround = null;
  let waterMesh = null;
  let hoverRing = null;
  let wandMesh = null;
  let siteMap = null;
  let lastPlan = null;
  let terrainOn = false;
  let onTerrainDown = null;
  let onTerrainMove = null;
  let onTerrainUp = null;
  let onTerrainHover = null;

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let onRoomClick = null;
  let onFloorClick = null;
  let onFurnClick = null;
  let onEquipClick = null;
  let onContext = null;
  let onEmptyClick = null;
  let selectedRoomId = null;
  let paintMode = false;
  let raf = 0;
  let running = true;
  let dirty = true;

  function paneVisible() {
    const el = canvas.parentElement || canvas;
    return el.clientWidth > 1 && el.clientHeight > 1;
  }

  function resize() {
    const el = canvas.parentElement || canvas;
    const w = Math.max(1, el.clientWidth);
    const h = Math.max(1, el.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    dirty = true;
  }

  function clearHouse() {
    while (house.children.length) {
      const ch = house.children[0];
      house.remove(ch);
      ch.traverse?.((o) => {
        if (o.geometry) o.geometry.dispose();
      });
    }
  }

  function addGrid(plan) {
    const b = planBox(plan);
    if (!b) return;
    const sloped = hasRelief(plan);
    const pts = [];
    const pad = sloped ? 6 : 4;
    const x0 = Math.floor(b.minX - pad);
    const x1 = Math.ceil(b.maxX + pad);
    const z0 = Math.floor(b.minZ - pad);
    const z1 = Math.ceil(b.maxZ + pad);
    for (let x = x0; x <= x1 + 1e-6; x += MINOR) {
      const major = Math.abs(x / MAJOR - Math.round(x / MAJOR)) < 1e-6;
      pts.push({ major, a: [x, z0], b: [x, z1] });
    }
    for (let z = z0; z <= z1 + 1e-6; z += MINOR) {
      const major = Math.abs(z / MAJOR - Math.round(z / MAJOR)) < 1e-6;
      pts.push({ major, a: [x0, z], b: [x1, z] });
    }
    const maj = [];
    const min = [];
    for (const g of pts) {
      const arr = g.major ? maj : min;
      const span = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]);
      const step = hasTerrain(plan.site) ? plan.site.terrain.cell : sloped ? 1 : span;
      const n = Math.max(1, Math.ceil(span / Math.max(step, 1e-6)));
      for (let i = 0; i < n; i++) {
        const t0 = i / n;
        const t1 = (i + 1) / n;
        const ax = g.a[0] + (g.b[0] - g.a[0]) * t0;
        const az = g.a[1] + (g.b[1] - g.a[1]) * t0;
        const bx = g.a[0] + (g.b[0] - g.a[0]) * t1;
        const bz = g.a[1] + (g.b[1] - g.a[1]) * t1;
        arr.push(ax, slopeGridY(ax, az, plan), az, bx, slopeGridY(bx, bz, plan), bz);
      }
    }
    const mk = (arr, color, opacity) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
      const line = new THREE.LineSegments(
        geo,
        new THREE.LineBasicMaterial({ color, transparent: true, opacity, toneMapped: false }),
      );
      line.name = "floor-grid";
      house.add(line);
    };
    mk(min, 0x1c1917, sloped ? 0.2 : 0.05);
    mk(maj, 0x1c1917, sloped ? 0.45 : 0.12);
  }

  function dropCut() {
    if (!cutGround) return;
    scene.remove(cutGround);
    cutGround.traverse?.((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    cutGround = null;
  }

  function growCut(poly) {
    let minX = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxZ = -Infinity;
    for (const p of poly) {
      minX = Math.min(minX, p[0]);
      minZ = Math.min(minZ, p[1]);
      maxX = Math.max(maxX, p[0]);
      maxZ = Math.max(maxZ, p[1]);
    }
    const m = 0.12;
    return [
      [minX - m, minZ - m],
      [maxX + m, minZ - m],
      [maxX + m, maxZ + m],
      [minX - m, maxZ + m],
    ];
  }

  function holedDisc(y, cuts) {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, 90, 0, Math.PI * 2, false);
    for (const poly of cuts) {
      const hole = new THREE.Path();
      const pts = growCut(poly).map((p) => [p[0], -p[1]]);
      pts.forEach((p, i) => (i ? hole.lineTo(p[0], p[1]) : hole.moveTo(p[0], p[1])));
      hole.closePath();
      shape.holes.push(hole);
    }
    const geo = new THREE.ShapeGeometry(shape, 48);
    const mesh = new THREE.Mesh(geo, groundMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = y;
    mesh.name = "ground";
    mesh.receiveShadow = true;
    return mesh;
  }

  function slopeGrid(plan, cuts) {
    const b = planBox(plan) || { minX: -8, maxX: 8, minZ: -8, maxZ: 8, w: 16, h: 16 };
    const pad = Math.max(8, (b.w + b.h) * 0.6);
    const terrain = plan.site?.terrain;
    const x0 = terrain ? terrain.x : Math.floor(b.minX - pad);
    const x1 = terrain ? terrain.x + terrain.cols * terrain.cell : Math.ceil(b.maxX + pad);
    const z0 = terrain ? terrain.z : Math.floor(b.minZ - pad);
    const z1 = terrain ? terrain.z + terrain.rows * terrain.cell : Math.ceil(b.maxZ + pad);
    const holes = cuts.map(growCut);
    const step = hasTerrain(plan.site) ? plan.site.terrain.cell : hasSections(plan.site) ? 0.5 : 1;
    const positions = [];
    const y = (x, z) => groundHeight(x, z, plan);
    for (let x = x0; x < x1; x += step) {
      for (let z = z0; z < z1; z += step) {
        const xB = Math.min(x1, x + step);
        const zB = Math.min(z1, z + step);
        if (holes.some((poly) => pointInPoly([(x + xB) / 2, (z + zB) / 2], poly))) continue;
        positions.push(
          x, y(x, z), z,
          xB, y(xB, z), z,
          xB, y(xB, zB), zB,
          x, y(x, z), z,
          xB, y(xB, zB), zB,
          x, y(x, zB), zB,
        );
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

  function groundUv(geo) {
    const pos = geo.getAttribute("position");
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2] = pos.getX(i);
      uv[i * 2 + 1] = pos.getZ(i);
    }
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  }

  function syncGround(plan) {
    if (slopeGround) {
      scene.remove(slopeGround);
      slopeGround.geometry.dispose();
      slopeGround = null;
    }
    dropCut();
    const cuts = [...basementCuts(plan), ...bunkerCuts(plan)];
    if (!hasRelief(plan)) {
      if (!cuts.length) {
        ground.visible = true;
        ground.position.y = -stumpDrop(plan) - 0.02;
        return;
      }
      ground.visible = false;
      cutGround = holedDisc(-stumpDrop(plan) - 0.02, cuts);
      scene.add(cutGround);
      return;
    }
    ground.visible = false;
    if (!cuts.length && !hasSections(plan.site) && !hasTerrain(plan.site)) {
      const b = planBox(plan) || { minX: -8, maxX: 8, minZ: -8, maxZ: 8 };
      const pad = Math.max(8, (b.w + b.h) * 0.6);
      const x0 = b.minX - pad;
      const x1 = b.maxX + pad;
      const z0 = b.minZ - pad;
      const z1 = b.maxZ + pad;
      const y = (x, z) => groundHeight(x, z, plan);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(
          [x0, y(x0, z0), z0, x1, y(x1, z0), z0, x1, y(x1, z1), z1, x0, y(x0, z1), z1],
          3,
        ),
      );
      geo.setIndex([0, 1, 2, 0, 2, 3]);
      groundUv(geo);
      geo.computeVertexNormals();
      slopeGround = new THREE.Mesh(geo, groundMat);
      slopeGround.name = "ground";
      slopeGround.receiveShadow = true;
      scene.add(slopeGround);
      return;
    }
    cutGround = slopeGrid(plan, cuts);
    scene.add(cutGround);
    addSectionSkirts(plan);
  }

  function addSectionSkirts(plan) {
    const sections = plan.site?.sections || [];
    if (!sections.length || !cutGround) return;
    const positions = [];
    const yAt = (x, z) => groundHeight(x, z, plan);
    for (const section of sections) {
      const edges = [
        [section.x, section.z, section.x + section.w, section.z, 0, -0.08],
        [section.x + section.w, section.z, section.x + section.w, section.z + section.d, 0.08, 0],
        [section.x + section.w, section.z + section.d, section.x, section.z + section.d, 0, 0.08],
        [section.x, section.z + section.d, section.x, section.z, -0.08, 0],
      ];
      for (const [x0, z0, x1, z1, ox, oz] of edges) {
        const len = Math.hypot(x1 - x0, z1 - z0);
        const n = Math.max(1, Math.ceil(len / 0.5));
        for (let i = 0; i < n; i++) {
          const t0 = i / n;
          const t1 = (i + 1) / n;
          const ax = x0 + (x1 - x0) * t0;
          const az = z0 + (z1 - z0) * t0;
          const bx = x0 + (x1 - x0) * t1;
          const bz = z0 + (z1 - z0) * t1;
          const inA = yAt(ax - ox * 0.2, az - oz * 0.2);
          const inB = yAt(bx - ox * 0.2, bz - oz * 0.2);
          const outA = yAt(ax + ox, az + oz);
          const outB = yAt(bx + ox, bz + oz);
          if (Math.max(Math.abs(inA - outA), Math.abs(inB - outB)) < 0.03) continue;
          positions.push(
            ax, inA, az, bx, inB, bz, bx, outB, bz,
            ax, inA, az, bx, outB, bz, ax, outA, az,
          );
        }
      }
    }
    if (!positions.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    groundUv(geo);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, groundMat);
    mesh.name = "ground-skirt";
    mesh.receiveShadow = true;
    cutGround.add(mesh);
  }

  function planBox(plan) {
    const roofPts = roofModel(plan.walls, plan.roof)?.outline || [];
    return sceneBounds(plan.walls, elementPoints(plan).concat(roofPts, basementPoints(plan)));
  }

  function placeSun(plan) {
    const pos = sunPosition(plan.sun);
    const b = planBox(plan);
    const cx = b ? (b.minX + b.maxX) / 2 : 0;
    const cz = b ? (b.minZ + b.maxZ) / 2 : 0;
    const span = b ? Math.max(b.w, b.h, 8) : 12;
    const alt = (pos.altitude * Math.PI) / 180;
    const az = (pos.azimuth * Math.PI) / 180;
    const up = Math.sin(alt);
    const east = Math.sin(az) * Math.cos(alt);
    const north = Math.cos(az) * Math.cos(alt);
    const dist = 36;
    const radius = Math.hypot(span / 2, 6) + 4;
    if (pos.altitude > 0) {
      sun.intensity = 1.55;
      hemi.intensity = 0.42;
      sun.castShadow = true;
      sun.position.set(cx + east * dist, Math.max(up, 0.02) * dist, cz + north * dist);
    } else {
      sun.intensity = 0.08;
      hemi.intensity = 0.78;
      sun.castShadow = false;
      sun.position.set(cx, dist, cz + 1);
    }
    sun.target.position.set(cx, 0.6, cz);
    const cam = sun.shadow.camera;
    cam.left = -radius;
    cam.right = radius;
    cam.top = radius;
    cam.bottom = -radius;
    cam.near = 0.5;
    cam.far = dist + 80;
    cam.updateProjectionMatrix();
    const reach = up > 0.08 ? Math.min(80, (WALL_HEIGHT + 2) / up) : 12;
    ground.scale.setScalar(Math.max(1, (span + reach + 10) / 40));
  }

  function tagGround() {
    ground.userData.layer = "ground";
    if (waterMesh) waterMesh.userData.layer = "ground";
    if (slopeGround) slopeGround.userData.layer = "ground";
    if (cutGround) {
      cutGround.userData.layer = "ground";
      cutGround.traverse((obj) => {
        if (obj.isMesh) obj.userData.layer = "ground";
      });
    }
  }

  function writeLayerProbe(plan) {
    const modes = normalizeLayers(plan?.layers3d);
    canvas.dataset.layerModes = JSON.stringify(modes);
    canvas.dataset.layerProbe = JSON.stringify(layerProbe(scene, modes));
  }

  function syncFlatGroundFlag(plan) {
    if (!flatGroundWanted(plan)) ground.visible = false;
    canvas.dataset.flatGround = ground.visible ? "1" : "0";
    const reliefMesh = slopeGround || cutGround;
    canvas.dataset.terrainGround = reliefMesh && reliefMesh.visible !== false ? "1" : "0";
  }

  function applyPlanLayers(plan) {
    tagGround();
    tagHouseLayers(house, plan);
    applyLayers(scene, plan?.layers3d);
    syncFlatGroundFlag(plan);
    writeLayerProbe(plan);
    dirty = true;
  }

  function dropMesh(mesh) {
    if (!mesh) return;
    scene.remove(mesh);
    mesh.traverse?.((obj) => {
      if (obj.geometry) obj.geometry.dispose();
    });
    if (mesh.geometry) mesh.geometry.dispose();
  }

  function syncWater(plan) {
    dropMesh(waterMesh);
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
    } else {
      const b = planBox(plan) || { minX: -8, maxX: 8, minZ: -8, maxZ: 8 };
      const pad = 10;
      const step = 0.5;
      for (let x = b.minX - pad; x < b.maxX + pad; x += step) {
        for (let z = b.minZ - pad; z < b.maxZ + pad; z += step) {
          if (groundHeight(x + step / 2, z + step / 2, plan) < water) {
            positions.push(x, water, z, x + step, water, z, x + step, water, z + step, x, water, z, x + step, water, z + step, x, water, z + step);
          }
        }
      }
    }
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
    waterMesh.userData.layer = "ground";
    waterMesh.renderOrder = 2;
    scene.add(waterMesh);
    canvas.dataset.waterCells = String(positions.length / 18);
  }

  function syncWand(plan) {
    dropMesh(wandMesh);
    wandMesh = null;
    const terrain = plan.site?.terrain;
    const wand = plan.terrainWand || [];
    if (!terrain || !wand.length) return;
    const positions = [];
    const half = terrain.cell * 0.42;
    for (const index of wand) {
      const i = index % (terrain.cols + 1);
      const j = Math.floor(index / (terrain.cols + 1));
      const [x, z] = vertexXZ(terrain, i, j);
      const y = terrain.heights[vertexIndex(terrain, i, j)] + 0.04;
      positions.push(x - half, y, z - half, x + half, y, z - half, x + half, y, z + half, x - half, y, z - half, x + half, y, z + half, x - half, y, z + half);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    const mat = new THREE.MeshBasicMaterial({ color: 0xc45c2a, transparent: true, opacity: 0.55, depthWrite: false });
    wandMesh = new THREE.Mesh(geo, mat);
    wandMesh.name = "terrain-wand";
    scene.add(wandMesh);
  }

  function syncHover(plan) {
    if (!hoverRing) {
      hoverRing = new THREE.Mesh(
        new THREE.RingGeometry(0.92, 1, 32),
        new THREE.MeshBasicMaterial({ color: 0xc45c2a, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
      );
      hoverRing.rotation.x = -Math.PI / 2;
      hoverRing.name = "terrain-hover";
      scene.add(hoverRing);
    }
    const hover = plan?.terrainHover;
    if (!terrainOn || !hover) {
      hoverRing.visible = false;
      return;
    }
    const radius = plan.terrainBrush?.radius || 1.5;
    hoverRing.visible = true;
    hoverRing.position.set(hover.x, hover.y + 0.05, hover.z);
    hoverRing.scale.setScalar(radius);
    canvas.dataset.terrainY = hover.y.toFixed(3);
    dirty = true;
  }

  function rebuild(plan) {
    lastPlan = plan;
    clearHouse();
    syncGround(plan);
    syncWater(plan);
    const mapped = syncSiteMap(scene, plan, siteMap?.group, () => {
      dirty = true;
    });
    siteMap = mapped;
    canvas.dataset.mapOverlay = String(mapped.overlayCount);
    canvas.dataset.mapBoundaries = String(mapped.boundCount);
    canvas.dataset.mapRoads = String(mapped.roadCount);
    syncWand(plan);
    syncHover(plan);
    addGrid(plan);
    const built = buildHouse(plan, selectedRoomId);
    while (built.children.length) house.add(built.children[0]);
    house.position.y = floorYOf(plan);
    applyBunkerView(plan);
    let stumpCount = 0;
    let stumpMin = Infinity;
    house.traverse((obj) => {
      if (obj.name !== "stump") return;
      stumpCount += 1;
      const h = obj.geometry?.parameters?.height;
      if (Number.isFinite(h)) stumpMin = Math.min(stumpMin, h);
    });
    canvas.dataset.stumpCount = String(stumpCount);
    canvas.dataset.stumpMin = stumpCount ? stumpMin.toFixed(3) : "0";
    placeSun(plan);
    applyPlanLayers(plan);
  }

  function fit(plan) {
    const b = planBox(plan);
    if (!b) {
      camera.position.set(12, 14, 16);
      controls.target.set(6, 0, 6);
      return;
    }
    const cx = (b.minX + b.maxX) / 2;
    const cz = (b.minZ + b.maxZ) / 2;
    const span = Math.max(b.w, b.h, 8);
    let camX = cx + span * 0.85;
    let camY = span * 0.75;
    let camZ = cz + span * 0.95;
    let lookY = 0.4;
    const pit = basementModel(plan);
    if (pit) {
      const reach = Math.max(4, pit.ramp.length);
      camY = Math.max(9, Math.min(14, reach * 0.55));
      lookY = -1.4;
      const along = reach * 0.38;
      const aside = Math.max(7, pit.rect.w * 0.7);
      if (pit.ramp.side === "north") {
        camX = cx + aside;
        camZ = pit.rect.maxZ + along;
      } else if (pit.ramp.side === "east") {
        camX = pit.rect.maxX + along;
        camZ = cz - aside;
      } else if (pit.ramp.side === "west") {
        camX = pit.rect.minX - along;
        camZ = cz - aside;
      } else {
        camX = cx + aside;
        camZ = pit.rect.minZ - along;
      }
    } else if (plan.bunker && plan.bunkerLevel === "L-1") {
      lookY = (plan.bunker.floorElevationM || -3) + 1.2;
      camY = Math.max(camY, 8);
    } else if (hasRelief(plan)) {
      camY = span * 0.48;
      lookY = 0.2;
      const fall = plan.site.fall;
      // Sit uphill and to one side, so the short entry is near and the front deck
      // runs downhill toward the top of the view.
      if (fall === "north") {
        camX = cx + span * 0.95;
        camZ = cz - span * 1.05;
      } else if (fall === "east") {
        camX = cx - span * 1.05;
        camZ = cz - span * 0.95;
      } else if (fall === "west") {
        camX = cx + span * 1.05;
        camZ = cz - span * 0.95;
      } else {
        camX = cx + span * 0.95;
        camZ = cz + span * 1.05;
      }
    }
    camera.position.set(camX, camY, camZ);
    const pitLook = basementModel(plan);
    const lookX = pitLook ? pitLook.rect.x + pitLook.rect.w / 2 : cx;
    const lookZ = pitLook ? pitLook.rect.z + pitLook.rect.d / 2 : cz;
    controls.target.set(lookX, lookY, lookZ);
    controls.update();
    dirty = true;
  }

  function applyBunkerView(plan) {
    const bunker = plan?.bunker;
    const lift = Boolean(bunker && plan.bunkerLift);
    const ghost = Boolean(bunker && plan.bunkerGhost);
    const openRoof = Boolean(bunker && plan.bunkerOpenRoof);
    house.traverse((obj) => {
      if (!obj.isMesh) return;
      const bunkerMesh = String(obj.name || "").startsWith("bunker");
      if (openRoof && (obj.name === "bunker-roof" || obj.name === "bunker-tank")) obj.visible = false;
      if (lift && !bunkerMesh) obj.position.y += 4;
      if (ghost && !bunkerMesh && obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const next = mats.map((mat) => {
          const copy = mat.clone();
          copy.transparent = true;
          copy.opacity = Math.min(copy.opacity ?? 1, 0.22);
          copy.depthWrite = false;
          return copy;
        });
        obj.material = Array.isArray(obj.material) ? next : next[0];
      }
    });
    if (lift && bunker) {
      const box = bunkerFootprint(bunker);
      if (box) {
        const roofY = bunker.floorElevationM + bunker.clearHeightM + bunker.roofSlabThicknessM;
        const corners = [
          [box.minX, box.minZ],
          [box.maxX, box.minZ],
          [box.maxX, box.maxZ],
          [box.minX, box.maxZ],
        ];
        for (const [x, z] of corners) {
          const guide = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, roofY, z), new THREE.Vector3(x, roofY + 4, z)]),
            new THREE.LineBasicMaterial({ color: 0x2f5d50, transparent: true, opacity: 0.45 }),
          );
          guide.name = "bunker-guide";
          house.add(guide);
        }
      }
    }
    const section = Number(plan?.bunkerSection);
    if (bunker && Number.isFinite(section) && plan.bunkerSectionOn) {
      renderer.localClippingEnabled = true;
      const plane = new THREE.Plane(new THREE.Vector3(1, 0, 0), -section);
      house.traverse((obj) => {
        if (!obj.isMesh || !obj.material) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const next = mats.map((mat) => {
          const copy = mat.clone();
          copy.clippingPlanes = [plane];
          return copy;
        });
        obj.material = Array.isArray(obj.material) ? next : next[0];
      });
      if (cutGround?.material) cutGround.material.clippingPlanes = [plane];
      if (slopeGround?.material) slopeGround.material.clippingPlanes = [plane];
    } else {
      renderer.localClippingEnabled = false;
    }
    canvas.dataset.bunker = bunker ? "1" : "0";
    canvas.dataset.bunkerLift = lift ? "1" : "0";
    canvas.dataset.bunkerGhost = ghost ? "1" : "0";
    canvas.dataset.bunkerOpenRoof = openRoof ? "1" : "0";
    canvas.dataset.bunkerSection = plan?.bunkerSectionOn ? "1" : "0";
  }

  function topView(plan) {
    const b = planBox(plan);
    const cx = b ? (b.minX + b.maxX) / 2 : 6;
    const cz = b ? (b.minZ + b.maxZ) / 2 : 6;
    const span = b ? Math.max(b.w, b.h, 8) : 12;
    camera.position.set(cx, span * 1.6, cz + 0.05);
    controls.target.set(cx, 0, cz);
    controls.update();
    dirty = true;
  }

  function tick() {
    if (!running) return;
    raf = requestAnimationFrame(tick);
    if (!paneVisible()) return;
    const moved = controls.update();
    if (!moved && !dirty) return;
    dirty = false;
    canvas.dataset.distance = controls.getDistance().toFixed(3);
    canvas.dataset.polar = controls.getPolarAngle().toFixed(4);
    canvas.dataset.targetX = controls.target.x.toFixed(3);
    canvas.dataset.targetY = controls.target.y.toFixed(3);
    canvas.dataset.yaw = controls.getAzimuthalAngle().toFixed(4);
    canvas.dataset.pitch = (Math.PI / 2 - controls.getPolarAngle()).toFixed(4);
    renderer.render(scene, camera);
    canvas.dataset.drawCalls = String(renderer.info.render.calls);
    canvas.dataset.triangles = String(renderer.info.render.triangles);
    canvas.dataset.view3d = "ready";
  }

  function eventPointer(e) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    return true;
  }

  function pickGround(e) {
    if (!eventPointer(e)) return null;
    const meshes = [ground, slopeGround, cutGround].filter((m) => m && m.visible !== false);
    const hits = raycaster.intersectObjects(meshes, true);
    if (hits.length) {
      const p = hits[0].point;
      const y = lastPlan ? groundHeight(p.x, p.z, lastPlan) : p.y;
      return { x: p.x, z: p.z, y };
    }
    const planeY = lastPlan ? groundHeight(controls.target.x, controls.target.z, lastPlan) : 0;
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY);
    const hit = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(plane, hit)) return null;
    const y = lastPlan ? groundHeight(hit.x, hit.z, lastPlan) : hit.y;
    return { x: hit.x, z: hit.z, y };
  }

  function pickHit(e) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(house.children, true);
    for (const h of hits) {
      let o = h.object;
      while (o) {
        if (paintMode) {
          if (o.userData.floorId) return { kind: "floor", id: o.userData.floorId };
          if (o.userData.roomId) return { kind: "room", id: o.userData.roomId };
        } else {
          if (o.userData.furnId) return { kind: "furniture", id: o.userData.furnId };
          if (o.userData.equipId) return { kind: "equipment", id: o.userData.equipId };
          if (o.userData.openingId) return { kind: "opening", id: o.userData.openingId };
          if (o.userData.wallId) return { kind: "wall", id: o.userData.wallId };
          if (o.userData.floorId) return { kind: "floor", id: o.userData.floorId };
          if (o.userData.roomId) return { kind: "room", id: o.userData.roomId };
        }
        o = o.parent;
      }
    }
    return null;
  }

  let look = null;
  let rightActive = false;
  let rightDrag = false;
  let rightAt = { x: 0, y: 0 };

  function mouseLook(dx, dy) {
    const dist = Math.max(limits.minDistance, camera.position.distanceTo(controls.target));
    const euler = new THREE.Euler().setFromQuaternion(camera.quaternion, "YXZ");
    euler.y -= dx * 0.005;
    euler.x -= dy * 0.005;
    const maxPitch = Math.PI / 2 - limits.minPolarAngle;
    euler.x = Math.max(-maxPitch, Math.min(maxPitch, euler.x));
    camera.quaternion.setFromEuler(euler);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    controls.target.copy(camera.position).addScaledVector(forward, dist);
    controls.update();
    dirty = true;
  }
  let terrainDrag = null;
  let placeOn = false;
  let placeDrag = null;
  let onPlaceDown = null;
  let onPlaceMove = null;
  let onPlaceUp = null;
  canvas.addEventListener("pointerdown", (e) => {
    if (placeOn && e.button === 0) {
      const hit = pickGround(e);
      if (!hit) return;
      placeDrag = { id: e.pointerId };
      controls.enabled = false;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic events have no active pointer */
      }
      onPlaceDown?.(hit, e);
      return;
    }
    if (terrainOn && e.button === 0) {
      const hit = pickGround(e);
      if (!hit) return;
      terrainDrag = { id: e.pointerId };
      controls.enabled = false;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic events have no active pointer */
      }
      onTerrainDown?.(hit, e);
      return;
    }
    if (e.button === 1) {
      e.preventDefault();
      look = { x: e.clientX, y: e.clientY, id: e.pointerId };
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic events have no active pointer */
      }
      return;
    }
    if (e.button !== 2) return;
    rightActive = true;
    rightDrag = false;
    rightAt = { x: e.clientX, y: e.clientY };
  });
  let press = null;
  canvas.addEventListener("pointermove", (e) => {
    if (placeOn) {
      const hit = pickGround(e);
      if (placeDrag && e.pointerId === placeDrag.id && hit) onPlaceMove?.(hit, e);
      if (placeDrag) return;
    }
    if (terrainOn) {
      const hit = pickGround(e);
      if (hit) onTerrainHover?.(hit);
      if (terrainDrag && e.pointerId === terrainDrag.id && hit) onTerrainMove?.(hit, e);
      if (terrainDrag) return;
    }
    if (look && e.pointerId === look.id) {
      mouseLook(e.clientX - look.x, e.clientY - look.y);
      look.x = e.clientX;
      look.y = e.clientY;
      return;
    }
    if (rightActive && !rightDrag && pointerDragged(e.clientX - rightAt.x, e.clientY - rightAt.y)) rightDrag = true;
    if (!press || e.pointerId !== press.id || press.dragged) return;
    if (pointerDragged(e.clientX - press.x, e.clientY - press.y)) press.dragged = true;
  });
  canvas.addEventListener("pointerup", (e) => {
    if (look && e.pointerId === look.id) look = null;
    if (placeDrag && e.pointerId === placeDrag.id) {
      const hit = pickGround(e);
      placeDrag = null;
      controls.enabled = true;
      onPlaceUp?.(hit, e);
    }
    if (terrainDrag && e.pointerId === terrainDrag.id) {
      const hit = pickGround(e);
      terrainDrag = null;
      controls.enabled = true;
      onTerrainUp?.(hit, e);
    }
  });
  canvas.addEventListener("auxclick", (e) => {
    if (e.button === 1) e.preventDefault();
  });
  canvas.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    const dragged = rightDrag;
    rightActive = false;
    rightDrag = false;
    if (dragged || !onContext) return;
    const hit = pickHit(e);
    if (hit) onContext(hit, e.clientX, e.clientY);
  });

  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || terrainOn || placeOn) return;
    press = { x: e.clientX, y: e.clientY, id: e.pointerId, dragged: false };
  });
  canvas.addEventListener("pointerup", (e) => {
    if (!press || e.pointerId !== press.id) return;
    const dragged = press.dragged || pointerDragged(e.clientX - press.x, e.clientY - press.y);
    press = null;
    if (dragged || e.button !== 0 || terrainOn || placeOn) return;
    const hit = pickHit(e);
    if (!hit) {
      onEmptyClick?.();
      return;
    }
    if (hit.kind === "furniture" && onFurnClick) onFurnClick(hit.id);
    else if (hit.kind === "equipment" && onEquipClick) onEquipClick(hit.id);
    else if (hit.kind === "room" && onRoomClick) onRoomClick(hit.id);
    else if (hit.kind === "floor" && onFloorClick) onFloorClick(hit.id);
  });
  canvas.addEventListener("pointercancel", (e) => {
    if (press && e.pointerId === press.id) press = null;
  });

  const ro = new ResizeObserver(resize);
  ro.observe(canvas.parentElement || canvas);
  resize();
  tick();

  return {
    rebuild,
    applyLayers: applyPlanLayers,
    fit,
    resize,
    topView,
    mouseLook,
    setOnRoomClick(fn) {
      onRoomClick = fn;
    },
    setOnFloorClick(fn) {
      onFloorClick = fn;
    },
    setPaintMode(on) {
      paintMode = Boolean(on);
    },
    setOnFurnClick(fn) {
      onFurnClick = fn;
    },
    setOnEquipClick(fn) {
      onEquipClick = fn;
    },
    setOnContext(fn) {
      onContext = fn;
    },
    setOnEmptyClick(fn) {
      onEmptyClick = fn;
    },
    setSelectedRoom(id) {
      selectedRoomId = id;
    },
    setTerrainMode(on) {
      terrainOn = Boolean(on);
      controls.enableRotate = !terrainOn && !placeOn;
      canvas.dataset.terrainMode = terrainOn ? "1" : "0";
      if (lastPlan) syncHover(lastPlan);
    },
    setPlaceMode(on) {
      placeOn = Boolean(on);
      controls.enableRotate = !terrainOn && !placeOn;
      canvas.dataset.placeMode = placeOn ? "1" : "0";
    },
    setPlaceHandlers(handlers = {}) {
      onPlaceDown = handlers.down || null;
      onPlaceMove = handlers.move || null;
      onPlaceUp = handlers.up || null;
    },
    setTerrainHover(plan) {
      lastPlan = plan;
      syncHover(plan);
    },
    setTerrainHandlers(handlers = {}) {
      onTerrainDown = handlers.down || null;
      onTerrainMove = handlers.move || null;
      onTerrainUp = handlers.up || null;
      onTerrainHover = handlers.hover || null;
    },
    pickGround,
    dispose() {
      running = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      if (slopeGround) slopeGround.geometry.dispose();
      dropMesh(waterMesh);
      dropMesh(wandMesh);
      dropMesh(hoverRing);
      renderer.dispose();
    },
  };
}
