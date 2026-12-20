// 2D plan → 3D extrapolation helpers. View only, not saved. Schema 7 stays unchanged.
// No document. The plan pane and the wizard preview share these poses and keys.

import { basementPoints } from "./basement.js";
import { elementPoints } from "./elements.js";
import { sceneBounds } from "./geom.js";
import { roofModel } from "./roof.js";
import { hasTerrain, hasWater } from "./terrain.js";

export const PLAN_EXTRUDE_MODES = ["flat", "tilt"];
export const WIZARD_PREVIEW_MODES = ["2d", "3d"];

export function normalizePlanExtrude(value) {
  return value === true || value === "tilt" || value === "on" ? "tilt" : "flat";
}

export function planExtrudeOn(value) {
  return normalizePlanExtrude(value) === "tilt";
}

export function normalizeWizardPreview(value) {
  return value === "2d" ? "2d" : "3d";
}

export function defaultWizardPreview() {
  return "3d";
}

export function extrudeOrbitLimits() {
  return {
    minDistance: 0.6,
    maxDistance: 90,
    minPolarAngle: 0.04,
    maxPolarAngle: Math.PI * 0.49,
    enableRotate: true,
    enablePan: true,
    enableZoom: true,
    screenSpacePanning: true,
  };
}

export function extrudeHint() {
  return "Drag rotate · Right/Shift-drag pan · Scroll zoom · Reset for 2D";
}

export function wizardPreviewHint(mode) {
  return normalizeWizardPreview(mode) === "2d"
    ? "Flat preview on the terrain. Switch to 3D to orbit."
    : "Drag rotate · Right/Shift-drag pan · Scroll zoom";
}

function round3(n) {
  return Math.round(Number(n) * 1000) / 1000;
}

export function planBounds(plan) {
  const roofPts = roofModel(plan?.walls, plan?.roof)?.outline || [];
  return sceneBounds(plan?.walls, elementPoints(plan || {}).concat(roofPts, basementPoints(plan || {})));
}

export function roomLabelAnchors(plan) {
  const rooms = plan?.rooms || [];
  if (rooms.length) {
    return rooms
      .filter((room) => room && (room.centroid || room.labelAt))
      .map((room) => {
        const at = room.centroid || room.labelAt;
        return { name: String(room.name || "Room"), x: Number(at[0]), z: Number(at[1]) };
      })
      .filter((row) => Number.isFinite(row.x) && Number.isFinite(row.z));
  }
  return (plan?.labels || [])
    .filter((label) => label?.at && Number.isFinite(label.at[0]) && Number.isFinite(label.at[1]))
    .map((label) => ({ name: String(label.name || "Room"), x: Number(label.at[0]), z: Number(label.at[1]) }));
}

export function planSyncKey(plan) {
  if (!plan) return "";
  const walls = (plan.walls || []).map((w) => `${round3(w.a?.[0])},${round3(w.a?.[1])}>${round3(w.b?.[0])},${round3(w.b?.[1])}`).join(";");
  const openings = (plan.openings || [])
    .map((o) => `${o.wallId || o.wallIndex || ""}:${round3(o.t)}:${o.type || ""}:${round3(o.width)}`)
    .join(";");
  const rooms = roomLabelAnchors(plan)
    .map((r) => `${r.name}@${round3(r.x)},${round3(r.z)}`)
    .join(";");
  const decks = (plan.decks || []).map((d) => `${round3(d.x)},${round3(d.z)},${round3(d.w)},${round3(d.d)}`).join(";");
  const stumps = (plan.stumps || []).map((s) => `${round3(s.x)},${round3(s.z)},${round3(s.height)}`).join(";");
  const terrain = plan.site?.terrain;
  let terrainKey = "";
  if (hasTerrain(plan.site) && terrain) {
    let sum = 0;
    for (const h of terrain.heights) sum += Number(h) || 0;
    terrainKey = `${terrain.cols}x${terrain.rows}:${round3(terrain.x)},${round3(terrain.z)}:${round3(sum)}`;
  }
  const water = hasWater(plan.site) ? String(round3(plan.site.water)) : "";
  const site = plan.site ? `${round3(plan.site.grade)}:${plan.site.fall || ""}:${plan.site.foundation || ""}` : "";
  const overlay = plan.site?.overlay ? `${plan.site.overlay.w}x${plan.site.overlay.d}:${plan.site.overlay.opacity}:${(plan.site.overlay.image || "").length}` : "";
  const features = String((plan.site?.features || []).length);
  const layers = `${plan.showSiteOverlay !== false}:${plan.showSiteBoundaries !== false}:${plan.showSiteRoads !== false}`;
  return [walls, openings, rooms, decks, stumps, terrainKey, water, site, overlay, features, layers].join("|");
}

export function shouldRebuildExtrude(prevKey, plan) {
  return planSyncKey(plan) !== String(prevKey || "");
}

export function extrudeFitPose(plan, { tilt = true } = {}) {
  const box = planBounds(plan);
  const cx = box ? (box.minX + box.maxX) / 2 : 6;
  const cz = box ? (box.minZ + box.maxZ) / 2 : 6;
  const span = box ? Math.max(box.w, box.h, 8) : 12;
  if (!tilt) {
    return {
      position: [cx, span * 1.65, cz + 0.04],
      target: [cx, 0, cz],
    };
  }
  const fall = plan?.site?.fall;
  let camX = cx + span * 0.78;
  let camZ = cz + span * 0.92;
  if (fall === "north") {
    camX = cx + span * 0.82;
    camZ = cz - span * 0.9;
  } else if (fall === "east") {
    camX = cx - span * 0.9;
    camZ = cz - span * 0.78;
  } else if (fall === "west") {
    camX = cx + span * 0.9;
    camZ = cz - span * 0.78;
  }
  return {
    position: [camX, span * 0.82, camZ],
    target: [cx, 0.35, cz],
  };
}

export function cameraPoseChanged(before, after, eps = 0.02) {
  if (!before || !after) return true;
  const keys = ["distance", "polar", "yaw", "targetX", "targetZ"];
  return keys.some((key) => Math.abs(Number(before[key]) - Number(after[key])) > eps);
}

export function createResourceBag() {
  let items = [];
  let closed = false;
  return {
    add(item) {
      if (!closed && item) items.push(item);
      return item;
    },
    dispose() {
      closed = true;
      while (items.length) {
        const item = items.pop();
        try {
          item.dispose?.();
        } catch {
          /* a disposed GPU handle can throw in a closed context */
        }
      }
    },
    get size() {
      return items.length;
    },
    get closed() {
      return closed;
    },
  };
}

export function wizardPreviewMount(step, mode) {
  return Number(step) === 3 && normalizeWizardPreview(mode) === "3d";
}
