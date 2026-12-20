// 3D aerial overlay, lot boundaries, and roads. View only.

import * as THREE from "./vendor/three.module.js";
import { groundHeight } from "./site.js";
import { hasTerrain } from "./terrain.js";

function dropGroup(scene, group) {
  if (!group) return;
  scene.remove(group);
  group.traverse((obj) => {
    obj.geometry?.dispose();
    if (obj.material) {
      if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
      else {
        obj.material.map?.dispose();
        obj.material.dispose();
      }
    }
  });
}

function overlayMesh(plan, overlay, onReady) {
  const terrain = plan.site?.terrain;
  const positions = [];
  const uvs = [];
  const push = (x, z) => {
    positions.push(x, groundHeight(x, z, plan) + 0.03, z);
    uvs.push((x - overlay.x) / overlay.w, (z - overlay.z) / overlay.d);
  };
  if (hasTerrain(plan.site) && terrain) {
    for (let j = 0; j < terrain.rows; j++) {
      for (let i = 0; i < terrain.cols; i++) {
        const x0 = terrain.x + i * terrain.cell;
        const z0 = terrain.z + j * terrain.cell;
        const x1 = x0 + terrain.cell;
        const z1 = z0 + terrain.cell;
        push(x0, z0);
        push(x1, z0);
        push(x1, z1);
        push(x0, z0);
        push(x1, z1);
        push(x0, z1);
      }
    }
  } else {
    push(overlay.x, overlay.z);
    push(overlay.x + overlay.w, overlay.z);
    push(overlay.x + overlay.w, overlay.z + overlay.d);
    push(overlay.x, overlay.z);
    push(overlay.x + overlay.w, overlay.z + overlay.d);
    push(overlay.x, overlay.z + overlay.d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  const texture = new THREE.TextureLoader().load(overlay.image, () => onReady?.());
  texture.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity: overlay.opacity ?? 0.72,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "site-overlay";
  mesh.renderOrder = 1;
  return mesh;
}

function lineFromPts(plan, pts, closed, material) {
  const points = [];
  const list = closed && pts.length ? [...pts, pts[0]] : pts;
  for (const p of list) {
    points.push(new THREE.Vector3(p[0], groundHeight(p[0], p[1], plan) + 0.06, p[1]));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(points);
  const line = new THREE.Line(geo, material);
  line.computeLineDistances();
  return line;
}

export function syncSiteMap(scene, plan, prev, onReady) {
  dropGroup(scene, prev);
  const group = new THREE.Group();
  group.name = "site-map";
  const overlay = plan?.site?.overlay;
  const showOverlay = plan?.showSiteOverlay !== false;
  const showBounds = plan?.showSiteBoundaries !== false;
  const showRoads = plan?.showSiteRoads !== false;
  let overlayCount = 0;
  let boundCount = 0;
  let roadCount = 0;
  if (overlay?.image && showOverlay) {
    group.add(overlayMesh(plan, overlay, onReady));
    overlayCount = 1;
  }
  const dash = new THREE.LineDashedMaterial({ color: 0x6b4a2a, dashSize: 0.45, gapSize: 0.28 });
  const roadMat = new THREE.LineBasicMaterial({ color: 0x4a453c });
  for (const feature of plan?.site?.features || []) {
    if (!feature?.pts?.length) continue;
    if (feature.kind === "boundary" && showBounds) {
      group.add(lineFromPts(plan, feature.pts, feature.closed !== false, dash));
      boundCount += 1;
    } else if (feature.kind === "road" && showRoads) {
      group.add(lineFromPts(plan, feature.pts, false, roadMat));
      roadCount += 1;
    }
  }
  scene.add(group);
  return { group, overlayCount, boundCount, roadCount };
}
