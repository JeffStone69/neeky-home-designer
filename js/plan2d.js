import { basementModel, basementPoints, rectCorners, stairCorners } from "./basement.js";
import { normalizeBunker } from "./bunker.js";
import { COLORS, MAJOR, MINOR } from "./constants.js";
import { auOverlays } from "./au-standards.js";
import { CABLE, cableType, loadConnected, loadSpec, wiredPieces } from "./electrical.js";
import { NODE, detectWetWalls, flowPaths, lensShowsCable, lensShowsFitting, normalizeLens } from "./mep.js";
import { FIXTURE, PIPE, pipeType } from "./plumbing.js";
import { deckCorners, elementPoints, floorCorners, normalizeDeck, normalizeFloor, stepCorners } from "./elements.js";
import { COVER_INFO, roomCover } from "./finish.js";
import { framingMembers } from "./framing.js";
import { wrapRuns, wetRooms } from "./barriers.js";
import { insulationRuns } from "./insulation.js";
import { EQUIP, equipmentCorners, normalizeEquip } from "./power.js";
import { framingPartOnPlane, normalizePlane, onPlane } from "./planes.js";
import { roofModel } from "./roof.js";
import { planShadow, sunPosition } from "./sun.js";
import { assemblyBounds, assemblyPivot, rotateHandle, stumpRange } from "./place.js";
import { floorYOf, groundHeight, normalizeSection } from "./site.js";
import {
  contourSegments,
  hasTerrain,
  hasWater,
  hypoColour,
  terrainRange,
  vertexIndex,
  waterCells,
} from "./terrain.js";
import { drawFurniture2d } from "./furniture.js";
import {
  dimensionBox,
  dist,
  fmt,
  fmtArea,
  internalArea,
  nearestWall,
  sceneBounds,
  wallLen,
} from "./geom.js";

export const PLAN_ZOOM_MIN = 12;
export const PLAN_ZOOM_MAX = 480;

export function clampPlanZoom(zoom) {
  return Math.max(PLAN_ZOOM_MIN, Math.min(PLAN_ZOOM_MAX, zoom));
}

export function createPlan2D(canvas, getState, actions) {
  const ctx = canvas.getContext("2d");
  let dpr = 1;
  let w = 1;
  let h = 1;

  function origin() {
    return { x: w / 2, y: h / 2 };
  }

  function toScreen(p, cam) {
    const o = origin();
    return {
      x: o.x + (p[0] - cam.x) * cam.zoom,
      y: o.y - (p[1] - cam.z) * cam.zoom,
    };
  }

  function toWorld(s, cam) {
    const o = origin();
    return [(s.x - o.x) / cam.zoom + cam.x, cam.z - (s.y - o.y) / cam.zoom];
  }

  function local(e) {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function resize() {
    const el = canvas.parentElement || canvas;
    const rect = el.getBoundingClientRect();
    w = Math.max(1, rect.width);
    h = Math.max(1, rect.height);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const bw = Math.max(1, Math.floor(w * dpr));
    const bh = Math.max(1, Math.floor(h * dpr));
    if (canvas.width !== bw) canvas.width = bw;
    if (canvas.height !== bh) canvas.height = bh;
    canvas.style.width = "";
    canvas.style.height = "";
    draw();
  }

  function drawGrid(cam) {
    const tl = toWorld({ x: 0, y: 0 }, cam);
    const br = toWorld({ x: w, y: h }, cam);
    const x0 = Math.floor(Math.min(tl[0], br[0]) / MINOR) * MINOR;
    const x1 = Math.max(tl[0], br[0]);
    const z0 = Math.floor(Math.min(tl[1], br[1]) / MINOR) * MINOR;
    const z1 = Math.max(tl[1], br[1]);
    ctx.lineCap = "butt";
    for (let x = x0; x <= x1 + MINOR; x += MINOR) {
      const a = toScreen([x, z0], cam);
      const b = toScreen([x, z1], cam);
      const major = Math.abs(x / MAJOR - Math.round(x / MAJOR)) < 1e-6;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = major ? "rgba(28,25,23,0.14)" : "rgba(28,25,23,0.05)";
      ctx.lineWidth = major ? 1 : 0.7;
      ctx.stroke();
    }
    for (let z = z0; z <= z1 + MINOR; z += MINOR) {
      const a = toScreen([x0, z], cam);
      const b = toScreen([x1, z], cam);
      const major = Math.abs(z / MAJOR - Math.round(z / MAJOR)) < 1e-6;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = major ? "rgba(28,25,23,0.14)" : "rgba(28,25,23,0.05)";
      ctx.lineWidth = major ? 1 : 0.7;
      ctx.stroke();
    }
  }

  function polyScreen(pts, cam) {
    ctx.beginPath();
    pts.forEach((p, i) => {
      const q = toScreen(p, cam);
      if (i === 0) ctx.moveTo(q.x, q.y);
      else ctx.lineTo(q.x, q.y);
    });
    ctx.closePath();
  }

  function drawTerrain(s, cam) {
    const terrain = s.site?.terrain;
    const water = hasWater(s.site) ? Number(s.site.water) : null;
    const show = s.terrainMode || hasTerrain(s.site) || water != null;
    if (!show) return;
    canvas.dataset.terrain = hasTerrain(s.site) ? "1" : "0";
    canvas.dataset.water = water == null ? "" : String(water);
    canvas.dataset.wand = String((s.terrainWand || []).length);
    if (hasTerrain(s.site) && s.showSiteElevation !== false) {
      const { min, max } = terrainRange(terrain);
      for (let j = 0; j < terrain.rows; j++) {
        for (let i = 0; i < terrain.cols; i++) {
          const h =
            (terrain.heights[vertexIndex(terrain, i, j)] +
              terrain.heights[vertexIndex(terrain, i + 1, j)] +
              terrain.heights[vertexIndex(terrain, i, j + 1)] +
              terrain.heights[vertexIndex(terrain, i + 1, j + 1)]) /
            4;
          const a = toScreen([terrain.x + i * terrain.cell, terrain.z + (j + 1) * terrain.cell], cam);
          const b = toScreen([terrain.x + (i + 1) * terrain.cell, terrain.z + j * terrain.cell], cam);
          ctx.fillStyle = hypoColour(h, min, max);
          ctx.globalAlpha = 0.55;
          ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
        }
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = "rgba(28, 25, 23, 0.28)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const [p, q] of contourSegments(terrain, 0.25)) {
        const a = toScreen(p, cam);
        const b = toScreen(q, cam);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();
      if (water != null) {
        ctx.fillStyle = "rgba(28, 108, 176, 0.58)";
        for (const cell of waterCells(terrain, water)) {
          const a = toScreen([cell.x, cell.z + terrain.cell], cam);
          const b = toScreen([cell.x + terrain.cell, cell.z], cam);
          ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
        }
      }
      const wand = new Set(s.terrainWand || []);
      if (wand.size) {
        ctx.fillStyle = "rgba(196, 92, 42, 0.5)";
        ctx.strokeStyle = "rgba(140, 52, 18, 0.9)";
        ctx.lineWidth = 1.4;
        for (const index of wand) {
          const i = index % (terrain.cols + 1);
          const j = Math.floor(index / (terrain.cols + 1));
          const x = terrain.x + i * terrain.cell;
          const z = terrain.z + j * terrain.cell;
          const a = toScreen([x - terrain.cell / 2, z + terrain.cell / 2], cam);
          const b = toScreen([x + terrain.cell / 2, z - terrain.cell / 2], cam);
          ctx.fillRect(a.x, a.y, Math.max(3, b.x - a.x), Math.max(3, b.y - a.y));
          ctx.strokeRect(a.x, a.y, Math.max(3, b.x - a.x), Math.max(3, b.y - a.y));
        }
      }
    } else if (water != null) {
      const box = { x0: cam.x - w / cam.zoom, z0: cam.z - h / cam.zoom, x1: cam.x + w / cam.zoom, z1: cam.z + h / cam.zoom };
      ctx.fillStyle = "rgba(46, 110, 158, 0.28)";
      const step = 0.5;
      for (let x = Math.floor(box.x0); x < box.x1; x += step) {
        for (let z = Math.floor(box.z0); z < box.z1; z += step) {
          if (groundHeight(x + step / 2, z + step / 2, s) < water) {
            const a = toScreen([x, z + step], cam);
            const b = toScreen([x + step, z], cam);
            ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
          }
        }
      }
    }
    if (s.terrainRamp?.a && s.terrainRamp?.b) {
      const a = toScreen(s.terrainRamp.a, cam);
      const b = toScreen(s.terrainRamp.b, cam);
      ctx.strokeStyle = COLORS.accent;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (s.terrainMode && s.terrainHover) {
      const p = toScreen([s.terrainHover.x, s.terrainHover.z], cam);
      const r = (s.terrainBrush?.radius || 1.5) * cam.zoom;
      ctx.strokeStyle = "#c45c2a";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = COLORS.ink;
      ctx.font = "500 12px IBM Plex Sans, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(`${s.terrainHover.y.toFixed(2)} m`, p.x + 8, p.y - 8);
    }
  }

  const overlayImages = new Map();

  function overlayImage(src) {
    if (!src) return null;
    const hit = overlayImages.get(src);
    if (hit) return hit;
    const img = new Image();
    img.onload = () => draw();
    img.src = src;
    overlayImages.set(src, img);
    return img;
  }

  function drawSiteMap(s, cam) {
    const overlay = s.site?.overlay;
    const features = s.site?.features || [];
    canvas.dataset.mapOverlay = overlay?.image && s.showSiteOverlay !== false ? "1" : "0";
    canvas.dataset.mapBoundaries = String(features.filter((f) => f.kind === "boundary").length);
    canvas.dataset.mapRoads = String(features.filter((f) => f.kind === "road").length);
    if (overlay?.image && s.showSiteOverlay !== false) {
      const img = overlayImage(overlay.image);
      if (img?.complete && img.naturalWidth) {
        const a = toScreen([overlay.x, overlay.z + overlay.d], cam);
        const b = toScreen([overlay.x + overlay.w, overlay.z], cam);
        ctx.save();
        ctx.globalAlpha = overlay.opacity ?? 0.72;
        ctx.drawImage(img, a.x, a.y, b.x - a.x, b.y - a.y);
        ctx.restore();
      }
    }
    if (s.showSiteBoundaries !== false) {
      ctx.save();
      ctx.strokeStyle = "#6b4a2a";
      ctx.lineWidth = 1.4;
      ctx.setLineDash([6, 4]);
      for (const feature of features) {
        if (feature.kind !== "boundary" || !feature.pts?.length) continue;
        ctx.beginPath();
        feature.pts.forEach((p, i) => {
          const q = toScreen(p, cam);
          if (i === 0) ctx.moveTo(q.x, q.y);
          else ctx.lineTo(q.x, q.y);
        });
        if (feature.closed !== false) ctx.closePath();
        ctx.stroke();
      }
      ctx.restore();
    }
    if (s.showSiteRoads !== false) {
      ctx.save();
      ctx.strokeStyle = "#4a453c";
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      for (const feature of features) {
        if (feature.kind !== "road" || !feature.pts?.length) continue;
        ctx.beginPath();
        feature.pts.forEach((p, i) => {
          const q = toScreen(p, cam);
          if (i === 0) ctx.moveTo(q.x, q.y);
          else ctx.lineTo(q.x, q.y);
        });
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawSection(section, cam, ghost) {
    const r = normalizeSection(section);
    if (!r) return;
    const corners = [
      [r.x, r.z],
      [r.x + r.w, r.z],
      [r.x + r.w, r.z + r.d],
      [r.x, r.z + r.d],
    ];
    polyScreen(corners, cam);
    ctx.fillStyle = "rgba(92, 122, 98, 0.16)";
    ctx.fill();
    ctx.strokeStyle = ghost ? COLORS.accent : "#5c7a62";
    ctx.lineWidth = ghost ? 1.6 : 1.3;
    ctx.setLineDash(ghost ? [5, 4] : [4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
    if (!ghost) {
      const mid = toScreen([r.x + r.w / 2, r.z + r.d / 2], cam);
      ctx.fillStyle = COLORS.ink;
      ctx.font = "500 12px IBM Plex Sans, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const elev = `${r.elevation >= 0 ? "+" : ""}${r.elevation.toFixed(2)} m`;
      ctx.fillText(r.name || "Pad", mid.x, mid.y - 7);
      ctx.fillText(elev, mid.x, mid.y + 8);
    }
  }

  function coverFill(cover, alpha) {
    const hex = COVER_INFO[cover]?.colour || COVER_INFO.timber.colour;
    const n = Number.parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
  }

  function drawFloor(floor, cam, ghost) {
    const r = normalizeFloor(floor);
    if (r.w < 0.05 || r.d < 0.05) return;
    polyScreen(floorCorners(r), cam);
    ctx.fillStyle = coverFill(r.cover, ghost ? 0.22 : 0.38);
    ctx.fill();
    ctx.strokeStyle = ghost ? COLORS.accent : "#6b6459";
    ctx.lineWidth = ghost ? 1.6 : 1.3;
    ctx.setLineDash(ghost ? [5, 4] : []);
    ctx.stroke();
    ctx.setLineDash([]);
    if (!ghost) {
      const mid = toScreen([r.x + r.w / 2, r.z + r.d / 2], cam);
      ctx.fillStyle = COLORS.ink;
      ctx.font = "500 12px IBM Plex Sans, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(r.name || "Floor", mid.x, mid.y - 7);
      ctx.fillText(COVER_INFO[r.cover]?.label || "Oak Timber", mid.x, mid.y + 8);
    }
  }

  function drawDeck(d, cam, ghost) {
    const r = normalizeDeck(d);
    if (r.w < 0.05 || r.d < 0.05) return;
    polyScreen(deckCorners(r), cam);
    ctx.fillStyle = d.kind === "veranda" ? "rgba(47,93,80,0.14)" : "rgba(166,138,96,0.32)";
    ctx.fill();
    ctx.strokeStyle = ghost ? COLORS.accent : "#6b6459";
    ctx.lineWidth = ghost ? 1.6 : 1.3;
    ctx.setLineDash(ghost ? [5, 4] : [7, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
    if (!ghost) {
      const mid = toScreen([r.x + r.w / 2, r.z + r.d / 2], cam);
      ctx.fillStyle = COLORS.ink;
      ctx.font = "500 12px IBM Plex Sans, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(d.name || (d.kind === "veranda" ? "Veranda" : "Deck"), mid.x, mid.y);
    }
  }

  function drawEquip(eq, cam, ghost) {
    const r = normalizeEquip(eq);
    if (r.w < 0.05 || r.d < 0.05) return;
    const selected = !ghost && getState().selection?.kind === "equipment" && getState().selection.id === eq.id;
    polyScreen(equipmentCorners(r), cam);
    const fills = {
      array: "rgba(47,93,80,0.28)",
      battery: "rgba(47,93,80,0.82)",
      inverter: "rgba(44,42,40,0.88)",
      charger: "rgba(47,93,80,0.55)",
      generator: "rgba(107,83,68,0.9)",
    };
    ctx.fillStyle = ghost ? "rgba(47,93,80,0.16)" : fills[eq.kind] || fills.battery;
    ctx.fill();
    if (eq.kind === "array" && !ghost) {
      ctx.save();
      polyScreen(equipmentCorners(r), cam);
      ctx.clip();
      ctx.beginPath();
      for (let i = 1; i < 4; i++) {
        const z = r.z + (r.d * i) / 4;
        const a = toScreen([r.x, z], cam);
        const b = toScreen([r.x + r.w, z], cam);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
      ctx.strokeStyle = "rgba(28,25,23,0.35)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
      const az = ((Number(eq.azimuth) || 0) * Math.PI) / 180;
      const len = Math.min(r.w, r.d) * 0.35;
      const cx = r.x + r.w / 2;
      const cz = r.z + r.d / 2;
      const a = toScreen([cx, cz], cam);
      const b = toScreen([cx + Math.sin(az) * len, cz + Math.cos(az) * len], cam);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = COLORS.accent;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.strokeStyle = ghost || selected ? COLORS.accent : COLORS.ink;
    ctx.lineWidth = selected ? 2 : 1.2;
    ctx.setLineDash(ghost ? [5, 4] : []);
    polyScreen(equipmentCorners(r), cam);
    ctx.stroke();
    ctx.setLineDash([]);
    if (!ghost && cam.zoom * Math.max(r.w, r.d) > 16) {
      const mid = toScreen([r.x + r.w / 2, r.z + r.d / 2], cam);
      ctx.fillStyle = eq.kind === "array" || eq.kind === "charger" ? COLORS.ink : COLORS.paper;
      ctx.font = "500 12px IBM Plex Sans, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(eq.name || EQUIP[eq.kind]?.label || "Power", mid.x, mid.y);
    }
  }

  function drawSteps(step, cam, ghost) {
    const corners = stepCorners(step);
    polyScreen(corners, cam);
    ctx.fillStyle = ghost ? "rgba(47,93,80,0.12)" : "rgba(232,224,208,0.9)";
    ctx.fill();
    ctx.strokeStyle = ghost ? COLORS.accent : COLORS.ink;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    const n = step.count || 1;
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const a = [corners[0][0] + (corners[3][0] - corners[0][0]) * t, corners[0][1] + (corners[3][1] - corners[0][1]) * t];
      const b = [corners[1][0] + (corners[2][0] - corners[1][0]) * t, corners[1][1] + (corners[2][1] - corners[1][1]) * t];
      const sa = toScreen(a, cam);
      const sb = toScreen(b, cam);
      ctx.beginPath();
      ctx.moveTo(sa.x, sa.y);
      ctx.lineTo(sb.x, sb.y);
      ctx.stroke();
    }
  }

  function drawStump(s, cam, selected) {
    const half = Math.max(2.5, ((s.size || 0.15) / 2) * cam.zoom);
    const c = toScreen([s.x, s.z], cam);
    ctx.fillStyle = selected ? COLORS.accent : "#5c5348";
    ctx.fillRect(c.x - half, c.y - half, half * 2, half * 2);
    ctx.strokeStyle = COLORS.paper;
    ctx.lineWidth = 1;
    ctx.strokeRect(c.x - half, c.y - half, half * 2, half * 2);
  }

  function drawRun(run, cam, selected, style) {
    if (!run?.a || !run?.b) return;
    const a = toScreen(run.a, cam);
    const b = toScreen(run.b, cam);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = selected ? COLORS.accent : style.color;
    ctx.lineWidth = selected ? 2.8 : style.width || 1.8;
    ctx.setLineDash(selected ? [] : style.dash || []);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawCable(cable, cam, selected) {
    drawRun(cable, cam, selected, CABLE[cableType(cable)]);
  }

  function drawArrow(a, b, cam, color) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 18) return;
    const ux = dx / len;
    const uy = dy / len;
    const mx = a.x + dx * 0.62;
    const my = a.y + dy * 0.62;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(mx + ux * 7, my + uy * 7);
    ctx.lineTo(mx - ux * 5 - uy * 4.2, my - uy * 5 + ux * 4.2);
    ctx.lineTo(mx - ux * 5 + uy * 4.2, my - uy * 5 - ux * 4.2);
    ctx.closePath();
    ctx.fill();
  }

  function drawMepNode(node, cam, selected) {
    const c = toScreen([node.x, node.z], cam);
    const spec = NODE[node.kind] || NODE.diffuser;
    ctx.save();
    ctx.strokeStyle = selected ? COLORS.accent : COLORS.ink;
    ctx.fillStyle = selected ? "rgba(47,93,80,0.16)" : COLORS.paper;
    ctx.lineWidth = selected ? 2 : 1.3;
    if (node.kind === "diffuser" || node.kind === "return" || node.kind === "wifiap") {
      ctx.beginPath();
      ctx.arc(c.x, c.y, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(c.x, c.y, 3.2, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.strokeRect(c.x - 9, c.y - 7, 18, 14);
      ctx.fillRect(c.x - 9, c.y - 7, 18, 14);
    }
    ctx.fillStyle = COLORS.ink;
    ctx.font = "600 9px IBM Plex Sans, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(spec.mark, c.x, c.y + (node.kind === "diffuser" || node.kind === "return" || node.kind === "wifiap" ? 14 : 0));
    ctx.restore();
  }

  function drawMepOverlay(s, cam) {
    const lens = normalizeLens(s.utilityLens);
    const paths = flowPaths(s, lens);
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const path of paths) {
      const a = toScreen(path.a, cam);
      const b = toScreen(path.b, cam);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = path.color;
      ctx.lineWidth = path.trunk || path.spine ? 3.4 : 1.8;
      ctx.setLineDash(path.spine === "hall" ? [7, 4] : path.utility === "network" ? [2, 3] : []);
      ctx.stroke();
      ctx.setLineDash([]);
      drawArrow(a, b, cam, path.color);
      if (s.showFlowLabels !== false && path.label && (path.trunk || path.spine) && cam.zoom > 22) {
        ctx.fillStyle = path.color;
        ctx.font = "500 10px IBM Plex Mono, ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.fillText(path.label, (a.x + b.x) / 2, (a.y + b.y) / 2 - 8);
      }
    }
    if (lens === "all" || lens === "plumbing") {
      ctx.strokeStyle = "#0891B2";
      ctx.lineWidth = 4;
      for (const wall of detectWetWalls(s)) {
        const a = toScreen(wall.a, cam);
        const b = toScreen(wall.b, cam);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
    if (lens === "all" || lens === "network" || lens === "hvac" || lens === "plumbing") {
      for (const node of s.mep?.nodes || []) {
        const util = NODE[node.kind]?.utility;
        if (lens !== "all" && util && util !== lens) continue;
        drawMepNode(node, cam, s.selection?.kind === "mep" && (node.id === s.selection.id || false));
      }
    }
    ctx.restore();
  }

  function drawAuOverlays(s, cam) {
    ctx.save();
    ctx.lineWidth = 1.2;
    for (const item of auOverlays(s)) {
      if (item.kind === "board") {
        ctx.beginPath();
        item.corners.forEach((p, i) => {
          const q = toScreen(p, cam);
          if (i) ctx.lineTo(q.x, q.y);
          else ctx.moveTo(q.x, q.y);
        });
        ctx.closePath();
        ctx.fillStyle = "rgba(47,93,80,0.10)";
        ctx.strokeStyle = "rgba(47,93,80,0.7)";
        ctx.fill();
        ctx.stroke();
      } else if (item.kind === "wet") {
        const c = toScreen([item.x, item.z], cam);
        ctx.beginPath();
        ctx.arc(c.x, c.y, item.r * cam.zoom, 0, Math.PI * 2);
        ctx.strokeStyle = item.zone === 1 ? "rgba(29,106,154,0.55)" : "rgba(29,106,154,0.32)";
        ctx.setLineDash(item.zone === 1 ? [] : [5, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (item.kind === "wet-box") {
        const a = toScreen([item.minX, item.maxZ], cam);
        const b = toScreen([item.maxX, item.minZ], cam);
        ctx.strokeStyle = "rgba(29,106,154,0.4)";
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
        ctx.setLineDash([]);
      } else if (item.kind === "battery") {
        const c = toScreen([item.x, item.z], cam);
        ctx.beginPath();
        ctx.arc(c.x, c.y, item.r * cam.zoom, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(107,63,160,0.55)";
        ctx.setLineDash([4, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.restore();
  }

  function drawLoad(piece, cam, connected) {
    const spec = loadSpec(piece.type);
    if (!spec) return;
    const c = toScreen([piece.x, piece.z], cam);
    ctx.save();
    ctx.beginPath();
    ctx.arc(c.x, c.y, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = connected ? CABLE[spec.cable].color : COLORS.paper;
    ctx.strokeStyle = CABLE[spec.cable].color;
    ctx.lineWidth = 1.4;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawFitting(f, cam, selected) {
    const c = toScreen([f.x, f.z], cam);
    const r = Math.max(8, 0.18 * cam.zoom);
    ctx.save();
    ctx.strokeStyle = selected ? COLORS.accent : COLORS.ink;
    ctx.fillStyle = selected ? "rgba(47,93,80,0.16)" : COLORS.paper;
    ctx.lineWidth = selected ? 2 : 1.4;
    if (f.kind === "board") {
      const w = r * 2.4;
      const h = r * 1.7;
      ctx.fillRect(c.x - w / 2, c.y - h / 2, w, h);
      ctx.strokeRect(c.x - w / 2, c.y - h / 2, w, h);
      ctx.fillStyle = COLORS.ink;
      ctx.font = "600 11px IBM Plex Sans, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("SB", c.x, c.y);
    } else if (f.kind === "light") {
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(c.x - r, c.y);
      ctx.lineTo(c.x + r, c.y);
      ctx.moveTo(c.x, c.y - r);
      ctx.lineTo(c.x, c.y + r);
      ctx.stroke();
    } else if (f.kind === "switch") {
      ctx.beginPath();
      ctx.arc(c.x, c.y, r * 0.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(c.x + r * 1.2, c.y - r * 1.15);
      ctx.stroke();
    } else if (f.kind === "data") {
      ctx.beginPath();
      ctx.arc(c.x, c.y, r * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = COLORS.ink;
      ctx.font = "600 11px IBM Plex Sans, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("D", c.x, c.y);
    } else if (f.kind === "smoke") {
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(c.x, c.y, r * 0.28, 0, Math.PI * 2);
      ctx.fillStyle = "#d64545";
      ctx.fill();
    } else if (f.kind === "ev") {
      const w = r * 2.2;
      const h = r * 1.5;
      ctx.fillRect(c.x - w / 2, c.y - h / 2, w, h);
      ctx.strokeRect(c.x - w / 2, c.y - h / 2, w, h);
      ctx.fillStyle = COLORS.ink;
      ctx.font = "600 10px IBM Plex Sans, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("EV", c.x, c.y);
    } else {
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(c.x - r * 0.38, c.y - r * 0.38);
      ctx.lineTo(c.x - r * 0.38, c.y + r * 0.38);
      ctx.moveTo(c.x + r * 0.38, c.y - r * 0.38);
      ctx.lineTo(c.x + r * 0.38, c.y + r * 0.38);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawFixture(f, cam, selected) {
    const c = toScreen([f.x, f.z], cam);
    const r = Math.max(8, (f.kind === "tank" ? 0.28 : 0.18) * cam.zoom);
    const spec = FIXTURE[f.kind] || FIXTURE.sink;
    ctx.save();
    ctx.strokeStyle = selected ? COLORS.accent : "#1d4e74";
    ctx.fillStyle = selected ? "rgba(29,106,154,0.16)" : COLORS.paper;
    ctx.lineWidth = selected ? 2 : 1.4;
    if (f.kind === "tank") {
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(c.x, c.y, r * 0.62, 0, Math.PI * 2);
      ctx.stroke();
    } else if (f.kind === "shower") {
      ctx.strokeRect(c.x - r, c.y - r, r * 2, r * 2);
      ctx.fillRect(c.x - r, c.y - r, r * 2, r * 2);
      ctx.beginPath();
      ctx.arc(c.x, c.y, r * 0.35, 0, Math.PI * 2);
      ctx.moveTo(c.x - r * 0.7, c.y);
      ctx.lineTo(c.x + r * 0.7, c.y);
      ctx.moveTo(c.x, c.y - r * 0.7);
      ctx.lineTo(c.x, c.y + r * 0.7);
      ctx.stroke();
    } else if (f.kind === "wc") {
      ctx.beginPath();
      ctx.ellipse(c.x, c.y + r * 0.15, r * 0.7, r, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeRect(c.x - r * 0.55, c.y - r * 1.15, r * 1.1, r * 0.45);
    } else if (f.kind === "basin" || f.kind === "sink") {
      const w = f.kind === "sink" ? r * 2.1 : r * 1.5;
      const h = r * 1.15;
      ctx.fillRect(c.x - w / 2, c.y - h / 2, w, h);
      ctx.strokeRect(c.x - w / 2, c.y - h / 2, w, h);
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, w * 0.28, h * 0.28, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      const w = r * 1.8;
      const h = r * 1.5;
      ctx.fillRect(c.x - w / 2, c.y - h / 2, w, h);
      ctx.strokeRect(c.x - w / 2, c.y - h / 2, w, h);
    }
    if (f.kind !== "shower" && f.kind !== "wc" && f.kind !== "sink" && f.kind !== "basin") {
      ctx.fillStyle = COLORS.ink;
      ctx.font = "600 10px IBM Plex Sans, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(spec.mark, c.x, c.y);
    }
    ctx.restore();
  }

  function hatchStrip(rect, cam) {
    const pts = rectCorners(rect);
    polyScreen(pts, cam);
    ctx.save();
    ctx.clip();
    ctx.beginPath();
    const step = 0.45;
    const span = rect.w + rect.d;
    for (let x = rect.minX - span; x < rect.maxX + span; x += step) {
      const a = toScreen([x, rect.minZ], cam);
      const b = toScreen([x + span, rect.maxZ], cam);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.strokeStyle = "rgba(47, 93, 80, 0.45)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  function drawBasement(cam) {
    const model = basementModel(getState());
    if (!model) return;
    const footprint = rectCorners(model.rect);
    polyScreen(footprint, cam);
    ctx.fillStyle = "rgba(47, 93, 80, 0.08)";
    ctx.fill();
    for (const strip of model.yard) hatchStrip(strip, cam);
    ctx.setLineDash([7, 5]);
    ctx.strokeStyle = COLORS.accent;
    ctx.lineWidth = 1.6;
    polyScreen(footprint, cam);
    ctx.stroke();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = "#6b6459";
    ctx.lineWidth = 1.2;
    polyScreen(model.ramp.polygon, cam);
    ctx.fillStyle = "rgba(166, 138, 96, 0.28)";
    ctx.fill();
    ctx.stroke();
    const door = model.ramp.door;
    ctx.setLineDash([]);
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 2.4;
    const da = toScreen(door[0], cam);
    const db = toScreen(door[1], cam);
    ctx.beginPath();
    ctx.moveTo(da.x, da.y);
    ctx.lineTo(db.x, db.y);
    ctx.stroke();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = COLORS.accent;
    ctx.lineWidth = 1.1;
    for (const bay of model.bays) {
      polyScreen(
        [
          [bay.x, bay.z],
          [bay.x + bay.w, bay.z],
          [bay.x + bay.w, bay.z + bay.d],
          [bay.x, bay.z + bay.d],
        ],
        cam,
      );
      ctx.stroke();
    }
    ctx.setLineDash([]);
    const stairPts = stairCorners(model.stair);
    polyScreen(stairPts, cam);
    ctx.fillStyle = "rgba(232, 224, 208, 0.85)";
    ctx.fill();
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 1.1;
    ctx.stroke();
    const n = model.stair.count;
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const a = [
        stairPts[0][0] + (stairPts[3][0] - stairPts[0][0]) * t,
        stairPts[0][1] + (stairPts[3][1] - stairPts[0][1]) * t,
      ];
      const b = [
        stairPts[1][0] + (stairPts[2][0] - stairPts[1][0]) * t,
        stairPts[1][1] + (stairPts[2][1] - stairPts[1][1]) * t,
      ];
      const sa = toScreen(a, cam);
      const sb = toScreen(b, cam);
      ctx.beginPath();
      ctx.moveTo(sa.x, sa.y);
      ctx.lineTo(sb.x, sb.y);
      ctx.stroke();
    }
    if (cam.zoom * Math.min(model.rect.w, model.rect.d) > 22) {
      const mid = toScreen([model.rect.x + model.rect.w / 2, model.rect.z + model.rect.d / 2], cam);
      ctx.fillStyle = COLORS.ink;
      ctx.font = "500 12px IBM Plex Sans, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Basement", mid.x, mid.y);
      const rampAt = model.ramp.polygon.reduce((acc, p) => [acc[0] + p[0] / 4, acc[1] + p[1] / 4], [0, 0]);
      const rs = toScreen(rampAt, cam);
      ctx.fillStyle = COLORS.muted;
      ctx.fillText("Ramp", rs.x, rs.y);
    }
  }

  function drawShadow(cam) {
    const s = getState();
    const poly = planShadow(s.walls, s.roof, s.sun);
    if (!poly) return;
    polyScreen(poly, cam);
    ctx.fillStyle = "rgba(28, 25, 23, 0.14)";
    ctx.fill();
  }

  function drawSunRose() {
    const pos = sunPosition(getState().sun);
    const x = w - 28;
    const y = 86;
    const az = (pos.azimuth * Math.PI) / 180;
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = COLORS.muted;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(0, -18);
    ctx.stroke();
    const dx = Math.sin(az) * 14;
    const dy = -Math.cos(az) * 14;
    ctx.fillStyle = pos.altitude > 0 ? "#a6843e" : COLORS.subtle;
    ctx.beginPath();
    ctx.arc(dx, dy, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLORS.ink;
    ctx.font = "500 10px IBM Plex Sans, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(pos.altitude > 0 ? `${Math.round(pos.altitude)}°` : "down", 0, 30);
    ctx.restore();
  }

  function drawNorth() {
    const x = w - 28;
    const y = 34;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = COLORS.ink;
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(6, 6);
    ctx.lineTo(0, 2);
    ctx.lineTo(-6, 6);
    ctx.closePath();
    ctx.fill();
    ctx.font = "600 11px IBM Plex Sans, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("N", 0, -22);
    ctx.restore();
  }

  function drawDimensions(cam, mode) {
    const s = getState();
    const box = dimensionBox(s.walls, mode || s.dimMode || "centreline");
    if (!box || box.w <= 0.2) return;
    const sw = toScreen([box.minX, box.minZ], cam);
    const se = toScreen([box.maxX, box.minZ], cam);
    const nw = toScreen([box.minX, box.maxZ], cam);
    ctx.strokeStyle = COLORS.muted;
    ctx.fillStyle = COLORS.muted;
    ctx.lineWidth = 1;
    ctx.font = "500 11px IBM Plex Mono, ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const y = Math.max(sw.y, se.y) + 18;
    ctx.beginPath();
    ctx.moveTo(sw.x, sw.y + 4);
    ctx.lineTo(sw.x, y + 5);
    ctx.moveTo(se.x, se.y + 4);
    ctx.lineTo(se.x, y + 5);
    ctx.moveTo(sw.x, y);
    ctx.lineTo(se.x, y);
    ctx.stroke();
    ctx.fillText(fmt(box.w), (sw.x + se.x) / 2, y + 12);
    const x = Math.min(sw.x, nw.x) - 18;
    ctx.beginPath();
    ctx.moveTo(sw.x - 4, sw.y);
    ctx.lineTo(x - 5, sw.y);
    ctx.moveTo(nw.x - 4, nw.y);
    ctx.lineTo(x - 5, nw.y);
    ctx.moveTo(x, sw.y);
    ctx.lineTo(x, nw.y);
    ctx.stroke();
    ctx.save();
    ctx.translate(x - 12, (sw.y + nw.y) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(fmt(box.h), 0, 0);
    ctx.restore();
  }

  function strokeSeg(a, b, cam) {
    const p = toScreen(a, cam);
    const q = toScreen(b, cam);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    ctx.stroke();
  }

  function shiftSeg(a, b, dist) {
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    return [
      [a[0] + nx * dist, a[1] + nz * dist],
      [b[0] + nx * dist, b[1] + nz * dist],
    ];
  }

  function drawFraming(cam) {
    const s = getState();
    const plane = normalizePlane(s.planPlane);
    const frame = framingMembers(s);
    ctx.lineCap = "butt";
    if (framingPartOnPlane(plane, "bearers")) {
      ctx.strokeStyle = "#6b5344";
      ctx.lineWidth = Math.max(2, 0.07 * cam.zoom);
      for (const run of frame.bearers) strokeSeg(run.a, run.b, cam);
    }
    if (framingPartOnPlane(plane, "rafters")) {
      ctx.strokeStyle = "#8a6844";
      ctx.lineWidth = Math.max(1, 0.03 * cam.zoom);
      for (const rafter of frame.rafters) strokeSeg(rafter.a, rafter.b, cam);
    }
    if (framingPartOnPlane(plane, "plates")) {
      ctx.strokeStyle = "#c4a574";
      ctx.lineWidth = Math.max(1.25, 0.04 * cam.zoom);
      for (const plate of frame.plates) {
        const [a, b] = shiftSeg(plate.a, plate.b, plate.role === "top" ? 0.035 : -0.035);
        strokeSeg(a, b, cam);
      }
    }
    if (framingPartOnPlane(plane, "studs")) {
      ctx.strokeStyle = "#5c4636";
      ctx.lineWidth = Math.max(2, 0.09 * cam.zoom);
      for (const stud of frame.studs) strokeSeg(stud.a, stud.b, cam);
    }
  }

  function drawRoof(cam) {
    const model = roofModel(getState().walls, getState().roof);
    if (!model) return;
    polyScreen(model.outline, cam);
    ctx.save();
    ctx.strokeStyle = COLORS.muted;
    ctx.lineWidth = 1.25;
    ctx.setLineDash([6, 4]);
    ctx.stroke();
    if (model.ridge) {
      const a = toScreen(model.ridge[0], cam);
      const b = toScreen(model.ridge[1], cam);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBunker(s, cam) {
    const bunker = normalizeBunker(s.bunker);
    if (!bunker) return;
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.setLineDash([6, 4]);
    for (const wall of s.walls || []) {
      const a = toScreen(wall.a, cam);
      const b = toScreen(wall.b, cam);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = Math.max(2, 0.16 * cam.zoom);
      ctx.stroke();
    }
    for (const stump of s.stumps || []) {
      const p = toScreen([stump.x, stump.z], cam);
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(3, (stump.size || 0.15) * cam.zoom * 0.5), 0, Math.PI * 2);
      ctx.strokeStyle = COLORS.ink;
      ctx.stroke();
    }
    ctx.restore();
    for (const wall of bunker.walls) {
      const a = toScreen(wall.a, cam);
      const b = toScreen(wall.b, cam);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = wall.kind === "partition" ? "#6b6459" : "#2f5d50";
      ctx.lineWidth = Math.max(3, (wall.thicknessM || bunker.wallThicknessM) * cam.zoom);
      ctx.setLineDash([]);
      ctx.stroke();
    }
    if (s.draft?.type === "bunker-wall") {
      const a = toScreen([s.draft.x, s.draft.z], cam);
      const b = toScreen([s.draft.x + s.draft.w, s.draft.z + s.draft.d], cam);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = COLORS.accent;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    for (const feature of bunker.features) {
      const p = toScreen([feature.x, feature.z], cam);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
      ctx.fillStyle = feature.type === "escape-shaft" ? "#8a4b2f" : "#2f5d50";
      ctx.fill();
      ctx.fillStyle = COLORS.ink;
      ctx.font = "500 11px IBM Plex Sans, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(feature.label || feature.type, p.x, p.y - 10);
    }
    canvas.dataset.bunkerLevel = "L-1";
  }

  function draw() {
    const s = getState();
    if (!ctx || w < 2) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = COLORS.paper;
    ctx.fillRect(0, 0, w, h);
    const cam = s.camera2d;
    const plane = normalizePlane(s.planPlane);
    const sees = (kind) => onPlane(plane, kind);
    canvas.dataset.zoom = String(Math.round(cam.zoom * 10) / 10);
    canvas.dataset.camX = String(cam.x);
    canvas.dataset.camZ = String(cam.z);
    canvas.dataset.planPlane = plane;
    canvas.dataset.utilityLens = normalizeLens(s.utilityLens);
    canvas.dataset.place = s.placeMode ? "1" : "0";
    const pivot = assemblyPivot(s);
    const range = stumpRange(s);
    canvas.dataset.houseX = pivot[0].toFixed(3);
    canvas.dataset.houseZ = pivot[1].toFixed(3);
    canvas.dataset.floorY = floorYOf(s).toFixed(3);
    canvas.dataset.stumpMin = range.min.toFixed(3);
    canvas.dataset.stumpMax = range.max.toFixed(3);
    drawGrid(cam);
    if (sees("ground")) drawTerrain(s, cam);
    if (sees("ground")) drawSiteMap(s, cam);
    if (sees("shadow")) drawShadow(cam);
    if (sees("basement") && (plane === "subfloor" || s.showBasement !== false)) drawBasement(cam);
    if (sees("roof") && (!s.framing || plane === "roof")) drawRoof(cam);

    if (sees("ground")) {
      for (const section of s.site?.sections || []) {
        const on = s.selection?.kind === "ground" && s.selection.id === section.id;
        drawSection(section, cam, false);
        if (on) {
          const r = normalizeSection(section);
          if (r) {
            polyScreen(
              [
                [r.x, r.z],
                [r.x + r.w, r.z],
                [r.x + r.w, r.z + r.d],
                [r.x, r.z + r.d],
              ],
              cam,
            );
            ctx.strokeStyle = COLORS.accent;
            ctx.lineWidth = 2;
            ctx.setLineDash([]);
            ctx.stroke();
          }
        }
      }
      if (s.draft?.type === "ground") drawSection(s.draft, cam, true);
    }

    if (sees("deck")) {
      for (const d of s.decks || []) {
        const on = s.selection?.kind === "deck" && s.selection.id === d.id;
        drawDeck(d, cam, false);
        if (on) {
          polyScreen(deckCorners(d), cam);
          ctx.strokeStyle = COLORS.accent;
          ctx.lineWidth = 2;
          ctx.setLineDash([]);
          ctx.stroke();
        }
      }
      if (s.draft?.type === "deck") drawDeck(s.draft, cam, true);
    }
    if (sees("equipment")) {
      for (const eq of s.equipment || []) drawEquip(eq, cam, false);
      if (s.draft?.type === "array") drawEquip(s.draft, cam, true);
    }
    if (sees("steps")) {
      for (const step of s.steps || []) drawSteps(step, cam, false);
      if (s.draft?.type === "steps") drawSteps(s.draft, cam, true);
    }

    const lens = normalizeLens(s.utilityLens);
    if (lens !== "all") {
      ctx.save();
      ctx.globalAlpha = 0.42;
    }

    if (sees("room")) {
      for (const room of s.rooms) {
        if (room.points.length < 3) continue;
        polyScreen(room.points, cam);
        const sel = s.selection?.kind === "room" && s.selection.id === room.id;
        ctx.fillStyle = coverFill(roomCover(room), sel ? 0.42 : 0.28);
        ctx.fill();
      }
    }
    if (sees("floor")) {
      for (const floor of s.floors || []) {
        const on = s.selection?.kind === "floor" && s.selection.id === floor.id;
        drawFloor(floor, cam, false);
        if (on) {
          polyScreen(floorCorners(floor), cam);
          ctx.strokeStyle = COLORS.accent;
          ctx.lineWidth = 2;
          ctx.setLineDash([]);
          ctx.stroke();
        }
      }
      if (s.draft?.type === "floor") drawFloor(s.draft, cam, true);
    }

    if (sees("furniture")) {
      for (const f of s.furniture || []) {
        if (f.hidden) continue;
        drawFurniture2d(ctx, f, cam, toScreen, {
          selected: s.selection?.kind === "furniture" && s.selection.id === f.id,
        });
      }
      if (s.ghost) {
        drawFurniture2d(ctx, s.ghost, cam, toScreen, { ghost: true, invalid: s.ghost.valid === false });
      }
    }

    if (s.bunker && s.bunkerLevel === "L-1") drawBunker(s, cam);
    else if (sees("wall") && !s.framing) {
      for (const wall of s.walls) {
        const a = toScreen(wall.a, cam);
        const b = toScreen(wall.b, cam);
        const sel = s.selection?.kind === "wall" && s.selection.id === wall.id;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = sel ? COLORS.accent : COLORS.ink;
        ctx.lineWidth = Math.max(3, 0.2 * cam.zoom);
        ctx.lineCap = "butt";
        ctx.stroke();
      }
    }

    for (const op of sees("opening") ? s.openings : []) {
      const wall = s.walls.find((wn) => wn.id === op.wallId);
      if (!wall) continue;
      const L = wallLen(wall);
      const t0 = op.t - op.width / 2 / L;
      const t1 = op.t + op.width / 2 / L;
      const p0 = [wall.a[0] + (wall.b[0] - wall.a[0]) * t0, wall.a[1] + (wall.b[1] - wall.a[1]) * t0];
      const p1 = [wall.a[0] + (wall.b[0] - wall.a[0]) * t1, wall.a[1] + (wall.b[1] - wall.a[1]) * t1];
      const a = toScreen(p0, cam);
      const b = toScreen(p1, cam);
      if (!s.framing) {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = COLORS.paper;
        ctx.lineWidth = Math.max(5, 0.22 * cam.zoom);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = op.type === "door" ? COLORS.accent : COLORS.muted;
      ctx.lineWidth = 1.5;
      ctx.setLineDash(op.type === "window" ? [4, 3] : []);
      ctx.stroke();
      ctx.setLineDash([]);
      if (s.selection?.kind === "opening" && s.selection.id === op.id) {
        ctx.strokeStyle = COLORS.accent;
        ctx.strokeRect(Math.min(a.x, b.x) - 6, Math.min(a.y, b.y) - 6, Math.abs(b.x - a.x) + 12, Math.abs(b.y - a.y) + 12);
      }
    }

    if (s.showInsulation && sees("insulation")) {
      ctx.lineCap = "butt";
      ctx.strokeStyle = "#d4a07a";
      ctx.lineWidth = Math.max(2, 0.1 * cam.zoom);
      for (const run of insulationRuns(s)) strokeSeg(run.a, run.b, cam);
    }

    if (s.showBarriers && sees("barrier")) {
      ctx.lineCap = "butt";
      ctx.strokeStyle = "#3d6b8a";
      ctx.lineWidth = Math.max(2, 0.08 * cam.zoom);
      for (const wall of wrapRuns(s)) strokeSeg(wall.a, wall.b, cam);
      ctx.fillStyle = "rgba(61,107,138,0.18)";
      for (const room of wetRooms(s)) {
        if (!room.points?.length) continue;
        ctx.beginPath();
        room.points.forEach((p, i) => {
          const q = toScreen(p, cam);
          if (i === 0) ctx.moveTo(q.x, q.y);
          else ctx.lineTo(q.x, q.y);
        });
        ctx.closePath();
        ctx.fill();
      }
    }

    if (s.framing) drawFraming(cam);

    if (sees("stump")) {
      for (const stump of s.stumps || []) {
        drawStump(stump, cam, s.selection?.kind === "stump" && s.selection.id === stump.id);
      }
      if (s.draft?.type === "stump") drawStump(s.draft, cam, true);
    }

    if (s.chain?.length && (s.tool === "cable" || s.tool === "pipe" ? sees(s.tool === "pipe" ? "pipe" : "cable") : sees("wall"))) {
      const runStyle = s.tool === "pipe" ? PIPE[s.pipeType] || PIPE.cold : s.tool === "cable" ? CABLE[s.cableType] || CABLE.power : null;
      ctx.setLineDash(runStyle?.dash?.length ? runStyle.dash : [6, 4]);
      ctx.strokeStyle = runStyle?.color || COLORS.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      s.chain.forEach((p, i) => {
        const q = toScreen(p, cam);
        if (i === 0) ctx.moveTo(q.x, q.y);
        else ctx.lineTo(q.x, q.y);
      });
      if (s.preview) {
        const q = toScreen(s.preview, cam);
        ctx.lineTo(q.x, q.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      if (s.preview && s.chain.length) {
        const last = s.chain[s.chain.length - 1];
        const d = dist(last, s.preview);
        const mid = toScreen([(last[0] + s.preview[0]) / 2, (last[1] + s.preview[1]) / 2], cam);
        ctx.fillStyle = COLORS.ink;
        ctx.font = "500 12px IBM Plex Sans, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(fmt(d), mid.x, mid.y - 8);
      }
    }

    for (const room of sees("room") ? s.rooms : []) {
      const c = toScreen(room.centroid, cam);
      const area = internalArea(room);
      if (area * cam.zoom < 28) continue;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const p of room.points) {
        const q = toScreen(p, cam);
        minX = Math.min(minX, q.x);
        maxX = Math.max(maxX, q.x);
        minY = Math.min(minY, q.y);
        maxY = Math.max(maxY, q.y);
      }
      const boxW = maxX - minX;
      const boxH = maxY - minY;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "500 13px IBM Plex Sans, sans-serif";
      const nameW = ctx.measureText(room.name).width;
      if (nameW < boxW - 8 && boxH > 28) {
        ctx.fillStyle = COLORS.ink;
        ctx.fillText(room.name, c.x, c.y - 7);
      }
      ctx.font = "400 11px IBM Plex Mono, ui-monospace, monospace";
      const areaText = fmtArea(area);
      if (ctx.measureText(areaText).width < boxW - 8 && boxH > 16) {
        ctx.fillStyle = COLORS.muted;
        ctx.fillText(areaText, c.x, nameW < boxW - 8 && boxH > 28 ? c.y + 9 : c.y);
      }
    }

    if (lens !== "all") ctx.restore();

    if (s.showPlumbing !== false && sees("pipe") && (lens === "all" || lens === "plumbing")) {
      for (const pipe of s.pipes || []) {
        drawRun(pipe, cam, s.selection?.kind === "pipe" && s.selection.id === pipe.id, PIPE[pipeType(pipe)]);
      }
    }
    if (s.showElectrical !== false && sees("fitting") && (lens === "all" || lens === "electrical" || lens === "network")) {
      if (lens !== "network") drawAuOverlays(s, cam);
      for (const cable of s.cables || []) {
        if (!lensShowsCable(lens, cable)) continue;
        drawCable(cable, cam, s.selection?.kind === "cable" && s.selection.id === cable.id);
      }
    }
    if (s.showPlumbing !== false && sees("fixture") && (lens === "all" || lens === "plumbing")) {
      for (const fixture of s.fixtures || []) {
        drawFixture(fixture, cam, s.selection?.kind === "fixture" && s.selection.id === fixture.id);
      }
    }
    if (s.showElectrical !== false && sees("fitting") && (lens === "all" || lens === "electrical" || lens === "network")) {
      for (const fitting of s.fittings || []) {
        if (!lensShowsFitting(lens, fitting)) continue;
        drawFitting(fitting, cam, s.selection?.kind === "fitting" && s.selection.id === fitting.id);
      }
      for (const piece of wiredPieces(s.furniture)) {
        const spec = loadSpec(piece.type);
        if (lens === "electrical" && spec.cable === "data") continue;
        if (lens === "network" && spec.cable !== "data") continue;
        drawLoad(piece, cam, loadConnected(piece, s.cables));
      }
    }
    if (sees("fitting") || sees("pipe")) drawMepOverlay(s, cam);

    if (s.selection?.kind === "wall" && sees("wall")) {
      const wall = s.walls.find((wn) => wn.id === s.selection.id);
      if (wall) {
        const mid = toScreen([(wall.a[0] + wall.b[0]) / 2, (wall.a[1] + wall.b[1]) / 2], cam);
        ctx.fillStyle = COLORS.accent;
        ctx.font = "500 12px IBM Plex Mono, ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.fillText(fmt(wallLen(wall)), mid.x, mid.y - 12);
        for (const p of [wall.a, wall.b]) {
          const spt = toScreen(p, cam);
          ctx.fillStyle = COLORS.paper;
          ctx.strokeStyle = COLORS.accent;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.rect(spt.x - 4, spt.y - 4, 8, 8);
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    drawDimensions(cam, s.dimMode);
    drawNorth();
    drawSunRose();
    if (s.placeMode) {
      const box = assemblyBounds(s);
      if (box) {
        polyScreen(
          [
            [box.minX, box.minZ],
            [box.maxX, box.minZ],
            [box.maxX, box.maxZ],
            [box.minX, box.maxZ],
          ],
          cam,
        );
        ctx.strokeStyle = COLORS.accent;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([6, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      const handle = rotateHandle(s);
      const pivotPt = assemblyPivot(s);
      const a = toScreen(pivotPt, cam);
      const b = toScreen(handle, cam);
      ctx.strokeStyle = COLORS.accent;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.fillStyle = COLORS.accent;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 7, 0, Math.PI * 2);
      ctx.fill();
    }

    if (!s.walls.length && !s.chain && !(s.decks || []).length && !(s.floors || []).length && !s.basement) {
      ctx.fillStyle = COLORS.muted;
      ctx.font = "500 16px IBM Plex Sans, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Draw a wall, or generate a home.", w / 2, h / 2);
    }
  }

  function fit() {
    const s = getState();
    const roofPts = roofModel(s.walls, s.roof)?.outline || [];
    const box = dimensionBox(s.walls, "outside");
    let shadow = planShadow(s.walls, s.roof, s.sun) || [];
    // A long shadow stays on the sheet. The plan frame keeps the house and a few metres of it.
    if (box && shadow.length) {
      const pad = Math.min(3, Math.max(box.w, box.h) * 0.55);
      shadow = shadow.map((p) => [
        Math.min(box.maxX + pad, Math.max(box.minX - pad, p[0])),
        Math.min(box.maxZ + pad, Math.max(box.minZ - pad, p[1])),
      ]);
    }
    const b = sceneBounds(s.walls, elementPoints(s).concat(roofPts, shadow, basementPoints(s)));
    if (!b) {
      actions.setCamera2d({ x: 6, z: 5, zoom: 42 });
      return;
    }
    const zoom = Math.min((w - 120) / Math.max(b.w, 1), (h - 120) / Math.max(b.h, 1), 64);
    actions.setCamera2d({ x: b.minX + b.w / 2, z: b.minZ + b.h / 2, zoom: Math.max(18, zoom) });
  }

  let gesture = null;
  const pointers = new Map();
  let holdTimer = 0;

  function clearHold() {
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = 0;
    }
  }

  function clientOf(pt) {
    const r = canvas.getBoundingClientRect();
    return { x: r.left + pt.x, y: r.top + pt.y };
  }

  function pinchInfo() {
    const pts = [...pointers.values()];
    if (pts.length < 2) return null;
    const a = pts[0];
    const b = pts[1];
    return {
      dist: Math.hypot(b.x - a.x, b.y - a.y) || 1,
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    };
  }

  function beginPinch() {
    const info = pinchInfo();
    if (!info) return;
    clearHold();
    const s = getState();
    const world = toWorld(info.mid, s.camera2d);
    gesture = { type: "pinch", dist: info.dist, mid: info.mid, zoom: s.camera2d.zoom, world };
  }

  function applyPinch() {
    const info = pinchInfo();
    if (!info || gesture?.type !== "pinch") return;
    const zoom = clampPlanZoom(gesture.zoom * (info.dist / gesture.dist));
    const o = origin();
    actions.setCamera2d({
      zoom,
      x: gesture.world[0] - (info.mid.x - o.x) / zoom,
      z: gesture.world[1] + (info.mid.y - o.y) / zoom,
    });
  }

  canvas.addEventListener("pointerdown", (e) => {
    const s = getState();
    if (s.planExtrude) return;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic events have no active pointer */
    }
    const pt = local(e);
    pointers.set(e.pointerId, pt);
    const world = toWorld(pt, s.camera2d);
    if (pointers.size >= 2) {
      beginPinch();
      return;
    }
    if (e.button === 2) {
      gesture = { type: "menu" };
      return;
    }
    if (e.button === 1) {
      e.preventDefault();
      gesture = { type: "look", start: pt, last: pt, dragged: false };
      return;
    }
    const pan = s.space;
    if (pan) {
      gesture = { type: "pan", last: pt };
      return;
    }
    if (e.pointerType === "touch" && s.tool === "select" && !s.space) {
      gesture = { type: "hold", start: pt, world, pointerId: e.pointerId };
      clearHold();
      holdTimer = window.setTimeout(() => {
        if (gesture?.type !== "hold") return;
        const g = gesture;
        gesture = { type: "menu" };
        actions.contextMenu?.(g.world, g.start, clientOf(g.start));
      }, 520);
      return;
    }
    if (e.pointerType === "touch") {
      gesture = { type: "pending", start: pt, world, pointerId: e.pointerId };
      return;
    }
    actions.pointerDown(world, pt, e);
    gesture = { type: "tool", start: pt, world };
  });

  canvas.addEventListener("pointermove", (e) => {
    if (getState().planExtrude) return;
    const pt = local(e);
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, pt);
    if (pointers.size >= 2) {
      if (gesture?.type !== "pinch") beginPinch();
      applyPinch();
      return;
    }
    const s = getState();
    const world = toWorld(pt, s.camera2d);
    if (gesture?.type === "look") {
      const dx = pt.x - gesture.last.x;
      const dy = pt.y - gesture.last.y;
      if (!gesture.dragged && Math.hypot(pt.x - gesture.start.x, pt.y - gesture.start.y) > 4) gesture.dragged = true;
      if (gesture.dragged) actions.mouseLook?.(dx, dy);
      gesture.last = pt;
      return;
    }
    if (gesture?.type === "pan") {
      const cam = s.camera2d;
      actions.setCamera2d({
        x: cam.x - (pt.x - gesture.last.x) / cam.zoom,
        z: cam.z + (pt.y - gesture.last.y) / cam.zoom,
        zoom: cam.zoom,
      });
      gesture.last = pt;
      return;
    }
    if (gesture?.type === "pending" && e.pointerId === gesture.pointerId) {
      if (Math.hypot(pt.x - gesture.start.x, pt.y - gesture.start.y) > 8) {
        actions.pointerDown(gesture.world, gesture.start, e);
        gesture = { type: "tool", start: gesture.start, world: gesture.world };
        actions.pointerMove(world, pt);
      }
      return;
    }
    if (gesture?.type === "hold" && e.pointerId === gesture.pointerId) {
      if (Math.hypot(pt.x - gesture.start.x, pt.y - gesture.start.y) > 12) {
        clearHold();
        const startWorld = gesture.world;
        const start = gesture.start;
        actions.pointerDown(startWorld, start, e);
        gesture = { type: "tool", start, world: startWorld };
        actions.pointerMove(world, pt);
      }
      return;
    }
    if (gesture?.type === "menu" || gesture?.type === "pinch") return;
    actions.pointerMove(world, pt);
  });

  function endPointer(e) {
    if (getState().planExtrude) {
      pointers.delete(e.pointerId);
      gesture = null;
      clearHold();
      return;
    }
    pointers.delete(e.pointerId);
    const pt = local(e);
    const s = getState();
    if (gesture?.type === "pinch") {
      if (pointers.size >= 2) applyPinch();
      else gesture = null;
      clearHold();
      return;
    }
    if (gesture?.type === "pending" && (!e.pointerId || e.pointerId === gesture.pointerId)) {
      clearHold();
      actions.pointerDown(gesture.world, gesture.start, e);
      actions.pointerUp(toWorld(pt, s.camera2d), pt);
      gesture = null;
      return;
    }
    if (gesture?.type === "hold" && (!e.pointerId || e.pointerId === gesture.pointerId)) {
      clearHold();
      actions.pointerDown(gesture.world, gesture.start, e);
      actions.pointerUp(toWorld(pt, s.camera2d), pt);
      gesture = null;
      return;
    }
    if (gesture?.type === "menu" || gesture?.type === "look") {
      clearHold();
      gesture = null;
      return;
    }
    clearHold();
    actions.pointerUp(toWorld(pt, s.camera2d), pt);
    gesture = null;
  }
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);

  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const s = getState();
      if (s.planExtrude) return;
      const pt = local(e);
      const world = toWorld(pt, s.camera2d);
      const zoom = clampPlanZoom(s.camera2d.zoom * (e.deltaY > 0 ? 0.92 : 1.08));
      const o = origin();
      actions.setCamera2d({
        zoom,
        x: world[0] - (pt.x - o.x) / zoom,
        z: world[1] + (pt.y - o.y) / zoom,
      });
    },
    { passive: false },
  );

  canvas.addEventListener("dblclick", (e) => {
    if (e.button !== 0) return;
    const s = getState();
    if (s.planExtrude) return;
    const pt = local(e);
    const world = toWorld(pt, s.camera2d);
    if (actions.doubleClick?.(world, pt)) return;
    const hit = onPlane(s.planPlane, "wall") ? nearestWall(world, s.walls, 0.3) : null;
    if (!hit) fit();
  });

  canvas.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    const s = getState();
    if (s.planExtrude) return;
    const pt = local(e);
    actions.contextMenu?.(toWorld(pt, s.camera2d), pt, { x: e.clientX, y: e.clientY });
  });

  const ro = new ResizeObserver(resize);
  ro.observe(canvas.parentElement || canvas);
  resize();

  return {
    draw,
    fit,
    resize,
    toWorld,
    local,
    dispose() {
      clearHold();
      ro.disconnect();
    },
  };
}

export function hitHandles(world, wall, cam, screen, origin) {
  const hitR = 10;
  for (const which of ["a", "b"]) {
    const p = wall[which];
    const sx = origin.x + (p[0] - cam.x) * cam.zoom;
    const sy = origin.y - (p[1] - cam.z) * cam.zoom;
    if (Math.abs(sx - screen.x) <= hitR && Math.abs(sy - screen.y) <= hitR) return which;
  }
  return null;
}
